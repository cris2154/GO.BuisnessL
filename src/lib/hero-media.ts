import { createHash } from 'node:crypto'

export interface DecodedHeroUpload {
  buffer: Buffer
  contentType: 'image/webp' | 'image/jpeg' | 'image/png'
  version: string
  etag: string
}

const MAX_DECODED_BYTES = 32 * 1024

let cachedSource: string | null = null
let cachedResult: DecodedHeroUpload | null = null

export function decodeHeroUpload(dataUrl: string): DecodedHeroUpload | null {
  if (!dataUrl) return null
  if (dataUrl === cachedSource) return cachedResult

  const match = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/]+=*)$/.exec(dataUrl)
  if (!match) return null

  const contentType = match[1] as DecodedHeroUpload['contentType']
  const buffer = Buffer.from(match[2], 'base64')
  if (buffer.byteLength < 12 || buffer.byteLength > MAX_DECODED_BYTES) return null

  const isWebp =
    contentType === 'image/webp' &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  const isPng =
    contentType === 'image/png' &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  const isJpeg =
    contentType === 'image/jpeg' &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff

  if (!isWebp && !isPng && !isJpeg) return null

  const version = createHash('sha256').update(buffer).digest('hex').slice(0, 10)
  const decoded: DecodedHeroUpload = {
    buffer,
    contentType,
    version,
    etag: `"hero-${version}"`
  }
  cachedSource = dataUrl
  cachedResult = decoded
  return decoded
}
