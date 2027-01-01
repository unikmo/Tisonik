const cleanHeader = value => String(value || '').replace(/[\r\n]+/g, ' ').trim()

const firstEnv = (...keys) => {
  for (const key of keys) {
    const value = String(process.env[key] || '').trim()
    if (value) return value
  }
  return ''
}

export const DEFAULT_SMTP_HOST = 'mail.tisonik.com'
export const DEFAULT_SMTP_PORT = 465
export const DEFAULT_MAIL_FROM = 'noreply@tisonik.com'
export const DEFAULT_MAIL_FROM_FALLBACK = 'hello@tisonik.com'
export const DEFAULT_SMTP_USER = 'hello@tisonik.com'
export const DEFAULT_ADMIN_NOTIFY_EMAIL = 'mbanwie@gmail.com'

export const mailTransport = () => {
  const value = firstEnv('MAIL_TRANSPORT').toLowerCase()
  if (value === 'resend' || value === 'mailgun') return value
  return 'smtp'
}

export const smtpHost = () => firstEnv('SMTP_HOST', 'TISONIK_SMTP_HOST') || DEFAULT_SMTP_HOST
export const smtpPort = () => {
  const raw = firstEnv('SMTP_PORT', 'TISONIK_SMTP_PORT')
  const port = Number(raw || DEFAULT_SMTP_PORT)
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : DEFAULT_SMTP_PORT
}
export const smtpUser = () => firstEnv('SMTP_USER', 'TISONIK_SMTP_USER') || DEFAULT_SMTP_USER
export const smtpPassword = () => firstEnv('SMTP_PASS', 'SMTP_PASSWORD', 'TISONIK_SMTP_PASSWORD')
const parseAddress = (raw, fallback) => {
  const angled = String(raw || '').match(/<([^>]+)>/)
  return cleanHeader(angled ? angled[1] : raw).toLowerCase() || fallback
}
export const mailFromAddress = () => parseAddress(firstEnv('MAIL_FROM', 'TISONIK_ENQUIRY_FROM') || DEFAULT_MAIL_FROM, DEFAULT_MAIL_FROM)
export const mailFromFallbackAddress = () => parseAddress(firstEnv('MAIL_FROM_FALLBACK') || DEFAULT_MAIL_FROM_FALLBACK, DEFAULT_MAIL_FROM_FALLBACK)
export const mailFromName = () => firstEnv('MAIL_FROM_NAME') || 'Tisonik'
export const adminNotifyEmail = () => (firstEnv('ADMIN_NOTIFY_EMAIL') || DEFAULT_ADMIN_NOTIFY_EMAIL).toLowerCase()

export const smtpConfigured = () => Boolean(smtpUser() && smtpPassword())
export const resendConfigured = () => Boolean(firstEnv('RESEND_API_KEY'))
export const mailgunConfigured = () => Boolean(firstEnv('MAILGUN_API_KEY') && firstEnv('MAILGUN_DOMAIN'))

export const mailConfigured = () => {
  const transport = mailTransport()
  if (transport === 'resend') return resendConfigured()
  if (transport === 'mailgun') return mailgunConfigured()
  return smtpConfigured()
}

export const smtpOptions = () => ({
  host: smtpHost(),
  port: smtpPort(),
  secure: smtpPort() === 465,
  auth: { user: smtpUser(), pass: smtpPassword() },
  connectionTimeout: 8000,
  greetingTimeout: 8000,
  socketTimeout: 10000,
})

const categoryFor = error => {
  const code = String(error?.code || '')
  const responseCode = Number(error?.responseCode) || 0
  if (code === 'EAUTH' || responseCode === 535 || responseCode === 534) return 'smtp_auth'
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNRESET', 'ENOTFOUND', 'ECONNREFUSED'].includes(code)) return 'smtp_connection'
  if (code === 'EENVELOPE' || code === 'EMESSAGE' || responseCode >= 400) return 'smtp_rejected'
  if (/^notification_provider_[45][0-9]{2}$/.test(String(error?.message || ''))) return `${mailTransport()}_rejected`
  return 'other'
}

