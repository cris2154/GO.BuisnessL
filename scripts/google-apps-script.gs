/**
 * Google Apps Script — Conector liviano para guardar postulaciones de GO.BUSINESS en Google Sheets.
 *
 * Pasos de instalación (1 minuto, gratis y sin Google Cloud Console):
 * 1. Abre tu Google Sheet y ve a: Extensiones → Apps Script.
 * 2. Pega este código completo y guarda.
 * 3. En Configuración del proyecto → Propiedades de script, agrega SHEET_ID
 *    (entre /d/ y /edit en la URL) y WEBHOOK_SECRET (la misma clave que GOOGLE_SHEETS_WEBHOOK_SECRET).
 * 4. Clic en "Implementar" → "Nueva implementación" → Tipo: "Aplicación web".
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

function sanitizePlainText(value) {
  const text = String(value || '').trim()
  // Evita inyección de fórmulas (=, +, -, @) al escribir texto plano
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

function migrateHeaders(sheet) {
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
    saveLastId(sheet, remaining)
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
  if (!legacy.every((name, i) => headers[i] === name) ||
      (headers[7] !== 'Edad' && sheet.getLastColumn() > 7)) {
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

function getOrCreateSheet() {
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'))
  let sheet = ss.getSheetByName(SHEET_NAME)
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME)
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS)
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold')
    sheet.setFrozenRows(1)
  } else {
    migrateHeaders(sheet)
  }
  return sheet
}

// Se ejecuta con el bloqueo del script para que dos envíos no compartan número.
function saveLastId(sheet, value) {
  const props = PropertiesService.getScriptProperties()
  const key = 'LAST_ID_' + sheet.getParent().getId() + '_' + sheet.getSheetId()
  let previous = Number(props.getProperty(key) || 0)
  if (!previous && value === undefined && sheet.getLastRow() > 1) {
    const ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues()
    previous = ids.reduce((max, [id]) => Math.max(max, Number(id)), 0)
  }
  const id = value === undefined ? previous + 1 : Math.max(previous, value)
  if (!Number.isSafeInteger(id)) throw new Error('Contador de postulaciones inválido')
  props.setProperty(key, String(id))
  return id
}

// Ejecutar desde el editor después de publicar para actualizar sin enviar datos.
function actualizarPostulaciones() {
  const lock = LockService.getScriptLock()
  lock.waitLock(10000)
  try {
    const sheet = getOrCreateSheet()
    sortNewestFirst(sheet)
    SpreadsheetApp.flush()
  } finally {
    lock.releaseLock()
  }
}

function isDuplicateSubmission(sheet, submissionId) {
  if (!submissionId) return false
  const lastRow = sheet.getLastRow()
  if (lastRow <= 1) return false
  return sheet.getRange(2, 2, lastRow - 1, 1)
    .createTextFinder(submissionId).matchEntireCell(true).findNext() !== null
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON)
}

function doPost(e) {
  const lock = LockService.getScriptLock()
  lock.waitLock(10000)

  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}')
    const expectedSecret = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET')

    if (!expectedSecret || payload.secret !== expectedSecret) {
      return jsonOut({ ok: false, error: 'unauthorized' })
    }
    if (!Number.isInteger(payload.edad) || payload.edad < 18 || payload.edad > 120) {
      return jsonOut({ ok: false, error: 'edad inválida (debe ser entre 18 y 120)' })
    }

    const submissionId = String(payload.submissionId || '').trim() || Utilities.getUuid()
    const sheet = getOrCreateSheet()

    if (isDuplicateSubmission(sheet, submissionId)) {
      return jsonOut({ ok: true, duplicate: true, submissionId: submissionId })
    }

    const row = [
      saveLastId(sheet),
      sanitizePlainText(submissionId),
      ...fechaHoraLima(payload.fechaIso || new Date()),
      sanitizePlainText(payload.nombreCompleto),
      sanitizePlainText(payload.celular),
      sanitizePlainText(payload.distrito),
      sanitizePlainText(payload.institucionEducativa || ''),
      payload.aceptaPrivacidad ? 'Sí' : 'No',
      payload.edad
    ]

    const nextRow = sheet.getLastRow() + 1
    const range = sheet.getRange(nextRow, 1, 1, row.length)
    sheet.getRange(nextRow, 1).setNumberFormat('0')
    sheet.getRange(nextRow, 5, 1, 5).setNumberFormat('@')
    formatDates(sheet, nextRow, 1)
    range.setValues([row])
    sortNewestFirst(sheet)
    SpreadsheetApp.flush()

    return jsonOut({ ok: true, submissionId: submissionId })
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) })
  } finally {
    lock.releaseLock()
  }
}
