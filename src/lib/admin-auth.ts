import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { getSecret } from 'astro:env/server'
import {
  getStoredAdminAuth,
  saveStoredAdminAuth,
  type AuthStorageSource
} from './site-store'

const SESSION_TTL_SECONDS = 12 * 60 * 60 // 12 horas
const DEV_FALLBACK_USER = 'admin'
const DEV_FALLBACK_PASS = 'admin1234'

// Clave efímera solo para desarrollo local si falta ADMIN_SESSION_SECRET en .env
let ephemeralDevSecret: string | null = null

export type AdminCredentialSource =
  | 'sheets-webhook'
  | 'sheets-api'
  | 'local-file'
  | 'env-hash'
  | 'env-plain'
  | 'dev-default'
  | 'unconfigured'

export interface AdminSession {
  user: string
  exp: number
  pwv: string
}

export interface AdminAuthStatus {
  configured: boolean
  usingDevFallback: boolean
  expectedUser: string
  source: AdminCredentialSource
  updatedAt: string | null
  syncedToSheets: boolean
}

export interface ChangePasswordResult {
  ok: boolean
  status: number
  message: string
  syncedToSheets?: boolean
  outdatedScript?: boolean
  warning?: string
  authStatus?: AdminAuthStatus
}

interface ActiveAuthResolution {
  configured: boolean
  usingDevFallback: boolean
  expectedUser: string
  source: AdminCredentialSource
  updatedAt: string | null
  passwordHash?: string
  plainPassword?: string
  pwv: string
}

function readSecret(name: string): string | undefined {
  return getSecret(name)?.trim() || process.env[name]?.trim() || undefined
}

function getSessionSecret(): string | null {
  const configured = readSecret('ADMIN_SESSION_SECRET')
  if (configured && configured.length >= 16) return configured

  const webhookFallback = readSecret('GOOGLE_SHEETS_WEBHOOK_SECRET')
  if (webhookFallback && webhookFallback.length >= 12) {
    return createHash('sha256').update(`admin-session:${webhookFallback}`).digest('hex')
  }

  const serviceKeyFallback = readSecret('GOOGLE_PRIVATE_KEY')
  if (serviceKeyFallback && serviceKeyFallback.length >= 32) {
    return createHash('sha256').update(`admin-session-sa:${serviceKeyFallback}`).digest('hex')
  }

  if (import.meta.env.DEV) {
    ephemeralDevSecret ??= randomBytes(32).toString('hex')
    return ephemeralDevSecret
  }
  return null
}

function computePasswordVersion(seed: string): string {
  return createHash('sha256').update(`pwv:${seed}`).digest('base64url').slice(0, 12)
}

function safeEqualText(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest()
  const hb = createHash('sha256').update(b).digest()
  return timingSafeEqual(ha, hb)
}

export function hashAdminPassword(password: string): string {
  const saltHex = randomBytes(16).toString('hex')
  const derivedHex = scryptSync(password, saltHex, 64).toString('hex')
  return `scrypt:${saltHex}:${derivedHex}`
}

function verifyScryptHash(password: string, stored: string): boolean {
  // Formato: scrypt:<saltHex>:<hashHex>
  const parts = stored.split(':')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  const [, saltHex, hashHex] = parts
  if (!saltHex || !hashHex) return false
  try {
    const expected = Buffer.from(hashHex, 'hex')
    const derived = scryptSync(password, saltHex, expected.length)
    return expected.length === derived.length && timingSafeEqual(expected, derived)
  } catch {
    return false
  }
}

export function validateNewPasswordPolicy(password: string): string | null {
  if (typeof password !== 'string') return 'Ingresa una nueva contraseña válida.'
  if (password.length < 8) return 'La nueva contraseña debe tener al menos 8 caracteres.'
  if (password.length > 128) return 'La nueva contraseña no puede superar los 128 caracteres.'
  if (!/[A-Z]/.test(password)) return 'Incluye al menos una letra mayúscula (A-Z).'
  if (!/[a-z]/.test(password)) return 'Incluye al menos una letra minúscula (a-z).'
  if (!/[0-9]/.test(password)) return 'Incluye al menos un número (0-9).'
  return null
}

function mapStorageToSource(storage: AuthStorageSource): AdminCredentialSource {
  if (storage === 'sheets-webhook' || storage === 'sheets-api' || storage === 'local-file') {
    return storage
  }
  return 'local-file'
}

