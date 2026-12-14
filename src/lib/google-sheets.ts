import { createSign } from 'node:crypto'
import { getSecret } from 'astro:env/server'
import type { Postulacion } from '../postulacion'

export interface SheetWriteResult {
  mode: 'sheets-api' | 'webhook' | 'demo'
  submissionId: string
  duplicate?: boolean
}

interface TokenCache {
  token: string
  expiresAt: number
}

interface TabCache {
  key: string
  tabId: number
  verifiedAt: number
}

function readSecret(name: string): string | undefined {
  return getSecret(name)?.trim() || undefined
}

const processedSubmissions = new Map<string, number>()
const pendingSubmissions = new Map<string, Promise<SheetWriteResult>>()
const DEDUPE_TTL_MS = 15 * 60 * 1000
const MAX_DEDUPE_ENTRIES = 500
const TAB_CACHE_TTL_MS = 10 * 60 * 1000
const WARMUP_COOLDOWN_MS = 4 * 60 * 1000
const WEBHOOK_TIMEOUT_MS = 9_000
const WEBHOOK_RETRY_DELAY_MS = 250

let cachedToken: TokenCache | null = null
let cachedTab: TabCache | null = null
let lastWarmupAt = 0
let warmupInFlight: Promise<void> | null = null

const EXPECTED_HEADERS = [
  'ID Envío',
  'Fecha',
  'Hora',
  'Nombre completo',
  'Celular',
  'Distrito',
  'Institución educativa',
  'Privacidad',
  'Edad'
]

function pruneProcessed(now: number) {
  for (const [id, ts] of processedSubmissions) {
    if (now - ts > DEDUPE_TTL_MS) processedSubmissions.delete(id)
  }
  while (processedSubmissions.size > MAX_DEDUPE_ENTRIES) {
    const oldest = processedSubmissions.keys().next().value
    if (!oldest) break
    processedSubmissions.delete(oldest)
  }
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
}

async function getGoogleAccessToken(email: string, privateKeyRaw: string): Promise<string> {
  const now = Date.now()
  if (cachedToken && cachedToken.expiresAt > now + 60_000) {
    return cachedToken.token
  }

  const privateKey = privateKeyRaw.replace(/\\n/g, '\n')
  const iat = Math.floor(now / 1000)
  const exp = iat + 3600

  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claimSet = base64Url(
    JSON.stringify({
      iss: email,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp
    })
  )

  const unsignedJwt = `${header}.${claimSet}`
  const signer = createSign('RSA-SHA256')
  signer.update(unsignedJwt)
  signer.end()
  const signature = base64Url(signer.sign(privateKey))
  const assertion = `${unsignedJwt}.${signature}`

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    }),
    signal: AbortSignal.timeout(8_000)
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`No se pudo autenticar con Google OAuth (${response.status}): ${detail.slice(0, 160)}`)
  }

  const data = (await response.json()) as { access_token?: string; expires_in?: number }
  if (!data.access_token) {
    throw new Error('Google OAuth no devolvió access_token.')
  }

  cachedToken = {
    token: data.access_token,
    expiresAt: now + (data.expires_in ?? 3600) * 1000
  }
  return cachedToken.token
}

async function ensureVerifiedSheetTab(
  sheetId: string,
  tab: string,
  token: string,
  now: number
): Promise<{ tabId: number; freshCheck: boolean }> {
  const cacheKey = `${sheetId}:${tab}`
  if (cachedTab && cachedTab.key === cacheKey && now - cachedTab.verifiedAt < TAB_CACHE_TTL_MS) {
    return { tabId: cachedTab.tabId, freshCheck: false }
  }

  const endpoint = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId)
  const query = new URLSearchParams()
  query.append('ranges', tab + '!A1:I1')
  query.append('ranges', tab + '!A2:A201')
  query.set('fields', 'sheets(properties(sheetId),data(rowData(values(formattedValue))))')

  const meta = await fetch(endpoint + '?' + query, {
    headers: { Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(8_000)
  })
  if (!meta.ok) throw new Error('No se pudo leer la pestaña de postulaciones.')

  const sheet = (await meta.json())?.sheets?.[0] as
    | {
        properties?: { sheetId?: number }
        data?: Array<{ rowData?: Array<{ values?: Array<{ formattedValue?: string }> }> }>
      }
    | undefined

  const titles = sheet?.data?.[0]?.rowData?.[0]?.values
  if (!EXPECTED_HEADERS.every((name, i) => titles?.[i]?.formattedValue === name)) {
    throw new Error('Actualiza los encabezados de la hoja antes de registrar postulaciones.')
  }

  const tabId = sheet?.properties?.sheetId
  if (typeof tabId !== 'number') {
    throw new Error('No se pudo determinar el identificador de la pestaña de postulaciones.')
  }

  const existingRows = sheet?.data?.[1]?.rowData ?? []
  for (const row of existingRows) {
    const existingId = row.values?.[0]?.formattedValue?.trim()
    if (existingId && !processedSubmissions.has(existingId)) {
      processedSubmissions.set(existingId, now)
    }
  }
  pruneProcessed(now)

  cachedTab = { key: cacheKey, tabId, verifiedAt: now }
  return { tabId, freshCheck: true }
}

