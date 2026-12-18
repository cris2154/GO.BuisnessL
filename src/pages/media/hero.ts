import type { APIRoute } from 'astro'
import { decodeHeroUpload } from '../../lib/hero-media'
import { getSiteConfig } from '../../lib/site-store'

export const prerender = false

function matchesEtag(headerValue: string | null, strongEtag: string): boolean {
  if (!headerValue) return false
  const trimmed = headerValue.trim()
  if (trimmed === '*') return true
  const weak = `W/${strongEtag}`
  return trimmed
    .split(',')
    .map((part) => part.trim())
    .some((tag) => tag === strongEtag || tag === weak)
}

async function handleHeroMedia(request: Request, url: URL, headOnly: boolean): Promise<Response> {
  const config = await getSiteConfig()
  const heroImg = config.sections.hero.image
  if (heroImg.mode !== 'upload' || !heroImg.uploadDataUrl) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  }

  const decoded = decodeHeroUpload(heroImg.uploadDataUrl)
  if (!decoded) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  }

  const versionMatches = url.searchParams.get('v') === decoded.version
  const headers = new Headers({
    'Content-Type': decoded.contentType,
    'Cache-Control': versionMatches ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
    ETag: decoded.etag,
    'Content-Security-Policy': "default-src 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin'
  })

  if (matchesEtag(request.headers.get('if-none-match'), decoded.etag)) {
    return new Response(null, { status: 304, headers })
  }

  headers.set('Content-Length', String(decoded.buffer.byteLength))
  return new Response(headOnly ? null : new Uint8Array(decoded.buffer), { status: 200, headers })
}

export const GET: APIRoute = ({ request, url }) => handleHeroMedia(request, url, false)
export const HEAD: APIRoute = ({ request, url }) => handleHeroMedia(request, url, true)
