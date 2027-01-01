import { adminNotifyEmail, sendMail } from './mail.mjs'

const clean = value => String(value || '').replace(/[\r\n]+/g, ' ').trim()

export function adminAlertSubject(eventType, userName, userEmail) {
  return `[Tisonik] New ${clean(eventType)}: ${clean(userName) || 'Unknown'} (${clean(userEmail) || 'unknown'})`
}

export function adminAlertBody({ timestamp, name, email, details, actionTaken }) {
  const lines = [
    `Timestamp: ${timestamp || new Date().toISOString()}`,
    `Name: ${clean(name) || 'Not provided'}`,
    `Email: ${clean(email) || 'Not provided'}`,
    '',
    'Submitted details:',
    details || 'None',
    '',
    `Action taken: ${actionTaken || 'Recorded'}`,
  ]
  return lines.join('\n')
}

export async function deliverAdminAlert(event) {
  const subject = adminAlertSubject(event.eventType, event.userName, event.userEmail)
  const text = adminAlertBody({
    timestamp: event.timestamp,
    name: event.userName,
    email: event.userEmail,
    details: event.details,
    actionTaken: event.actionTaken,
  })
  return sendMail({
    to: adminNotifyEmail(),
    subject,
    text,
    logScope: 'admin-alert-delivery-failed',
  })
}

export function notifyAdmin(event) {
  void deliverAdminAlert(event).catch(error => {
    console.error('admin-alert-failed', { category: String(error?.message || 'other').slice(0, 80) })
  })
}
