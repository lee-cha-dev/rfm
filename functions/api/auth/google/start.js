import {
  assertAuthConfigured,
  createOAuthState,
  googleAuthorizationUrl,
  OAUTH_STATE_COOKIE,
  OAUTH_STATE_TTL_SECONDS,
  oauthCallbackUrl,
  randomToken,
  safeReturnTo,
  sessionCookie,
} from '../../../_lib/auth.js'
import { HttpError, methodRouter } from '../../../_lib/http.js'

/**
 * GET /api/auth/google/start?returnTo=/admin/...
 * Begins administrator sign-in: stores a signed state/nonce cookie and
 * redirects to Google's account chooser.
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET({ request, env }) {
    try {
      assertAuthConfigured(env)
    } catch (error) {
      if (error instanceof HttpError) return Response.redirect(new URL('/admin?signin=auth_not_configured', request.url).toString(), 302)
      throw error
    }

    const state = randomToken()
    const nonce = randomToken()
    const returnTo = safeReturnTo(new URL(request.url).searchParams.get('returnTo'))
    const cookieValue = await createOAuthState({ state, nonce, returnTo }, env)

    return new Response(null, {
      status: 302,
      headers: {
        location: googleAuthorizationUrl({
          clientId: env.GOOGLE_CLIENT_ID,
          redirectUri: oauthCallbackUrl(request),
          state,
          nonce,
        }),
        'cache-control': 'no-store',
        'set-cookie': sessionCookie(cookieValue, OAUTH_STATE_TTL_SECONDS, OAUTH_STATE_COOKIE, 'Lax'),
      },
    })
  },
})
