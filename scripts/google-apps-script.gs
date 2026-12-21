/**
 * Google Apps Script — Conector liviano para GO.BUSINESS (Postulaciones dinámicas + ConfigSitio).
 *
 * Pasos de instalación / actualización:
 * 1. Abre tu Google Sheet y ve a: Extensiones → Apps Script.
 * 2. Pega este código completo y guarda (Ctrl + S).
 * 3. En Configuración del proyecto → Propiedades de script, verifica SHEET_ID y WEBHOOK_SECRET.
 * 4. Clic en "Implementar" → "Administrar implementaciones" → Editar (lápiz) → Versión: "Nueva versión" → "Implementar".
 *    (Si es la primera vez: "Nueva implementación" → Aplicación web → Ejecutar como: Yo → Acceso: Cualquier persona).
 */

const SHEET_NAME = 'Postulaciones'
const CONFIG_SHEET_NAME = 'ConfigSitio'

const BASE_HEADERS = [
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
const BASE_NUMBER_FORMATS = ['0', '@', 'dd/MM/yyyy', 'HH:mm:ss', '@', '@', '@', '@', '@', '0']
const LEGACY_FIELD_TO_HEADER = {
  nombreCompleto: 'Nombre completo',
  celular: 'Celular',
  distrito: 'Distrito',
  institucionEducativa: 'Institución educativa',
  edad: 'Edad'
}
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
  const text = String(value === undefined || value === null ? '' : value).trim()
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

const PREVIOUS_HEADERS = ['ID Envío', ...BASE_HEADERS.slice(2)]

function migrateHeaders(sheet, props, allProps) {
  const colCount = Math.max(sheet.getLastColumn(), BASE_HEADERS.length)
  const headers = sheet.getRange(1, 1, 1, colCount).getValues()[0]
  if (BASE_HEADERS.every((name, i) => headers[i] === name)) return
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
  sheet.getRange(1, 1, 1, 2).setValues([BASE_HEADERS.slice(0, 2)])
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

  const headerCacheKey = 'HDR_V4_' + sheetId + '_' + sheet.getSheetId()
  if (cache.get(headerCacheKey) === '1') {
    return sheet
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(BASE_HEADERS)
    sheet.getRange(1, 1, 1, BASE_HEADERS.length).setFontWeight('bold')
    sheet.setFrozenRows(1)
  } else {
    migrateHeaders(sheet, props, allProps)
  }
  cache.put(headerCacheKey, '1', CACHE_TTL_SECONDS)
  return sheet
}

function getOrCreateConfigSheet(sheetId, createIfMissing) {
  const ss = SpreadsheetApp.openById(sheetId)
  let sheet = ss.getSheetByName(CONFIG_SHEET_NAME)
  if (!sheet) {
    if (!createIfMissing) return null
    sheet = ss.insertSheet(CONFIG_SHEET_NAME)
  }
  if (sheet.getLastRow() === 0 && createIfMissing) {
    sheet.appendRow(['Sección', 'Datos JSON', 'Actualizado'])
    sheet.getRange(1, 1, 1, 3).setFontWeight('bold')
    sheet.setFrozenRows(1)
    sheet.setColumnWidth(1, 140)
    sheet.setColumnWidth(2, 620)
    sheet.setColumnWidth(3, 210)
  }
  return sheet
}

function buildSpreadsheetUrl(sheetId) {
  const id = String(sheetId || '').trim()
  return id ? 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(id) + '/edit' : null
}

function handleGetConfig(sheetId) {
  const spreadsheetUrl = buildSpreadsheetUrl(sheetId)
  const sheet = getOrCreateConfigSheet(sheetId, false)
  if (!sheet || sheet.getLastRow() <= 1) {
    return jsonOut({ ok: true, config: null, auth: null, spreadsheetUrl: spreadsheetUrl })
  }
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues()
  const config = {}
  let auth = null
  let foundConfig = false
  for (let i = 0; i < rows.length; i++) {
    const key = String(rows[i][0] || '').trim()
    const rawJson = String(rows[i][1] || '').trim()
    if (!key || !rawJson) continue
    try {
      const parsed = JSON.parse(rawJson)
      if (key === 'auth' && parsed && typeof parsed === 'object') {
        auth = parsed
      } else if (key === 'meta' && parsed && typeof parsed === 'object') {
        config.version = parsed.version
        config.updatedAt = parsed.updatedAt
        foundConfig = true
      } else {
        config[key] = parsed
        foundConfig = true
      }
    } catch (err) {
      console.warn('[apps-script] JSON inválido en ConfigSitio fila', i + 2, err)
    }
  }
  return jsonOut({
    ok: true,
    config: foundConfig ? config : null,
    auth: auth,
    spreadsheetUrl: spreadsheetUrl
  })
}

function handleSaveConfig(sheetId, config) {
  if (!config || typeof config !== 'object') {
    return jsonOut({ ok: false, error: 'invalid_config' })
  }
  const lock = LockService.getScriptLock()
  lock.waitLock(10000)
  try {
    const sheet = getOrCreateConfigSheet(sheetId, true)
    const nowIso = String(config.updatedAt || new Date().toISOString())
    const lastRow = sheet.getLastRow()

    // Conserva la fila encriptada `auth` si ya existía en ConfigSitio.
    let existingAuthRow = null
    if (lastRow > 1) {
      const prevRows = sheet.getRange(2, 1, lastRow - 1, 3).getValues()
      for (let i = 0; i < prevRows.length; i++) {
        if (String(prevRows[i][0] || '').trim() === 'auth' && String(prevRows[i][1] || '').trim()) {
          existingAuthRow = ['auth', String(prevRows[i][1]), String(prevRows[i][2] || nowIso)]
          break
        }
      }
    }

    const rows = [
      ['meta', JSON.stringify({ version: config.version || 1, updatedAt: nowIso }), nowIso],
      ['seo', JSON.stringify(config.seo || {}), nowIso],
      ['header', JSON.stringify(config.header || {}), nowIso],
      ['video', JSON.stringify(config.video || {}), nowIso],
      ['sections', JSON.stringify(config.sections || {}), nowIso],
      ['form', JSON.stringify(config.form || {}), nowIso]
    ]
    if (existingAuthRow) {
      rows.push(existingAuthRow)
    }

    if (lastRow > 1) {
      sheet.getRange(2, 1, lastRow - 1, 3).clearContent()
    }
    const target = sheet.getRange(2, 1, rows.length, 3)
    target.setNumberFormat('@')
    target.setValues(rows)
    SpreadsheetApp.flush()
    return jsonOut({
      ok: true,
      version: config.version || 1,
      updatedAt: nowIso,
      spreadsheetUrl: buildSpreadsheetUrl(sheetId)
    })
  } finally {
    lock.releaseLock()
  }
}

function handleGetAuth(sheetId) {
  const sheet = getOrCreateConfigSheet(sheetId, false)
  if (!sheet || sheet.getLastRow() <= 1) {
    return jsonOut({ ok: true, auth: null })
  }
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues()
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === 'auth') {
      try {
        const parsed = JSON.parse(String(rows[i][1] || '').trim())
        return jsonOut({ ok: true, auth: parsed && typeof parsed === 'object' ? parsed : null })
      } catch (err) {
        return jsonOut({ ok: true, auth: null })
      }
    }
  }
  return jsonOut({ ok: true, auth: null })
}

