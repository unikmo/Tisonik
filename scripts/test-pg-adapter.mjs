import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import pg from 'pg'
import {
  adminDatabase,
  closeDatabase,
  createDatabase,
  parseBigint,
  parseChar,
  parseDate,
  parseNumeric,
  parseTimestamptz,
  postgresTypes,
} from '../api/_lib/database.mjs'
import { performLogin, portalSessionSecret } from '../api/_lib/portal-auth.mjs'

assert.equal(parseDate('2026-11-16'), '2026-11-16')
assert.equal(parseTimestamptz('2026-11-12 09:00:00+00'), '2026-11-12T09:00:00.000Z')
assert.equal(parseTimestamptz('2026-11-12 09:00:00.123456+00'), '2026-11-12T09:00:00.123Z')
assert.equal(parseNumeric('12.50'), 12.5)
assert.equal(parseNumeric('0.10'), 0.1)
assert.equal(parseBigint('42'), 42)
assert.equal(parseBigint('9223372036854775807'), '9223372036854775807')
assert.equal(parseChar('EUR'), 'EUR')

const recorded = recorder({ rows: [{ id: 'stay-1' }], rowCount: 1 })
const database = createDatabase(recorded)
const selected = await database.from('hotel_stays').select('id, valid_from').eq('tenant_id', 'tenant-1').eq('booking_ref', 'BK-1').maybeSingle()
assert.equal(selected.data.id, 'stay-1')
assert.match(recorded.calls[0].sql, /select "id", "valid_from" from public\."hotel_stays" where "tenant_id" = \$1 and "booking_ref" = \$2/)
assert.deepEqual(recorded.calls[0].params, ['tenant-1', 'BK-1'])
assert.doesNotMatch(recorded.calls[0].sql, /BK-1/)

const inserted = recorder({ rows: [{ id: 'new-id' }], rowCount: 1 })
const created = await createDatabase(inserted).from('hotel_stays').insert({ tenant_id: 'tenant-1', booking_ref: "O'Hara" }).select('id').single()
assert.equal(created.data.id, 'new-id')
assert.match(inserted.calls[0].sql, /insert into public\."hotel_stays" \("tenant_id", "booking_ref"\) values \(\$1, \$2\) returning "id"/)
assert.equal(inserted.calls[0].params[1], "O'Hara")

const upserted = recorder({ rows: [], rowCount: 1 })
const saved = await createDatabase(upserted).from('hotel_stay_settings').upsert({ tenant_id: 'tenant-1', hotel_name: 'Harbor', discover_items: [] }, { onConflict: 'tenant_id' })
assert.equal(saved.error, null)
assert.match(upserted.calls[0].sql, /on conflict \("tenant_id"\) do update set/)
assert.equal(upserted.calls[0].params[2], '[]')

const counted = recorder({ rows: [{ count: 4 }], rowCount: 1 })
const count = await createDatabase(counted).from('tenants').select('id', { head: true, count: 'exact' })
assert.equal(count.count, 4)
assert.equal(count.data, null)
assert.match(counted.calls[0].sql, /select count\(\*\)::integer as count from public\."tenants"/)

const emptyIn = recorder({ rows: [], rowCount: 0 })
await createDatabase(emptyIn).from('stay_profiles').select('id').in('id', [])
assert.match(emptyIn.calls[0].sql, /where false/)

const ordered = recorder({ rows: [], rowCount: 0 })
await createDatabase(ordered).from('pilot_request_notifications').select('pilot_request_id, attempts').in('status', ['queued', 'failed']).lte('next_attempt_at', '2026-12-13T00:00:00.000Z').lt('attempts', 10).order('created_at').limit(20)
assert.match(ordered.calls[0].sql, /"status"::text = any\(\$1::text\[\]\)/)
assert.match(ordered.calls[0].sql, /"next_attempt_at" <= \$2/)
assert.match(ordered.calls[0].sql, /"attempts" < \$3/)
assert.match(ordered.calls[0].sql, /order by "created_at" asc limit \$4/)
assert.equal(ordered.calls[0].params[3], 20)

const duplicate = new Error('duplicate key value violates unique constraint')
duplicate.code = '23505'
const failing = recorder(duplicate)
const conflict = await createDatabase(failing).from('users').insert({ email: 'a@example.com' }).select('id').single()
assert.equal(conflict.data, null)
assert.equal(conflict.error.code, '23505')

