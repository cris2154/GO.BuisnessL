import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  getConfiguredMode,
  getEnvSpreadsheetUrl,
  readSiteConfigFromSheets,
  sanitizeStoredAdminAuth,
  saveAdminAuthToSheets,
  saveSiteConfigToSheets,
  type StoredAdminAuth
} from './google-sheets'
import { cloneDefaultSiteConfig, sanitizeSiteConfig, type SiteConfig } from './site-config'

export type ConfigStorageSource = 'sheets-webhook' | 'sheets-api' | 'local-file' | 'default'
export type AuthStorageSource = 'sheets-webhook' | 'sheets-api' | 'local-file' | 'none'

export interface SaveAdminAuthOutcome {
  auth: StoredAdminAuth
  storage: AuthStorageSource
  syncedToSheets: boolean
  outdatedScript?: boolean
  warning?: string
}

export interface CachedHomeResponse {
  html: Buffer
  br: Buffer
  gzip: Buffer
  etag: string
  csp: string | null
  version: number
}

export interface SaveConfigOutcome {
  config: SiteConfig
  storage: ConfigStorageSource
  syncedToSheets: boolean
  unchanged?: boolean
  outdatedScript?: boolean
  warning?: string
}

const LOCAL_DATA_FILE = path.resolve(process.cwd(), '.data', 'site-config.json')
const LOCAL_AUTH_FILE = path.resolve(process.cwd(), '.data', 'admin-auth.json')
const CONFIG_TTL_MS = 30 * 60 * 1000 // 30 minutos en RAM (SWR en segundo plano; /admin actualiza al instante)

let cachedConfig: SiteConfig | null = null
let cachedSignature: string | null = null
let configLoadedAt = 0
let saveEpoch = 0
let loadInFlight: Promise<SiteConfig> | null = null
let writeQueue: Promise<void> = Promise.resolve()
let currentStorage: ConfigStorageSource = 'default'
let lastSheetsError: string | null = null
let lastOutdatedScript = false
let cachedSpreadsheetUrl: string | null = null
let cachedHomeHtml: CachedHomeResponse | null = null

let cachedAuth: StoredAdminAuth | null = null
let authStorage: AuthStorageSource = 'none'
let authSaveEpoch = 0
let authWriteQueue: Promise<void> = Promise.resolve()

function configContentSignature(config: SiteConfig): string {
  return JSON.stringify({
    seo: config.seo,
    header: config.header,
    video: config.video,
    sections: config.sections,
    form: config.form
  })
}

function readLocalFileConfig(): SiteConfig | null {
  try {
    if (!existsSync(LOCAL_DATA_FILE)) return null
    const parsed = JSON.parse(readFileSync(LOCAL_DATA_FILE, 'utf8'))
    return sanitizeSiteConfig(parsed)
  } catch {
    return null
  }
}

function writeLocalFileConfig(config: SiteConfig): boolean {
  try {
    mkdirSync(path.dirname(LOCAL_DATA_FILE), { recursive: true })
    writeFileSync(LOCAL_DATA_FILE, JSON.stringify(config, null, 2) + '\n', 'utf8')
    return true
  } catch {
    return false
  }
}

function readLocalAuthFile(): StoredAdminAuth | null {
  try {
    if (!existsSync(LOCAL_AUTH_FILE)) return null
    const parsed = JSON.parse(readFileSync(LOCAL_AUTH_FILE, 'utf8'))
    return sanitizeStoredAdminAuth(parsed)
  } catch {
    return null
  }
}

function writeLocalAuthFile(auth: StoredAdminAuth): boolean {
  try {
    mkdirSync(path.dirname(LOCAL_AUTH_FILE), { recursive: true })
    writeFileSync(LOCAL_AUTH_FILE, JSON.stringify(auth, null, 2) + '\n', {
      encoding: 'utf8',
      mode: 0o600
    })
    return true
  } catch {
    return false
  }
}

export function getCachedHomeHtml(): CachedHomeResponse | null {
  return cachedHomeHtml
}

export function setCachedHomeHtml(entry: CachedHomeResponse): void {
  cachedHomeHtml = entry
}

export function invalidateHomeHtmlCache(): void {
  cachedHomeHtml = null
}

