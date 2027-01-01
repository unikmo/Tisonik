import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import HotelStaysPanel from './HotelStays'
import './portal.css'
import './portal-config.css'

type Membership = { tenant_id: string; role: string; tenants: { name: string; minimum_reporting_group: number } | null }
type PortalUser = { id: string; email: string }
type Report = { id: string; period_start: string; period_end: string; received_at: string; minimum_group_applied: number; privacy_gateway_version: string }
type Metric = { metric: string; dimension: string; count_value: number | null; numeric_value: number | null; currency: string | null }
type Enquiry = { id: string; name: string; work_email: string; company: string; role_title: string | null; message: string; status: string; created_at: string }
type ProductConfiguration = { tenant_id: string; product_name: string; brand_primary: string; enabled_features: string[]; anonymous_vibe_delay_minutes: number; maximum_vibes_per_sailing_day: number; maximum_vconnect_requests_per_sailing_day: number; maximum_feedback_questions: number; minimum_reporting_group: number; vconnect_request_options: string[]; vconnect_venue_options: string[]; vconnect_time_options: string[]; vibe_retention_days: number; vconnect_retention_days: number; release_channel: 'stable' | 'pilot' | 'paused' }
const productFeatures = ['interests', 'meetups', 'vibes', 'vconnect', 'crew-recognition', 'event-feedback', 'notifications', 'commerce']
const labels: Record<string, string> = { activated_guests: 'Activated guests', passenger_vibes: 'Passenger vibes', crew_recognitions: 'Crew recognitions', event_feedback_responses: 'Live feedback', issues_resolved: 'Issues resolved', commerce_confirmed: 'Confirmed bookings', attributed_net_value: 'Attributed net value', social_shares: 'Passenger-led shares' }
const parseOptions = (value: string) => [...new Set(value.split(',').map(item => item.trim().toLowerCase()).filter(Boolean))]

function defaultConfiguration(membership: Membership): ProductConfiguration {
  return { tenant_id: membership.tenant_id, product_name: 'CruiseConnect', brand_primary: '#173f47', enabled_features: productFeatures, anonymous_vibe_delay_minutes: 60, maximum_vibes_per_sailing_day: 5, maximum_vconnect_requests_per_sailing_day: 1, maximum_feedback_questions: 3, minimum_reporting_group: membership.tenants?.minimum_reporting_group || 20, vconnect_request_options: ['coffee-in-atrium', 'join-trivia', 'before-show'], vconnect_venue_options: ['atrium-cafe', 'trivia-lounge', 'theatre-entrance', 'promenade'], vconnect_time_options: ['today-afternoon', 'today-evening', 'tomorrow-morning', 'tomorrow-afternoon'], vibe_retention_days: 14, vconnect_retention_days: 30, release_channel: 'stable' }
}

