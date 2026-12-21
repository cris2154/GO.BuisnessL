import { createHash } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import { isIP } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

process.env.ASTRO_NODE_AUTOSTART = 'disabled'

const { handler, options } = await import('./dist/server/entry.mjs')

const host = process.env.HOST || '0.0.0.0'
const port = process.env.PORT ? Number(process.env.PORT) : (options?.port ?? 4321)

const CACHEABLE_STATIC_RE = /\.(?:mp4|webm|vtt|svg|png|ico|webp|avif|jpg|jpeg|woff2)$/i
const METADATA_STATIC_RE = /^\/(?:robots\.txt|sitemap-[^/]+\.xml)$/i
const COMPRESSIBLE_CONTENT_TYPE_RE =
  /^(?:text\/[^;\s]+|application\/(?:javascript|json|xml|xhtml\+xml|manifest\+json)|image\/svg\+xml)(?:\s*;|$)/i
const MIN_COMPRESS_BYTES = 512

const FALLBACK_API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
const SVG_CSP = "default-src 'none'; sandbox"
const STATIC_CONTENT_TYPES = new Map([
  ['.js', 'application/javascript; charset=utf-8'],
  ['.mjs', 'application/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.xml', 'application/xml; charset=utf-8'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.vtt', 'text/vtt; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json']
])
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

function buildPrecompressedIndex() {
  const map = new Map()
  const clientDir = fileURLToPath(new URL('./dist/client', import.meta.url))
  const preDir = fileURLToPath(new URL('./dist/.precompressed', import.meta.url))
  if (!fs.existsSync(clientDir) || !fs.existsSync(preDir)) return map

  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      if (!entry.isFile()) continue
      const ext = path.extname(entry.name).toLowerCase()
      const contentType = STATIC_CONTENT_TYPES.get(ext)
      if (!contentType) continue

      const rel = path.relative(clientDir, full)
      const brPath = path.join(preDir, `${rel}.br`)
      const gzPath = path.join(preDir, `${rel}.gz`)
      const hasBr = fs.existsSync(brPath)
      const hasGz = fs.existsSync(gzPath)
      if (!hasBr && !hasGz) continue

      const rawBuf = fs.readFileSync(full)
      const etag = `"${createHash('sha256').update(rawBuf).digest('base64url').slice(0, 16)}"`
      const urlPath = '/' + rel.split(path.sep).join('/')
      map.set(urlPath, {
        rawPath: full,
        rawSize: rawBuf.byteLength,
        brPath: hasBr ? brPath : null,
        brSize: hasBr ? fs.statSync(brPath).size : 0,
        gzPath: hasGz ? gzPath : null,
        gzSize: hasGz ? fs.statSync(gzPath).size : 0,
        contentType,
        etag,
        isSvg: ext === '.svg'
      })
    }
  }

  try {
    walk(clientDir)
  } catch {
    // Si falla el escaneo, Astro servirá los estáticos normalmente.
  }
  return map
}

const precompressedAssets = buildPrecompressedIndex()

function normalizeIp(raw) {
  if (!raw || typeof raw !== 'string') return ''
  const trimmed = raw.trim().replace(/^\[|\]$/g, '')
  const mapped = trimmed.toLowerCase().startsWith('::ffff:') ? trimmed.slice(7) : trimmed
  return isIP(mapped) ? mapped : ''
}

