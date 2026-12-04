import { requireAdmin, sessionCookie } from '../../_lib/auth.js'
import { json, methodRouter } from '../../_lib/http.js'

/**
 * /api/auth/session
 * GET    returns the signed-in administrator, or 401/403.
 * DELETE signs out by clearing the session cookie.
 * Sign-in itself happens through /api/auth/google/start and /callback.
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET(context) {
    const author = await requireAdmin(context)
    return json({ author })
  },

  DELETE() {
    return json(null, 204, { 'set-cookie': sessionCookie('', 0) })
  },
})
