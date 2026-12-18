import { createHash } from 'node:crypto'
import { isIP } from 'node:net'
import { defineMiddleware } from 'astro:middleware'
import { getCachedHomeHtml, setCachedHomeHtml } from './lib/site-store'

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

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

function isTrustedProxy(clientAddress: string | undefined): boolean {
  const mode = (process.env.TRUST_PROXY || '').trim().toLowerCase()
  if (mode === 'false' || mode === '0') return false
  if (mode === 'true' || mode === '1') return true
  return isPrivateOrLoopbackIp(normalizeIp(clientAddress))
}

function parseOrigin(headerValue: string): string | null {
  try {
    const parsed = new URL(headerValue)
    return parsed.origin === 'null' ? null : parsed.origin
  } catch {
    return null
  }
}

function allowedRequestOrigins(
  request: Request,
  url: URL,
  isHttps: boolean,
  trustedProxy: boolean
): Set<string> {
  const origins = new Set<string>([url.origin])
  const hostCandidates = [
    request.headers.get('host')?.trim(),
    ...(trustedProxy ? [request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()] : [])
  ].filter((value): value is string => Boolean(value))

  for (const host of hostCandidates) {
    if (isHttps) {
      const httpsOrigin = parseOrigin(`https://${host}`)
      if (httpsOrigin) origins.add(httpsOrigin)
    } else {
      const httpOrigin = parseOrigin(`http://${host}`)
      if (httpOrigin) origins.add(httpOrigin)
      const httpsOrigin = parseOrigin(`https://${host}`)
      if (httpsOrigin) origins.add(httpsOrigin)
    }
  }

  return origins
}

function appendVary(headers: Headers, tokens: string[]) {
  const existing = new Set(
    (headers.get('Vary') || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  )
  const lowerExisting = new Set([...existing].map((item) => item.toLowerCase()))
  for (const token of tokens) {
    if (!lowerExisting.has(token.toLowerCase())) {
      existing.add(token)
      lowerExisting.add(token.toLowerCase())
    }
  }
  if (existing.size > 0) headers.set('Vary', [...existing].join(', '))
}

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

function isCrossOriginMutation(
  request: Request,
  url: URL,
  isHttps: boolean,
  trustedProxy: boolean
): boolean {
  // Fetch Metadata (cabecera controlada por el navegador, no falsificable desde JS/HTML):
  // si es same-origin o none, se aprueba directamente igual que Astro checkOrigin.
  const fetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase()
  if (fetchSite) {
    return fetchSite !== 'same-origin' && fetchSite !== 'none'
  }

  // Fallback cuando no llega Sec-Fetch-Site (navegadores antiguos o clientes no-browser):
  // valida Origin o Referer contra el origen real de la solicitud.
  const allowedOrigins = allowedRequestOrigins(request, url, isHttps, trustedProxy)

  const origin = request.headers.get('origin')?.trim()
  if (origin) {
    const parsedOrigin = parseOrigin(origin)
    return !parsedOrigin || !allowedOrigins.has(parsedOrigin)
  }

  const referer = request.headers.get('referer')?.trim()
  if (referer) {
    const parsedReferer = parseOrigin(referer)
    return !parsedReferer || !allowedOrigins.has(parsedReferer)
  }

  return false
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { request, url, isPrerendered } = context

  if (isPrerendered) {
    return next()
  }

  const trustedProxy = isTrustedProxy(context.clientAddress)
  const isHttps =
    url.protocol === 'https:' ||
    (trustedProxy && request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase() === 'https')

  const isAdminRoute = url.pathname === '/admin' || url.pathname.startsWith('/admin/')

  // Bloquea mutaciones cross-origin en /api/ incluso con Content-Type: application/json sin Sec-Fetch-Site.
  if (url.pathname.startsWith('/api/') && MUTATING_METHODS.has(request.method)) {
    if (isCrossOriginMutation(request, url, isHttps, trustedProxy)) {
      const headers = new Headers({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      })
      appendVary(headers, ['Origin', 'Sec-Fetch-Dest', 'Sec-Fetch-Mode', 'Sec-Fetch-Site'])
      applySecurityHeaders(headers, isHttps)
      return new Response(
        JSON.stringify({ ok: false, message: 'Solicitud bloqueada por política de origen.' }),
        { status: 403, headers }
      )
    }
  }

  // Caché HTML en RAM para GET / (en producción): ~0 CPU por visita, se invalida al guardar en /admin.
  const canUseHomeCache =
    !import.meta.env.DEV &&
    request.method === 'GET' &&
    url.pathname === '/' &&
    url.search === ''

  if (canUseHomeCache) {
    const cached = getCachedHomeHtml()
    if (cached) {
      const headers = new Headers({
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=0, must-revalidate',
        ETag: cached.etag
      })
      if (cached.csp) headers.set('Content-Security-Policy', cached.csp)
      applySecurityHeaders(headers, isHttps)

      const ifNoneMatch = request.headers.get('if-none-match')?.trim()
      if (ifNoneMatch && (ifNoneMatch === cached.etag || ifNoneMatch === `W/${cached.etag}`)) {
        return new Response(null, { status: 304, headers })
      }
      return new Response(new Uint8Array(cached.html), { status: 200, headers })
    }
  }

  const response = await next()

  const headers = new Headers(response.headers)
  if (url.pathname.startsWith('/api/')) {
    appendVary(headers, ['Origin', 'Sec-Fetch-Dest', 'Sec-Fetch-Mode', 'Sec-Fetch-Site'])
  }
  if (isAdminRoute) {
    headers.set('Cache-Control', 'no-store')
    headers.set('X-Robots-Tag', 'noindex, nofollow')
  }
  applySecurityHeaders(headers, isHttps)

  if (
    canUseHomeCache &&
    response.status === 200 &&
    (headers.get('Content-Type') || '').toLowerCase().includes('text/html')
  ) {
    const htmlBuffer = Buffer.from(await response.arrayBuffer())
    const etag = `"${createHash('sha256').update(htmlBuffer).digest('base64url').slice(0, 20)}"`
    const csp = headers.get('Content-Security-Policy')
    setCachedHomeHtml({ html: htmlBuffer, etag, csp, version: Date.now() })
    headers.set('ETag', etag)
    headers.set('Cache-Control', 'public, max-age=0, must-revalidate')
    return new Response(new Uint8Array(htmlBuffer), {
      status: 200,
      statusText: response.statusText,
      headers
    })
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  })
})