function isPrivateOrLoopbackIp(ip) {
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

function isTrustedProxyPeer(remoteAddress) {
  const mode = (process.env.TRUST_PROXY || '').trim().toLowerCase()
  if (mode === 'false' || mode === '0') return false
  if (mode === 'true' || mode === '1') return true
  return isPrivateOrLoopbackIp(normalizeIp(remoteAddress))
}

function extractRightmostForwardedIp(headerValue) {
  if (!headerValue || typeof headerValue !== 'string') return ''
  const ips = headerValue
    .split(',')
    .map((part) => normalizeIp(part))
    .filter(Boolean)
  for (let i = ips.length - 1; i >= 0; i -= 1) {
    if (!isPrivateOrLoopbackIp(ips[i])) return ips[i]
  }
  return ips[ips.length - 1] ?? ''
}

function sanitizeForwardedHeaders(req) {
  const trustedProxy = isTrustedProxyPeer(req.socket?.remoteAddress)
  if (!trustedProxy) {
    delete req.headers['x-forwarded-for']
    delete req.headers['x-real-ip']
    delete req.headers['cf-connecting-ip']
    return false
  }

  // Normaliza la IP hacia Astro (clientAddress) tomando la fuente confiable más a la derecha.
  const cfIp = normalizeIp(req.headers['cf-connecting-ip'])
  const realIp = normalizeIp(req.headers['x-real-ip'])
  const forwardedIp = extractRightmostForwardedIp(req.headers['x-forwarded-for'])
  const resolvedIp = cfIp || realIp || forwardedIp
  if (resolvedIp) {
    req.headers['x-forwarded-for'] = resolvedIp
  } else {
    delete req.headers['x-forwarded-for']
  }

  return true
}

function negotiateEncoding(acceptEncodingHeader) {
  if (!acceptEncodingHeader || typeof acceptEncodingHeader !== 'string') return null
  const qValues = new Map()
  for (const rawPart of acceptEncodingHeader.split(',')) {
    const [rawName, ...params] = rawPart.trim().toLowerCase().split(';')
    if (!rawName) continue
    let q = 1
    for (const param of params) {
      const [key, val] = param.trim().split('=')
      if (key === 'q') {
        const parsed = Number(val)
        q = Number.isFinite(parsed) ? parsed : 0
      }
    }
    qValues.set(rawName, q)
  }

  const wildcard = qValues.get('*') ?? 0
  const score = (enc) => (qValues.has(enc) ? qValues.get(enc) : wildcard)
  const brQ = score('br')
  const gzipQ = score('gzip')

  if (brQ > 0 && brQ >= gzipQ) return 'br'
  if (gzipQ > 0) return 'gzip'
  if (brQ > 0) return 'br'
  return null
}

function appendVary(res, token) {
  const current = res.getHeader('Vary')
  const list = (Array.isArray(current) ? current.join(',') : String(current || ''))
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
  if (!list.some((v) => v.toLowerCase() === token.toLowerCase())) {
    list.push(token)
    res.setHeader('Vary', list.join(', '))
  }
}

function pathnameFrom(rawUrl = '/') {
  const qIndex = rawUrl.indexOf('?')
  return qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl
}

function cacheControlFor(rawUrl = '/') {
  const qIndex = rawUrl.indexOf('?')
  const pathname = qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl
  const query = qIndex >= 0 ? rawUrl.slice(qIndex + 1) : ''

  if (pathname.startsWith('/api/') || pathname === '/admin' || pathname.startsWith('/admin/')) {
    return 'no-store'
  }
  if (pathname.startsWith('/_astro/')) return 'public, max-age=31536000, immutable'
  if (CACHEABLE_STATIC_RE.test(pathname)) {
    if (/(?:^|&)v=[^&]+/.test(query)) return 'public, max-age=31536000, immutable'
    return 'public, max-age=604800, stale-while-revalidate=86400'
  }
  if (METADATA_STATIC_RE.test(pathname)) return 'public, max-age=3600'
  return 'public, max-age=0, must-revalidate'
}

function isRequestHttps(req, trustedProxy) {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
  return Boolean(req.socket?.encrypted) || (trustedProxy && forwardedProto === 'https')
}

function setSecurityHeaders(res, isHttps) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=()')
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
}

function matchesIfNoneMatch(headerValue, strongEtag) {
  if (!headerValue || typeof headerValue !== 'string') return false
  const trimmed = headerValue.trim()
  if (trimmed === '*') return true
  const weakEtag = `W/${strongEtag}`
  return trimmed
    .split(',')
    .map((part) => part.trim())
    .some((tag) => tag === strongEtag || tag === weakEtag)
}