function startConfigLoad(): Promise<SiteConfig> {
  if (loadInFlight) {
    return loadInFlight
  }

  const startEpoch = saveEpoch
  const startAuthEpoch = authSaveEpoch
  loadInFlight = (async () => {
    try {
      const sheets = await readSiteConfigFromSheets()
      if (sheets.spreadsheetUrl) {
        cachedSpreadsheetUrl = sheets.spreadsheetUrl
      }

      // Sincroniza también la fila encriptada `auth` en el mismo viaje a ConfigSitio (0 peticiones extra).
      if (authSaveEpoch === startAuthEpoch) {
        if (sheets.auth) {
          cachedAuth = sheets.auth
          authStorage = sheets.mode === 'sheets-api' ? 'sheets-api' : 'sheets-webhook'
        } else if (!sheets.error && (authStorage === 'sheets-webhook' || authStorage === 'sheets-api')) {
          // Si borraron la fila `auth` en Google Sheets para recuperación, limpiamos la caché en RAM.
          cachedAuth = null
          authStorage = 'none'
        } else if (!cachedAuth) {
          const localAuth = readLocalAuthFile()
          if (localAuth) {
            cachedAuth = localAuth
            authStorage = 'local-file'
          }
        }
      }

      // Si mientras leíamos de Sheets se guardó una config nueva desde /admin, no pisamos la RAM.
      if (saveEpoch !== startEpoch && cachedConfig) {
        return cachedConfig
      }

      if (sheets.config) {
        const nextSig = configContentSignature(sheets.config)
        const changed = cachedSignature !== null && cachedSignature !== nextSig
        cachedConfig = sheets.config
        cachedSignature = nextSig
        configLoadedAt = Date.now()
        currentStorage = sheets.mode === 'sheets-api' ? 'sheets-api' : 'sheets-webhook'
        lastSheetsError = null
        lastOutdatedScript = false
        if (changed) {
          invalidateHomeHtmlCache()
        }
        return cachedConfig
      }

      if (sheets.error) {
        lastSheetsError = sheets.error
        lastOutdatedScript = Boolean(sheets.outdatedScript)
      } else {
        lastSheetsError = null
        lastOutdatedScript = false
      }

      // Si ya teníamos una configuración en RAM (SWR), la conservamos y posponemos el próximo intento.
      if (cachedConfig) {
        configLoadedAt = Date.now()
        return cachedConfig
      }

      const local = readLocalFileConfig()
      if (local) {
        cachedConfig = local
        cachedSignature = configContentSignature(local)
        configLoadedAt = Date.now()
        currentStorage = 'local-file'
        return cachedConfig
      }

      cachedConfig = cloneDefaultSiteConfig()
      cachedSignature = configContentSignature(cachedConfig)
      configLoadedAt = Date.now()
      currentStorage = 'default'
      return cachedConfig
    } finally {
      loadInFlight = null
    }
  })()

  return loadInFlight
}

export async function getSiteConfig(options?: { forceRefresh?: boolean }): Promise<SiteConfig> {
  const now = Date.now()
  if (!options?.forceRefresh && cachedConfig) {
    if (now - configLoadedAt < CONFIG_TTL_MS) {
      return cachedConfig
    }
    // Stale-while-revalidate: responde al instante desde RAM y refresca en segundo plano.
    void startConfigLoad().catch(() => {})
    return cachedConfig
  }

  return startConfigLoad()
}

