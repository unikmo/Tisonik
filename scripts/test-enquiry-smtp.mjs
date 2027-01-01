import assert from 'node:assert/strict'
import { notificationConfigured, smtpConfigured, smtpOptions, copyRecipient } from '../api/_lib/enquiry-notification.mjs'
import { mailFromAddress, mailTransport, smtpHost } from '../api/_lib/mail.mjs'

process.env.MAIL_TRANSPORT = 'smtp'
process.env.RESEND_API_KEY = ''
process.env.TISONIK_ENQUIRY_TO = ''
process.env.TISONIK_ENQUIRY_FROM = ''
process.env.SMTP_HOST = ''
process.env.SMTP_USER = ''
process.env.SMTP_PASSWORD = ''
process.env.MAIL_FROM = ''
process.env.TISONIK_SMTP_HOST = 'mail.tisonik.com'
process.env.TISONIK_SMTP_USER = 'noreply@tisonik.com'
process.env.TISONIK_SMTP_PASSWORD = ''
assert.equal(smtpConfigured(), false)
assert.equal(notificationConfigured(), false)
assert.equal(mailTransport(), 'smtp')
assert.equal(smtpHost(), 'mail.tisonik.com')
assert.equal(mailFromAddress(), 'noreply@tisonik.com')

process.env.TISONIK_SMTP_PASSWORD = 'test-only-password'
assert.equal(smtpConfigured(), true)
assert.equal(notificationConfigured(), true)
const options = smtpOptions()
assert.equal(options.host, 'mail.tisonik.com')
assert.equal(options.port, 465)
assert.equal(options.secure, true)
assert.deepEqual(options.auth, {
  user: 'noreply@tisonik.com',
  pass: 'test-only-password',
})
assert.equal(options.connectionTimeout, 8000)
process.env.TISONIK_ENQUIRY_TO = 'mbanwie@googlemail.com'
assert.equal(copyRecipient(), 'mbanwie@googlemail.com')
process.env.TISONIK_ENQUIRY_TO = 'hello@tisonik.com'
assert.equal(copyRecipient(), undefined)
console.log('Tisonik SSL/TLS SMTP configuration contract passed.')
