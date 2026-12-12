/**
 * Google Apps Script — Conector liviano para guardar postulaciones de GO.BUSINESS en Google Sheets.
 *
 * Pasos de instalación (1 minuto, gratis y sin Google Cloud Console):
 * 1. Abre tu Google Sheet y ve a: Extensiones → Apps Script.
 * 2. Pega este código completo y guarda.
 * 3. (Opcional pero recomendado) En Configuración del proyecto → Propiedades de script,
 *    agrega WEBHOOK_SECRET con una clave secreta larga y usa la misma en tu .env (GOOGLE_SHEETS_WEBHOOK_SECRET).
 * 4. Clic en "Implementar" → "Nueva implementación" → Tipo: "Aplicación web".
 *    - Ejecutar como: Yo
 *    - Quién tiene acceso: Cualquier persona
 * 5. Copia la URL /exec generada y pégala en GOOGLE_SHEETS_WEBHOOK_URL (Railway o Hostinger Node).
 */

const SHEET_NAME = 'Postulaciones'
const HEADERS = [
  'Fecha ISO',
  'ID Envío',
  'Nombre completo',
  'Celular',
  'Distrito',
  'Institución educativa',
  'Privacidad'
]

function sanitizePlainText(value) {
  const text = String(value || '').trim()
  // Evita inyección de fórmulas (=, +, -, @) al escribir texto plano
  return /^[=+\-@]/.test(text) ? "'" + text : text
}

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  let sheet = ss.getSheetByName(SHEET_NAME)
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME)
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS)
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold')
    sheet.setFrozenRows(1)
  }
  return sheet
}

function isDuplicateSubmission(sheet, submissionId) {
  if (!submissionId) return false
  const lastRow = sheet.getLastRow()
  if (lastRow <= 1) return false
  const startRow = Math.max(2, lastRow - 200)
  const values = sheet.getRange(startRow, 2, lastRow - startRow + 1, 1).getValues()
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]) === submissionId) return true
  }
  return false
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

    if (expectedSecret && payload.secret !== expectedSecret) {
      return jsonOut({ ok: false, error: 'unauthorized' })
    }

    const submissionId = String(payload.submissionId || '').trim()
    const sheet = getOrCreateSheet()

    if (isDuplicateSubmission(sheet, submissionId)) {
      return jsonOut({ ok: true, duplicate: true, submissionId: submissionId })
    }

    const row = [
      sanitizePlainText(payload.fechaIso || new Date().toISOString()),
      sanitizePlainText(submissionId),
      sanitizePlainText(payload.nombreCompleto),
      sanitizePlainText(payload.celular),
      sanitizePlainText(payload.distrito),
      sanitizePlainText(payload.institucionEducativa || ''),
      payload.aceptaPrivacidad ? 'Sí' : 'No'
    ]

    const nextRow = sheet.getLastRow() + 1
    const range = sheet.getRange(nextRow, 1, 1, row.length)
    range.setNumberFormat('@')
    range.setValues([row])

    return jsonOut({ ok: true, submissionId: submissionId })
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) })
  } finally {
    lock.releaseLock()
  }
}
