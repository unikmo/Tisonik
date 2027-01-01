import assert from 'node:assert/strict'
import { hashPassword, hashPortalToken, performLogin, performLogout, currentSession, verifyPassword, PORTAL_COOKIE, DUMMY_PASSWORD_HASH } from '../api/_lib/portal-auth.mjs'
import { loadOverview, loadStays, saveConfiguration } from '../api/_lib/portal-data.mjs'
import { createApiServer } from '../server/api-server.mjs'

process.env.PORTAL_SESSION_SECRET = 'portal-session-secret-for-tests-32'
const secret = process.env.PORTAL_SESSION_SECRET
const tenantA = '11111111-1111-4111-8111-111111111111'
const tenantB = '22222222-2222-4222-8222-222222222222'
const adminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const viewerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const analystId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const password = 'correct horse battery'
const passwordHash = await hashPassword(password)
const otherHash = await hashPassword(password)
assert.notEqual(passwordHash, otherHash)
assert.ok(passwordHash.length > 20)
assert.equal(await verifyPassword(password, passwordHash), true)
assert.equal(await verifyPassword('wrong horse battery', passwordHash), false)
assert.equal(passwordHash.includes(password), false)
assert.equal(DUMMY_PASSWORD_HASH.startsWith('scrypt$'), true)

const seen = []
const database = memoryDatabase({
  users: [
    { id: adminId, email: 'admin@example.com', password_hash: passwordHash, email_verified_at: '2026-01-01T00:00:00.000Z' },
    { id: viewerId, email: 'viewer@example.com', password_hash: passwordHash, email_verified_at: '2026-01-01T00:00:00.000Z' },
    { id: analystId, email: 'analyst@example.com', password_hash: passwordHash, email_verified_at: '2026-01-01T00:00:00.000Z' },
  ],
  tenants: [
    { id: tenantA, name: 'Harbor', minimum_reporting_group: 20 },
    { id: tenantB, name: 'Other', minimum_reporting_group: 25 },
  ],
  memberships: [
    { tenant_id: tenantA, user_id: adminId, role: 'tisonik_admin', created_at: '2026-01-01T00:00:00.000Z' },
    { tenant_id: tenantA, user_id: viewerId, role: 'operator_viewer', created_at: '2026-01-02T00:00:00.000Z' },
    { tenant_id: tenantA, user_id: analystId, role: 'operator_analyst', created_at: '2026-01-03T00:00:00.000Z' },
    { tenant_id: tenantB, user_id: adminId, role: 'operator_admin', created_at: '2026-02-01T00:00:00.000Z' },
  ],
  tenant_product_configuration: [],
  aggregate_reports: [
    { id: 'report-1', tenant_id: tenantA, period_start: '2026-11-01', period_end: '2026-11-16', received_at: '2026-11-17T00:00:00.000Z', minimum_group_applied: 20, privacy_gateway_version: '1' },
    { id: 'report-secret', tenant_id: tenantB, period_start: '2026-10-01', period_end: '2026-10-16', received_at: '2026-10-17T00:00:00.000Z', minimum_group_applied: 20, privacy_gateway_version: '1' },
  ],
  aggregate_metrics: [{ report_id: 'report-1', metric: 'eligible_guests', dimension: 'overall', count_value: 42, numeric_value: null, currency: null }],
  pilot_requests: [{ id: 'enquiry-1', name: 'Ada', work_email: 'ada@example.com', company: 'Secret enquiry co', role_title: null, message: 'Secret enquiry text', status: 'new', created_at: '2026-12-01T00:00:00.000Z' }],
  portal_sessions: [],
  hotel_stay_settings: [{ tenant_id: tenantA, venue_type: 'hotel', hotel_name: 'Harbor', unikmo_hotel_id: 'HARBOR', reception_email: null, manager_email: null, default_window_days: 14, welcome_video_url: null, welcome_from_name: null, welcome_from_role: null, welcome_note: null, discover_items: [], crew_items: [], activity_items: [] }],
  hotel_stays: [{ id: 'stay-1', tenant_id: tenantA, booking_ref: 'BK-1', code_digest: 'a'.repeat(64), room: '12', guest_label: 'Ann', valid_from: '2026-11-01', valid_to: '2026-11-16', window_days: 14, status: 'active', app_sessions: 1, card_sessions: 0, created_at: '2026-11-01T00:00:00.000Z' }],
  hotel_stay_submissions: [],
  stay_live_ratings: [],
  stay_live_answers: [],
}, name => seen.push(name))

