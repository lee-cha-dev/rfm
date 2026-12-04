import {
  ADMIN_HOME,
  assertAuthConfigured,
  createSessionToken,
  exchangeAuthorizationCode,
  isAllowedEmail,
  OAUTH_STATE_COOKIE,
  oauthCallbackUrl,
  readCookie,
  readOAuthState,
  SESSION_TTL_SECONDS,
  sessionCookie,
  verifyGoogleIdToken,
} from '../../../_lib/auth.js'
import { upsertAuthor } from '../../../_lib/blogRepository.js'
import { HttpError, methodRouter } from '../../../_lib/http.js'

function redirect(request, path, cookies) {
  const headers = new Headers({ location: new URL(path, request.url).toString(), 'cache-control': 'no-store' })
  // The state cookie is single-use: clear it on every outcome.
  headers.append('set-cookie', sessionCookie('', 0, OAUTH_STATE_COOKIE, 'Lax'))
  for (const cookie of cookies) headers.append('set-cookie', cookie)
  return new Response(null, { status: 302, headers })
}

function failure(request, code) {
  return redirect(request, `${ADMIN_HOME}?signin=${encodeURIComponent(code)}`, [])
}

/**
 * GET /api/auth/google/callback?code=…&state=…
 * Completes administrator sign-in. Accounts not on ALLOWED_EMAILS are sent
 * back with ?signin=not_authorized and receive no session or author record.
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET({ request, env }) {
    const params = new URL(request.url).searchParams

    try {
      assertAuthConfigured(env)

      const pending = await readOAuthState(readCookie(request, OAUTH_STATE_COOKIE), env)
      if (params.get('error')) return failure(request, params.get('error') === 'access_denied' ? 'cancelled' : 'invalid_credential')
      if (!pending || !params.get('state') || params.get('state') !== pending.state) return failure(request, 'expired')

      const code = params.get('code')
      if (!code) return failure(request, 'invalid_credential')

      const idToken = await exchangeAuthorizationCode(code, oauthCallbackUrl(request), env)
      const identity = await verifyGoogleIdToken(idToken, env, { nonce: pending.nonce })

      if (!isAllowedEmail(identity.email, env)) return failure(request, 'not_authorized')

      const author = await upsertAuthor(env.DB, identity)
      const token = await createSessionToken({ authorId: author.id, email: author.email }, env)
      return redirect(request, pending.returnTo, [sessionCookie(token, SESSION_TTL_SECONDS)])
    } catch (error) {
      if (error instanceof HttpError) return failure(request, error.code)
      throw error
    }
  },
})
