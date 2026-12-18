import type { APIRoute } from 'astro'
import {
  checkLoginRateLimit,
  clearFailedLogins,
  createSessionCookieHeader,
  getAdminAuthStatus,
  isHttpsRequest,
  recordFailedLogin,
  verifyAdminCredentials
} from '../../../lib/admin-auth'

export const prerender = false

function wantsJson(request: Request): boolean {
  const accept = request.headers.get('accept') || ''
  const contentType = request.headers.get('content-type') || ''
  return accept.includes('application/json') || contentType.includes('application/json')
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

export const POST: APIRoute = async ({ request, url, clientAddress }) => {
  const asJson = wantsJson(request)
  const ip = clientAddress || 'unknown'

  const status = await getAdminAuthStatus()
  if (!status.configured) {
    const msg = 'Panel admin deshabilitado: configura ADMIN_PASSWORD_HASH y ADMIN_SESSION_SECRET en el servidor.'
    return asJson
      ? json({ ok: false, message: msg }, 503)
      : new Response(null, { status: 303, headers: { Location: '/admin/login?error=unconfigured', 'Cache-Control': 'no-store' } })
  }

  const rate = checkLoginRateLimit(ip)
  if (!rate.allowed) {
    const msg = 'Demasiados intentos fallidos. Espera unos minutos e intenta nuevamente.'
    return asJson
      ? json({ ok: false, message: msg }, 429, { 'Retry-After': String(rate.retryAfterSeconds) })
      : new Response(null, { status: 303, headers: { Location: '/admin/login?error=rate', 'Cache-Control': 'no-store' } })
  }

  let username = ''
  let password = ''
  const contentType = (request.headers.get('content-type') || '').toLowerCase()

  try {
    if (contentType.includes('application/json')) {
      const body = (await request.json()) as Record<string, unknown>
      username = String(body.username ?? '')
      password = String(body.password ?? '')
    } else if (contentType.includes('application/x-www-form-urlencoded') || contentType.includes('multipart/form-data')) {
      const formData = await request.formData()
      username = String(formData.get('username') ?? '')
      password = String(formData.get('password') ?? '')
    } else {
      return json({ ok: false, message: 'Tipo de contenido no admitido.' }, 415)
    }
  } catch {
    return json({ ok: false, message: 'Solicitud inválida.' }, 400)
  }

  if (!(await verifyAdminCredentials(username, password))) {
    recordFailedLogin(ip)
    const msg = 'Usuario o contraseña incorrectos.'
    return asJson
      ? json({ ok: false, message: msg }, 401)
      : new Response(null, { status: 303, headers: { Location: '/admin/login?error=invalid', 'Cache-Control': 'no-store' } })
  }

  clearFailedLogins(ip)
  const isHttps = isHttpsRequest(request, url)
  const setCookie = await createSessionCookieHeader(username.trim(), isHttps)
  if (!setCookie) {
    return json({ ok: false, message: 'Falta ADMIN_SESSION_SECRET en el servidor.' }, 503)
  }

  if (asJson) {
    return json({ ok: true, redirect: '/admin' }, 200, { 'Set-Cookie': setCookie })
  }

  return new Response(null, {
    status: 303,
    headers: {
      Location: '/admin',
      'Set-Cookie': setCookie,
      'Cache-Control': 'no-store'
    }
  })
}