function ConfigurationPanel({ value, onChange, onSave, saving, notice }: { value: ProductConfiguration; onChange: (value: ProductConfiguration) => void; onSave: () => void; saving: boolean; notice: string }) {
  const number = (key: keyof ProductConfiguration, next: string) => onChange({ ...value, [key]: Number(next) })
  const options = (key: 'vconnect_request_options' | 'vconnect_venue_options' | 'vconnect_time_options', next: string) => onChange({ ...value, [key]: parseOptions(next) })
  return <section className="portal-panel"><h2>Product and operator-edge configuration</h2><p className="portal-empty">White-label, safety, retention, prepared VConnect options and controlled release settings. Person-level blocks and reports remain inside the operator edge.</p><div className="portal-config">
    <label>Product name<input value={value.product_name} onChange={event => onChange({ ...value, product_name: event.target.value })} /></label>
    <label>Brand colour<input type="color" value={value.brand_primary} onChange={event => onChange({ ...value, brand_primary: event.target.value })} /></label>
    <label>Release channel<select value={value.release_channel} onChange={event => onChange({ ...value, release_channel: event.target.value as ProductConfiguration['release_channel'] })}><option value="stable">Stable</option><option value="pilot">Pilot</option><option value="paused">Paused</option></select></label>
    <label>Vibe delay (minutes)<input type="number" min="0" max="1440" value={value.anonymous_vibe_delay_minutes} onChange={event => number('anonymous_vibe_delay_minutes', event.target.value)} /></label>
    <label>Vibes per sailing day<input type="number" min="1" max="5" value={value.maximum_vibes_per_sailing_day} onChange={event => number('maximum_vibes_per_sailing_day', event.target.value)} /></label>
    <label>VConnect requests/day<input type="number" min="1" max="1" value={value.maximum_vconnect_requests_per_sailing_day} onChange={event => number('maximum_vconnect_requests_per_sailing_day', event.target.value)} /></label>
    <label>Vibe retention (days)<input type="number" min="1" max="30" value={value.vibe_retention_days} onChange={event => number('vibe_retention_days', event.target.value)} /></label>
    <label>VConnect retention (days)<input type="number" min="1" max="90" value={value.vconnect_retention_days} onChange={event => number('vconnect_retention_days', event.target.value)} /></label>
    <label>Feedback questions<input type="number" min="1" max="5" value={value.maximum_feedback_questions} onChange={event => number('maximum_feedback_questions', event.target.value)} /></label>
    <label className="portal-config-wide">Prepared request IDs<input value={value.vconnect_request_options.join(', ')} onChange={event => options('vconnect_request_options', event.target.value)} /></label>
    <label className="portal-config-wide">Approved public venue IDs<input value={value.vconnect_venue_options.join(', ')} onChange={event => options('vconnect_venue_options', event.target.value)} /></label>
    <label className="portal-config-wide">Prepared time IDs<input value={value.vconnect_time_options.join(', ')} onChange={event => options('vconnect_time_options', event.target.value)} /></label>
  </div><div className="portal-feature-grid">{productFeatures.map(feature => <label key={feature}><input type="checkbox" checked={value.enabled_features.includes(feature)} onChange={event => onChange({ ...value, enabled_features: event.target.checked ? [...value.enabled_features, feature] : value.enabled_features.filter(item => item !== feature) })} /><span>{feature}</span></label>)}</div><button onClick={onSave} disabled={saving}>{saving ? 'Saving…' : 'Save controlled configuration'}</button>{notice && <p className="portal-status">{notice}</p>}</section>
}

async function portalJson(path: string, init?: RequestInit) {
  const response = await fetch(path, { credentials: 'include', ...init })
  const body = await response.json().catch(() => ({}))
  return { ok: response.ok, status: response.status, body }
}

