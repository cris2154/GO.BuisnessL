import { defineMiddleware } from 'astro:middleware'

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function applySecurityHeaders(headers: Headers, isHttps: boolean) {
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('X-Frame-Options', 'DENY')
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  headers.set('Permissions-Policy', 'camera=(), geolocation=(), microphone=()')
  headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups')
  headers.set('Cross-Origin-Resource-Policy', 'same-origin')
  if (isHttps) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { request, url, isPrerendered } = context

  // Aislamiento de recursos mediante Fetch Metadata en mutaciones de /api/
  if (!isPrerendered && url.pathname.startsWith('/api/') && MUTATING_METHODS.has(request.method)) {
    const fetchSite = request.headers.get('sec-fetch-site')
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
      const headers = new Headers({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        Vary: 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site'
      })
      const isHttps =
        url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https'
      applySecurityHeaders(headers, isHttps)
      return new Response(
        JSON.stringify({ ok: false, message: 'Solicitud bloqueada por política de origen.' }),
        { status: 403, headers }
      )
    }
  }

  const response = await next()

  if (isPrerendered) {
    return response
  }

  const headers = new Headers(response.headers)
  if (url.pathname.startsWith('/api/')) {
    headers.append('Vary', 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site')
  }
  const isHttps =
    url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https'
  applySecurityHeaders(headers, isHttps)

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  })
})