const request = (headers = {}) => ({ headers: { origin: 'https://tisonik.com', host: 'tisonik.com', ...headers } })
const rejected = await performLogin(database, request({ origin: 'https://evil.example' }), { email: 'admin@example.com', password })
assert.equal(rejected.status, 403)
assert.equal(database.tables.portal_sessions.length, 0)

const unknown = await performLogin(database, request(), { email: 'missing@example.com', password })
assert.equal(unknown.status, 401)
assert.equal(unknown.body.error, 'invalid_credentials')
const wrong = await performLogin(database, request(), { email: 'admin@example.com', password: 'not-the-password' })
assert.equal(wrong.status, 401)
assert.equal(database.tables.portal_sessions.length, 0)

database.tables.users.push({ id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', email: 'pending@example.com', password_hash: passwordHash, email_verified_at: null })
const unverified = await performLogin(database, request(), { email: 'pending@example.com', password })
assert.equal(unverified.status, 403)
assert.equal(unverified.body.error, 'email_unverified')
assert.equal(database.tables.portal_sessions.length, 0)

const login = await performLogin(database, request({ 'x-forwarded-proto': 'https' }), { email: 'Admin@Example.com', password })
assert.equal(login.status, 200)
assert.equal(login.body.user.email, 'admin@example.com')
assert.equal(login.body.memberships[0].tenants.name, 'Harbor')
assert.match(login.cookie, new RegExp(`^${PORTAL_COOKIE}=`))
assert.match(login.cookie, /HttpOnly/)
assert.match(login.cookie, /SameSite=Strict/)
assert.match(login.cookie, /Secure/)
assert.match(login.cookie, /Path=\/api/)
const token = login.cookie.split(';')[0].slice(PORTAL_COOKIE.length + 1)
assert.notEqual(database.tables.portal_sessions[0].token_hash, token)
assert.equal(database.tables.portal_sessions[0].token_hash, hashPortalToken(token, secret))
assert.doesNotMatch(JSON.stringify(database.tables.portal_sessions), /password/i)

const plain = await performLogin(database, request(), { email: 'viewer@example.com', password })
assert.doesNotMatch(plain.cookie, /Secure/)
assert.match(plain.cookie, /HttpOnly; SameSite=Strict/)

const session = await currentSession(database, request({ cookie: `${PORTAL_COOKIE}=${token}` }))
assert.equal(session.body.authenticated, true)
assert.equal(session.body.user.id, adminId)

seen.length = 0
const overview = await loadOverview(database, adminId)
assert.equal(overview.enquiries.length, 1)
assert.equal(overview.enquiries[0].message, 'Secret enquiry text')
assert.equal(overview.reports[0].period_end, '2026-11-16')
assert.equal(overview.metrics[0].count_value, 42)
assert.ok(seen.includes('pilot_requests'))

seen.length = 0
const analyst = await loadOverview(database, analystId)
assert.equal(analyst.enquiries, null)
assert.equal(JSON.stringify(analyst).includes('Secret enquiry'), false)
assert.ok(!seen.includes('pilot_requests'))
assert.ok(analyst.reports.every(report => report.tenant_id === undefined))

const viewerSave = await saveConfiguration(database, viewerId, configuration(tenantA), request())
assert.equal(viewerSave.status, 403)
const crossSave = await saveConfiguration(database, viewerId, configuration(tenantB), request())
assert.equal(crossSave.status, 403)
const evilSave = await saveConfiguration(database, adminId, configuration(tenantA), request({ origin: 'https://evil.example' }))
assert.equal(evilSave.status, 403)
const saved = await saveConfiguration(database, adminId, configuration(tenantA), request())
assert.equal(saved.status, 200)
assert.equal(database.tables.tenant_product_configuration[0].tenant_id, tenantA)
assert.equal(database.tables.tenant_product_configuration[0].product_name, 'Harbor Connect')

const stranger = await loadStays(database, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', tenantA)
assert.equal(stranger.status, 403)
const badTenant = await loadStays(database, adminId, 'not-a-uuid')
assert.equal(badTenant.status, 400)
const stays = await loadStays(database, viewerId, tenantA)
assert.equal(stays.status, 200)
assert.equal(stays.body.stays[0].booking_ref, 'BK-1')
assert.equal(stays.body.stays[0].code_digest, undefined)
assert.equal(JSON.stringify(stays.body).includes('a'.repeat(64)), false)
assert.equal(stays.body.settings.hotel_name, 'Harbor')

database.tables.portal_sessions[0].expires_at = '2020-01-01T00:00:00.000Z'
const expired = await currentSession(database, request({ cookie: `${PORTAL_COOKIE}=${token}` }))
assert.equal(expired.body.authenticated, false)
assert.equal(database.tables.portal_sessions.some(row => row.user_id === adminId && row.expires_at.startsWith('2020')), false)

const viewerLogin = plain
const viewerToken = viewerLogin.cookie.split(';')[0].slice(PORTAL_COOKIE.length + 1)
const loggedOut = await performLogout(database, request({ cookie: `${PORTAL_COOKIE}=${viewerToken}` }))
assert.equal(loggedOut.status, 200)
assert.match(loggedOut.cookie, /Max-Age=0/)
assert.equal(database.tables.portal_sessions.some(row => row.user_id === viewerId), false)

database.rpcMode = 'blocked'
const limited = await performLogin(database, request(), { email: 'admin@example.com', password })
assert.equal(limited.status, 429)
assert.equal(limited.body.error, 'too_many_attempts')

await routeChecks()
console.log('portal auth and authorization checks passed')

async function routeChecks() {
  const previousUrl = process.env.DATABASE_URL
  delete process.env.DATABASE_URL
  const { server } = await createApiServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = server.address().port
  const call = async (method, path, { headers = {}, body } = {}) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { origin: 'https://tisonik.com', ...headers, ...(body ? { 'content-type': 'application/json' } : {}) },
      body,
    })
    const text = await response.text()
    let json = null
    try { json = JSON.parse(text) } catch { json = null }
    return { status: response.status, json, cookie: response.headers.get('set-cookie') || '' }
  }
  try {
    const session = await call('GET', '/api/portal/session')
    assert.equal(session.status, 200)
    assert.deepEqual(session.json, { authenticated: false })
    assert.equal((await call('GET', '/api/portal/overview')).status, 401)
    assert.equal((await call('GET', '/api/portal/stays?tenantId=11111111-1111-4111-8111-111111111111')).status, 401)
    assert.equal((await call('PUT', '/api/portal/configuration', { body: '{}' })).status, 401)
    assert.equal((await call('POST', '/api/v1/stays/portal', { body: '{}' })).status, 401)
    assert.equal((await call('GET', '/api/portal/auth/login')).status, 405)
    const foreign = await call('POST', '/api/portal/auth/login', { headers: { origin: 'https://evil.example' }, body: JSON.stringify({ email: 'admin@example.com', password: 'correct horse battery' }) })
    assert.equal(foreign.status, 403)
    assert.equal(foreign.json.error, 'origin_not_allowed')
    const unavailable = await call('POST', '/api/portal/auth/login', { body: JSON.stringify({ email: 'admin@example.com', password: 'correct horse battery' }) })
    assert.equal(unavailable.status, 503)
    assert.equal(unavailable.json.error, 'portal_unavailable')
    const logout = await call('POST', '/api/portal/auth/logout')
    assert.equal(logout.status, 200)
    assert.deepEqual(logout.json, { authenticated: false })
    assert.match(logout.cookie, /tsk_portal=;/)
    assert.match(logout.cookie, /Max-Age=0/)
    assert.match(logout.cookie, /HttpOnly/)
    assert.match(logout.cookie, /SameSite=Strict/)
  } finally {
    await new Promise(resolve => server.close(resolve))
    if (previousUrl) process.env.DATABASE_URL = previousUrl
  }
}