async function resolveActiveAuth(): Promise<ActiveAuthResolution> {
  const envUser = readSecret('ADMIN_USER') || DEV_FALLBACK_USER
  const { auth: stored, storage } = await getStoredAdminAuth()

  if (stored) {
    return {
      configured: true,
      usingDevFallback: false,
      expectedUser: stored.username || envUser,
      source: mapStorageToSource(storage),
      updatedAt: stored.updatedAt,
      passwordHash: stored.passwordHash,
      pwv: computePasswordVersion(stored.passwordHash)
    }
  }

  const envHash = readSecret('ADMIN_PASSWORD_HASH')
  if (envHash) {
    return {
      configured: true,
      usingDevFallback: false,
      expectedUser: envUser,
      source: 'env-hash',
      updatedAt: null,
      passwordHash: envHash,
      pwv: computePasswordVersion(envHash)
    }
  }

  const envPlain = readSecret('ADMIN_PASSWORD')
  if (envPlain) {
    return {
      configured: true,
      usingDevFallback: false,
      expectedUser: envUser,
      source: 'env-plain',
      updatedAt: null,
      plainPassword: envPlain,
      pwv: computePasswordVersion(`plain:${envPlain}`)
    }
  }

  if (import.meta.env.DEV) {
    return {
      configured: true,
      usingDevFallback: true,
      expectedUser: envUser,
      source: 'dev-default',
      updatedAt: null,
      plainPassword: DEV_FALLBACK_PASS,
      pwv: computePasswordVersion(`dev:${DEV_FALLBACK_PASS}`)
    }
  }

  return {
    configured: false,
    usingDevFallback: false,
    expectedUser: envUser,
    source: 'unconfigured',
    updatedAt: null,
    pwv: ''
  }
}

function toPublicAuthStatus(res: ActiveAuthResolution): AdminAuthStatus {
  return {
    configured: res.configured,
    usingDevFallback: res.usingDevFallback,
    expectedUser: res.expectedUser,
    source: res.source,
    updatedAt: res.updatedAt,
    syncedToSheets: res.source === 'sheets-webhook' || res.source === 'sheets-api'
  }
}

function verifyPasswordAgainst(password: string, active: ActiveAuthResolution): boolean {
  if (!active.configured) return false
  if (active.passwordHash) {
    return verifyScryptHash(password, active.passwordHash)
  }
  if (active.plainPassword !== undefined) {
    return safeEqualText(password, active.plainPassword)
  }
  return false
}

export async function getAdminAuthStatus(): Promise<AdminAuthStatus> {
  return toPublicAuthStatus(await resolveActiveAuth())
}

export async function verifyAdminCredentials(username: string, password: string): Promise<boolean> {
  const active = await resolveActiveAuth()
  if (!active.configured) return false
  if (!safeEqualText(username.trim(), active.expectedUser)) return false
  return verifyPasswordAgainst(password, active)
}

export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string
): Promise<ChangePasswordResult> {
  const active = await resolveActiveAuth()
  if (!active.configured) {
    return { ok: false, status: 503, message: 'Autenticación de administrador no configurada.' }
  }

  if (!verifyPasswordAgainst(currentPassword, active)) {
    return { ok: false, status: 400, message: 'La contraseña actual es incorrecta.' }
  }

  const policyError = validateNewPasswordPolicy(newPassword)
  if (policyError) {
    return { ok: false, status: 400, message: policyError }
  }

  if (safeEqualText(currentPassword, newPassword)) {
    return {
      ok: false,
      status: 400,
      message: 'La nueva contraseña debe ser diferente a la actual.'
    }
  }

  const passwordHash = hashAdminPassword(newPassword)
  const record = {
    username: active.expectedUser,
    passwordHash,
    updatedAt: new Date().toISOString()
  }

  const saved = await saveStoredAdminAuth(record)
  const nextStatus = await getAdminAuthStatus()

  return {
    ok: true,
    status: 200,
    message: saved.syncedToSheets
      ? 'Contraseña actualizada y guardada encriptada (scrypt) en Google Sheets (ConfigSitio).'
      : 'Contraseña actualizada en este servidor.',
    syncedToSheets: saved.syncedToSheets,
    outdatedScript: Boolean(saved.outdatedScript),
    warning: saved.warning,
    authStatus: nextStatus
  }
}

export function isHttpsRequest(request: Request, url: URL): boolean {
  if (url.protocol === 'https:') return true
  const forwarded = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
  return forwarded === 'https'
}

export function cookieNameFor(isHttps: boolean): string {
  return isHttps ? '__Host-gob_admin' : 'gob_admin'
}

