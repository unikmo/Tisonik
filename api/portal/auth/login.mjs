import { allowPost, isSameSiteRequest, readJson, sendJson } from '../../_lib/http.mjs'
import { adminDatabase } from '../../_lib/database.mjs'
import { performLogin } from '../../_lib/portal-auth.mjs'

export default async function handler(request, response) {
  if (!allowPost(request, response)) return
  if (!isSameSiteRequest(request)) return sendJson(response, 403, { error: 'origin_not_allowed' })
  try {
    const result = await performLogin(adminDatabase(), request, await readJson(request, 4_000))
    if (result.cookie) response.setHeader('Set-Cookie', result.cookie)
    return sendJson(response, result.status, result.body)
  } catch (error) {
    if (error instanceof SyntaxError) return sendJson(response, 400, { error: 'invalid_json' })
    if (error?.message === 'PAYLOAD_TOO_LARGE') return sendJson(response, 413, { error: 'payload_too_large' })
    if (error?.message === 'DATABASE_NOT_CONFIGURED') return sendJson(response, 503, { error: 'portal_unavailable' })
    console.error('portal-login-failed', error?.message || error)
    return sendJson(response, 503, { error: 'portal_unavailable' })
  }
}
