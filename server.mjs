import fs from 'node:fs'
import http from 'node:http'
import { fileURLToPath } from 'node:url'

process.env.ASTRO_NODE_AUTOSTART = 'disabled'

const { handler, options } = await import('./dist/server/entry.mjs')

const host = process.env.HOST || '0.0.0.0'
const port = process.env.PORT ? Number(process.env.PORT) : (options?.port ?? 4321)

const CACHEABLE_STATIC_RE = /\.(?:mp4|webm|vtt|svg|png|ico|webp|avif|jpg|jpeg|woff2)$/i
const METADATA_STATIC_RE = /^\/(?:robots\.txt|sitemap-[^/]+\.xml)$/i

const FALLBACK_API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
let notFoundCsp = FALLBACK_API_CSP

try {
  const headersPath = fileURLToPath(new URL('./dist/_headers.json', import.meta.url))
  const entries = JSON.parse(fs.readFileSync(headersPath, 'utf8'))
  const entry404 = entries.find((item) => item.pathname === '/404')
  const cspHeader = entry404?.headers?.find((h) => h.key.toLowerCase() === 'content-security-policy')
  if (cspHeader?.value) notFoundCsp = cspHeader.value
} catch {
  // Fallback seguro si no existe dist/_headers.json
}

function cacheControlFor(rawUrl = '/') {
  const qIndex = rawUrl.indexOf('?')
  const pathname = qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl
  const query = qIndex >= 0 ? rawUrl.slice(qIndex + 1) : ''

  if (pathname.startsWith('/api/')) return 'no-store'
  if (pathname.startsWith('/_astro/')) return 'public, max-age=31536000, immutable'
  if (CACHEABLE_STATIC_RE.test(pathname)) {
    if (/(?:^|&)v=[^&]+/.test(query)) return 'public, max-age=31536000, immutable'
    return 'public, max-age=604800, stale-while-revalidate=86400'
  }
  if (METADATA_STATIC_RE.test(pathname)) return 'public, max-age=3600'
  return 'public, max-age=0, must-revalidate'
}

function applyResponseHeaders(req, res) {
  const isHttps =
    req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket?.encrypted)

  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=()')
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }

  const desiredCacheControl = cacheControlFor(req.url)
  const originalWriteHead = res.writeHead.bind(res)
  res.writeHead = function writeHeadWithPolicy(statusCode, ...rest) {
    const existingCache = res.getHeader('Cache-Control')
    const hasExplicitCache =
      typeof existingCache === 'string' &&
      existingCache.length > 0 &&
      existingCache !== 'public, max-age=0'

    if (statusCode >= 200 && statusCode < 400 && !hasExplicitCache) {
      res.setHeader('Cache-Control', desiredCacheControl)
    } else if (statusCode >= 400 && !existingCache) {
      res.setHeader('Cache-Control', 'no-store')
    }

    if (!res.getHeader('Content-Security-Policy')) {
      if (statusCode === 404) {
        res.setHeader('Content-Security-Policy', notFoundCsp)
      } else if ((req.url || '').startsWith('/api/')) {
        res.setHeader('Content-Security-Policy', FALLBACK_API_CSP)
      }
    }

    return originalWriteHead(statusCode, ...rest)
  }
}

const server = http.createServer((req, res) => {
  applyResponseHeaders(req, res)
  handler(req, res)
})

server.listen(port, host, () => {
  console.log(`Server listening on http://${host}:${port}`)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
  })
}
