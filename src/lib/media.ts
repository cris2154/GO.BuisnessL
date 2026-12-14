import { createHash } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const candidatePublicDirs = [
  path.resolve(process.cwd(), 'public'),
  fileURLToPath(new URL('../../public/', import.meta.url)),
  fileURLToPath(new URL('../client/', import.meta.url))
]

const publicDir = candidatePublicDirs.find((dir) => existsSync(dir)) ?? candidatePublicDirs[0]

function versionedPublicAsset(filename: string): string | null {
  const fullPath = path.join(publicDir, filename)
  if (!existsSync(fullPath)) return null
  return `/${filename}?v=${statSync(fullPath).size}`
}

export const brandLogoSvg = versionedPublicAsset('logo-go-business.svg') ?? '/logo-go-business.svg'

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