const missing = await createDatabase(recorder({ rows: [], rowCount: 0 })).from('hotel_stays').select('id').eq('id', 'none').single()
assert.equal(missing.error.code, 'PGRST116')
const absent = await createDatabase(recorder({ rows: [], rowCount: 0 })).from('hotel_stays').select('id').eq('id', 'none').maybeSingle()
assert.equal(absent.data, null)
assert.equal(absent.error, null)
const many = await createDatabase(recorder({ rows: [{ id: 'a' }, { id: 'b' }], rowCount: 2 })).from('hotel_stays').select('id').maybeSingle()
assert.equal(many.error.code, 'PGRST116')

const unsafe = await createDatabase(recorder({ rows: [], rowCount: 0 })).from('users;drop').select('id')
assert.equal(unsafe.error.code, 'INVALID_IDENTIFIER')
const unfiltered = await createDatabase(recorder({ rows: [], rowCount: 0 })).from('hotel_stays').delete()
assert.equal(unfiltered.error.code, 'FILTER_REQUIRED')

const rpcRecorder = recorder({ rows: [{ result: false }], rowCount: 1 })
const rpc = await createDatabase(rpcRecorder).rpc('stay_rate_limit_hit', { p_bucket: 'portal', p_window_seconds: 60, p_limit: 8 })
assert.equal(rpc.data, false)
assert.match(rpcRecorder.calls[0].sql, /select public\."stay_rate_limit_hit"\(\$1::text, \$2::integer, \$3::integer\)/)
assert.deepEqual(rpcRecorder.calls[0].params, ['portal', 60, 8])
const unknown = await createDatabase(recorder({ rows: [], rowCount: 0 })).rpc('auth.uid')
assert.equal(unknown.error.code, 'PGRST202')

console.log('pg adapter unit checks passed')
await integration()

function recorder(result) {
  return {
    calls: [],
    async query(sql, params) {
      this.calls.push({ sql, params })
      if (result instanceof Error) throw result
      return result
    },
  }
}