class RetryableWebhookError extends Error {
  constructor(message: string) {
    super(message)
  }
}

async function postWebhookOnce(
  webhookUrl: string,
  webhookSecret: string,
  payloadJson: string
): Promise<{ duplicate: boolean }> {
  let res: Response
  try {
    res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Webhook-Secret': webhookSecret
      },
      body: payloadJson,
      redirect: 'follow',
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS)
    })
  } catch (err) {
    throw new RetryableWebhookError(
      err instanceof Error ? err.message : 'Error de red o tiempo de espera agotado en el webhook.'
    )
  }

  if (res.status >= 500) {
    throw new RetryableWebhookError(`El webhook de Google Sheets respondió con estado ${res.status}.`)
  }
  if (!res.ok) {
    throw new Error(`El webhook de Google Sheets respondió con estado ${res.status}.`)
  }

  const body = (await res.json().catch(() => null)) as
    | { ok?: boolean; error?: string; duplicate?: boolean }
    | null
  if (body?.ok !== true) {
    throw new Error(`El webhook rechazó la escritura: ${body?.error || 'error desconocido'}.`)
  }

  return { duplicate: Boolean(body.duplicate) }
}

export function prewarmGoogleSheets(): void {
  const now = Date.now()
  if (warmupInFlight || now - lastWarmupAt < WARMUP_COOLDOWN_MS) return

  const sheetId = readSecret('GOOGLE_SHEETS_ID')
  const clientEmail = readSecret('GOOGLE_SERVICE_ACCOUNT_EMAIL')
  const privateKey = readSecret('GOOGLE_PRIVATE_KEY')
  const range = readSecret('GOOGLE_SHEETS_RANGE') || 'Postulaciones!A:I'
  const webhookUrl = readSecret('GOOGLE_SHEETS_WEBHOOK_URL')
  const webhookSecret = readSecret('GOOGLE_SHEETS_WEBHOOK_SECRET')

  if (sheetId && clientEmail && privateKey) {
    lastWarmupAt = now
    const tab = range.split('!')[0]
    warmupInFlight = (async () => {
      try {
        const token = await getGoogleAccessToken(clientEmail, privateKey)
        await ensureVerifiedSheetTab(sheetId, tab, token, Date.now())
      } catch {
        // Precalentamiento best-effort
      } finally {
        warmupInFlight = null
      }
    })()
    return
  }

  if (webhookUrl && webhookSecret) {
    lastWarmupAt = now
    warmupInFlight = (async () => {
      try {
        const pingUrl = new URL(webhookUrl)
        pingUrl.searchParams.set('ping', '1')
        // redirect: 'manual' despierta el entorno V8 de Apps Script y calienta TLS sin el salto extra a googleusercontent.
        await fetch(pingUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(6_000)
        })
      } catch {
        // Precalentamiento best-effort
      } finally {
        warmupInFlight = null
      }
    })()
  }
}

export async function appendPostulacionToSheet(
  datos: Postulacion,
  submissionId: string
): Promise<SheetWriteResult> {
  const now = Date.now()
  pruneProcessed(now)

  if (processedSubmissions.has(submissionId)) {
    return { mode: getConfiguredMode(), submissionId, duplicate: true }
  }

  // Un reintento mientras Google sigue respondiendo comparte la misma escritura.
  const pending = pendingSubmissions.get(submissionId)
  if (pending) return { ...(await pending), duplicate: true }

  const write = writeSubmission(datos, submissionId, now)
  pendingSubmissions.set(submissionId, write)
  try {
    return await write
  } finally {
    pendingSubmissions.delete(submissionId)
  }
}

