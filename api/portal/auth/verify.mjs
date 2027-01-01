import { isSameSiteRequest, readJson, sendJson } from '../../_lib/http.mjs'
import { adminDatabase } from '../../_lib/database.mjs'
import { performVerify } from '../../_lib/portal-auth.mjs'

export default async function handler(request, response) {
  if (request.method === 'OPTIONS') {
    response.statusCode = 204
    response.setHeader('Allow', 'GET, POST, OPTIONS')
    response.end()
    return
  }
  if (request.method !== 'GET' && request.method !== 'POST') return sendJson(response, 405, { error: 'method_not_allowed' })
  if (request.method === 'POST' && !isSameSiteRequest(request)) return sendJson(response, 403, { error: 'origin_not_allowed' })
  try {
    const body = request.method === 'POST' ? await readJson(request, 4_000) : {}
    const result = await performVerify(adminDatabase(), request, body)
    return sendJson(response, result.status, result.body)
  } catch (error) {
    if (error instanceof SyntaxError) return sendJson(response, 400, { error: 'invalid_json' })
    if (error?.message === 'PAYLOAD_TOO_LARGE') return sendJson(response, 413, { error: 'payload_too_large' })
    if (error?.message === 'DATABASE_NOT_CONFIGURED') return sendJson(response, 503, { error: 'portal_unavailable' })
    console.error('portal-verify-failed', error?.message || error)
    return sendJson(response, 503, { error: 'portal_unavailable' })
  }
}
