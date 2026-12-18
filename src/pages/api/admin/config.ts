import type { APIRoute } from 'astro'
import { verifyAdminSession } from '../../../lib/admin-auth'
import {
  getSiteConfig,
  getStoreDiagnostics,
  resetSiteConfig,
  saveSiteConfig
} from '../../../lib/site-store'

export const prerender = false

function json(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  })
}

export const GET: APIRoute = async ({ request, url }) => {
  const session = verifyAdminSession(request, url)
  if (!session) {
    return json({ ok: false, message: 'Sesión expirada. Inicia sesión nuevamente.' }, 401)
  }

  const forceRefresh = url.searchParams.get('refresh') === '1'
  const config = await getSiteConfig({ forceRefresh })
  const diagnostics = await getStoreDiagnostics()
  return json({ ok: true, config, diagnostics })
}

export const PUT: APIRoute = async ({ request, url }) => {
  const session = verifyAdminSession(request, url)
  if (!session) {
    return json({ ok: false, message: 'Sesión expirada. Inicia sesión nuevamente.' }, 401)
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
    outdatedScript: outcome.outdatedScript ?? false,
    warning: outcome.warning,
    diagnostics
  })
}

export const POST: APIRoute = async ({ request, url }) => {
  const session = verifyAdminSession(request, url)
  if (!session) {
    return json({ ok: false, message: 'Sesión expirada. Inicia sesión nuevamente.' }, 401)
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
      outdatedScript: outcome.outdatedScript ?? false,
      warning: outcome.warning,
      diagnostics
    })
  }

  return json({ ok: false, message: 'Acción no reconocida.' }, 400)
}
