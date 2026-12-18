import type { APIRoute } from 'astro'
import { createClearCookieHeaders, isHttpsRequest } from '../../../lib/admin-auth'

export const prerender = false

export const POST: APIRoute = ({ request, url }) => {
  const isHttps = isHttpsRequest(request, url)
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Clear-Site-Data': '"cookies", "storage", "cache"'
  })
  for (const cookie of createClearCookieHeaders(isHttps)) {
    headers.append('Set-Cookie', cookie)
  }

  const accept = request.headers.get('accept') || ''
  if (accept.includes('application/json')) {
    headers.set('Content-Type', 'application/json; charset=utf-8')
    return new Response(JSON.stringify({ ok: true, redirect: '/admin/login' }), { status: 200, headers })
  }

  headers.set('Location', '/admin/login')
  return new Response(null, { status: 303, headers })
}