function tryServePrecompressedAsset(req, res, trustedProxy) {
  if ((req.method !== 'GET' && req.method !== 'HEAD') || req.headers.range) return false

  let pathname = pathnameFrom(req.url)
  try {
    pathname = decodeURIComponent(pathname)
  } catch {
    return false
  }

  const asset = precompressedAssets.get(pathname)
  if (!asset) return false

  const isHttps = isRequestHttps(req, trustedProxy)
  setSecurityHeaders(res, isHttps)
  res.setHeader('Content-Type', asset.contentType)
  res.setHeader('Cache-Control', cacheControlFor(req.url))
  res.setHeader('Vary', 'Accept-Encoding')
  if (asset.isSvg) {
    res.setHeader('Content-Security-Policy', SVG_CSP)
  }

  const preferred = req.method === 'HEAD' ? null : negotiateEncoding(req.headers['accept-encoding'])
  let encoding = null
  let filePath = asset.rawPath
  let size = asset.rawSize

  if (preferred === 'br' && asset.brPath) {
    encoding = 'br'
    filePath = asset.brPath
    size = asset.brSize
  } else if (preferred === 'gzip' && asset.gzPath) {
    encoding = 'gzip'
    filePath = asset.gzPath
    size = asset.gzSize
  }

  const etag = encoding ? `W/${asset.etag}` : asset.etag
  res.setHeader('ETag', etag)

  if (matchesIfNoneMatch(req.headers['if-none-match'], asset.etag)) {
    res.writeHead(304)
    res.end()
    return true
  }

  if (encoding) {
    res.setHeader('Content-Encoding', encoding)
  }
  res.setHeader('Content-Length', String(size))
  res.writeHead(200)

  if (req.method === 'HEAD') {
    res.end()
    return true
  }

  const stream = fs.createReadStream(filePath)
  stream.on('error', () => {
    if (!res.headersSent) res.statusCode = 500
    res.destroy()
  })
  res.on('close', () => {
    if (!stream.destroyed) stream.destroy()
  })
  stream.pipe(res)
  return true
}

