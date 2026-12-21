import { createSign } from 'node:crypto'
import { getSecret } from 'astro:env/server'
import type { Postulacion } from '../postulacion'
import type { DynamicSubmission } from './form-engine'
import { sanitizeSiteConfig, type FormFieldConfig, type SiteConfig } from './site-config'

export interface SheetWriteResult {
  mode: 'sheets-api' | 'webhook' | 'demo'
  submissionId: string
  duplicate?: boolean
}

export interface StoredAdminAuth {
  username: string
  passwordHash: string
  updatedAt: string
}

export interface SheetConfigReadResult {
  mode: 'sheets-api' | 'webhook' | 'demo'
  config: SiteConfig | null
  auth?: StoredAdminAuth | null
  spreadsheetUrl?: string | null
  error?: string
  outdatedScript?: boolean
}

export function sanitizeStoredAdminAuth(raw: unknown): StoredAdminAuth | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  const username = String(obj.username ?? '').trim().slice(0, 40)
  const passwordHash = String(obj.passwordHash ?? '').trim()
  if (!username || !/^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/i.test(passwordHash)) return null
  const updatedAtRaw = String(obj.updatedAt ?? '').trim()
  const updatedAt =
    updatedAtRaw && !Number.isNaN(Date.parse(updatedAtRaw)) ? updatedAtRaw : new Date().toISOString()
  return { username, passwordHash, updatedAt }
}

export interface SheetConfigWriteResult {
  ok: boolean
  mode: 'sheets-api' | 'webhook' | 'demo'
  spreadsheetUrl?: string | null
  error?: string
  outdatedScript?: boolean
}

export function sanitizeSpreadsheetUrl(raw: unknown): string | null {
  const value = String(raw ?? '').trim()
  if (!value) return null
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'https:') return null
    if (parsed.hostname !== 'docs.google.com' || !parsed.pathname.startsWith('/spreadsheets/')) {
      return null
    }
    return parsed.href.slice(0, 400)
  } catch {
    return null
  }
}