async function integration() {
  const url = provisionLocalDatabase()
  if (!url) {
    console.log('PostgreSQL integration skipped (set DATABASE_URL to run it)')
    return
  }
  process.env.DATABASE_URL = url
  process.env.PORTAL_SESSION_SECRET = 'portal-session-secret-for-tests-32'
  const pool = new pg.Pool({ connectionString: url, max: 2, types: postgresTypes })
  try {
    runMigrate(url)
    const second = runMigrate(url)
    assert.match(second, /already applied/)
    const tables = await pool.query(`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' and table_name <> 'schema_migrations'`)
    assert.equal(tables.rows.length, 28)
    const roles = await pool.query(`select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role')`)
    assert.equal(roles.rows.length, 0)
    const functions = await pool.query(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' order by 1`)
    assert.deepEqual(functions.rows.map(row => row.proname), ['purge_expired_hotel_stays', 'stay_rate_limit_blocked', 'stay_rate_limit_hit'])
    const userFks = await pool.query(`
      select source.relname as source, att.attname as column_name, n.nspname as target_schema, target.relname as target_table
      from pg_constraint c
      join pg_class source on source.oid = c.conrelid
      join pg_class target on target.oid = c.confrelid
      join pg_namespace n on n.oid = target.relnamespace
      join pg_attribute att on att.attrelid = c.conrelid and att.attnum = any(c.conkey)
      where c.contype = 'f' and source.relname in ('memberships', 'audit_events') and att.attname in ('user_id', 'actor_user_id')
    `)
    assert.deepEqual(userFks.rows.map(row => [row.source, row.column_name, row.target_schema, row.target_table]).sort(), [
      ['audit_events', 'actor_user_id', 'public', 'users'],
      ['memberships', 'user_id', 'public', 'users'],
    ])

    const database = adminDatabase()
    const health = await database.from('tenants').select('id', { head: true, count: 'exact' })
    assert.equal(health.error, null)
    assert.ok(health.count >= 1)
    const tenant = await database.from('tenants').select('id, slug').eq('slug', 'tisonik').maybeSingle()
    assert.equal(tenant.data.slug, 'tisonik')
    const byId = await database.from('tenants').select('slug').in('id', [tenant.data.id]).maybeSingle()
    assert.equal(byId.data.slug, 'tisonik')

    const suffix = randomBytes(4).toString('hex')
    const scratch = await database.from('tenants').insert({ slug: `smoke-${suffix}`, name: 'Smoke property', minimum_reporting_group: 20 }).select('id').single()
    assert.equal(scratch.error, null)
    const stay = await database.from('hotel_stays').insert({
      tenant_id: scratch.data.id,
      booking_ref: `BK-${suffix}`,
      valid_from: '2026-11-01',
      valid_to: '2026-11-16',
    }).select('id, valid_from, valid_to, created_at').single()
    assert.equal(stay.error, null)
    assert.equal(stay.data.valid_from, '2026-11-01')
    assert.equal(stay.data.valid_to, '2026-11-16')
    assert.match(stay.data.created_at, /^202\d-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)
    const duplicateStay = await database.from('hotel_stays').insert({
      tenant_id: scratch.data.id,
      booking_ref: `BK-${suffix}`,
      valid_from: '2026-11-01',
      valid_to: '2026-11-16',
    }).select('id').single()
    assert.equal(duplicateStay.error.code, '23505')

    const report = await database.from('aggregate_reports').insert({
      tenant_id: scratch.data.id,
      external_report_id: `report-${suffix}`,
      period_start: '2026-11-01',
      period_end: '2026-11-16',
      generated_at: '2026-11-16T12:00:00.000Z',
      minimum_group_applied: 20,
      privacy_gateway_version: 'test',
    }).select('id').single()
    assert.equal(report.error, null)
    const metrics = await database.from('aggregate_metrics').insert([
      { report_id: report.data.id, metric: 'eligible_guests', count_value: 42, numeric_value: null },
      { report_id: report.data.id, metric: 'attributed_net_value', count_value: null, numeric_value: '12.50', currency: 'EUR' },
    ]).select('metric, count_value, numeric_value, currency')
    assert.equal(metrics.error, null)
    const counts = metrics.data.find(row => row.metric === 'eligible_guests')
    const money = metrics.data.find(row => row.metric === 'attributed_net_value')
    assert.equal(counts.count_value, 42)
    assert.equal(typeof counts.count_value, 'number')
    assert.equal(money.numeric_value, 12.5)
    assert.equal(typeof money.numeric_value, 'number')
    assert.equal(money.currency, 'EUR')

    const hit = await database.rpc('stay_rate_limit_hit', { p_bucket: `smoke-${suffix}`, p_window_seconds: 60, p_limit: 1 })
    assert.equal(hit.data, true)
    assert.equal(typeof hit.data, 'boolean')
    const blocked = await database.rpc('stay_rate_limit_blocked', { p_bucket: `smoke-${suffix}`, p_window_seconds: 60, p_limit: 1 })
    assert.equal(blocked.data, true)
    const purged = await database.rpc('purge_expired_hotel_stays', { retention_days: 90 })
    assert.equal(typeof purged.data, 'number')
    assert.equal(purged.error, null)

    const password = `Horse-battery-${suffix}`
    const output = execFileSync(process.execPath, ['scripts/manage-portal-user.mjs', '--email', `staff-${suffix}@example.com`, '--tenant', 'tisonik', '--role', 'operator_admin'], {
      env: { ...process.env, DATABASE_URL: url, PORTAL_USER_PASSWORD: password },
      encoding: 'utf8',
    })
    assert.match(output, /portal user ready/)
    assert.doesNotMatch(output, new RegExp(password.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    assert.equal(portalSessionSecret().length >= 32, true)
    const pending = await performLogin(database, { headers: { origin: 'https://tisonik.com', host: 'tisonik.com', 'x-forwarded-proto': 'https' } }, { email: `staff-${suffix}@example.com`, password })
    assert.equal(pending.status, 403)
    assert.equal(pending.body.error, 'email_unverified')
    const verified = await database.from('users').update({ email_verified_at: new Date().toISOString() }).eq('email', `staff-${suffix}@example.com`)
    assert.equal(verified.error, null)
    const login = await performLogin(database, { headers: { origin: 'https://tisonik.com', host: 'tisonik.com', 'x-forwarded-proto': 'https' } }, { email: `staff-${suffix}@example.com`, password })
    assert.equal(login.status, 200)
    assert.match(login.cookie, /HttpOnly/)
    assert.match(login.cookie, /SameSite=Strict/)
    assert.match(login.cookie, /Secure/)
    assert.doesNotMatch(login.cookie, /password/i)
    console.log('PostgreSQL 16 integration smoke test passed')
  } finally {
    await closeDatabase()
    await pool.end()
  }
}

function runMigrate(url) {
  return execFileSync(process.execPath, ['scripts/migrate-db.mjs'], {
    env: { ...process.env, DATABASE_URL: url },
    encoding: 'utf8',
  })
}

function provisionLocalDatabase() {
  // Live PostgreSQL is optional. The default suite stays on the mocked adapter.
  // Set DATABASE_URL to run the integration smoke test against an existing server.
  return process.env.DATABASE_URL || ''
}