function applyResponsePolicies(req, res, trustedProxy) {
  const isHttps = isRequestHttps(req, trustedProxy)
  setSecurityHeaders(res, isHttps)

  const pathname = pathnameFrom(req.url)
  const desiredCacheControl = cacheControlFor(req.url)
  const chosenEncoding = req.method === 'HEAD' ? null : negotiateEncoding(req.headers['accept-encoding'])

  const originalWriteHead = res.writeHead.bind(res)
  const originalWrite = res.write.bind(res)
  const originalEnd = res.end.bind(res)

  let finalized = false
  let skipCompression = false
  let compressor = null

  function prepareHeadersAndCompression(statusCode, headerArg) {
    if (Array.isArray(headerArg)) {
      for (let i = 0; i + 1 < headerArg.length; i += 2) {
        res.setHeader(headerArg[i], headerArg[i + 1])
      }
    } else if (headerArg && typeof headerArg === 'object') {
      for (const [k, v] of Object.entries(headerArg)) {
        if (v !== undefined) res.setHeader(k, v)
      }
    }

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

    const contentType = String(res.getHeader('Content-Type') || '').toLowerCase()

    if (!res.getHeader('Content-Security-Policy')) {
      if (statusCode === 404) {
        res.setHeader('Content-Security-Policy', notFoundCsp)
      } else if (pathname.startsWith('/api/')) {
        res.setHeader('Content-Security-Policy', FALLBACK_API_CSP)
      } else if (pathname.toLowerCase().endsWith('.svg') || contentType.includes('image/svg+xml')) {
        res.setHeader('Content-Security-Policy', SVG_CSP)
      }
    }

    const isCompressibleType = COMPRESSIBLE_CONTENT_TYPE_RE.test(contentType)
    if (isCompressibleType) {
      appendVary(res, 'Accept-Encoding')
    }

    const rawLengthHeader = res.getHeader('Content-Length')
    const rawLength = rawLengthHeader !== undefined ? Number(rawLengthHeader) : Number.NaN
    const tooSmall = Number.isFinite(rawLength) && rawLength < MIN_COMPRESS_BYTES
    const canCompress =
      !skipCompression &&
      !pathname.startsWith('/api/') &&
      Boolean(chosenEncoding) &&
      isCompressibleType &&
      !tooSmall &&
      statusCode !== 204 &&
      statusCode !== 206 &&
      statusCode !== 304 &&
      !res.getHeader('Content-Encoding') &&
      !res.getHeader('Content-Range')

    if (canCompress) {
      res.setHeader('Content-Encoding', chosenEncoding)
      res.removeHeader('Content-Length')
      const etag = res.getHeader('ETag')
      if (typeof etag === 'string' && !etag.startsWith('W/')) {
        res.setHeader('ETag', `W/${etag}`)
      }

      let compressorWaitingDrain = false
      let socketWaitingDrain = false

      compressor =
        chosenEncoding === 'br'
          ? zlib.createBrotliCompress({
              params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 }
            })
          : zlib.createGzip({ level: 6 })

      compressor.on('data', (chunk) => {
        if (!originalWrite(chunk)) {
          socketWaitingDrain = true
          compressor.pause()
        }
      })
      compressor.on('drain', () => {
        if (compressorWaitingDrain) {
          compressorWaitingDrain = false
          res.emit('drain')
        }
      })
      res.on('drain', () => {
        if (socketWaitingDrain) {
          socketWaitingDrain = false
          compressor?.resume()
        }
      })
      compressor.on('end', () => {
        originalEnd()
      })
      compressor.on('error', () => {
        res.destroy()
      })
      res.once('close', () => {
        if (!res.writableEnded) compressor?.destroy()
      })

      compressor._markBackpressure = () => {
        compressorWaitingDrain = true
      }
    }
  }

  res.writeHead = function writeHeadWithPolicy(statusCode, statusMessageOrHeaders, maybeHeaders) {
    if (finalized) return res
    finalized = true

    const hasMessage = typeof statusMessageOrHeaders === 'string'
    const headerArg = hasMessage ? maybeHeaders : statusMessageOrHeaders
    prepareHeadersAndCompression(statusCode, headerArg)

    return hasMessage ? originalWriteHead(statusCode, statusMessageOrHeaders) : originalWriteHead(statusCode)
  }

  res.write = function writeWithCompression(chunk, encoding, callback) {
    if (!finalized) {
      res.writeHead(res.statusCode)
    }
    if (!compressor) {
      return originalWrite(chunk, encoding, callback)
    }
    const ok = compressor.write(chunk, encoding, callback)
    if (!ok) compressor._markBackpressure?.()
    return ok
  }

  res.end = function endWithCompression(chunk, encoding, callback) {
    if (typeof chunk === 'function') {
      callback = chunk
      chunk = undefined
      encoding = undefined
    } else if (typeof encoding === 'function') {
      callback = encoding
      encoding = undefined
    }

    if (!finalized) {
      const byteLen =
        chunk === undefined
          ? 0
          : Buffer.isBuffer(chunk)
            ? chunk.length
            : Buffer.byteLength(String(chunk), encoding)
      if (byteLen < MIN_COMPRESS_BYTES) {
        skipCompression = true
      }
      res.writeHead(res.statusCode)
    }

    if (!compressor) {
      return originalEnd(chunk, encoding, callback)
    }

    if (callback) {
      res.once('finish', callback)
    }
    if (chunk !== undefined) {
      compressor.end(chunk, encoding)
    } else {
      compressor.end()
    }
    return res
  }
}

const server = http.createServer((req, res) => {
  const trustedProxy = sanitizeForwardedHeaders(req)
  if (tryServePrecompressedAsset(req, res, trustedProxy)) return
  applyResponsePolicies(req, res, trustedProxy)
  handler(req, res)
})

// Protección contra conexiones lentas (Slowloris) y cabeceras excesivas.
server.headersTimeout = 15_000
server.requestTimeout = 30_000
server.keepAliveTimeout = 5_000
server.maxHeadersCount = 64

server.listen(port, host, () => {
  console.log(`Server listening on http://${host}:${port}`)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
  })
}
