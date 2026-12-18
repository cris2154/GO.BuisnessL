import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  getConfiguredMode,
  readSiteConfigFromSheets,
  saveSiteConfigToSheets
} from './google-sheets'
import { cloneDefaultSiteConfig, sanitizeSiteConfig, type SiteConfig } from './site-config'

export type ConfigStorageSource = 'sheets-webhook' | 'sheets-api' | 'local-file' | 'default'

export interface CachedHomeResponse {
  html: Buffer
  etag: string
  csp: string | null
  version: number
}

export interface SaveConfigOutcome {
  config: SiteConfig
  storage: ConfigStorageSource
  syncedToSheets: boolean
  outdatedScript?: boolean
  warning?: string
}

const LOCAL_DATA_FILE = path.resolve(process.cwd(), '.data', 'site-config.json')
const CONFIG_TTL_MS = 5 * 60 * 1000 // 5 minutos en RAM (se invalida al instante al guardar)

let cachedConfig: SiteConfig | null = null
let configLoadedAt = 0
let loadInFlight: Promise<SiteConfig> | null = null
let currentStorage: ConfigStorageSource = 'default'
let lastSheetsError: string | null = null
let lastOutdatedScript = false
let cachedHomeHtml: CachedHomeResponse | null = null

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

export function getCachedHomeHtml(): CachedHomeResponse | null {
  return cachedHomeHtml
}

export function setCachedHomeHtml(entry: CachedHomeResponse): void {
  cachedHomeHtml = entry
}

export function invalidateHomeHtmlCache(): void {
  cachedHomeHtml = null
}

export async function getSiteConfig(options?: { forceRefresh?: boolean }): Promise<SiteConfig> {
  const now = Date.now()
  if (!options?.forceRefresh && cachedConfig && now - configLoadedAt < CONFIG_TTL_MS) {
    return cachedConfig
  }

  if (loadInFlight) {
    return loadInFlight
  }

  loadInFlight = (async () => {
    try {
      const sheets = await readSiteConfigFromSheets()
      if (sheets.config) {
        cachedConfig = sheets.config
        configLoadedAt = Date.now()
        currentStorage = sheets.mode === 'sheets-api' ? 'sheets-api' : 'sheets-webhook'
        lastSheetsError = null
        lastOutdatedScript = false
        return cachedConfig
      }

      if (sheets.error) {
        lastSheetsError = sheets.error
        lastOutdatedScript = Boolean(sheets.outdatedScript)
      } else {
        lastSheetsError = null
        lastOutdatedScript = false
      }

      const local = readLocalFileConfig()
      if (local) {
        cachedConfig = local
        configLoadedAt = Date.now()
        currentStorage = 'local-file'
        return cachedConfig
      }

      cachedConfig = cloneDefaultSiteConfig()
      configLoadedAt = Date.now()
      currentStorage = 'default'
      return cachedConfig
    } finally {
      loadInFlight = null
    }
  })()

  return loadInFlight
}

export async function saveSiteConfig(raw: unknown): Promise<SaveConfigOutcome> {
  const previous = await getSiteConfig()
  const sanitized = sanitizeSiteConfig(raw)
  sanitized.version = Math.max(previous.version + 1, sanitized.version)
  sanitized.updatedAt = new Date().toISOString()

  const sheetsResult = await saveSiteConfigToSheets(sanitized)
  let storage: ConfigStorageSource = 'default'
  let warning: string | undefined

  if (sheetsResult.ok) {
    storage = sheetsResult.mode === 'sheets-api' ? 'sheets-api' : 'sheets-webhook'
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
  configLoadedAt = Date.now()
  currentStorage = storage
  invalidateHomeHtmlCache()

  return {
    config: sanitized,
    storage,
    syncedToSheets: sheetsResult.ok,
    outdatedScript: sheetsResult.outdatedScript,
    ...(warning ? { warning } : {})
  }
}

export async function resetSiteConfig(): Promise<SaveConfigOutcome> {
  return saveSiteConfig(cloneDefaultSiteConfig())
}

export async function getStoreDiagnostics() {
  const config = await getSiteConfig()
  return {
    version: config.version,
    updatedAt: config.updatedAt,
    storage: currentStorage,
    sheetsMode: getConfiguredMode(),
    syncedToSheets: currentStorage === 'sheets-webhook' || currentStorage === 'sheets-api',
    outdatedScript: lastOutdatedScript,
    lastSheetsError
  }
}
