import { sendJson } from '../_lib/http.mjs'
import { adminDatabase } from '../_lib/database.mjs'
import { currentSession, portalTokenFromRequest } from '../_lib/portal-auth.mjs'

export default async function handler(request, response) {
  if (request.method !== 'GET') return sendJson(response, 405, { error: 'method_not_allowed' })
  if (!portalTokenFromRequest(request)) return sendJson(response, 200, { authenticated: false })
  try {
    const result = await currentSession(adminDatabase(), request)
    return sendJson(response, result.status, result.body)
  } catch (error) {
    if (error?.message === 'DATABASE_NOT_CONFIGURED') return sendJson(response, 503, { error: 'portal_unavailable' })
    console.error('portal-session-failed', error?.message || error)
    return sendJson(response, 503, { error: 'portal_unavailable' })
  }
}
