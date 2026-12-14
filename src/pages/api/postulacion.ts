import type { APIRoute } from 'astro'
import { randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import { normalizar, validar, type Postulacion } from '../../postulacion'
import { appendPostulacionToSheet } from '../../lib/google-sheets'

export const prerender = false

const MAX_BODY_BYTES = 8 * 1024 // 8 KiB
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000 // 10 minutos por IP
const RATE_LIMIT_MAX_REQUESTS = 6
const GLOBAL_RATE_LIMIT_WINDOW_MS = 60 * 1000 // 1 minuto global
const GLOBAL_RATE_LIMIT_MAX_REQUESTS = 30
const MAX_TRACKED_IPS = 2000

const rateBuckets = new Map<string, number[]>()
let globalTimestamps: number[] = []

class PayloadTooLargeError extends Error {
  constructor() {
    super('El cuerpo de la solicitud excede el tamaño máximo permitido.')
  }
}

class UnsupportedMediaTypeError extends Error {
  constructor() {
    super('Tipo de contenido no admitido.')
  }
}

function normalizeIp(raw: string | null | undefined): string {
  if (!raw) return ''
  const trimmed = raw.trim().replace(/^\[|\]$/g, '')
  const mapped = trimmed.toLowerCase().startsWith('::ffff:') ? trimmed.slice(7) : trimmed
  return isIP(mapped) ? mapped : ''
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  if (!ip) return false
  if (ip === '::1') return true
  const lower = ip.toLowerCase()
  if (lower.startsWith('fc') || lower.startsWith('fd') || /^fe[89ab]/.test(lower)) return true
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false
  const [a, b] = parts
  return (
    a === 127 ||
    a === 10 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  )
}

function extractRightmostForwardedIp(headerValue: string | null): string {
  if (!headerValue) return ''
  const ips = headerValue
    .split(',')
    .map((part) => normalizeIp(part))
    .filter(Boolean)
  for (let i = ips.length - 1; i >= 0; i -= 1) {
    if (!isPrivateOrLoopbackIp(ips[i])) return ips[i]
  }
  return ips[ips.length - 1] ?? ''
}

function resolveClientIp(request: Request, clientAddress: string | undefined): string {
  const peerIp = normalizeIp(clientAddress)
  const trustMode = (process.env.TRUST_PROXY || '').trim().toLowerCase()
  const trustHeaders =
    trustMode === 'true' || trustMode === '1'
      ? true
      : trustMode === 'false' || trustMode === '0'
        ? false
        : !peerIp || isPrivateOrLoopbackIp(peerIp)

  if (trustHeaders) {
    const cfIp = normalizeIp(request.headers.get('cf-connecting-ip'))
    if (cfIp) return cfIp

    const realIp = normalizeIp(request.headers.get('x-real-ip'))
    if (realIp) return realIp

    const forwardedIp = extractRightmostForwardedIp(request.headers.get('x-forwarded-for'))
    if (forwardedIp) return forwardedIp
  }

  return peerIp || 'unknown'
}

function checkRateLimit(clientKey: string, now: number): { allowed: boolean; retryAfterSeconds: number } {
  globalTimestamps = globalTimestamps.filter((ts) => now - ts < GLOBAL_RATE_LIMIT_WINDOW_MS)
  if (globalTimestamps.length >= GLOBAL_RATE_LIMIT_MAX_REQUESTS) {
    const oldestGlobal = globalTimestamps[0] ?? now
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((GLOBAL_RATE_LIMIT_WINDOW_MS - (now - oldestGlobal)) / 1000)
    )
    return { allowed: false, retryAfterSeconds }
  }

  for (const [key, timestamps] of rateBuckets) {
    const fresh = timestamps.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS)
    if (fresh.length === 0) rateBuckets.delete(key)
    else if (fresh.length !== timestamps.length) rateBuckets.set(key, fresh)
  }

  while (rateBuckets.size >= MAX_TRACKED_IPS && !rateBuckets.has(clientKey)) {
    const oldest = rateBuckets.keys().next().value
    if (!oldest) break
    rateBuckets.delete(oldest)
  }

  const timestamps = rateBuckets.get(clientKey) ?? []
  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldestInWindow = timestamps[0] ?? now
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldestInWindow)) / 1000)
    )
    return { allowed: false, retryAfterSeconds }
  }

  globalTimestamps.push(now)
  timestamps.push(now)
  rateBuckets.set(clientKey, timestamps)
  return { allowed: true, retryAfterSeconds: 0 }
}

function submissionUuid(value: unknown): string {
  const id = String(value ?? '').trim()
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) ? id : randomUUID()
}

function wantsJson(request: Request): boolean {
  const accept = request.headers.get('accept') || ''
  const contentType = request.headers.get('content-type') || ''
  return accept.includes('application/json') || contentType.includes('application/json')
}

function jsonResponse(
  payload: Record<string, unknown>,
  status = 200,
  extraHeaders: Record<string, string> = {}
) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  })
}