export function logMailError(scope, error) {
  const responseCode = Number(error?.responseCode) || 0
  console.error(scope, {
    channel: mailTransport(),
    category: categoryFor(error),
    responseCode: responseCode >= 400 && responseCode <= 599 ? responseCode : undefined,
  })
}

export function senderRejected(error) {
  const code = String(error?.code || '')
  const responseCode = Number(error?.responseCode) || 0
  const text = String(error?.response || error?.message || '').toLowerCase()
  if (code === 'EENVELOPE' || responseCode === 550 || responseCode === 553 || responseCode === 554) return true
  return /sender|from address|not allowed to send|relay/.test(text) && responseCode >= 500
}

async function deliverSmtp(fromAddress, { to, cc, replyTo, subject, text }) {
  const { default: nodemailer } = await import('nodemailer')
  const transport = nodemailer.createTransport(smtpOptions())
  const delivery = await transport.sendMail({
    from: { name: mailFromName(), address: fromAddress },
    to,
    ...(cc ? { cc } : {}),
    ...(replyTo ? { replyTo } : {}),
    subject,
    text,
  })
  if (!delivery.accepted?.length || delivery.rejected?.length || delivery.pending?.length) {
    throw new Error('smtp_partial_or_unaccepted')
  }
}

async function sendSmtp(payload) {
  const primary = mailFromAddress()
  try {
    await deliverSmtp(primary, payload)
  } catch (error) {
    const fallback = mailFromFallbackAddress()
    if (!senderRejected(error) || !fallback || fallback === primary) throw error
    console.error('mail-sender-fallback', { from: primary, fallback })
    await deliverSmtp(fallback, payload)
  }
}

async function sendResend({ to, cc, replyTo, subject, text }) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: `${mailFromName()} <${mailFromAddress()}>`,
      to: Array.isArray(to) ? to : [to],
      ...(cc ? { cc: Array.isArray(cc) ? cc : [cc] } : {}),
      ...(replyTo ? { reply_to: typeof replyTo === 'string' ? replyTo : replyTo.address } : {}),
      subject,
      text,
    }),
  })
  if (!response.ok) throw new Error(`notification_provider_${response.status}`)
}

async function sendMailgun({ to, cc, replyTo, subject, text }) {
  const domain = firstEnv('MAILGUN_DOMAIN')
  const body = new URLSearchParams()
  body.set('from', `${mailFromName()} <${mailFromAddress()}>`)
  for (const address of Array.isArray(to) ? to : [to]) body.append('to', address)
  if (cc) for (const address of Array.isArray(cc) ? cc : [cc]) body.append('cc', address)
  if (replyTo) body.set('h:Reply-To', typeof replyTo === 'string' ? replyTo : replyTo.address)
  body.set('subject', subject)
  body.set('text', text)
  const response = await fetch(`https://api.mailgun.net/v3/${encodeURIComponent(domain)}/messages`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`api:${process.env.MAILGUN_API_KEY}`).toString('base64')}` },
    body,
  })
  if (!response.ok) throw new Error(`notification_provider_${response.status}`)
}

export async function sendMail(message) {
  if (!mailConfigured()) {
    console.error('mail-not-configured', { channel: mailTransport() })
    return { sent: false, configured: false }
  }
  const payload = {
    to: message.to,
    cc: message.cc,
    replyTo: message.replyTo,
    subject: cleanHeader(message.subject),
    text: String(message.text || ''),
  }
  try {
    const transport = mailTransport()
    if (transport === 'resend') await sendResend(payload)
    else if (transport === 'mailgun') await sendMailgun(payload)
    else await sendSmtp(payload)
    return { sent: true, configured: true }
  } catch (error) {
    logMailError(message.logScope || 'mail-delivery-failed', error)
    return { sent: false, configured: true, error }
  }
}

export function sendMailNonBlocking(message) {
  void sendMail(message).catch(error => logMailError(message.logScope || 'mail-delivery-failed', error))
}
