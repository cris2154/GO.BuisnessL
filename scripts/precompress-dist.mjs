import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const root = process.cwd()
const clientDir = path.join(root, 'dist', 'client')
const outDir = path.join(root, 'dist', '.precompressed')
const MIN_BYTES = 512
const COMPRESSIBLE_EXTS = new Set([
  '.js',
  '.mjs',
  '.css',
  '.svg',
  '.xml',
  '.txt',
  '.vtt',
  '.json',
  '.webmanifest'
])

function walkFiles(dir, base = dir, acc = []) {
  if (!fs.existsSync(dir)) return acc
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkFiles(full, base, acc)
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase()
      if (COMPRESSIBLE_EXTS.has(ext)) {
        acc.push({ full, rel: path.relative(base, full) })
      }
    }
  }
  return acc
}

fs.rmSync(outDir, { recursive: true, force: true })

const files = walkFiles(clientDir)
let count = 0
let rawTotal = 0
let brTotal = 0
let gzTotal = 0

for (const { full, rel } of files) {
  const raw = fs.readFileSync(full)
  if (raw.byteLength < MIN_BYTES) continue

  const targetBase = path.join(outDir, rel)
  fs.mkdirSync(path.dirname(targetBase), { recursive: true })

  const br = zlib.brotliCompressSync(raw, {
    params: {
      [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
      [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
      [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.byteLength
    }
  })
  const gz = zlib.gzipSync(raw, { level: 9 })

  let wroteAny = false
  if (br.byteLength < raw.byteLength) {
    fs.writeFileSync(`${targetBase}.br`, br)
    brTotal += br.byteLength
    wroteAny = true
  } else {
    brTotal += raw.byteLength
  }

  if (gz.byteLength < raw.byteLength) {
    fs.writeFileSync(`${targetBase}.gz`, gz)
    gzTotal += gz.byteLength
    wroteAny = true
  } else {
    gzTotal += raw.byteLength
  }

  if (wroteAny) {
    count += 1
    rawTotal += raw.byteLength
  }
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`
console.log(
  `Precomprimidos ${count} activos estáticos en dist/.precompressed/ (${kb(rawTotal)} → ${kb(brTotal)} br / ${kb(gzTotal)} gz).`
)
