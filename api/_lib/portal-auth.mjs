import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { z } from 'zod'
import { isSameSiteRequest } from './http.mjs'
import { clientKey, overLimit } from './rate-limit.mjs'
import { loadMemberships } from './portal-data.mjs'
import { notifyAdmin } from './admin-alert.mjs'
import { sendMail } from './mail.mjs'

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

const registerSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(200),
  name: z.string().trim().min(2).max(120),
}).strict()

const verifySchema = z.object({
  email: z.string().trim().email().max(254).optional(),
  code: z.string().trim().regex(/^\d{6}$/).optional(),
  token: z.string().trim().min(20).max(200).optional(),
}).strict()

const VERIFICATION_MS = 24 * 60 * 60 * 1000
const publicOrigin = () => String(process.env.TISONIK_PUBLIC_ORIGIN || 'https://tisonik.com').replace(/\/$/, '')

export function hashVerificationSecret(value) {
  return createHash('sha256').update(String(value)).digest('hex')
}

export function createVerificationChallenge() {
  const token = randomBytes(32).toString('base64url')
  const code = String(randomBytes(4).readUInt32BE(0) % 1_000_000).padStart(6, '0')
  return {
    token,
    code,
    tokenHash: hashVerificationSecret(token),
    codeHash: hashVerificationSecret(code),
    expiresAt: new Date(Date.now() + VERIFICATION_MS).toISOString(),
  }
}

async function sendVerificationEmail(user, challenge) {
  const link = `${publicOrigin()}/portal/?verify=${encodeURIComponent(challenge.token)}`
  await sendMail({
    to: user.email,
    subject: 'Verify your Tisonik account',
    text: [
      `Hello ${user.display_name || user.email},`,
      '',
      'Confirm this email to activate your Tisonik account.',
      `Open this link: ${link}`,
      `Or enter this 6-digit code: ${challenge.code}`,
      '',
      'The link and code expire in 24 hours.',
    ].join('\n'),
    logScope: 'account-verification-delivery-failed',
  })
}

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
  const { data: user, error: userError } = await database.from('users').select('id, email, email_verified_at').eq('id', session.user_id).maybeSingle()
  if (userError) throw userError
  if (!user?.email_verified_at) return null
  return { id: user.id, email: user.email }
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
  const { data: user, error } = await database.from('users').select('id, email, password_hash, email_verified_at, display_name').eq('email', email).maybeSingle()
  if (error) throw error
  const accepted = await verifyPassword(parsed.data.password, user?.password_hash || DUMMY_PASSWORD_HASH)
  if (!user || !accepted) return { status: 401, body: { error: 'invalid_credentials' } }
  if (!user.email_verified_at) return { status: 403, body: { error: 'email_unverified' } }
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

export async function performRegister(database, request, body) {
  if (!isSameSiteRequest(request)) return { status: 403, body: { error: 'origin_not_allowed' } }
  const parsed = registerSchema.safeParse(body)
  if (!parsed.success) return { status: 400, body: { error: 'invalid_request' } }
  if (!/[A-Za-z]/.test(parsed.data.password) || !/\d/.test(parsed.data.password)) {
    return { status: 400, body: { error: 'invalid_request' } }
  }
  const email = parsed.data.email.toLowerCase()
  if (await overLimit(database, `portal-register:${clientKey(request)}`, 900, 8)) {
    return { status: 429, body: { error: 'too_many_attempts' } }
  }
  const { data: existing, error: existingError } = await database.from('users').select('id, email_verified_at').eq('email', email).maybeSingle()
  if (existingError) throw existingError
  if (existing?.email_verified_at) return { status: 409, body: { error: 'account_exists' } }

  const challenge = createVerificationChallenge()
  const passwordHash = await hashPassword(parsed.data.password)
  const record = {
    email,
    password_hash: passwordHash,
    display_name: parsed.data.name,
    email_verified_at: null,
    verification_token_hash: challenge.tokenHash,
    verification_code_hash: challenge.codeHash,
    verification_expires_at: challenge.expiresAt,
  }
  let userId = existing?.id
  if (existing) {
    const { error } = await database.from('users').update(record).eq('id', existing.id)
    if (error) throw error
  } else {
    const { data, error } = await database.from('users').insert(record).select('id').single()
    if (error) throw error
    userId = data.id
  }

  void sendVerificationEmail({ email, display_name: parsed.data.name }, challenge)
  notifyAdmin({
    eventType: 'Registration',
    userName: parsed.data.name,
    userEmail: email,
    timestamp: new Date().toISOString(),
    details: `Account id: ${userId}\nStatus: pending email verification`,
    actionTaken: 'Account created inactive. Verification email queued.',
  })
  return { status: 201, body: { pendingVerification: true } }
}

