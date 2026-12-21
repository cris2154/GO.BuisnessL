import type { APIRoute } from 'astro'
import {
  changeAdminPassword,
  checkPasswordChangeRateLimit,
  clearFailedPasswordChanges,
  createSessionCookieHeader,
  isHttpsRequest,
  recordFailedPasswordChange,
  verifyAdminSession
} from '../../../lib/admin-auth'

export const prerender = false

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

export const POST: APIRoute = async ({ request, url, clientAddress }) => {
  const session = await verifyAdminSession(request, url)
  if (!session) {
    return json({ ok: false, message: 'Sesión expirada. Inicia sesión nuevamente.' }, 401)
  }

  const limitKey = `${session.user}:${clientAddress || 'unknown'}`
  const rate = checkPasswordChangeRateLimit(limitKey)
  if (!rate.allowed) {
    return json(
      {
        ok: false,
        message: 'Demasiados intentos fallidos al cambiar contraseña. Espera unos minutos.'
      },
      429,
      { 'Retry-After': String(rate.retryAfterSeconds) }
    )
  }

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return json({ ok: false, message: 'JSON inválido.' }, 400)
  }

  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : ''
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : ''

  if (!currentPassword || !newPassword) {
    return json({ ok: false, message: 'Completa la contraseña actual y la nueva contraseña.' }, 400)
  }

  const result = await changeAdminPassword(currentPassword, newPassword)
  if (!result.ok) {
    recordFailedPasswordChange(limitKey)
    return json({ ok: false, message: result.message }, result.status)
  }

  clearFailedPasswordChanges(limitKey)

  // Renueva la cookie de esta sesión con la nueva versión de clave (revoca otras sesiones antiguas).
  const isHttps = isHttpsRequest(request, url)
  const freshCookie = await createSessionCookieHeader(session.user, isHttps)

  return json(
    {
      ok: true,
      message: result.message,
      syncedToSheets: Boolean(result.syncedToSheets),
      outdatedScript: Boolean(result.outdatedScript),
      warning: result.warning,
      authStatus: result.authStatus
    },
    200,
    freshCookie ? { 'Set-Cookie': freshCookie } : {}
  )
}