export async function saveSiteConfig(raw: unknown): Promise<SaveConfigOutcome> {
  let outcome!: SaveConfigOutcome

  const run = async () => {
    const previous = await getSiteConfig()
    const sanitized = sanitizeSiteConfig(raw)
    const nextSig = configContentSignature(sanitized)
    const prevSig = cachedSignature ?? configContentSignature(previous)
    const alreadySynced = currentStorage === 'sheets-webhook' || currentStorage === 'sheets-api'
    const sheetsConfigured = getConfiguredMode() !== 'demo'

    // Evita escrituras redundantes en Google Sheets y re-renderizaciones si no cambió ningún contenido.
    if (nextSig === prevSig && (alreadySynced || !sheetsConfigured)) {
      outcome = {
        config: previous,
        storage: currentStorage,
        syncedToSheets: alreadySynced,
        unchanged: true
      }
      return
    }

    saveEpoch += 1
    sanitized.version = Math.max(previous.version + 1, sanitized.version)
    sanitized.updatedAt = new Date().toISOString()

    const sheetsResult = await saveSiteConfigToSheets(sanitized)
    let storage: ConfigStorageSource = 'default'
    let warning: string | undefined

    if (sheetsResult.ok) {
      storage = sheetsResult.mode === 'sheets-api' ? 'sheets-api' : 'sheets-webhook'
      if (sheetsResult.spreadsheetUrl) {
        cachedSpreadsheetUrl = sheetsResult.spreadsheetUrl
      }
      lastSheetsError = null
      lastOutdatedScript = false
      // Mantiene una copia local espejo en dev/local para arranque rápido si hace falta
      writeLocalFileConfig(sanitized)
    } else {
      lastSheetsError = sheetsResult.error || null
      lastOutdatedScript = Boolean(sheetsResult.outdatedScript)
      const savedLocal = writeLocalFileConfig(sanitized)
      storage = savedLocal ? 'local-file' : 'default'

      if (sheetsResult.mode === 'demo') {
        warning =
          'Guardado en caché local (.data/site-config.json). Configura Google Sheets en .env para sincronizar en la nube.'
      } else if (sheetsResult.outdatedScript) {
        warning =
          'Guardado localmente y activo en la web, pero tu Google Apps Script aún tiene la versión anterior. Pega el nuevo scripts/google-apps-script.gs y publica una "Nueva versión" para verlo en la pestaña ConfigSitio de Google Sheets.'
      } else {
        warning = `Guardado localmente y activo en la web, pero no se pudo sincronizar con Google Sheets: ${sheetsResult.error || 'error desconocido'}`
      }
    }

    cachedConfig = sanitized
    cachedSignature = nextSig
    configLoadedAt = Date.now()
    currentStorage = storage
    invalidateHomeHtmlCache()

    outcome = {
      config: sanitized,
      storage,
      syncedToSheets: sheetsResult.ok,
      unchanged: false,
      outdatedScript: sheetsResult.outdatedScript,
      ...(warning ? { warning } : {})
    }
  }

  // Serializa los guardados para evitar colisiones de versión y bloqueos simultáneos en Apps Script.
  const next = writeQueue.then(run, run)
  writeQueue = next.catch(() => {})
  await next
  return outcome
}

export async function resetSiteConfig(): Promise<SaveConfigOutcome> {
  return saveSiteConfig(cloneDefaultSiteConfig())
}

export async function getStoredAdminAuth(options?: {
  forceRefresh?: boolean
}): Promise<{ auth: StoredAdminAuth | null; storage: AuthStorageSource }> {
  await getSiteConfig(options)
  if (!cachedAuth) {
    const localAuth = readLocalAuthFile()
    if (localAuth && authStorage === 'none') {
      cachedAuth = localAuth
      authStorage = 'local-file'
    }
  }
  return { auth: cachedAuth, storage: authStorage }
}

export async function saveStoredAdminAuth(auth: StoredAdminAuth): Promise<SaveAdminAuthOutcome> {
  let outcome!: SaveAdminAuthOutcome

  const run = async () => {
    authSaveEpoch += 1
    const sheetsResult = await saveAdminAuthToSheets(auth)
    let storage: AuthStorageSource = 'none'
    let warning: string | undefined

    if (sheetsResult.ok) {
      storage = sheetsResult.mode === 'sheets-api' ? 'sheets-api' : 'sheets-webhook'
      writeLocalAuthFile(auth)
    } else {
      const savedLocal = writeLocalAuthFile(auth)
      storage = savedLocal ? 'local-file' : 'none'

      if (sheetsResult.mode === 'demo') {
        warning =
          'Contraseña encriptada guardada en archivo local (.data/admin-auth.json). Configura Google Sheets en .env para persistirla en la nube.'
      } else if (sheetsResult.outdatedScript) {
        warning =
          'Contraseña activa en este servidor, pero tu Google Apps Script aún no tiene la acción saveAuth. Pega el nuevo scripts/google-apps-script.gs y publica una "Nueva versión" para guardarla en ConfigSitio.'
      } else {
        warning = `Contraseña activa en este servidor, pero no se pudo guardar en Google Sheets: ${sheetsResult.error || 'error desconocido'}`
      }
    }

    cachedAuth = auth
    authStorage = storage

    outcome = {
      auth,
      storage,
      syncedToSheets: sheetsResult.ok,
      outdatedScript: sheetsResult.outdatedScript,
      ...(warning ? { warning } : {})
    }
  }

  const next = authWriteQueue.then(run, run)
  authWriteQueue = next.catch(() => {})
  await next
  return outcome
}

export async function getStoreDiagnostics() {
  const config = await getSiteConfig()
  return {
    version: config.version,
    updatedAt: config.updatedAt,
    storage: currentStorage,
    sheetsMode: getConfiguredMode(),
    syncedToSheets: currentStorage === 'sheets-webhook' || currentStorage === 'sheets-api',
    spreadsheetUrl: cachedSpreadsheetUrl ?? getEnvSpreadsheetUrl(),
    outdatedScript: lastOutdatedScript,
    lastSheetsError
  }
}
