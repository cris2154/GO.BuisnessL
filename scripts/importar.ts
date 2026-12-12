import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { unzipSync } from 'fflate'

const sourcePath = process.argv[2]
if (!sourcePath) {
  throw Error('Indica la ruta del ZIP o carpeta de campaña (ej. npm run importar -- "ruta/LANDING PAGE").')
}

function hasFfmpeg(): boolean {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

function optimizeVideo(inputVideoPath: string) {
  if (!hasFfmpeg()) {
    console.warn('ffmpeg no está instalado: se conservará solo el MP4 sin generar WebM/póster automáticamente.')
    return
  }

  console.log('Generando public/campana.webm (VP9 + Opus 720x1280)...')
  execFileSync(
    'ffmpeg',
    [
      '-y', '-v', 'warning', '-i', inputVideoPath,
      '-vf', 'scale=720:1280:flags=lanczos',
      '-c:v', 'libvpx-vp9', '-crf', '34', '-b:v', '0',
      '-deadline', 'good', '-cpu-used', '2', '-row-mt', '1', '-tile-columns', '2',
      '-pix_fmt', 'yuv420p', '-g', '120',
      '-c:a', 'libopus', '-b:a', '96k', '-ac', '2',
      'public/campana.webm'
    ],
    { stdio: 'inherit' }
  )

  if (!existsSync('public/presentacion.webp')) {
    console.log('Generando póster WebP inicial...')
    execFileSync(
      'ffmpeg',
      [
        '-y', '-v', 'warning', '-ss', '00:00:04.0', '-i', inputVideoPath,
        '-frames:v', '1', '-vf', 'scale=450:800:flags=lanczos',
        '-c:v', 'libwebp', '-quality', '82',
        'public/presentacion.webp'
      ],
      { stdio: 'inherit' }
    )
    copyFileSync('public/presentacion.webp', 'src/assets/presentacion-poster.webp')
  }
}

mkdirSync('src/assets', { recursive: true })
mkdirSync('public', { recursive: true })

const stats = statSync(sourcePath)

if (stats.isDirectory()) {
  const files = readdirSync(sourcePath)
  const mayaFile = files.find((name) => /^maya\.png$/i.test(name))
  const videoFile = files.find((name) => /^video\s*13\.mp4$/i.test(name) || /\.mp4$/i.test(name))
  const ogFile = files.find((name) => /whatsapp.*\.(jpe?g|png)$/i.test(name))

  if (!mayaFile || !videoFile) {
    throw Error('Se requieren Maya.png y video 13.mp4 dentro de la carpeta indicada.')
  }

  copyFileSync(join(sourcePath, mayaFile), 'src/assets/Maya.png')
  if (ogFile) {
    copyFileSync(join(sourcePath, ogFile), 'src/assets/campana-og.jpg')
  }

  const masterVideo = join(sourcePath, videoFile)
  optimizeVideo(masterVideo)
  if (!existsSync('public/campana.mp4')) {
    copyFileSync(masterVideo, 'public/campana.mp4')
  }
  console.log('Recursos importados y optimizados desde carpeta. Ejecuta npm run build para regenerar el sitio SSG.')
} else {
  const files = unzipSync(readFileSync(sourcePath), {
    filter: (entry) =>
      /(^|\/)(Maya\.png|video 13\.mp4|WhatsApp.*\.(jpe?g|png))$/i.test(entry.name) &&
      entry.originalSize < 100_000_000
  })
  const entries = Object.entries(files)
  const photo = entries.find(([name]) => /maya\.png$/i.test(name))?.[1]
  const video = entries.find(([name]) => /video 13\.mp4$/i.test(name))?.[1]
  const og = entries.find(([name]) => /whatsapp.*\.(jpe?g|png)$/i.test(name))?.[1]

  if (!photo || !video || photo[0] !== 137 || Buffer.from(video.subarray(4, 8)).toString() !== 'ftyp') {
    throw Error('Se requieren Maya.png y video 13.mp4 válidos en el ZIP.')
  }

  writeFileSync('src/assets/Maya.png', photo)
  if (og) writeFileSync('src/assets/campana-og.jpg', og)
  writeFileSync('public/campana.mp4', video)
  optimizeVideo('public/campana.mp4')
  console.log('Recursos importados y optimizados desde ZIP. Ejecuta npm run build para regenerar el sitio SSG.')
}