function configuration(tenantId) {
  return {
    tenant_id: tenantId,
    product_name: 'Harbor Connect',
    brand_primary: '#173F47',
    enabled_features: ['interests', 'vibes'],
    anonymous_vibe_delay_minutes: 60,
    maximum_vibes_per_sailing_day: 5,
    maximum_vconnect_requests_per_sailing_day: 1,
    maximum_feedback_questions: 3,
    minimum_reporting_group: 20,
    vconnect_request_options: ['coffee-in-atrium'],
    vconnect_venue_options: ['atrium-cafe'],
    vconnect_time_options: ['today-afternoon'],
    vibe_retention_days: 14,
    vconnect_retention_days: 30,
    release_channel: 'stable',
  }
}

function memoryDatabase(seed, onTable) {
  const tables = seed
  const api = {
    tables,
    rpcMode: 'allow',
    from(name) {
      onTable(name)
      const state = { op: 'select', filters: [], columns: '*', returning: null, order: null, limit: null, payload: null, onConflict: null, head: false }
      const builder = {
        select(columns, options = {}) {
          if (state.op === 'select') {
            state.columns = columns
            state.head = Boolean(options.head)
          } else state.returning = columns
          return builder
        },
        insert(payload) { state.op = 'insert'; state.payload = payload; return builder },
        update(payload) { state.op = 'update'; state.payload = payload; return builder },
        upsert(payload, options = {}) { state.op = 'upsert'; state.payload = payload; state.onConflict = options.onConflict || ''; return builder },
        delete() { state.op = 'delete'; return builder },
        eq(column, value) { state.filters.push({ op: 'eq', column, value }); return builder },
        in(column, value) { state.filters.push({ op: 'in', column, value }); return builder },
        order(column, options = {}) { state.order = { column, ascending: options.ascending !== false }; return builder },
        limit(value) { state.limit = value; return builder },
        maybeSingle() { return finish('maybe') },
        single() { return finish('single') },
        then(resolve, reject) { return finish('many').then(resolve, reject) },
      }
      const rows = () => tables[name] || (tables[name] = [])
      const matches = row => state.filters.every(filter => filter.op === 'in' ? (filter.value || []).includes(row[filter.column]) : row[filter.column] === filter.value)
      const project = row => {
        const source = state.op === 'select' ? state.columns : state.returning
        if (!source || source === '*') return { ...row }
        const copy = {}
        for (const key of String(source).split(',').map(part => part.trim())) copy[key] = row[key]
        return copy
      }
      function finish(mode) {
        const all = rows()
        if (state.op === 'select') {
          let found = all.filter(matches)
          if (state.order) {
            const { column, ascending } = state.order
            found = [...found].sort((left, right) => left[column] === right[column] ? 0 : (left[column] > right[column] ? 1 : -1) * (ascending ? 1 : -1))
          }
          if (state.head) return Promise.resolve({ data: null, count: found.length, error: null })
          if (state.limit != null) found = found.slice(0, state.limit)
          const projected = found.map(project)
          if (mode === 'single') return Promise.resolve(projected.length === 1 ? { data: projected[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } })
          if (mode === 'maybe') return Promise.resolve({ data: projected[0] || null, error: projected.length > 1 ? { code: 'PGRST116', message: 'too many' } : null })
          return Promise.resolve({ data: projected, error: null })
        }
        if (state.op === 'insert') {
          const row = { ...state.payload }
          all.push(row)
          const data = state.returning ? project(row) : null
          return Promise.resolve(mode === 'many' && !state.returning ? { data: null, error: null } : { data, error: null })
        }
        if (state.op === 'delete') {
          tables[name] = all.filter(row => !matches(row))
          return Promise.resolve({ error: null, data: null })
        }
        if (state.op === 'update') {
          for (const row of all.filter(matches)) Object.assign(row, state.payload)
          return Promise.resolve({ error: null, data: null })
        }
        const keys = String(state.onConflict || '').split(',').map(part => part.trim()).filter(Boolean)
        const index = all.findIndex(row => keys.every(key => row[key] === state.payload[key]))
        const row = { ...(index >= 0 ? all[index] : {}), ...state.payload }
        if (index >= 0) all[index] = row
        else all.push(row)
        return Promise.resolve({ data: state.returning ? project(row) : null, error: null })
      }
      return builder
    },
    rpc(_name, args) {
      if (api.rpcMode === 'blocked' && String(args.p_bucket || '').startsWith('portal-login:') && !String(args.p_bucket).startsWith('portal-login-ip:')) {
        return Promise.resolve({ data: false, error: null })
      }
      return Promise.resolve({ data: true, error: null })
    },
  }
  return api
}
