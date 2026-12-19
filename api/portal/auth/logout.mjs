import { allowPost, isSameSiteRequest, sendJson } from '../../_lib/http.mjs'
import { adminDatabase } from '../../_lib/database.mjs'
import { performLogout, portalSessionCookie, portalSessionSecret, portalTokenFromRequest, requestIsSecure } from '../../_lib/portal-auth.mjs'

export default async function handler(request, response) {
  if (!allowPost(request, response)) return
  if (!isSameSiteRequest(request)) return sendJson(response, 403, { error: 'origin_not_allowed' })
  response.setHeader('Set-Cookie', portalSessionCookie('', { maxAge: 0, secure: requestIsSecure(request) }))
  if (!process.env.DATABASE_URL || !portalSessionSecret() || !portalTokenFromRequest(request)) {
    return sendJson(response, 200, { authenticated: false })
  }
  try {
    const result = await performLogout(adminDatabase(), request)
    if (result.cookie) response.setHeader('Set-Cookie', result.cookie)
    return sendJson(response, result.status, result.body)
  } catch (error) {
    if (error?.message === 'DATABASE_NOT_CONFIGURED') return sendJson(response, 503, { error: 'portal_unavailable' })
    console.error('portal-logout-failed', error?.message || error)
    return sendJson(response, 503, { error: 'portal_unavailable' })
  }
}
