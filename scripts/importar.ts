import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, unlinkSync } from 'node:fs'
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
    copyFileSync(inputVideoPath, 'public/campana.mp4')
    if (existsSync('public/campana.webm')) unlinkSync('public/campana.webm')
    return
  }

  const input = [
    '-y', '-v', 'warning', '-i', inputVideoPath,
    '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1',
    '-vf', 'scale=1080:1920:flags=lanczos', '-pix_fmt', 'yuv420p', '-g', '60'
  ]
  console.log('Generando WebM y MP4 verticales de 1080 × 1920...')
  execFileSync(
    'ffmpeg',
    [
      ...input, '-c:v', 'libvpx-vp9', '-crf', '28', '-b:v', '0',
      '-deadline', 'good', '-cpu-used', '3', '-threads', '8', '-row-mt', '1', '-tile-columns', '1',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-c:a', 'libopus', '-b:a', '112k', '-cluster_time_limit', '1000', 'public/campana.webm'
    ],
    { stdio: 'inherit' }
  )

  execFileSync('ffmpeg', [
    ...input, '-c:v', 'libx264', '-crf', '22', '-preset', 'medium', '-threads', '6',
    '-maxrate', '2600k', '-bufsize', '3200k', '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart', 'public/campana.mp4'
  ], { stdio: 'inherit' })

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

  optimizeVideo(join(sourcePath, videoFile))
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
  mkdirSync('.astro', { recursive: true })
  const masterVideo = `.astro/landing-${process.pid}.mp4`
  writeFileSync(masterVideo, video, { flag: 'wx' })
  try {
    optimizeVideo(masterVideo)
  } finally {
    unlinkSync(masterVideo)
  }
  console.log('Recursos importados y optimizados desde ZIP. Ejecuta npm run build para regenerar el sitio SSG.')
}