async function readBoundedBytes(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  const declaredLength = Number(request.headers.get('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new PayloadTooLargeError()
  }

  if (!request.body) return new Uint8Array(new ArrayBuffer(0))
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => {})
        throw new PayloadTooLargeError()
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const out = new Uint8Array(new ArrayBuffer(total))
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

async function parseBody(request: Request): Promise<{
  datos: Postulacion
  submissionId: string
  honeypot: string
}> {
  const contentType = (request.headers.get('content-type') || '').toLowerCase()
  const rawBytes = await readBoundedBytes(request, MAX_BODY_BYTES)

  if (contentType.includes('application/json')) {
    const rawText = new TextDecoder().decode(rawBytes)
    const body = (rawText ? JSON.parse(rawText) : {}) as Record<string, unknown>
    return {
      datos: {
        nombreCompleto: String(body.nombreCompleto ?? ''),
        edad: typeof body.edad === 'string' || typeof body.edad === 'number' ? String(body.edad) : '',
        celular: String(body.celular ?? ''),
        distrito: String(body.distrito ?? ''),
        institucionEducativa: String(body.institucionEducativa ?? ''),
        aceptaPrivacidad: body.aceptaPrivacidad === true || body.aceptaPrivacidad === 'on' || body.aceptaPrivacidad === 'true'
      },
      submissionId: submissionUuid(body.submissionId),
      honeypot: String(body.website ?? '').trim()
    }
  }

  if (contentType.includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(new TextDecoder().decode(rawBytes))
    const rawPrivacy = params.get('aceptaPrivacidad')
    return {
      datos: {
        nombreCompleto: params.get('nombreCompleto') ?? '',
        edad: params.get('edad') ?? '',
        celular: params.get('celular') ?? '',
        distrito: params.get('distrito') ?? '',
        institucionEducativa: params.get('institucionEducativa') ?? '',
        aceptaPrivacidad: rawPrivacy === 'on' || rawPrivacy === 'true' || rawPrivacy === '1'
      },
      submissionId: submissionUuid(params.get('submissionId')),
      honeypot: (params.get('website') ?? '').trim()
    }
  }

  if (contentType.includes('multipart/form-data')) {
    const bufferedRequest = new Request(request.url, {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type')! },
      body: new Blob([rawBytes])
    })
    const formData = await bufferedRequest.formData()
    const rawPrivacy = formData.get('aceptaPrivacidad')
    return {
      datos: {
        nombreCompleto: String(formData.get('nombreCompleto') ?? ''),
        edad: String(formData.get('edad') ?? ''),
        celular: String(formData.get('celular') ?? ''),
        distrito: String(formData.get('distrito') ?? ''),
        institucionEducativa: String(formData.get('institucionEducativa') ?? ''),
        aceptaPrivacidad: rawPrivacy === 'on' || rawPrivacy === 'true' || rawPrivacy === '1'
      },
      submissionId: submissionUuid(formData.get('submissionId')),
      honeypot: String(formData.get('website') ?? '').trim()
    }
  }

  throw new UnsupportedMediaTypeError()
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const asJson = wantsJson(request)

  const ip = resolveClientIp(request, clientAddress)
  const rate = checkRateLimit(ip, Date.now())
  if (!rate.allowed) {
    const message = 'Has realizado demasiados intentos. Espera unos minutos antes de volver a enviar.'
    if (asJson) {
      return jsonResponse({ ok: false, message }, 429, { 'Retry-After': String(rate.retryAfterSeconds) })
    }
    return new Response(null, {
      status: 303,
      headers: {
        Location: '/?postulacion=rate-limit#postular',
        'Retry-After': String(rate.retryAfterSeconds),
        'Cache-Control': 'no-store'
      }
    })
  }

  try {
    const { datos, submissionId, honeypot } = await parseBody(request)

    // Silent drop for automated bots filling the hidden honeypot field
    if (honeypot) {
      if (asJson) {
        return jsonResponse({ ok: true, mode: 'demo', message: 'Postulación recibida.' }, 200)
      }
      return new Response(null, {
        status: 303,
        headers: { Location: '/?postulacion=ok#postular', 'Cache-Control': 'no-store' }
      })
    }

    const limpio = normalizar(datos)
    const errores = validar(limpio)

    if (Object.keys(errores).length > 0) {
      if (asJson) {
        return jsonResponse({ ok: false, errores, message: 'Revisa los campos marcados.' }, 400)
      }
      return new Response(null, {
        status: 303,
        headers: { Location: '/?postulacion=error#postular', 'Cache-Control': 'no-store' }
      })
    }

    const result = await appendPostulacionToSheet(limpio, submissionId)

    const message =
      result.mode === 'demo'
        ? 'Postulación validada en servidor (modo vista previa). Configura las variables de Google Sheets en .env para guardar en tu tabla.'
        : '¡Gracias! Recibimos tu postulación correctamente. Pronto nos pondremos en contacto contigo.'

    if (asJson) {
      return jsonResponse(
        {
          ok: true,
          mode: result.mode,
          submissionId: result.submissionId,
          duplicate: Boolean(result.duplicate),
          message
        },
        200
      )
    }

    return new Response(null, {
      status: 303,
      headers: {
        Location: `/?postulacion=${result.mode === 'demo' ? 'demo' : 'ok'}#postular`,
        'Cache-Control': 'no-store'
      }
    })
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return asJson
        ? jsonResponse({ ok: false, message: err.message }, 413)
        : new Response(err.message, {
            status: 413,
            headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
          })
    }
    if (err instanceof UnsupportedMediaTypeError) {
      return asJson
        ? jsonResponse({ ok: false, message: err.message }, 415)
        : new Response(err.message, {
            status: 415,
            headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
          })
    }
    if (err instanceof SyntaxError) {
      return asJson
        ? jsonResponse({ ok: false, message: 'Formato JSON inválido.' }, 400)
        : new Response(null, {
            status: 303,
            headers: { Location: '/?postulacion=error#postular', 'Cache-Control': 'no-store' }
          })
    }

    console.error('[api/postulacion]', err)
    const message = 'No pudimos registrar tu postulación en este momento. Intenta nuevamente en unos segundos.'
    if (asJson) {
      return jsonResponse({ ok: false, message }, 502)
    }
    return new Response(null, {
      status: 303,
      headers: { Location: '/?postulacion=server-error#postular', 'Cache-Control': 'no-store' }
    })
  }
}
