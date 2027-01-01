import { createHash } from 'node:crypto'
import { notifyAdmin } from './admin-alert.mjs'
import { mailConfigured, sendMail, smtpConfigured, smtpOptions } from './mail.mjs'

const dashboardUrl = 'https://tisonik.com/portal/'
export { smtpConfigured, smtpOptions }
export const notificationConfigured = () => mailConfigured()

const cleanHeader = value => String(value || '').replace(/[\r\n]+/g, ' ').trim()
const mainRecipient = 'hello@tisonik.com'
export const copyRecipient = () => {
  const value = cleanHeader(process.env.TISONIK_ENQUIRY_TO).toLowerCase()
  return value && value !== mainRecipient ? value : undefined
}

export function enquiryEventType(sourcePath) {
  if (sourcePath === '/resort-pilot/') return 'Pilot'
  if (sourcePath === '/contact/') return 'Contact'
  return 'Pilot'
}

export async function deliverEnquiryNotification(database, pilotRequestId) {
  if (!notificationConfigured()) {
    console.error('pilot-request-notification-not-configured')
    return { configured: false }
  }
  try {
    const { data: enquiry, error: enquiryError } = await database
      .from('pilot_requests')
      .select('name,work_email,company,role_title,message,source_path,created_at')
      .eq('id', pilotRequestId)
      .single()

    if (enquiryError || !enquiry) throw new Error('enquiry_lookup_failed')

    const type =
      enquiry.source_path === '/resort-pilot/' ? 'resort pilot' :
      enquiry.source_path === '/contact/' ? 'website contact' :
      'cruise pilot'

    const company = cleanHeader(enquiry.company)
    const subject = `New Tisonik ${type} enquiry${company ? ` — ${company}` : ''}`
    const text = [
      'New Tisonik enquiry',
      '',
      `Type: ${type}`,
      `Name: ${enquiry.name}`,
      `Work email: ${enquiry.work_email}`,
      `Company: ${enquiry.company}`,
      `Role: ${enquiry.role_title || 'Not provided'}`,
      `Submitted: ${enquiry.created_at || 'Unknown'}`,
      '',
      'Message:',
      enquiry.message,
      '',
      `Reference: ${pilotRequestId}`,
      `Portal: ${dashboardUrl}`,
    ].join('\n')

    const delivery = await sendMail({
      to: mainRecipient,
      ...(copyRecipient() ? { cc: copyRecipient() } : {}),
      replyTo: { name: cleanHeader(enquiry.name), address: enquiry.work_email },
      subject,
      text,
      logScope: 'pilot-request-notification-delivery-failed',
    })
    if (!delivery.sent) throw delivery.error || new Error('notification_failed')

    const { error: statusError } = await database.from('pilot_request_notifications').update({ status:'sent', attempts:1, sent_at:new Date().toISOString(), last_error_hash:null }).eq('pilot_request_id',pilotRequestId)
    if (statusError) console.error('pilot-request-notification-status-update-failed')
    return { configured:true, sent:true }
  } catch (error) {
    const hash=createHash('sha256').update(String(error?.message||'notification_failed')).digest('hex')
    await database.from('pilot_request_notifications').update({ status:'failed', attempts:1, next_attempt_at:new Date(Date.now()+15*60_000).toISOString(), last_error_hash:hash }).eq('pilot_request_id',pilotRequestId)
    return { configured:true, sent:false }
  }
}

export function queueEnquiryDelivery(database, enquiry, sourcePath) {
  const eventType = enquiryEventType(sourcePath)
  notifyAdmin({
    eventType,
    userName: enquiry.name,
    userEmail: enquiry.work_email,
    timestamp: enquiry.created_at || new Date().toISOString(),
    details: [
      `Company: ${enquiry.company || 'Not provided'}`,
      `Role: ${enquiry.role_title || 'Not provided'}`,
      `Source: ${sourcePath}`,
      `Message: ${enquiry.message || ''}`,
      `Reference: ${enquiry.id}`,
    ].join('\n'),
    actionTaken: 'Enquiry stored. Operator inbox notified.',
  })
  void deliverEnquiryNotification(database, enquiry.id).catch(error => {
    console.error('pilot-request-notification-delivery-failed', { category: String(error?.message || 'other').slice(0, 80) })
  })
}
