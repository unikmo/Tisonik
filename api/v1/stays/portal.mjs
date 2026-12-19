import { allowPost, isSameSiteRequest, readJson, sendJson } from '../../_lib/http.mjs'
import { adminDatabase } from '../../_lib/database.mjs'
import { portalTokenFromRequest, readPortalUser } from '../../_lib/portal-auth.mjs'
import { portalAction } from '../../_lib/stays-portal.mjs'

// Called by the signed-in portal. Identity comes from the portal session cookie, never from the body.
export default async function handler(request, response) {
  if (!allowPost(request, response)) return
  if (!isSameSiteRequest(request)) return sendJson(response, 403, { error: 'origin_not_allowed' })
  if (!portalTokenFromRequest(request)) return sendJson(response, 401, { error: 'sign_in_required' })
  try {
    const database = adminDatabase()
    const user = await readPortalUser(database, request)
    if (!user) return sendJson(response, 401, { error: 'sign_in_required' })
    const result = await portalAction(database, user.id, await readJson(request, 16_000))
    return sendJson(response, result.status, result.body)
  } catch (error) {
    if (error instanceof SyntaxError) return sendJson(response, 400, { error: 'invalid_json' })
    if (error?.message === 'PAYLOAD_TOO_LARGE') return sendJson(response, 413, { error: 'payload_too_large' })
    console.error('stay-portal-failed', error?.message || error)
    return sendJson(response, 503, { error: 'stay_service_unavailable' })
  }
}
