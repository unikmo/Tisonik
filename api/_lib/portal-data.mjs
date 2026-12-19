import { z } from 'zod'
import { isSameSiteRequest } from './http.mjs'

const productFeatures = ['interests', 'meetups', 'vibes', 'vconnect', 'crew-recognition', 'event-feedback', 'notifications', 'commerce']
const configRoles = ['tisonik_admin', 'operator_admin']
const unsafeOption = /(cabin|stateroom|room-number|dating|hookup|private-room)/i

const configurationSchema = z.object({
  tenant_id: z.string().uuid(),
  product_name: z.string().trim().min(2).max(80),
  brand_primary: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  enabled_features: z.array(z.enum(productFeatures)).max(productFeatures.length),
  anonymous_vibe_delay_minutes: z.number().int().min(0).max(1440),
  maximum_vibes_per_sailing_day: z.number().int().min(1).max(5),
  maximum_vconnect_requests_per_sailing_day: z.literal(1),
  maximum_feedback_questions: z.number().int().min(1).max(5),
  minimum_reporting_group: z.number().int().min(20).max(10000),
  vconnect_request_options: z.array(z.string().trim().min(1).max(40)).min(1).max(30),
  vconnect_venue_options: z.array(z.string().trim().min(1).max(40)).min(1).max(30),
  vconnect_time_options: z.array(z.string().trim().min(1).max(40)).min(1).max(30),
  vibe_retention_days: z.number().int().min(1).max(30),
  vconnect_retention_days: z.number().int().min(1).max(90),
  release_channel: z.enum(['stable', 'pilot', 'paused']),
}).strict()

const staySettingsColumns = 'venue_type, hotel_name, unikmo_hotel_id, reception_email, manager_email, default_window_days, welcome_video_url, welcome_from_name, welcome_from_role, welcome_note, discover_items, crew_items, activity_items'
const stayColumns = 'id, booking_ref, room, guest_label, valid_from, valid_to, window_days, status, app_sessions, card_sessions, created_at'
const submissionColumns = 'id, stay_id, kind, payload, status, created_at'

export async function loadMemberships(database, userId) {
  const { data, error } = await database.from('memberships').select('tenant_id, role, created_at').eq('user_id', userId).order('created_at')
  if (error) throw error
  const rows = data || []
  if (!rows.length) return []
  const { data: tenants, error: tenantError } = await database.from('tenants').select('id, name, minimum_reporting_group').in('id', [...new Set(rows.map(row => row.tenant_id))])
  if (tenantError) throw tenantError
  const byId = new Map((tenants || []).map(tenant => [tenant.id, tenant]))
  return rows.map(row => {
    const tenant = byId.get(row.tenant_id)
    return {
      tenant_id: row.tenant_id,
      role: row.role,
      tenants: tenant ? { name: tenant.name, minimum_reporting_group: tenant.minimum_reporting_group } : null,
    }
  })
}

export async function loadOverview(database, userId) {
  const memberships = await loadMemberships(database, userId)
  const tenantIds = [...new Set(memberships.map(row => row.tenant_id))]
  if (!tenantIds.length) return { memberships, configuration: null, reports: [], metrics: [], enquiries: null }
  const primary = memberships[0]
  const [{ data: configuration, error: configurationError }, { data: reports, error: reportError }] = await Promise.all([
    database.from('tenant_product_configuration').select('tenant_id, product_name, brand_primary, enabled_features, anonymous_vibe_delay_minutes, maximum_vibes_per_sailing_day, maximum_vconnect_requests_per_sailing_day, maximum_feedback_questions, minimum_reporting_group, vconnect_request_options, vconnect_venue_options, vconnect_time_options, vibe_retention_days, vconnect_retention_days, release_channel').eq('tenant_id', primary.tenant_id).maybeSingle(),
    database.from('aggregate_reports').select('id, period_start, period_end, received_at, minimum_group_applied, privacy_gateway_version, tenant_id').in('tenant_id', tenantIds).order('period_end', { ascending: false }).limit(24),
  ])
  if (configurationError) throw configurationError
  if (reportError) throw reportError
  const reportRows = reports || []
  let metrics = []
  if (reportRows.length) {
    const { data, error } = await database.from('aggregate_metrics').select('metric, dimension, count_value, numeric_value, currency').eq('report_id', reportRows[0].id)
    if (error) throw error
    metrics = data || []
  }
  const admin = memberships.some(row => row.role === 'tisonik_admin')
  let enquiries = null
  if (admin) {
    const { data, error } = await database.from('pilot_requests').select('id, name, work_email, company, role_title, message, status, created_at').order('created_at', { ascending: false }).limit(100)
    if (error) throw error
    enquiries = data || []
  }
  return {
    memberships,
    configuration: configuration || null,
    reports: reportRows.map(({ tenant_id: _tenantId, ...report }) => report),
    metrics,
    enquiries,
  }
}

export async function saveConfiguration(database, userId, body, request) {
  if (!isSameSiteRequest(request)) return { status: 403, body: { error: 'origin_not_allowed' } }
  const parsed = configurationSchema.safeParse(body)
  if (!parsed.success) return { status: 422, body: { error: 'invalid_configuration' } }
  const value = parsed.data
  if ([...value.vconnect_request_options, ...value.vconnect_venue_options].some(option => unsafeOption.test(option))) {
    return { status: 422, body: { error: 'invalid_configuration' } }
  }
  const role = await roleFor(database, userId, value.tenant_id)
  if (!configRoles.includes(role)) return { status: 403, body: { error: 'not_permitted' } }
  const { error } = await database.from('tenant_product_configuration').upsert({
    ...value,
    brand_primary: value.brand_primary.toLowerCase(),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'tenant_id' })
  if (error) throw error
  return { status: 200, body: { saved: true } }
}

export async function loadStays(database, userId, tenantId) {
  if (!z.string().uuid().safeParse(tenantId).success) return { status: 400, body: { error: 'invalid_tenant' } }
  const role = await roleFor(database, userId, tenantId)
  if (!role) return { status: 403, body: { error: 'not_permitted' } }
  const [settings, stays, submissions, liveRatings, liveAnswers] = await Promise.all([
    database.from('hotel_stay_settings').select(staySettingsColumns).eq('tenant_id', tenantId).maybeSingle(),
    database.from('hotel_stays').select(stayColumns).eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(50),
    database.from('hotel_stay_submissions').select(submissionColumns).eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(150),
    database.from('stay_live_ratings').select('id, title, opened_at, closes_at').eq('tenant_id', tenantId).order('opened_at', { ascending: false }).limit(8),
    database.from('stay_live_answers').select('live_id, score').eq('tenant_id', tenantId).limit(5000),
  ])
  for (const result of [settings, stays, submissions, liveRatings, liveAnswers]) {
    if (result.error) throw result.error
  }
  return {
    status: 200,
    body: {
      settings: settings.data || null,
      stays: stays.data || [],
      submissions: submissions.data || [],
      liveRatings: liveRatings.data || [],
      liveAnswers: liveAnswers.data || [],
    },
  }
}

async function roleFor(database, userId, tenantId) {
  const { data, error } = await database.from('memberships').select('role').eq('user_id', userId).eq('tenant_id', tenantId).maybeSingle()
  if (error) throw error
  return data?.role || ''
}
