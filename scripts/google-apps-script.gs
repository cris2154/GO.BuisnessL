/**
 * Google Apps Script — Conector liviano para guardar postulaciones de GO.BUSINESS en Google Sheets.
 *
 * Pasos de instalación (1 minuto, gratis y sin Google Cloud Console):
 * 1. Abre tu Google Sheet y ve a: Extensiones → Apps Script.
 * 2. Pega este código completo y guarda.
 * 3. En Configuración del proyecto → Propiedades de script, agrega SHEET_ID
 *    (entre /d/ y /edit en la URL) y WEBHOOK_SECRET (la misma clave que GOOGLE_SHEETS_WEBHOOK_SECRET).
 * 4. Clic en "Implementar" → "Nueva implementación" (o "Administrar implementaciones" → nueva versión) → Tipo: "Aplicación web".
 *    - Ejecutar como: Yo
 *    - Quién tiene acceso: Cualquier persona
 * 5. Copia la URL /exec generada y pégala en GOOGLE_SHEETS_WEBHOOK_URL (Railway o Hostinger Node).
 */

const SHEET_NAME = 'Postulaciones'
const HEADERS = [
  'ID',
  'Código de formulario',
  'Fecha',
  'Hora',
  'Nombre completo',
  'Celular',
  'Distrito',
  'Institución educativa',
  'Privacidad',
  'Edad'
]
const ROW_NUMBER_FORMATS = ['0', '@', 'dd/MM/yyyy', 'HH:mm:ss', '@', '@', '@', '@', '@', '0']
const CACHE_TTL_SECONDS = 21600 // 6 horas (máximo de CacheService)

function timingSafeEqual(a, b) {
  const sa = String(a || '')
  const sb = String(b || '')
  let diff = sa.length ^ sb.length
  const len = Math.max(sa.length, sb.length)
  for (let i = 0; i < len; i++) {
    diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0)
  }
  return diff === 0 && sa.length > 0
}

function sanitizePlainText(value) {
  const text = String(value || '').trim()
  // Evita inyección de fórmulas (=, +, -, @) al escribir texto plano (conserva '+51...' visible como texto)
  return /^[=+\-@]/.test(text) ? "'" + text : text
}

// Valores numéricos de Sheets para poder ordenar y filtrar por fecha y hora local.
function fechaHoraLima(value) {
  const instant = new Date(value)
  if (!Number.isFinite(instant.getTime())) throw new Error('Fecha ISO inválida')
  const local = Utilities.formatDate(instant, 'America/Lima', "yyyy-MM-dd'T'HH:mm:ss.SSS")
  const ms = Date.parse(local + 'Z')
  return [Math.floor(ms / 86400000) + 25569, (ms % 86400000) / 86400000]
}

function formatDates(sheet, start, count, column = 3) {
  sheet.getRange(start, column, count, 1).setNumberFormat('dd/MM/yyyy')
  sheet.getRange(start, column + 1, count, 1).setNumberFormat('HH:mm:ss')
}

function sortNewestFirst(sheet) {
  const count = sheet.getLastRow() - 1
  if (count > 1) {
    sheet.getRange(2, 1, count, sheet.getLastColumn()).sort([
      { column: 3, ascending: false },
      { column: 4, ascending: false },
      { column: 1, ascending: false }
    ])
  }
}

const PREVIOUS_HEADERS = ['ID Envío', ...HEADERS.slice(2)]

function migrateHeaders(sheet, props, allProps) {
  const headers = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0]
  if (HEADERS.every((name, i) => headers[i] === name)) return
  if (!PREVIOUS_HEADERS.every((name, i) => headers[i] === name)) {
    migrateIsoDates(sheet, headers)
  }

  const count = sheet.getLastRow() - 1
  let ids = []
  if (count) {
    sheet.getRange(2, 1, count, sheet.getLastColumn()).sort([
      { column: 2, ascending: false },
      { column: 3, ascending: false }
    ])
    const codes = sheet.getRange(2, 1, count, 1).getValues()
    let remaining = codes.filter(([code]) => code !== '').length
    saveLastId(sheet, props, allProps, remaining)
    ids = codes.map(([code]) => [code === '' ? '' : remaining--])
  }

  sheet.insertColumnBefore(1)
  sheet.getRange('B1').copyTo(sheet.getRange('A1'), { formatOnly: true })
  sheet.setColumnWidth(1, 70)
  if (count) sheet.getRange(2, 1, count, 1).setNumberFormat('0').setValues(ids)
  sheet.getRange(1, 1, 1, 2).setValues([HEADERS.slice(0, 2)])
}

function migrateIsoDates(sheet, headers) {
  const legacy = ['Fecha ISO', 'ID Envío', ...PREVIOUS_HEADERS.slice(3, 8)]
  if (
    !legacy.every((name, i) => headers[i] === name) ||
    (headers[7] !== 'Edad' && sheet.getLastColumn() > 7)
  ) {
    throw new Error('Revisa los encabezados de Postulaciones antes de migrar')
  }
  const count = sheet.getLastRow() - 1
  const rows = count ? sheet.getRange(2, 1, count, 2).getValues() : []
  const converted = rows.map(([iso, id]) => {
    if (!iso && !id) return ['', '', '']
    if (!iso || !id) throw new Error('Falta fecha o ID en una postulación')
    return [sanitizePlainText(id), ...fechaHoraLima(iso)]
  })
  // Solo desplaza las columnas de datos. Conserva sus valores y formatos.
  sheet.insertColumnAfter(2)
  if (count) {
    sheet.getRange(2, 1, count, 3).setValues(converted)
    formatDates(sheet, 2, count, 2)
  }
  sheet.getRange(1, 1, 1, PREVIOUS_HEADERS.length).setValues([PREVIOUS_HEADERS])
}