async function writeSubmission(
  datos: Postulacion,
  submissionId: string,
  now: number
): Promise<SheetWriteResult> {
  const fechaIso = new Date(now).toISOString()
  const sheetId = readSecret('GOOGLE_SHEETS_ID')
  const clientEmail = readSecret('GOOGLE_SERVICE_ACCOUNT_EMAIL')
  const privateKey = readSecret('GOOGLE_PRIVATE_KEY')
  const range = readSecret('GOOGLE_SHEETS_RANGE') || 'Postulaciones!A:I'
  const webhookUrl = readSecret('GOOGLE_SHEETS_WEBHOOK_URL')
  const webhookSecret = readSecret('GOOGLE_SHEETS_WEBHOOK_SECRET')

  // 1. API directa: usa caché de token + tabId e inserta directo en fila 2 (O(1), sin reordenar toda la hoja).
  if (sheetId && clientEmail && privateKey) {
    const token = await getGoogleAccessToken(clientEmail, privateKey)
    const tab = range.split('!')[0]
    const { tabId } = await ensureVerifiedSheetTab(sheetId, tab, token, now)

    if (processedSubmissions.has(submissionId)) {
      return { mode: 'sheets-api', submissionId, duplicate: true }
    }

    const endpoint = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId)
    const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }

    const local = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Lima',
      dateStyle: 'short',
      timeStyle: 'medium',
      hourCycle: 'h23'
    }).format(now)
    const ms = Date.parse(local.replace(' ', 'T') + 'Z') + (now % 1000)
    const textCell = (stringValue: string) => ({ userEnteredValue: { stringValue } })
    const values = [
      textCell(submissionId),
      {
        userEnteredValue: { numberValue: Math.floor(ms / 86_400_000) + 25569 },
        userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'dd/MM/yyyy' } }
      },
      {
        userEnteredValue: { numberValue: (ms % 86_400_000) / 86_400_000 },
        userEnteredFormat: { numberFormat: { type: 'TIME', pattern: 'HH:mm:ss' } }
      },
      textCell(datos.nombreCompleto),
      textCell(datos.celular),
      textCell(datos.distrito),
      textCell(datos.institucionEducativa || ''),
      textCell(datos.aceptaPrivacidad ? 'Sí' : 'No'),
      { userEnteredValue: { numberValue: Number(datos.edad) } }
    ]

    const requests = [
      {
        insertDimension: {
          range: { sheetId: tabId, dimension: 'ROWS', startIndex: 1, endIndex: 2 },
          inheritFromBefore: false
        }
      },
      {
        updateCells: {
          start: { sheetId: tabId, rowIndex: 1, columnIndex: 0 },
          rows: [{ values }],
          fields: 'userEnteredValue,userEnteredFormat.numberFormat'
        }
      }
    ]

    const res = await fetch(endpoint + ':batchUpdate', {
      method: 'POST',
      headers,
      body: JSON.stringify({ requests }),
      signal: AbortSignal.timeout(10_000)
    })

    if (!res.ok) {
      if (res.status === 400 || res.status === 404) cachedTab = null
      const detail = await res.text().catch(() => '')
      throw new Error(`Error al escribir en Google Sheets (${res.status}): ${detail.slice(0, 180)}`)
    }

    lastWarmupAt = Date.now()
    processedSubmissions.set(submissionId, now)
    return { mode: 'sheets-api', submissionId }
  }

  // 2. Google Apps Script Web App webhook (con 1 reintento automático idempotente ante 5xx/timeout)
  if (webhookUrl && webhookSecret) {
    const payloadJson = JSON.stringify({
      secret: webhookSecret,
      fechaIso,
      submissionId,
      nombreCompleto: datos.nombreCompleto,
      edad: Number(datos.edad),
      celular: datos.celular,
      distrito: datos.distrito,
      institucionEducativa: datos.institucionEducativa || '',
      aceptaPrivacidad: datos.aceptaPrivacidad
    })

    let result: { duplicate: boolean }
    try {
      result = await postWebhookOnce(webhookUrl, webhookSecret, payloadJson)
    } catch (err) {
      if (!(err instanceof RetryableWebhookError)) throw err
      await new Promise((resolve) => setTimeout(resolve, WEBHOOK_RETRY_DELAY_MS))
      result = await postWebhookOnce(webhookUrl, webhookSecret, payloadJson)
    }

    lastWarmupAt = Date.now()
    processedSubmissions.set(submissionId, now)
    return { mode: 'webhook', submissionId, duplicate: result.duplicate }
  }

  // 3. Modo vista previa seguro cuando faltan credenciales completas
  processedSubmissions.set(submissionId, now)
  return { mode: 'demo', submissionId }
}

export function getConfiguredMode(): SheetWriteResult['mode'] {
  if (
    readSecret('GOOGLE_SHEETS_ID') &&
    readSecret('GOOGLE_SERVICE_ACCOUNT_EMAIL') &&
    readSecret('GOOGLE_PRIVATE_KEY')
  ) {
    return 'sheets-api'
  }
  if (readSecret('GOOGLE_SHEETS_WEBHOOK_URL') && readSecret('GOOGLE_SHEETS_WEBHOOK_SECRET')) {
    return 'webhook'
  }
  return 'demo'
}
