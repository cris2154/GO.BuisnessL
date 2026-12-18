import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const root = process.cwd()
const outDir = path.join(root, 'public', 'media')
const manifestPath = path.join(root, 'src', 'lib', 'static-images.generated.json')

mkdirSync(outDir, { recursive: true })
mkdirSync(path.dirname(manifestPath), { recursive: true })

function fileHash(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex').slice(0, 10)
}

function isFresh(targetPath, sourcePath) {
  if (!existsSync(targetPath)) return false
  return statSync(targetPath).mtimeMs >= statSync(sourcePath).mtimeMs
}

async function generateResponsiveSet({ sourceRel, prefix, widths, avifQuality, webpQuality }) {
  const sourcePath = path.join(root, sourceRel)
  const meta = await sharp(sourcePath).metadata()
  const avifEntries = []
  const webpEntries = []
  let fallbackSrc = ''

  for (const width of widths) {
    const avifName = `${prefix}-${width}.avif`
    const webpName = `${prefix}-${width}.webp`
    const avifPath = path.join(outDir, avifName)
    const webpPath = path.join(outDir, webpName)

    if (!isFresh(avifPath, sourcePath)) {
      await sharp(sourcePath)
        .resize({ width, withoutEnlargement: true })
        .avif({ quality: avifQuality })
        .toFile(avifPath)
    }
    if (!isFresh(webpPath, sourcePath)) {
      await sharp(sourcePath)
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: webpQuality })
        .toFile(webpPath)
    }

    const avifUrl = `/media/${avifName}?v=${fileHash(avifPath)}`
    const webpUrl = `/media/${webpName}?v=${fileHash(webpPath)}`
    avifEntries.push(`${avifUrl} ${width}w`)
    webpEntries.push(`${webpUrl} ${width}w`)
    fallbackSrc = webpUrl
  }

  return {
    src: fallbackSrc,
    avifSrcSet: avifEntries.join(', '),
    webpSrcSet: webpEntries.join(', '),
    width: meta.width ?? widths[widths.length - 1],
    height: meta.height ?? widths[widths.length - 1]
  }
}

async function main() {
  const maya = await generateResponsiveSet({
    sourceRel: 'src/assets/Maya.png',
    prefix: 'maya',
    widths: [240, 320, 360, 432, 512, 648, 780, 864],
    avifQuality: 55,
    webpQuality: 55
  })

  const posterThumb = await generateResponsiveSet({
    sourceRel: 'src/assets/presentacion-poster.webp',
    prefix: 'poster-thumb',
    widths: [60, 120, 180],
    avifQuality: 78,
    webpQuality: 78
  })

  const posterSource = path.join(root, 'src/assets/presentacion-poster.webp')
  const posterPath = path.join(outDir, 'presentacion-poster-450.webp')
  if (!isFresh(posterPath, posterSource)) {
    await sharp(posterSource)
      .resize({ width: 450, height: 800, fit: 'cover' })
      .webp({ quality: 80 })
      .toFile(posterPath)
  }

  const ogSource = path.join(root, 'src/assets/campana-og.jpg')
  const ogPath = path.join(outDir, 'campana-og-1200.jpg')
  if (!isFresh(ogPath, ogSource)) {
    await sharp(ogSource)
      .resize({ width: 1200, height: 630, fit: 'cover' })
      .jpeg({ quality: 82, mozjpeg: true })
      .toFile(ogPath)
  }

  const manifest = {
    maya,
    posterThumb,
    poster: {
      src: `/media/presentacion-poster-450.webp?v=${fileHash(posterPath)}`,
      width: 450,
      height: 800
    },
    og: {
      src: `/media/campana-og-1200.jpg?v=${fileHash(ogPath)}`,
      width: 1200,
      height: 630
    }
  }

  const nextJson = JSON.stringify(manifest, null, 2) + '\n'
  if (!existsSync(manifestPath) || readFileSync(manifestPath, 'utf8') !== nextJson) {
    writeFileSync(manifestPath, nextJson, 'utf8')
  }
  console.log('Imágenes estáticas precompiladas en public/media/ (0 Sharp en producción).')
}

await main()
