import { createHash } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const publicDir = fileURLToPath(new URL('../../public/', import.meta.url))

function versionedPublicAsset(filename: string): string | null {
  const fullPath = `${publicDir}${filename}`
  if (!existsSync(fullPath)) return null
  return `/${filename}?v=${statSync(fullPath).size}`
}

export const campaignMedia = {
  mp4: versionedPublicAsset('campana.mp4') ?? '/campana.mp4',
  webm: versionedPublicAsset('campana.webm'),
  vtt: versionedPublicAsset('campana.vtt'),
  width: 720,
  height: 1280
} as const

export function hashInlineScript(source: string): `sha256-${string}` {
  return `sha256-${createHash('sha256').update(source).digest('base64')}`
}
