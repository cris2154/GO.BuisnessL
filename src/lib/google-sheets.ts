import { createSign } from 'node:crypto'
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

const processedSubmissions = new Map<string, number>()
const DEDUPE_TTL_MS = 15 * 60 * 1000
const MAX_DEDUPE_ENTRIES = 500
let cachedToken: TokenCache | null = null

function pruneProcessed(now: number) {
  for (const [id, ts] of processedSubmissions) {
    if (now - ts > DEDUPE_TTL_MS) processedSubmissions.delete(id)
  }
  if (processedSubmissions.size > MAX_DEDUPE_ENTRIES) {
    const oldest = processedSubmissions.keys().next().value
    if (oldest) processedSubmissions.delete(oldest)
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
    signal: AbortSignal.timeout(10_000)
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

export async function appendPostulacionToSheet(
  datos: Postulacion,
  submissionId: string
): Promise<SheetWriteResult> {
  const now = Date.now()
  pruneProcessed(now)

  if (processedSubmissions.has(submissionId)) {
    return { mode: getConfiguredMode(), submissionId, duplicate: true }
  }

  const fechaIso = new Date(now).toISOString()
  const sheetId = process.env.GOOGLE_SHEETS_ID?.trim()
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim()
  const privateKey = process.env.GOOGLE_PRIVATE_KEY?.trim()
  const range = process.env.GOOGLE_SHEETS_RANGE?.trim() || 'Postulaciones!A:G'
  const webhookUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL?.trim()
  const webhookSecret = process.env.GOOGLE_SHEETS_WEBHOOK_SECRET?.trim()

  // 1. Direct Google Sheets API v4 (Service Account, RAW text values)
  if (sheetId && clientEmail && privateKey) {
    const token = await getGoogleAccessToken(clientEmail, privateKey)
    const endpoint =
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}` +
      `/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`

    const row = [
      fechaIso,
      submissionId,
      datos.nombreCompleto,
      datos.celular,
      datos.distrito,
      datos.institucionEducativa || '',
      datos.aceptaPrivacidad ? 'Sí' : 'No'
    ]

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values: [row]
      }),
      signal: AbortSignal.timeout(12_000)
    })

    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      throw new Error(`Error al escribir en Google Sheets (${res.status}): ${detail.slice(0, 180)}`)
    }

    processedSubmissions.set(submissionId, now)
    return { mode: 'sheets-api', submissionId }
  }

  // 2. Google Apps Script Web App webhook fallback (zero-dependency, low RAM)
  if (webhookUrl) {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(webhookSecret ? { 'X-Webhook-Secret': webhookSecret } : {})
      },
      body: JSON.stringify({
        ...(webhookSecret ? { secret: webhookSecret } : {}),
        fechaIso,
        submissionId,
        nombreCompleto: datos.nombreCompleto,
        celular: datos.celular,
        distrito: datos.distrito,
        institucionEducativa: datos.institucionEducativa || '',
        aceptaPrivacidad: datos.aceptaPrivacidad
      }),
      signal: AbortSignal.timeout(12_000)
    })

    if (!res.ok) {
      throw new Error(`El webhook de Google Sheets respondió con estado ${res.status}.`)
    }

    const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null
    if (body && body.ok === false) {
      throw new Error(`El webhook rechazó la escritura: ${body.error || 'error desconocido'}.`)
    }

    processedSubmissions.set(submissionId, now)
    return { mode: 'webhook', submissionId }
  }

  // 3. Safe preview/demo mode when server credentials are not configured yet
  processedSubmissions.set(submissionId, now)
  return { mode: 'demo', submissionId }
}

export function getConfiguredMode(): SheetWriteResult['mode'] {
  if (
    process.env.GOOGLE_SHEETS_ID?.trim() &&
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() &&
    process.env.GOOGLE_PRIVATE_KEY?.trim()
  ) {
    return 'sheets-api'
  }
  if (process.env.GOOGLE_SHEETS_WEBHOOK_URL?.trim()) {
    return 'webhook'
  }
  return 'demo'
}