function handleSaveAuth(sheetId, auth) {
  if (!auth || typeof auth !== 'object') {
    return jsonOut({ ok: false, error: 'invalid_auth' })
  }
  const username = String(auth.username || 'admin').trim().slice(0, 40)
  const passwordHash = String(auth.passwordHash || '').trim()
  if (!/^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/i.test(passwordHash)) {
    return jsonOut({ ok: false, error: 'invalid_password_hash' })
  }
  const nowIso = String(auth.updatedAt || new Date().toISOString())
  const recordJson = JSON.stringify({
    username: username || 'admin',
    passwordHash: passwordHash,
    updatedAt: nowIso
  })

  const lock = LockService.getScriptLock()
  lock.waitLock(10000)
  try {
    const sheet = getOrCreateConfigSheet(sheetId, true)
    const lastRow = sheet.getLastRow()
    let targetRow = lastRow + 1
    if (lastRow > 1) {
      const keys = sheet.getRange(2, 1, lastRow - 1, 1).getValues()
      for (let i = 0; i < keys.length; i++) {
        if (String(keys[i][0] || '').trim() === 'auth') {
          targetRow = i + 2
          break
        }
      }
    }
    const target = sheet.getRange(targetRow, 1, 1, 3)
    target.setNumberFormat('@')
    target.setValues([['auth', recordJson, nowIso]])
    SpreadsheetApp.flush()
    return jsonOut({ ok: true, authSaved: true, updatedAt: nowIso })
  } finally {
    lock.releaseLock()
  }
}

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

  const found =
    sheet.getRange(2, 2, lastRow - 1, 1).createTextFinder(submissionId).matchEntireCell(true).findNext() !==
    null
  if (found) cache.put(cacheKey, '1', CACHE_TTL_SECONDS)
  return found
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}

function doGet() {
  return jsonOut({ ok: true, warm: true, capabilities: ['submit', 'dynamic-fields', 'config', 'auth'] })
}

