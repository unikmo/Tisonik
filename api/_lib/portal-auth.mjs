import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { z } from 'zod'
import { isSameSiteRequest } from './http.mjs'
import { clientKey, overLimit } from './rate-limit.mjs'
import { loadMemberships } from './portal-data.mjs'

const scryptAsync = promisify(scrypt)
const SCRYPT_N = 16384
const SCRYPT_R = 8
const SCRYPT_P = 1
const SCRYPT_KEYLEN = 64
const SCRYPT_MAXMEM = 64 * 1024 * 1024

export const PORTAL_COOKIE = 'tsk_portal'
export const PORTAL_SESSION_MS = 12 * 60 * 60 * 1000
export const DUMMY_PASSWORD_HASH = `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${'00'.repeat(16)}$${'00'.repeat(SCRYPT_KEYLEN)}`

const credentialsSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(200),
}).strict()

export async function hashPassword(password) {
  const salt = randomBytes(16)
  const hash = await scryptAsync(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM })
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${hash.toString('hex')}`
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const [, n, r, p, saltHex, hashHex] = parts
  if (Number(n) !== SCRYPT_N || Number(r) !== SCRYPT_R || Number(p) !== SCRYPT_P) return false
  if (!/^[0-9a-f]+$/i.test(saltHex) || !/^[0-9a-f]+$/i.test(hashHex)) return false
  const expected = Buffer.from(hashHex, 'hex')
  if (expected.length !== SCRYPT_KEYLEN) return false
  const actual = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT_MAXMEM,
  })
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export function portalSessionSecret() {
  const secret = process.env.PORTAL_SESSION_SECRET || ''
  return secret.length >= 32 ? secret : null
}

export function hashPortalToken(token, secret) {
  return createHmac('sha256', secret).update(token).digest('hex')
}

export function requestIsSecure(request) {
  const forwarded = String(request.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase()
  if (forwarded) return forwarded === 'https'
  return Boolean(request.socket?.encrypted)
}

export function portalSessionCookie(token, { maxAge, secure }) {
  const parts = [`${PORTAL_COOKIE}=${token}`, `Max-Age=${maxAge}`, 'Path=/api', 'HttpOnly', 'SameSite=Strict']
  if (secure) parts.push('Secure')
  return parts.join('; ')
}

export function readCookie(request, name) {
  const match = String(request.headers?.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))
  if (!match) return ''
  try {
    return decodeURIComponent(match.slice(name.length + 1))
  } catch {
    return ''
  }
}

export function portalTokenFromRequest(request) {
  const token = readCookie(request, PORTAL_COOKIE)
  if (token.length < 20 || token.length > 200) return ''
  return token
}

export async function readPortalUser(database, request) {
  const token = portalTokenFromRequest(request)
  const secret = portalSessionSecret()
  if (!token || !secret) return null
  const tokenHash = hashPortalToken(token, secret)
  const { data: session, error } = await database.from('portal_sessions').select('user_id, expires_at').eq('token_hash', tokenHash).maybeSingle()
  if (error) throw error
  if (!session) return null
  if (!Number.isFinite(Date.parse(session.expires_at)) || Date.parse(session.expires_at) <= Date.now()) {
    await database.from('portal_sessions').delete().eq('token_hash', tokenHash)
    return null
  }
  const { data: user, error: userError } = await database.from('users').select('id, email').eq('id', session.user_id).maybeSingle()
  if (userError) throw userError
  return user || null
}

export async function performLogin(database, request, body) {
  if (!isSameSiteRequest(request)) return { status: 403, body: { error: 'origin_not_allowed' } }
  const secret = portalSessionSecret()
  if (!secret) return { status: 503, body: { error: 'portal_unavailable' } }
  const parsed = credentialsSchema.safeParse(body)
  if (!parsed.success) return { status: 400, body: { error: 'invalid_request' } }
  const email = parsed.data.email.toLowerCase()
  const emailBucket = `portal-login:${createHash('sha256').update(email).digest('hex').slice(0, 32)}`
  if (await overLimit(database, emailBucket, 900, 8) || await overLimit(database, `portal-login-ip:${clientKey(request)}`, 900, 40)) {
    return { status: 429, body: { error: 'too_many_attempts' } }
  }
  const { data: user, error } = await database.from('users').select('id, email, password_hash').eq('email', email).maybeSingle()
  if (error) throw error
  const accepted = await verifyPassword(parsed.data.password, user?.password_hash || DUMMY_PASSWORD_HASH)
  if (!user || !accepted) return { status: 401, body: { error: 'invalid_credentials' } }
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + PORTAL_SESSION_MS).toISOString()
  const { error: insertError } = await database.from('portal_sessions').insert({
    token_hash: hashPortalToken(token, secret),
    user_id: user.id,
    expires_at: expiresAt,
  })
  if (insertError) throw insertError
  const memberships = await loadMemberships(database, user.id)
  return {
    status: 200,
    body: { authenticated: true, user: { id: user.id, email: user.email }, memberships },
    cookie: portalSessionCookie(token, { maxAge: Math.floor(PORTAL_SESSION_MS / 1000), secure: requestIsSecure(request) }),
  }
}

export async function performLogout(database, request) {
  if (!isSameSiteRequest(request)) return { status: 403, body: { error: 'origin_not_allowed' } }
  const token = portalTokenFromRequest(request)
  const secret = portalSessionSecret()
  if (token && secret) {
    const { error } = await database.from('portal_sessions').delete().eq('token_hash', hashPortalToken(token, secret))
    if (error) throw error
  }
  return {
    status: 200,
    body: { authenticated: false },
    cookie: portalSessionCookie('', { maxAge: 0, secure: requestIsSecure(request) }),
  }
}

export async function currentSession(database, request) {
  const user = await readPortalUser(database, request)
  if (!user) return { status: 200, body: { authenticated: false } }
  const memberships = await loadMemberships(database, user.id)
  return { status: 200, body: { authenticated: true, user, memberships } }
}