export function getEnvSpreadsheetUrl(): string | null {
  const explicit = sanitizeSpreadsheetUrl(readSecret('GOOGLE_SHEETS_URL') || process.env.GOOGLE_SHEETS_URL)
  if (explicit) return explicit
  const sheetId = readSecret('GOOGLE_SHEETS_ID') || process.env.GOOGLE_SHEETS_ID?.trim()
  if (sheetId && /^[a-zA-Z0-9_-]{16,120}$/.test(sheetId)) {
    return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/edit`
  }
  return null
}

interface TokenCache {
  token: string
  expiresAt: number
}

interface TabCache {
  key: string
  tabId: number
  headers: string[]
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
const CONFIG_SHEET_NAME = 'ConfigSitio'

let cachedToken: TokenCache | null = null
let cachedTab: TabCache | null = null
let lastWarmupAt = 0
let warmupInFlight: Promise<void> | null = null

const LEGACY_FIELD_TO_HEADER: Record<string, string> = {
  nombreCompleto: 'Nombre completo',
  celular: 'Celular',
  distrito: 'Distrito',
  institucionEducativa: 'Institución educativa',
  edad: 'Edad'
}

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
  now: number,
  forceRefresh = false
): Promise<{ tabId: number; headers: string[]; freshCheck: boolean }> {
  const cacheKey = `${sheetId}:${tab}`
  if (
    !forceRefresh &&
    cachedTab &&
    cachedTab.key === cacheKey &&
    now - cachedTab.verifiedAt < TAB_CACHE_TTL_MS
  ) {
    return { tabId: cachedTab.tabId, headers: [...cachedTab.headers], freshCheck: false }
  }

  const endpoint = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId)
  const query = new URLSearchParams()
  query.append('ranges', tab + '!1:1')
  query.append('ranges', tab + '!A2:B201')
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

  const rawTitles = sheet?.data?.[0]?.rowData?.[0]?.values ?? []
  const headers = rawTitles.map((cell) => (cell.formattedValue ?? '').trim())
  if (headers.length === 0) {
    throw new Error('Actualiza los encabezados de la hoja antes de registrar postulaciones.')
  }

  const tabId = sheet?.properties?.sheetId
  if (typeof tabId !== 'number') {
    throw new Error('No se pudo determinar el identificador de la pestaña de postulaciones.')
  }

  const idColIndex = headers.findIndex(
    (h) => h.toLowerCase() === 'código de formulario' || h.toLowerCase() === 'id envío'
  )
  const existingRows = sheet?.data?.[1]?.rowData ?? []
  if (idColIndex >= 0 && idColIndex <= 1) {
    for (const row of existingRows) {
      const existingId = row.values?.[idColIndex]?.formattedValue?.trim()
      if (existingId && !processedSubmissions.has(existingId)) {
        processedSubmissions.set(existingId, now)
      }
    }
    pruneProcessed(now)
  }

  cachedTab = { key: cacheKey, tabId, headers, verifiedAt: now }
  return { tabId, headers: [...headers], freshCheck: true }
}

class RetryableWebhookError extends Error {
  constructor(message: string) {
    super(message)
  }
}

async function postWebhookJson<T extends { ok?: boolean; error?: string }>(
  webhookUrl: string,
  webhookSecret: string,
  payloadJson: string
): Promise<T> {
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

  const body = (await res.json().catch(() => null)) as T | null
  if (!body) {
    throw new Error('El webhook devolvió una respuesta no válida.')
  }
  return body
}

async function postWebhookOnce(
  webhookUrl: string,
  webhookSecret: string,
  payloadJson: string
): Promise<{ duplicate: boolean }> {
  const body = await postWebhookJson<{ ok?: boolean; error?: string; duplicate?: boolean }>(
    webhookUrl,
    webhookSecret,
    payloadJson
  )
  if (body.ok !== true) {
    throw new Error(`El webhook rechazó la escritura: ${body.error || 'error desconocido'}.`)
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

export async function readSiteConfigFromSheets(): Promise<SheetConfigReadResult> {
  const sheetId = readSecret('GOOGLE_SHEETS_ID')
  const clientEmail = readSecret('GOOGLE_SERVICE_ACCOUNT_EMAIL')
  const privateKey = readSecret('GOOGLE_PRIVATE_KEY')
  const webhookUrl = readSecret('GOOGLE_SHEETS_WEBHOOK_URL')
  const webhookSecret = readSecret('GOOGLE_SHEETS_WEBHOOK_SECRET')

  if (sheetId && clientEmail && privateKey) {
    try {
      const token = await getGoogleAccessToken(clientEmail, privateKey)
      const url =
        'https://sheets.googleapis.com/v4/spreadsheets/' +
        encodeURIComponent(sheetId) +
        '/values/' +
        encodeURIComponent(`${CONFIG_SHEET_NAME}!A2:B20`)
      const res = await fetch(url, {
        headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(8_000)
      })
      if (res.status === 400 || res.status === 404) {
        return { mode: 'sheets-api', config: null }
      }
      if (!res.ok) {
        return { mode: 'sheets-api', config: null, error: `Error Sheets API (${res.status})` }
      }
      const data = (await res.json()) as { values?: string[][] }
      const rows = data.values ?? []
      if (rows.length === 0) return { mode: 'sheets-api', config: null }

      const assembled: Record<string, unknown> = {}
      let found = false
      let auth: StoredAdminAuth | null = null
      for (const [keyRaw, jsonRaw] of rows) {
        const key = (keyRaw ?? '').trim()
        if (!key || !jsonRaw) continue
        try {
          const parsed = JSON.parse(jsonRaw)
          if (key === 'auth') {
            auth = sanitizeStoredAdminAuth(parsed)
          } else if (key === 'meta' && parsed && typeof parsed === 'object') {
            assembled.version = (parsed as Record<string, unknown>).version
            assembled.updatedAt = (parsed as Record<string, unknown>).updatedAt
            found = true
          } else {
            assembled[key] = parsed
            found = true
          }
        } catch {
          // Ignore malformed row
        }
      }
      if (found || auth) lastWarmupAt = Date.now()
      return {
        mode: 'sheets-api',
        config: found ? sanitizeSiteConfig(assembled) : null,
        auth,
        spreadsheetUrl: getEnvSpreadsheetUrl()
      }
    } catch (err) {
      return {
        mode: 'sheets-api',
        config: null,
        error: err instanceof Error ? err.message : 'No se pudo leer ConfigSitio.'
      }
    }
  }

  if (webhookUrl && webhookSecret) {
    try {
      const payloadJson = JSON.stringify({ secret: webhookSecret, action: 'getConfig' })
      const body = await postWebhookJson<{
        ok?: boolean
        config?: unknown
        auth?: unknown
        spreadsheetUrl?: unknown
        error?: string
      }>(
        webhookUrl,
        webhookSecret,
        payloadJson
      )
      if (body.ok !== true) {
        const errMsg = body.error || 'error desconocido'
        const outdatedScript = /edad inválida/i.test(errMsg)
        return { mode: 'webhook', config: null, auth: null, error: errMsg, outdatedScript }
      }
      lastWarmupAt = Date.now()
      const rawCfgObj =
        body.config && typeof body.config === 'object' && !Array.isArray(body.config)
          ? (body.config as Record<string, unknown>)
          : null
      const auth = sanitizeStoredAdminAuth(body.auth ?? rawCfgObj?.auth)
      const spreadsheetUrl = sanitizeSpreadsheetUrl(body.spreadsheetUrl) ?? getEnvSpreadsheetUrl()
      return {
        mode: 'webhook',
        config: body.config ? sanitizeSiteConfig(body.config) : null,
        auth,
        spreadsheetUrl
      }
    } catch (err) {
      return {
        mode: 'webhook',
        config: null,
        error: err instanceof Error ? err.message : 'No se pudo consultar el webhook de Sheets.'
      }
    }
  }

  return { mode: 'demo', config: null }
}

export async function saveSiteConfigToSheets(config: SiteConfig): Promise<SheetConfigWriteResult> {
  const sheetId = readSecret('GOOGLE_SHEETS_ID')
  const clientEmail = readSecret('GOOGLE_SERVICE_ACCOUNT_EMAIL')
  const privateKey = readSecret('GOOGLE_PRIVATE_KEY')
  const webhookUrl = readSecret('GOOGLE_SHEETS_WEBHOOK_URL')
  const webhookSecret = readSecret('GOOGLE_SHEETS_WEBHOOK_SECRET')

  if (sheetId && clientEmail && privateKey) {
    try {
      const token = await getGoogleAccessToken(clientEmail, privateKey)
      const base = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId)
      const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }

      // Ensure ConfigSitio tab exists
      const metaRes = await fetch(`${base}?fields=sheets(properties(title))`, {
        headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(8_000)
      })
      if (!metaRes.ok) {
        return { ok: false, mode: 'sheets-api', error: `Error leyendo hoja (${metaRes.status})` }
      }
      const meta = (await metaRes.json()) as { sheets?: Array<{ properties?: { title?: string } }> }
      const hasConfigTab = (meta.sheets ?? []).some((s) => s.properties?.title === CONFIG_SHEET_NAME)
      if (!hasConfigTab) {
        const createRes = await fetch(`${base}:batchUpdate`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            requests: [{ addSheet: { properties: { title: CONFIG_SHEET_NAME } } }]
          }),
          signal: AbortSignal.timeout(8_000)
        })
        if (!createRes.ok) {
          return { ok: false, mode: 'sheets-api', error: 'No se pudo crear la pestaña ConfigSitio.' }
        }
      }

      const nowIso = config.updatedAt
      const values = [
        ['Sección', 'Datos JSON', 'Actualizado'],
        ['meta', JSON.stringify({ version: config.version, updatedAt: nowIso }), nowIso],
        ['seo', JSON.stringify(config.seo), nowIso],
        ['header', JSON.stringify(config.header), nowIso],
        ['video', JSON.stringify(config.video), nowIso],
        ['sections', JSON.stringify(config.sections), nowIso],
        ['form', JSON.stringify(config.form), nowIso]
      ]

      const putUrl = `${base}/values/${encodeURIComponent(`${CONFIG_SHEET_NAME}!A1:C7`)}?valueInputOption=RAW`
      const putRes = await fetch(putUrl, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ values }),
        signal: AbortSignal.timeout(9_000)
      })
      if (!putRes.ok) {
        return { ok: false, mode: 'sheets-api', error: `Error escribiendo ConfigSitio (${putRes.status})` }
      }
      lastWarmupAt = Date.now()
      return { ok: true, mode: 'sheets-api' }
    } catch (err) {
      return {
        ok: false,
        mode: 'sheets-api',
        error: err instanceof Error ? err.message : 'Error guardando en Google Sheets.'
      }
    }
  }

  if (webhookUrl && webhookSecret) {
    try {
      const payloadJson = JSON.stringify({
        secret: webhookSecret,
        action: 'saveConfig',
        config
      })
      const body = await postWebhookJson<{ ok?: boolean; spreadsheetUrl?: unknown; error?: string }>(
        webhookUrl,
        webhookSecret,
        payloadJson
      )
      if (body.ok !== true) {
        const errMsg = body.error || 'error desconocido'
        const outdatedScript = /edad inválida/i.test(errMsg)
        return { ok: false, mode: 'webhook', error: errMsg, outdatedScript }
      }
      lastWarmupAt = Date.now()
      return {
        ok: true,
        mode: 'webhook',
        spreadsheetUrl: sanitizeSpreadsheetUrl(body.spreadsheetUrl) ?? getEnvSpreadsheetUrl()
      }
    } catch (err) {
      return {
        ok: false,
        mode: 'webhook',
        error: err instanceof Error ? err.message : 'Error de red guardando en el webhook.'
      }
    }
  }

  return { ok: false, mode: 'demo', error: 'Sin credenciales de Google Sheets configuradas.' }
}

export async function saveAdminAuthToSheets(auth: StoredAdminAuth): Promise<SheetConfigWriteResult> {
  const sheetId = readSecret('GOOGLE_SHEETS_ID')
  const clientEmail = readSecret('GOOGLE_SERVICE_ACCOUNT_EMAIL')
  const privateKey = readSecret('GOOGLE_PRIVATE_KEY')
  const webhookUrl = readSecret('GOOGLE_SHEETS_WEBHOOK_URL')
  const webhookSecret = readSecret('GOOGLE_SHEETS_WEBHOOK_SECRET')

  if (sheetId && clientEmail && privateKey) {
    try {
      const token = await getGoogleAccessToken(clientEmail, privateKey)
      const base = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId)
      const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }

      const metaRes = await fetch(`${base}?fields=sheets(properties(title))`, {
        headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(8_000)
      })
      if (!metaRes.ok) {
        return { ok: false, mode: 'sheets-api', error: `Error leyendo hoja (${metaRes.status})` }
      }
      const meta = (await metaRes.json()) as { sheets?: Array<{ properties?: { title?: string } }> }
      const hasConfigTab = (meta.sheets ?? []).some((s) => s.properties?.title === CONFIG_SHEET_NAME)
      if (!hasConfigTab) {
        const createRes = await fetch(`${base}:batchUpdate`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            requests: [{ addSheet: { properties: { title: CONFIG_SHEET_NAME } } }]
          }),
          signal: AbortSignal.timeout(8_000)
        })
        if (!createRes.ok) {
          return { ok: false, mode: 'sheets-api', error: 'No se pudo crear la pestaña ConfigSitio.' }
        }
        await fetch(`${base}/values/${encodeURIComponent(`${CONFIG_SHEET_NAME}!A1:C1`)}?valueInputOption=RAW`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({ values: [['Sección', 'Datos JSON', 'Actualizado']] }),
          signal: AbortSignal.timeout(8_000)
        })
      }

      const colRes = await fetch(`${base}/values/${encodeURIComponent(`${CONFIG_SHEET_NAME}!A2:A20`)}`, {
        headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(8_000)
      })
      let targetRow = 8
      if (colRes.ok) {
        const colData = (await colRes.json()) as { values?: string[][] }
        const colValues = colData.values ?? []
        const existingIdx = colValues.findIndex(([key]) => (key ?? '').trim() === 'auth')
        targetRow = existingIdx >= 0 ? existingIdx + 2 : Math.max(8, colValues.length + 2)
      }

      const rowValues = [['auth', JSON.stringify(auth), auth.updatedAt]]
      const putUrl = `${base}/values/${encodeURIComponent(`${CONFIG_SHEET_NAME}!A${targetRow}:C${targetRow}`)}?valueInputOption=RAW`
      const putRes = await fetch(putUrl, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ values: rowValues }),
        signal: AbortSignal.timeout(9_000)
      })
      if (!putRes.ok) {
        return { ok: false, mode: 'sheets-api', error: `Error escribiendo auth en ConfigSitio (${putRes.status})` }
      }
      lastWarmupAt = Date.now()
      return { ok: true, mode: 'sheets-api' }
    } catch (err) {
      return {
        ok: false,
        mode: 'sheets-api',
        error: err instanceof Error ? err.message : 'Error guardando contraseña encriptada en Google Sheets.'
      }
    }
  }

  if (webhookUrl && webhookSecret) {
    try {
      const payloadJson = JSON.stringify({
        secret: webhookSecret,
        action: 'saveAuth',
        auth
      })
      const body = await postWebhookJson<{ ok?: boolean; authSaved?: boolean; error?: string }>(
        webhookUrl,
        webhookSecret,
        payloadJson
      )
      if (body.ok !== true || body.authSaved !== true) {
        const errMsg = body.error || 'Tu Apps Script aún no soporta guardar credenciales encriptadas (saveAuth).'
        const outdatedScript = body.ok === true || /edad inválida|invalid/i.test(errMsg)
        return { ok: false, mode: 'webhook', error: errMsg, outdatedScript }
      }
      lastWarmupAt = Date.now()
      return { ok: true, mode: 'webhook' }
    } catch (err) {
      return {
        ok: false,
        mode: 'webhook',
        error: err instanceof Error ? err.message : 'Error de red guardando credenciales en el webhook.'
      }
    }
  }

  return { ok: false, mode: 'demo', error: 'Sin credenciales de Google Sheets configuradas.' }
}

export async function appendDynamicSubmissionToSheet(
  submission: DynamicSubmission,
  fields: FormFieldConfig[],
  submissionId: string
): Promise<SheetWriteResult> {
  const now = Date.now()
  pruneProcessed(now)

  if (processedSubmissions.has(submissionId)) {
    return { mode: getConfiguredMode(), submissionId, duplicate: true }
  }

  const pending = pendingSubmissions.get(submissionId)
  if (pending) return { ...(await pending), duplicate: true }

  const write = writeDynamicSubmission(submission, fields, submissionId, now)
  pendingSubmissions.set(submissionId, write)
  try {
    return await write
  } finally {
    pendingSubmissions.delete(submissionId)
  }
}

export async function appendPostulacionToSheet(
  datos: Postulacion,
  submissionId: string
): Promise<SheetWriteResult> {
  const legacyFields: FormFieldConfig[] = [
    { id: 'nombreCompleto', label: 'Nombre completo', type: 'text', icon: 'user', required: true, enabled: true, placeholder: '', hint: '', autocomplete: 'name' },
    { id: 'edad', label: 'Edad', type: 'number', icon: 'cake', required: true, enabled: true, placeholder: '', hint: '', autocomplete: 'off' },
    { id: 'celular', label: 'Celular', type: 'tel', icon: 'phone', required: true, enabled: true, placeholder: '', hint: '', autocomplete: 'tel' },
    { id: 'distrito', label: 'Distrito', type: 'text', icon: 'pin', required: true, enabled: true, placeholder: '', hint: '', autocomplete: 'off' },
    { id: 'institucionEducativa', label: 'Institución educativa', type: 'text', icon: 'school', required: false, enabled: true, placeholder: '', hint: '', autocomplete: 'organization' }
  ]
  return appendDynamicSubmissionToSheet(
    {
      values: {
        nombreCompleto: datos.nombreCompleto,
        edad: datos.edad,
        celular: datos.celular,
        distrito: datos.distrito,
        institucionEducativa: datos.institucionEducativa || ''
      },
      aceptaPrivacidad: datos.aceptaPrivacidad
    },
    legacyFields,
    submissionId
  )
}

async function writeDynamicSubmission(
  submission: DynamicSubmission,
  fields: FormFieldConfig[],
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

  const activeFields = fields.filter((f) => f.enabled)

  // 1. Google Sheets API v4 (Cuenta de Servicio)
  if (sheetId && clientEmail && privateKey) {
    const token = await getGoogleAccessToken(clientEmail, privateKey)
    const tab = range.split('!')[0]
    const { tabId, headers: sheetHeaders } = await ensureVerifiedSheetTab(sheetId, tab, token, now)

    if (processedSubmissions.has(submissionId)) {
      return { mode: 'sheets-api', submissionId, duplicate: true }
    }

    const endpoint = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId)
    const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }

    const headerIndex = new Map<string, number>()
    sheetHeaders.forEach((h, i) => {
      if (h) headerIndex.set(h.toLowerCase(), i)
    })

    const addedHeaders: Array<{ colIndex: number; label: string }> = []
    for (const f of activeFields) {
      const legacyName = LEGACY_FIELD_TO_HEADER[f.id]
      const targetName =
        legacyName && headerIndex.has(legacyName.toLowerCase()) ? legacyName : f.label
      if (!headerIndex.has(targetName.toLowerCase())) {
        const colIndex = sheetHeaders.length
        sheetHeaders.push(targetName)
        headerIndex.set(targetName.toLowerCase(), colIndex)
        addedHeaders.push({ colIndex, label: targetName })
      }
    }

    const local = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Lima',
      dateStyle: 'short',
      timeStyle: 'medium',
      hourCycle: 'h23'
    }).format(now)
    const ms = Date.parse(local.replace(' ', 'T') + 'Z') + (now % 1000)
    const textCell = (stringValue: string) => ({ userEnteredValue: { stringValue } })

    const rowValues: Array<Record<string, unknown>> = sheetHeaders.map(() => textCell(''))
    const setCell = (name: string, cell: Record<string, unknown>) => {
      const idx = headerIndex.get(name.toLowerCase())
      if (idx !== undefined) rowValues[idx] = cell
    }

    setCell('ID Envío', textCell(submissionId))
    setCell('Código de formulario', textCell(submissionId))
    setCell('Fecha', {
      userEnteredValue: { numberValue: Math.floor(ms / 86_400_000) + 25569 },
      userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'dd/MM/yyyy' } }
    })
    setCell('Hora', {
      userEnteredValue: { numberValue: (ms % 86_400_000) / 86_400_000 },
      userEnteredFormat: { numberFormat: { type: 'TIME', pattern: 'HH:mm:ss' } }
    })
    setCell('Privacidad', textCell(submission.aceptaPrivacidad ? 'Sí' : 'No'))

    for (const f of activeFields) {
      const legacyName = LEGACY_FIELD_TO_HEADER[f.id]
      const targetName =
        legacyName && headerIndex.has(legacyName.toLowerCase()) ? legacyName : f.label
      const rawVal = submission.values[f.id]

      if (f.type === 'number' && typeof rawVal === 'string' && rawVal !== '') {
        const parsed = Number(rawVal)
        if (Number.isFinite(parsed)) {
          setCell(targetName, { userEnteredValue: { numberValue: parsed } })
          continue
        }
      }
      if (f.type === 'checkbox') {
        setCell(targetName, textCell(rawVal === true ? 'Sí' : 'No'))
        continue
      }
      setCell(targetName, textCell(typeof rawVal === 'string' ? rawVal : ''))
    }

    const requests: Array<Record<string, unknown>> = []
    for (const added of addedHeaders) {
      requests.push({
        updateCells: {
          start: { sheetId: tabId, rowIndex: 0, columnIndex: added.colIndex },
          rows: [{ values: [textCell(added.label)] }],
          fields: 'userEnteredValue'
        }
      })
    }
    requests.push(
      {
        insertDimension: {
          range: { sheetId: tabId, dimension: 'ROWS', startIndex: 1, endIndex: 2 },
          inheritFromBefore: false
        }
      },
      {
        updateCells: {
          start: { sheetId: tabId, rowIndex: 1, columnIndex: 0 },
          rows: [{ values: rowValues }],
          fields: 'userEnteredValue,userEnteredFormat.numberFormat'
        }
      }
    )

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

    if (addedHeaders.length > 0 && cachedTab) {
      cachedTab.headers = sheetHeaders
    }

    lastWarmupAt = Date.now()
    processedSubmissions.set(submissionId, now)
    return { mode: 'sheets-api', submissionId }
  }

  // 2. Google Apps Script Web App webhook
  if (webhookUrl && webhookSecret) {
    const edadRaw = submission.values.edad
    const edadNum =
      typeof edadRaw === 'string' && /^[0-9]+$/.test(edadRaw) ? Number(edadRaw) : undefined

    const payloadJson = JSON.stringify({
      action: 'submit',
      secret: webhookSecret,
      fechaIso,
      submissionId,
      // Campos legacy por retrocompatibilidad si el script aún es v3
      nombreCompleto: String(submission.values.nombreCompleto ?? ''),
      ...(edadNum !== undefined ? { edad: edadNum } : {}),
      celular: String(submission.values.celular ?? ''),
      distrito: String(submission.values.distrito ?? ''),
      institucionEducativa: String(submission.values.institucionEducativa ?? ''),
      aceptaPrivacidad: submission.aceptaPrivacidad,
      // Arreglo dinámico para columnas nuevas en Apps Script v4
      fields: activeFields.map((f) => ({
        id: f.id,
        label: f.label,
        type: f.type,
        value: submission.values[f.id] ?? ''
      }))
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

  // 3. Modo vista previa seguro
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
