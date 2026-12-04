import { readSessionToken, readCookie, SESSION_COOKIE, isAllowedEmail } from '../../_lib/auth.js'
import { json, methodRouter } from '../../_lib/http.js'

/**
 * GET /api/auth/status — whether this browser has a live admin session, for
 * public pages that show an "Admin page" link instead of "Admin sign-in".
 * Always 200 so ordinary visitors do not trigger error responses. It reveals
 * only the author's display name; admin routes still verify fully.
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET({ request, env }) {
    const secretReady = String(env.SESSION_SECRET ?? '').length >= 32
    const session = secretReady ? await readSessionToken(readCookie(request, SESSION_COOKIE), env) : null
    if (!session || !isAllowedEmail(session.email, env)) return json({ signedIn: false })

    const author = await env.DB.prepare('SELECT display_name FROM authors WHERE id = ?1 AND email = ?2')
      .bind(session.sub, session.email).first()
    return author ? json({ signedIn: true, displayName: author.display_name }) : json({ signedIn: false })
  },
})