export default function Portal() {
  const [ready, setReady] = useState(false), [unavailable, setUnavailable] = useState(false), [user, setUser] = useState<PortalUser | null>(null)
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [name, setName] = useState(''), [code, setCode] = useState(''), [notice, setNotice] = useState(''), [error, setError] = useState('')
  const [mode, setMode] = useState<'signin' | 'register' | 'verify'>('signin')
  const [memberships, setMemberships] = useState<Membership[]>([]), [reports, setReports] = useState<Report[]>([]), [metrics, setMetrics] = useState<Metric[]>([]), [enquiries, setEnquiries] = useState<Enquiry[]>([])
  const [configuration, setConfiguration] = useState<ProductConfiguration | null>(null), [saving, setSaving] = useState(false)

  const applyOverview = useCallback((body: { memberships?: Membership[]; configuration?: ProductConfiguration | null; reports?: Report[]; metrics?: Metric[]; enquiries?: Enquiry[] | null }) => {
    const rows = body.memberships || []
    setMemberships(rows)
    setReports(body.reports || [])
    setMetrics(body.metrics || [])
    setEnquiries(body.enquiries || [])
    setConfiguration(body.configuration || (rows[0] ? defaultConfiguration(rows[0]) : null))
  }, [])

  const loadOverview = useCallback(async () => {
    const result = await portalJson('/api/portal/overview')
    if (!result.ok) {
      setError(result.status === 401 ? 'Sign in again to open this workspace.' : 'The workspace could not be loaded.')
      return
    }
    setError('')
    applyOverview(result.body)
  }, [applyOverview])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const result = await portalJson('/api/portal/session')
        if (cancelled) return
        if (!result.ok) { setUnavailable(true); return }
        if (result.body.authenticated && result.body.user) {
          setUser(result.body.user)
          setMemberships(result.body.memberships || [])
          const overview = await portalJson('/api/portal/overview')
          if (cancelled) return
          if (overview.ok) applyOverview(overview.body)
          else setError('The workspace could not be loaded.')
        } else {
          const token = new URLSearchParams(window.location.search).get('verify')
          if (token) {
            const verified = await portalJson(`/api/portal/auth/verify?token=${encodeURIComponent(token)}`)
            if (cancelled) return
            setMode('verify')
            setNotice(verified.ok ? 'Email verified. Sign in to open the workspace.' : 'That verification link is invalid or expired.')
          }
        }
      } catch {
        if (!cancelled) setUnavailable(true)
      } finally {
        if (!cancelled) setReady(true)
      }
    })()
    return () => { cancelled = true }
  }, [applyOverview])

  const totals = useMemo(() => metrics.reduce<Record<string, { value: number; currency?: string }>>((a, m) => { if (m.dimension === 'overall') { a[m.metric] = { value: (a[m.metric]?.value || 0) + Number(m.numeric_value ?? m.count_value ?? 0), currency: m.currency || a[m.metric]?.currency } } return a }, {}), [metrics])
  const signIn = async (event: FormEvent) => {
    event.preventDefault()
    setNotice('')
    setError('')
    const result = await portalJson('/api/portal/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })
    if (!result.ok) {
      if (result.body.error === 'email_unverified') {
        setMode('verify')
        setNotice('Verify your email before this account can sign in.')
        return
      }
      setNotice(result.status === 429 ? 'Too many attempts. Wait a few minutes and try again.' : 'Those details were not accepted.')
      return
    }
    setPassword('')
    setUser(result.body.user)
    applyOverview({ memberships: result.body.memberships || [] })
    await loadOverview()
  }
  const signOut = async () => {
    await portalJson('/api/portal/auth/logout', { method: 'POST' })
    setUser(null)
    setMemberships([])
    setReports([])
    setMetrics([])
    setEnquiries([])
    setConfiguration(null)
    setNotice('')
    setError('')
  }
  const saveConfiguration = async () => {
    if (!configuration) return
    setSaving(true)
    setError('')
    const result = await portalJson('/api/portal/configuration', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(configuration) })
    setSaving(false)
    setNotice(result.ok ? 'Product configuration saved.' : 'Configuration could not be saved.')
    if (!result.ok) setError(result.body.error === 'not_permitted' ? 'Your role cannot change this configuration.' : 'Configuration could not be saved.')
  }
  if (!ready) return <main className="portal-shell"><section className="portal-login"><h1>Checking your session.</h1></section></main>
  if (unavailable) return <main className="portal-shell"><section className="portal-login"><h1>Portal configuration is being completed.</h1><p>No operational data is exposed.</p></section></main>
  const register = async (event: FormEvent) => {
    event.preventDefault()
    setNotice('')
    const result = await portalJson('/api/portal/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, name }) })
    if (!result.ok) {
      setNotice(result.status === 429 ? 'Too many attempts. Wait a few minutes and try again.' : 'Those details were not accepted.')
      return
    }
    setMode('verify')
    setNotice('Check your email for a verification link or 6-digit code.')
  }
  const verify = async (event: FormEvent) => {
    event.preventDefault()
    setNotice('')
    const result = await portalJson('/api/portal/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, code }) })
    if (!result.ok) {
      setNotice(result.status === 429 ? 'Too many attempts. Wait a few minutes and try again.' : 'That code is invalid or expired.')
      return
    }
    setMode('signin')
    setNotice('Email verified. Sign in to open the workspace.')
  }
  const resend = async () => {
    const result = await portalJson('/api/portal/auth/resend', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) })
    setNotice(result.ok ? 'If that account is waiting, a new code is on its way.' : 'The code could not be resent.')
  }
  if (!user) return <main className="portal-shell"><section className="portal-login"><a href="/" className="portal-brand">Tisonik</a><p className="portal-kicker">SECURE OPERATIONS PORTAL</p><h1>{mode === 'register' ? 'Create a workspace account.' : mode === 'verify' ? 'Verify your email.' : 'Sign in to your authorised workspace.'}</h1><p>{mode === 'verify' ? 'Use the one-click link or the 6-digit code. The account stays inactive until then.' : 'Use a work email and password. Passenger data is not held here.'}</p>
    {mode === 'signin' && <form onSubmit={signIn}><label>Work email<input required type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@cruiseline.com" /></label><label>Password<input required type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} /></label><button>Sign in</button></form>}
    {mode === 'register' && <form onSubmit={register}><label>Name<input required value={name} onChange={event => setName(event.target.value)} autoComplete="name" /></label><label>Work email<input required type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} /></label><label>Password<input required type="password" autoComplete="new-password" minLength={12} value={password} onChange={event => setPassword(event.target.value)} /></label><button>Create account</button></form>}
    {mode === 'verify' && <form onSubmit={verify}><label>Work email<input required type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} /></label><label>6-digit code<input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={event => setCode(event.target.value)} /></label><button>Verify email</button></form>}
    <p className="portal-status">{mode !== 'register' && <button type="button" onClick={() => { setMode('register'); setNotice('') }}>Create account</button>} {mode !== 'signin' && <button type="button" onClick={() => { setMode('signin'); setNotice('') }}>Sign in</button>} {mode === 'verify' && <button type="button" onClick={() => void resend()}>Resend code</button>}</p>
    {notice && <p className="portal-status" role="status">{notice}</p>}</section></main>
  const admin = memberships.some(item => item.role === 'tisonik_admin')
  return <main className="portal-shell portal-authenticated"><header><div><a href="/" className="portal-brand">Tisonik</a><span>Aggregate operations portal</span></div><div><span>{user.email}</span><button onClick={() => void signOut()}>Sign out</button></div></header>
    <section className="portal-heading"><p className="portal-kicker">PRIVACY-SAFE PERFORMANCE</p><h1>{memberships[0]?.tenants?.name || 'Authorised workspace'}</h1><p>Thresholded KPIs and health data only. Source records stay with the operator. Hotel stays appear below.</p></section>{error && <p className="portal-error">{error}</p>}
    <section className="portal-kpis">{Object.entries(labels).map(([k, l]) => <article key={k}><span>{l}</span><strong>{totals[k] ? `${totals[k].currency || ''}${totals[k].value.toLocaleString()}` : '—'}</strong><small>{reports.length ? `Latest accepted period · ${reports[0].period_end}` : 'Awaiting first report'}</small></article>)}</section>
    <section className="portal-panel"><h2>Accepted privacy-gateway reports</h2>{reports.length ? <div className="portal-table"><div><b>Period</b><b>Threshold</b><b>Gateway</b><b>Received</b></div>{reports.map(report => <div key={report.id}><span>{report.period_start} → {report.period_end}</span><span>≥ {report.minimum_group_applied}</span><span>{report.privacy_gateway_version}</span><span>{new Date(report.received_at).toLocaleDateString()}</span></div>)}</div> : <p className="portal-empty">No reports received. This is an empty production workspace—not demo data.</p>}</section>
    {configuration && memberships.some(item => item.role === 'tisonik_admin' || item.role === 'operator_admin') && <ConfigurationPanel value={configuration} onChange={setConfiguration} onSave={() => void saveConfiguration()} saving={saving} notice={notice} />}
    {memberships[0] && <HotelStaysPanel tenantId={memberships[0].tenant_id} canWrite={memberships[0].role === 'tisonik_admin' || memberships[0].role === 'operator_admin'} isTisonikAdmin={admin} />}
    {admin && <section className="portal-panel"><h2>Pilot enquiries</h2>{enquiries.length ? <div className="portal-requests">{enquiries.map(enquiry => <article key={enquiry.id}><div><strong>{enquiry.company}</strong><span>{enquiry.status}</span></div><p>{enquiry.name}{enquiry.role_title ? ` · ${enquiry.role_title}` : ''} · <a href={`mailto:${enquiry.work_email}`}>{enquiry.work_email}</a></p><blockquote>{enquiry.message}</blockquote><small>{new Date(enquiry.created_at).toLocaleString()}</small></article>)}</div> : <p className="portal-empty">No pilot enquiries yet.</p>}</section>}
  </main>
}