function getOrCreateSheet(sheetId, props, allProps, cache) {
  const ss = SpreadsheetApp.openById(sheetId)
  let sheet = ss.getSheetByName(SHEET_NAME)
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME)
  }

  const headerCacheKey = 'HDR_V3_' + sheetId + '_' + sheet.getSheetId()
  if (cache.get(headerCacheKey) === '1') {
    return sheet
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS)
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold')
    sheet.setFrozenRows(1)
  } else {
    migrateHeaders(sheet, props, allProps)
  }
  cache.put(headerCacheKey, '1', CACHE_TTL_SECONDS)
  return sheet
}

// Se ejecuta con el bloqueo del script para que dos envíos no compartan número.
function saveLastId(sheet, props, allProps, value) {
  const key = 'LAST_ID_' + sheet.getParent().getId() + '_' + sheet.getSheetId()
  let previous = Number((allProps && allProps[key]) || 0)
  if (!previous && value === undefined) {
    const lastRow = sheet.getLastRow()
    if (lastRow > 1) {
      const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues()
      previous = ids.reduce((max, [id]) => Math.max(max, Number(id) || 0), 0)
    }
  }
  const id = value === undefined ? previous + 1 : Math.max(previous, value)
  if (!Number.isSafeInteger(id)) throw new Error('Contador de postulaciones inválido')
  props.setProperty(key, String(id))
  if (allProps) allProps[key] = String(id)
  return id
}

// Ejecutar desde el editor después de publicar para actualizar/ordenar manualmente si hace falta.
function actualizarPostulaciones() {
  const lock = LockService.getScriptLock()
  lock.waitLock(10000)
  try {
    const props = PropertiesService.getScriptProperties()
    const allProps = props.getProperties()
    const cache = CacheService.getScriptCache()
    const sheet = getOrCreateSheet(allProps.SHEET_ID, props, allProps, cache)
    sortNewestFirst(sheet)
    SpreadsheetApp.flush()
  } finally {
    lock.releaseLock()
  }
}

function isDuplicateSubmission(sheet, submissionId, lastRow, cache) {
  if (!submissionId) return false
  const cacheKey = 'SUB_' + submissionId
  if (cache.get(cacheKey) === '1') return true
  if (lastRow <= 1) return false

  // Como las postulaciones nuevas entran en fila 2, revisar primero el bloque superior acelera hojas grandes.
  const found =
    sheet.getRange(2, 2, lastRow - 1, 1).createTextFinder(submissionId).matchEntireCell(true).findNext() !==
    null
  if (found) cache.put(cacheKey, '1', CACHE_TTL_SECONDS)
  return found
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}

// Endpoint liviano para precalentar el entorno V8 desde /api/warmup sin tocar Google Sheets.
function doGet() {
  return jsonOut({ ok: true, warm: true })
}

function doPost(e) {
  const props = PropertiesService.getScriptProperties()
  const allProps = props.getProperties()
  const expectedSecret = allProps.WEBHOOK_SECRET

  let payload
  try {
    payload = JSON.parse((e && e.postData && e.postData.contents) || '{}')
  } catch (parseErr) {
    return jsonOut({ ok: false, error: 'invalid_json' })
  }

  // Valida secreto y edad ANTES de adquirir el lock para rechazar rápido peticiones inválidas.
  if (!expectedSecret || !timingSafeEqual(payload.secret, expectedSecret)) {
    return jsonOut({ ok: false, error: 'unauthorized' })
  }
  if (!Number.isInteger(payload.edad) || payload.edad < 18 || payload.edad > 120) {
    return jsonOut({ ok: false, error: 'edad inválida (debe ser entre 18 y 120)' })
  }

  const submissionId = String(payload.submissionId || '').trim() || Utilities.getUuid()
  const cache = CacheService.getScriptCache()
  if (cache.get('SUB_' + submissionId) === '1') {
    return jsonOut({ ok: true, duplicate: true, submissionId: submissionId })
  }

  const lock = LockService.getScriptLock()
  lock.waitLock(10000)

  try {
    const sheet = getOrCreateSheet(allProps.SHEET_ID, props, allProps, cache)
    const lastRow = sheet.getLastRow()

    if (isDuplicateSubmission(sheet, submissionId, lastRow, cache)) {
      return jsonOut({ ok: true, duplicate: true, submissionId: submissionId })
    }

    const row = [
      saveLastId(sheet, props, allProps),
      sanitizePlainText(submissionId),
      ...fechaHoraLima(payload.fechaIso || new Date()),
      sanitizePlainText(payload.nombreCompleto),
      sanitizePlainText(payload.celular),
      sanitizePlainText(payload.distrito),
      sanitizePlainText(payload.institucionEducativa || ''),
      payload.aceptaPrivacidad ? 'Sí' : 'No',
      payload.edad
    ]

    // Inserta directamente en fila 2 (O(1), más reciente arriba) sin reordenar toda la hoja.
    if (lastRow > 1) {
      sheet.insertRowBefore(2)
    }
    const targetRange = sheet.getRange(2, 1, 1, row.length)
    targetRange.setFontWeight('normal')
    targetRange.setNumberFormats([ROW_NUMBER_FORMATS])
    targetRange.setValues([row])
    SpreadsheetApp.flush()
    cache.put('SUB_' + submissionId, '1', CACHE_TTL_SECONDS)

    return jsonOut({ ok: true, submissionId: submissionId })
  } catch (err) {
    console.error('[apps-script]', err)
    return jsonOut({ ok: false, error: 'internal_error' })
  } finally {
    lock.releaseLock()
  }
}