function buildDynamicRow(sheet, idNum, submissionId, payload) {
  const lastCol = Math.max(sheet.getLastColumn(), BASE_HEADERS.length)
  const rawHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0]
  const headers = rawHeaders.map((h) => String(h || '').trim())
  const headerIndex = {}
  for (let i = 0; i < headers.length; i++) {
    if (headers[i]) headerIndex[headers[i].toLowerCase()] = i
  }

  const newHeaders = []
  const dynamicFields = Array.isArray(payload.fields) ? payload.fields : null

  if (dynamicFields) {
    for (let i = 0; i < dynamicFields.length; i++) {
      const f = dynamicFields[i]
      if (!f || typeof f !== 'object') continue
      const mappedLegacy = LEGACY_FIELD_TO_HEADER[f.id]
      let colIdx = mappedLegacy !== undefined ? headerIndex[mappedLegacy.toLowerCase()] : undefined
      if (colIdx === undefined) {
        const cleanLabel = sanitizePlainText(f.label || f.id).replace(/^'/, '')
        const key = cleanLabel.toLowerCase()
        colIdx = headerIndex[key]
        if (colIdx === undefined && cleanLabel) {
          colIdx = headers.length
          headers.push(cleanLabel)
          headerIndex[key] = colIdx
          newHeaders.push({ col: colIdx + 1, label: cleanLabel })
        }
      }
    }
  }

  if (newHeaders.length > 0) {
    for (let i = 0; i < newHeaders.length; i++) {
      const cell = sheet.getRange(1, newHeaders[i].col)
      cell.setValue(newHeaders[i].label)
      cell.setFontWeight('bold')
    }
  }

  const row = new Array(headers.length).fill('')
  const formats = new Array(headers.length).fill('@')
  for (let i = 0; i < Math.min(BASE_NUMBER_FORMATS.length, formats.length); i++) {
    formats[i] = BASE_NUMBER_FORMATS[i]
  }

  const fechaHora = fechaHoraLima(payload.fechaIso || new Date())
  const setByHeader = (headerName, value, fmt) => {
    const idx = headerIndex[headerName.toLowerCase()]
    if (idx === undefined) return
    row[idx] = value
    if (fmt) formats[idx] = fmt
  }

  setByHeader('ID', idNum, '0')
  setByHeader('Código de formulario', sanitizePlainText(submissionId), '@')
  setByHeader('Fecha', fechaHora[0], 'dd/MM/yyyy')
  setByHeader('Hora', fechaHora[1], 'HH:mm:ss')
  setByHeader('Privacidad', payload.aceptaPrivacidad ? 'Sí' : 'No', '@')

  if (dynamicFields) {
    for (let i = 0; i < dynamicFields.length; i++) {
      const f = dynamicFields[i]
      if (!f || typeof f !== 'object') continue
      const mappedLegacy = LEGACY_FIELD_TO_HEADER[f.id]
      const targetHeader =
        mappedLegacy !== undefined && headerIndex[mappedLegacy.toLowerCase()] !== undefined
          ? mappedLegacy
          : sanitizePlainText(f.label || f.id).replace(/^'/, '')

      if (f.type === 'number' && f.value !== '' && f.value !== null && f.value !== undefined) {
        const parsed = Number(f.value)
        if (Number.isFinite(parsed)) {
          setByHeader(targetHeader, parsed, '0')
          continue
        }
      }
      if (f.type === 'checkbox') {
        setByHeader(targetHeader, f.value ? 'Sí' : 'No', '@')
        continue
      }
      setByHeader(targetHeader, sanitizePlainText(f.value), '@')
    }
  } else {
    setByHeader('Nombre completo', sanitizePlainText(payload.nombreCompleto), '@')
    setByHeader('Celular', sanitizePlainText(payload.celular), '@')
    setByHeader('Distrito', sanitizePlainText(payload.distrito), '@')
    setByHeader('Institución educativa', sanitizePlainText(payload.institucionEducativa || ''), '@')
    setByHeader('Edad', Number(payload.edad), '0')
  }

  return { row, formats }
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

  if (!expectedSecret || !timingSafeEqual(payload.secret, expectedSecret)) {
    return jsonOut({ ok: false, error: 'unauthorized' })
  }

  const action = String(payload.action || 'submit')
  try {
    if (action === 'getConfig') {
      return handleGetConfig(allProps.SHEET_ID)
    }
    if (action === 'saveConfig') {
      return handleSaveConfig(allProps.SHEET_ID, payload.config)
    }
    if (action === 'getAuth') {
      return handleGetAuth(allProps.SHEET_ID)
    }
    if (action === 'saveAuth') {
      return handleSaveAuth(allProps.SHEET_ID, payload.auth)
    }

    // Validación legacy solo si llega un payload antiguo sin arreglo dinámico `fields`.
    if (!Array.isArray(payload.fields)) {
      if (!Number.isInteger(payload.edad) || payload.edad < 18 || payload.edad > 120) {
        return jsonOut({ ok: false, error: 'edad inválida (debe ser entre 18 y 120)' })
      }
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

      const idNum = saveLastId(sheet, props, allProps)
      const built = buildDynamicRow(sheet, idNum, submissionId, payload)

      if (lastRow > 1) {
        sheet.insertRowBefore(2)
      }
      const targetRange = sheet.getRange(2, 1, 1, built.row.length)
      targetRange.setFontWeight('normal')
      targetRange.setNumberFormats([built.formats])
      targetRange.setValues([built.row])
      SpreadsheetApp.flush()
      cache.put('SUB_' + submissionId, '1', CACHE_TTL_SECONDS)

      return jsonOut({ ok: true, submissionId: submissionId })
    } finally {
      lock.releaseLock()
    }
  } catch (err) {
    console.error('[apps-script]', err)
    return jsonOut({ ok: false, error: 'internal_error' })
  }
}
