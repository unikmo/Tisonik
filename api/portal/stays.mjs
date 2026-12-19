import { sendJson } from '../_lib/http.mjs'
import { adminDatabase } from '../_lib/database.mjs'
import { portalTokenFromRequest, readPortalUser } from '../_lib/portal-auth.mjs'
import { loadStays } from '../_lib/portal-data.mjs'

export default async function handler(request, response) {
  if (request.method !== 'GET') return sendJson(response, 405, { error: 'method_not_allowed' })
  if (!portalTokenFromRequest(request)) return sendJson(response, 401, { error: 'sign_in_required' })
  try {
    const database = adminDatabase()
    const user = await readPortalUser(database, request)
    if (!user) return sendJson(response, 401, { error: 'sign_in_required' })
    const tenantId = new URL(request.url, 'https://tisonik.com').searchParams.get('tenantId') || ''
    const result = await loadStays(database, user.id, tenantId)
    return sendJson(response, result.status, result.body)
  } catch (error) {
    if (error?.message === 'DATABASE_NOT_CONFIGURED') return sendJson(response, 503, { error: 'portal_unavailable' })
    console.error('portal-stays-failed', error?.message || error)
    return sendJson(response, 503, { error: 'portal_unavailable' })
  }
}
