import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { getSecret } from 'astro:env/server'

const SESSION_TTL_SECONDS = 12 * 60 * 60 // 12 horas
const DEV_FALLBACK_USER = 'admin'
const DEV_FALLBACK_PASS = 'admin1234'

// Clave efímera solo para desarrollo local si falta ADMIN_SESSION_SECRET en .env
let ephemeralDevSecret: string | null = null

export interface AdminSession {
  user: string
  exp: number
}

function readSecret(name: string): string | undefined {
  return getSecret(name)?.trim() || process.env[name]?.trim() || undefined
}

function getSessionSecret(): string | null {
  const configured = readSecret('ADMIN_SESSION_SECRET')
  if (configured && configured.length >= 16) return configured
  const webhookFallback = readSecret('GOOGLE_SHEETS_WEBHOOK_SECRET')
  if (webhookFallback && webhookFallback.length >= 16) {
    return createHash('sha256').update(`admin-session:${webhookFallback}`).digest('hex')
  }
  if (import.meta.env.DEV) {
    ephemeralDevSecret ??= randomBytes(32).toString('hex')
    return ephemeralDevSecret
  }
  return null
}

export function getAdminAuthStatus(): {
  configured: boolean
  usingDevFallback: boolean
  expectedUser: string
} {
  const hasPass = Boolean(readSecret('ADMIN_PASSWORD_HASH') || readSecret('ADMIN_PASSWORD'))
  const expectedUser = readSecret('ADMIN_USER') || DEV_FALLBACK_USER
  if (hasPass) {
    return { configured: true, usingDevFallback: false, expectedUser }
  }
  if (import.meta.env.DEV) {
    return { configured: true, usingDevFallback: true, expectedUser }
  }
  return { configured: false, usingDevFallback: false, expectedUser }
}

function safeEqualText(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest()
  const hb = createHash('sha256').update(b).digest()
  return timingSafeEqual(ha, hb)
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

export function verifyAdminCredentials(username: string, password: string): boolean {
  const status = getAdminAuthStatus()
  if (!status.configured) return false
  if (!safeEqualText(username.trim(), status.expectedUser)) return false

  const storedHash = readSecret('ADMIN_PASSWORD_HASH')
  if (storedHash) {
    return verifyScryptHash(password, storedHash)
  }

  const plainPassword = readSecret('ADMIN_PASSWORD')
  if (plainPassword) {
    return safeEqualText(password, plainPassword)
  }

  if (status.usingDevFallback) {
    return safeEqualText(password, DEV_FALLBACK_PASS)
  }

  return false
}

export function isHttpsRequest(request: Request, url: URL): boolean {
  if (url.protocol === 'https:') return true
  const forwarded = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
  return forwarded === 'https'
}

export function cookieNameFor(isHttps: boolean): string {
  return isHttps ? '__Host-gob_admin' : 'gob_admin'
}

export function createSessionCookieHeader(user: string, isHttps: boolean): string | null {
  const secret = getSessionSecret()
  if (!secret) return null

  const payload: AdminSession = {
    user,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS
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
  const headers: string[] = [
    'gob_admin=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'
  ]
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

export function verifyAdminSession(request: Request, url: URL): AdminSession | null {
  const secret = getSessionSecret()
  if (!secret) return null

  const cookies = parseCookieHeader(request.headers.get('cookie'))
  const isHttps = isHttpsRequest(request, url)
  const token = cookies.get(cookieNameFor(isHttps)) || (!isHttps ? cookies.get('__Host-gob_admin') : undefined)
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
    return { user: parsed.user, exp: parsed.exp }
  } catch {
    return null
  }
}

// Rate limit simple en memoria para evitar fuerza bruta en /api/admin/login
const loginAttempts = new Map<string, number[]>()
const LOGIN_WINDOW_MS = 15 * 60 * 1000
const LOGIN_MAX_ATTEMPTS = 10

export function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now()
  for (const [key, times] of loginAttempts) {
    const fresh = times.filter((t) => now - t < LOGIN_WINDOW_MS)
    if (fresh.length === 0) loginAttempts.delete(key)
    else loginAttempts.set(key, fresh)
  }
  const existing = loginAttempts.get(ip) ?? []
  if (existing.length >= LOGIN_MAX_ATTEMPTS) {
    const retryAfterSeconds = Math.max(1, Math.ceil((LOGIN_WINDOW_MS - (now - existing[0])) / 1000))
    return { allowed: false, retryAfterSeconds }
  }
  return { allowed: true, retryAfterSeconds: 0 }
}

export function recordFailedLogin(ip: string): void {
  const now = Date.now()
  const existing = (loginAttempts.get(ip) ?? []).filter((t) => now - t < LOGIN_WINDOW_MS)
  existing.push(now)
  loginAttempts.set(ip, existing)
}

export function clearFailedLogins(ip: string): void {
  loginAttempts.delete(ip)
}