export async function createSessionCookieHeader(user: string, isHttps: boolean): Promise<string | null> {
  const secret = getSessionSecret()
  if (!secret) return null
  const active = await resolveActiveAuth()
  if (!active.configured) return null

  const payload: AdminSession = {
    user,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
    pwv: active.pwv
  }
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = createHmac('sha256', secret).update(encoded).digest('base64url')
  const token = `${encoded}.${sig}`

  const parts = [
    `${cookieNameFor(isHttps)}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`
  ]
  if (isHttps) parts.push('Secure')
  return parts.join('; ')
}

export function createClearCookieHeaders(isHttps: boolean): string[] {
  const headers: string[] = ['gob_admin=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0']
  if (isHttps) {
    headers.push('__Host-gob_admin=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0')
  }
  return headers
}

function parseCookieHeader(raw: string | null): Map<string, string> {
  const map = new Map<string, string>()
  if (!raw) return map
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const key = part.slice(0, idx).trim()
    const val = part.slice(idx + 1).trim()
    if (key) map.set(key, val)
  }
  return map
}

export async function verifyAdminSession(request: Request, url: URL): Promise<AdminSession | null> {
  const secret = getSessionSecret()
  if (!secret) return null

  const cookies = parseCookieHeader(request.headers.get('cookie'))
  const isHttps = isHttpsRequest(request, url)
  const token =
    cookies.get(cookieNameFor(isHttps)) || (!isHttps ? cookies.get('__Host-gob_admin') : undefined)
  if (!token) return null

  const dot = token.indexOf('.')
  if (dot <= 0) return null
  const encoded = token.slice(0, dot)
  const sig = token.slice(dot + 1)
  if (!encoded || !sig) return null

  const expectedSig = createHmac('sha256', secret).update(encoded).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expectedSig)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<AdminSession>
    if (typeof parsed.user !== 'string' || typeof parsed.exp !== 'number') return null
    if (parsed.exp <= Math.floor(Date.now() / 1000)) return null

    // Valida contra el hash activo: cambiar la contraseña revoca inmediatamente sesiones anteriores.
    const active = await resolveActiveAuth()
    if (!active.configured) return null
    if (typeof parsed.pwv !== 'string' || !safeEqualText(parsed.pwv, active.pwv)) return null
    if (!safeEqualText(parsed.user, active.expectedUser)) return null

    return { user: parsed.user, exp: parsed.exp, pwv: parsed.pwv }
  } catch {
    return null
  }
}

// Rate limit simple en memoria para evitar fuerza bruta en /api/admin/login y /api/admin/password
const loginAttempts = new Map<string, number[]>()
const LOGIN_WINDOW_MS = 15 * 60 * 1000
const LOGIN_MAX_ATTEMPTS = 10

const passwordAttempts = new Map<string, number[]>()
const PASSWORD_WINDOW_MS = 15 * 60 * 1000
const PASSWORD_MAX_ATTEMPTS = 5

function checkWindowLimit(
  store: Map<string, number[]>,
  key: string,
  windowMs: number,
  maxAttempts: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now()
  for (const [k, times] of store) {
    const fresh = times.filter((t) => now - t < windowMs)
    if (fresh.length === 0) store.delete(k)
    else store.set(k, fresh)
  }
  const existing = store.get(key) ?? []
  if (existing.length >= maxAttempts) {
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - existing[0])) / 1000))
    return { allowed: false, retryAfterSeconds }
  }
  return { allowed: true, retryAfterSeconds: 0 }
}

function recordWindowAttempt(store: Map<string, number[]>, key: string, windowMs: number): void {
  const now = Date.now()
  const existing = (store.get(key) ?? []).filter((t) => now - t < windowMs)
  existing.push(now)
  store.set(key, existing)
}

export function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSeconds: number } {
  return checkWindowLimit(loginAttempts, ip, LOGIN_WINDOW_MS, LOGIN_MAX_ATTEMPTS)
}

export function recordFailedLogin(ip: string): void {
  recordWindowAttempt(loginAttempts, ip, LOGIN_WINDOW_MS)
}

export function clearFailedLogins(ip: string): void {
  loginAttempts.delete(ip)
}

export function checkPasswordChangeRateLimit(key: string): { allowed: boolean; retryAfterSeconds: number } {
  return checkWindowLimit(passwordAttempts, key, PASSWORD_WINDOW_MS, PASSWORD_MAX_ATTEMPTS)
}

export function recordFailedPasswordChange(key: string): void {
  recordWindowAttempt(passwordAttempts, key, PASSWORD_WINDOW_MS)
}

export function clearFailedPasswordChanges(key: string): void {
  passwordAttempts.delete(key)
}
