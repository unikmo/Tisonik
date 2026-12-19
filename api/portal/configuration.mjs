import { readJson, sendJson } from '../_lib/http.mjs'
import { adminDatabase } from '../_lib/database.mjs'
import { portalTokenFromRequest, readPortalUser } from '../_lib/portal-auth.mjs'
import { saveConfiguration } from '../_lib/portal-data.mjs'

export default async function handler(request, response) {
  if (request.method === 'OPTIONS') {
    response.statusCode = 204
    response.setHeader('Allow', 'PUT, OPTIONS')
    response.end()
    return
  }
  if (request.method !== 'PUT') return sendJson(response, 405, { error: 'method_not_allowed' })
  if (!portalTokenFromRequest(request)) return sendJson(response, 401, { error: 'sign_in_required' })
  try {
    const database = adminDatabase()
    const user = await readPortalUser(database, request)
    if (!user) return sendJson(response, 401, { error: 'sign_in_required' })
    const result = await saveConfiguration(database, user.id, await readJson(request, 16_000), request)
    return sendJson(response, result.status, result.body)
  } catch (error) {
    if (error instanceof SyntaxError) return sendJson(response, 400, { error: 'invalid_json' })
    if (error?.message === 'PAYLOAD_TOO_LARGE') return sendJson(response, 413, { error: 'payload_too_large' })
    if (error?.message === 'DATABASE_NOT_CONFIGURED') return sendJson(response, 503, { error: 'portal_unavailable' })
    console.error('portal-configuration-failed', error?.message || error)
    return sendJson(response, 503, { error: 'portal_unavailable' })
  }
}