export async function performVerify(database, request, body) {
  if (request.method !== 'GET' && !isSameSiteRequest(request)) return { status: 403, body: { error: 'origin_not_allowed' } }
  const source = request.method === 'GET' ? { token: String(request.query?.token || request.query?.verify || '') } : body
  const parsed = verifySchema.safeParse(source)
  if (!parsed.success) return { status: 400, body: { error: 'invalid_request' } }
  if (await overLimit(database, `portal-verify:${clientKey(request)}`, 900, 20)) {
    return { status: 429, body: { error: 'too_many_attempts' } }
  }

  let user = null
  if (parsed.data.token) {
    const { data, error } = await database.from('users').select('id, email, display_name, email_verified_at, verification_token_hash, verification_expires_at').eq('verification_token_hash', hashVerificationSecret(parsed.data.token)).maybeSingle()
    if (error) throw error
    user = data
  } else if (parsed.data.email && parsed.data.code) {
    const { data, error } = await database.from('users').select('id, email, display_name, email_verified_at, verification_code_hash, verification_expires_at').eq('email', parsed.data.email.toLowerCase()).maybeSingle()
    if (error) throw error
    if (data?.verification_code_hash === hashVerificationSecret(parsed.data.code)) user = data
  }
  if (!user) return { status: 400, body: { error: 'invalid_verification' } }
  if (user.email_verified_at) return { status: 200, body: { verified: true } }
  if (!Number.isFinite(Date.parse(user.verification_expires_at)) || Date.parse(user.verification_expires_at) <= Date.now()) {
    return { status: 400, body: { error: 'verification_expired' } }
  }
  const { error: updateError } = await database.from('users').update({
    email_verified_at: new Date().toISOString(),
    verification_token_hash: null,
    verification_code_hash: null,
    verification_expires_at: null,
  }).eq('id', user.id)
  if (updateError) throw updateError
  return { status: 200, body: { verified: true } }
}

export async function performResendVerification(database, request, body) {
  if (!isSameSiteRequest(request)) return { status: 403, body: { error: 'origin_not_allowed' } }
  const parsed = credentialsSchema.pick({ email: true }).safeParse({ email: body?.email })
  if (!parsed.success) return { status: 400, body: { error: 'invalid_request' } }
  const email = parsed.data.email.toLowerCase()
  if (await overLimit(database, `portal-resend:${clientKey(request)}`, 900, 6)) {
    return { status: 429, body: { error: 'too_many_attempts' } }
  }
  const { data: user, error } = await database.from('users').select('id, email, display_name, email_verified_at').eq('email', email).maybeSingle()
  if (error) throw error
  if (user && !user.email_verified_at) {
    const challenge = createVerificationChallenge()
    const { error: updateError } = await database.from('users').update({
      verification_token_hash: challenge.tokenHash,
      verification_code_hash: challenge.codeHash,
      verification_expires_at: challenge.expiresAt,
    }).eq('id', user.id)
    if (updateError) throw updateError
    void sendVerificationEmail(user, challenge)
  }
  return { status: 200, body: { pendingVerification: true } }
}

export async function currentSession(database, request) {
  const user = await readPortalUser(database, request)
  if (!user) return { status: 200, body: { authenticated: false } }
  const memberships = await loadMemberships(database, user.id)
  return { status: 200, body: { authenticated: true, user, memberships } }
}
