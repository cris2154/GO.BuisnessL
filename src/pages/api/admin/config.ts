import type { APIRoute } from 'astro'
import { verifyAdminSession } from '../../../lib/admin-auth'
import {
  getSiteConfig,
  getStoreDiagnostics,
  resetSiteConfig,
  saveSiteConfig
} from '../../../lib/site-store'

export const prerender = false

const SAVE_WINDOW_MS = 5 * 60 * 1000 // 5 minutos
const SAVE_MAX_REQUESTS = 20
const MAX_TRACKED_KEYS = 100
const saveBuckets = new Map<string, number[]>()

function checkSaveRateLimit(key: string, now: number): { allowed: boolean; retryAfterSeconds: number } {
  for (const [bucketKey, timestamps] of saveBuckets) {
    const fresh = timestamps.filter((ts) => now - ts < SAVE_WINDOW_MS)
    if (fresh.length === 0) saveBuckets.delete(bucketKey)
    else if (fresh.length !== timestamps.length) saveBuckets.set(bucketKey, fresh)
  }

  while (saveBuckets.size >= MAX_TRACKED_KEYS && !saveBuckets.has(key)) {
    const oldest = saveBuckets.keys().next().value
    if (!oldest) break
    saveBuckets.delete(oldest)
  }

  const timestamps = saveBuckets.get(key) ?? []
  if (timestamps.length >= SAVE_MAX_REQUESTS) {
    const oldest = timestamps[0] ?? now
    const retryAfterSeconds = Math.max(1, Math.ceil((SAVE_WINDOW_MS - (now - oldest)) / 1000))
    return { allowed: false, retryAfterSeconds }
  }

  timestamps.push(now)
  saveBuckets.set(key, timestamps)
  return { allowed: true, retryAfterSeconds: 0 }
}

function json(payload: Record<string, unknown>, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  })
}

export const GET: APIRoute = async ({ request, url }) => {
  const session = await verifyAdminSession(request, url)
  if (!session) {
    return json({ ok: false, message: 'Sesión expirada. Inicia sesión nuevamente.' }, 401)
  }

  const forceRefresh = url.searchParams.get('refresh') === '1'
  const config = await getSiteConfig({ forceRefresh })
  const diagnostics = await getStoreDiagnostics()
  return json({ ok: true, config, diagnostics })
}

export const PUT: APIRoute = async ({ request, url, clientAddress }) => {
  const session = await verifyAdminSession(request, url)
  if (!session) {
    return json({ ok: false, message: 'Sesión expirada. Inicia sesión nuevamente.' }, 401)
  }

  const rate = checkSaveRateLimit(`${session.user}:${clientAddress || 'unknown'}`, Date.now())
  if (!rate.allowed) {
    return json(
      { ok: false, message: 'Demasiados guardados seguidos. Espera unos segundos antes de volver a guardar.' },
      429,
      { 'Retry-After': String(rate.retryAfterSeconds) }
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return json({ ok: false, message: 'JSON inválido.' }, 400)
  }

  const outcome = await saveSiteConfig(body)
  const diagnostics = await getStoreDiagnostics()
  return json({
    ok: true,
    config: outcome.config,
    storage: outcome.storage,
    syncedToSheets: outcome.syncedToSheets,
    unchanged: Boolean(outcome.unchanged),
    outdatedScript: outcome.outdatedScript ?? false,
    warning: outcome.warning,
    diagnostics
  })
}

export const POST: APIRoute = async ({ request, url, clientAddress }) => {
  const session = await verifyAdminSession(request, url)
  if (!session) {
    return json({ ok: false, message: 'Sesión expirada. Inicia sesión nuevamente.' }, 401)
  }

  const rate = checkSaveRateLimit(`${session.user}:${clientAddress || 'unknown'}`, Date.now())
  if (!rate.allowed) {
    return json(
      { ok: false, message: 'Demasiados guardados seguidos. Espera unos segundos antes de volver a intentar.' },
      429,
      { 'Retry-After': String(rate.retryAfterSeconds) }
    )
  }

  let body: Record<string, unknown> = {}
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return json({ ok: false, message: 'JSON inválido.' }, 400)
  }

  if (body.action === 'reset') {
    const outcome = await resetSiteConfig()
    const diagnostics = await getStoreDiagnostics()
    return json({
      ok: true,
      config: outcome.config,
      storage: outcome.storage,
      syncedToSheets: outcome.syncedToSheets,
      unchanged: Boolean(outcome.unchanged),
      outdatedScript: outcome.outdatedScript ?? false,
      warning: outcome.warning,
      diagnostics
    })
  }

  return json({ ok: false, message: 'Acción no reconocida.' }, 400)
}
