import { z } from 'zod'
import { allowPost, isSameSiteRequest, readJson, sendJson } from '../../_lib/http.mjs'
import { clientKey, limits, overLimit } from '../../_lib/rate-limit.mjs'
import { adminDatabase } from '../../_lib/database.mjs'
import { guestToken, loadStay, notifyHotel, submitToStay } from '../../_lib/stays.mjs'
import { notifyAdmin } from '../../_lib/admin-alert.mjs'

const requestSchema = z.object({ token: z.string().max(400).optional(), kind: z.string().max(20), payload: z.record(z.string(), z.unknown()) }).strict()

export default async function handler(request, response) {
  if (!allowPost(request, response)) return
  if (!isSameSiteRequest(request)) return sendJson(response, 403, { error: 'origin_not_allowed' })
  try {
    const database = adminDatabase()
    if (await overLimit(database, `submit:${clientKey(request)}`, limits.guestSubmit.window, limits.guestSubmit.max)) return sendJson(response, 429, { error: 'too_many_requests' })
    const parsed = requestSchema.safeParse(await readJson(request, 8_000))
    if (!parsed.success) return sendJson(response, 422, { error: 'invalid_request' })
    const stay = await loadStay(database, guestToken(request, parsed.data))
    if (!stay) return sendJson(response, 401, { error: 'link_expired' })
    const result = await submitToStay(database, stay, parsed.data.kind, parsed.data.payload)
    if (!result.ok) return sendJson(response, result.status, { error: result.error })
    void notifyHotel(database, stay, parsed.data.kind, result.parsed, result.submissionId).catch(error => {
      console.error('stay-hotel-notification-failed', { category: String(error?.message || 'other').slice(0, 80) })
    })
    if (parsed.data.kind === 'report') {
      notifyAdmin({
        eventType: 'Report',
        userName: stay.guest_label || stay.booking_ref || 'Guest',
        userEmail: 'not-provided',
        timestamp: new Date().toISOString(),
        details: [
          `Booking: ${stay.booking_ref || 'not recorded'}`,
          `Room: ${stay.room || 'not recorded'}`,
          `About: ${result.parsed?.about || 'not recorded'}`,
          `Message: ${result.parsed?.message || result.parsed?.comment || ''}`,
          `Reference: ${result.submissionId}`,
        ].join('\n'),
        actionTaken: 'Guest report stored and routed to the property desk.',
      })
    }
    return sendJson(response, 201, { accepted: true })
  } catch (error) {
    if (error instanceof SyntaxError) return sendJson(response, 400, { error: 'invalid_json' })
    console.error('stay-submit-failed', error?.message || error)
    return sendJson(response, 503, { error: 'stay_service_unavailable' })
  }
}
