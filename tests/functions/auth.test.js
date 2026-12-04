// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createSessionToken,
  OAUTH_STATE_COOKIE,
  parseAllowedEmails,
  readSessionToken,
  resetGoogleKeyCache,
  safeReturnTo,
  SESSION_COOKIE,
  verifyGoogleIdToken,
} from '../../functions/_lib/auth.js'
import { onRequest as callbackRoute } from '../../functions/api/auth/google/callback.js'
import { onRequest as startRoute } from '../../functions/api/auth/google/start.js'
import { onRequest as sessionRoute } from '../../functions/api/auth/session.js'
import { onRequest as adminPostsRoute } from '../../functions/api/admin/posts/index.js'
import { ADMIN_EMAIL, call, CLIENT_ID, cookieFrom, createEnv, ORIGIN } from './apiHarness.js'
import { createGoogleSigner, googleClaims } from './googleTokens.js'

let signer
let env
let tokenResponse
let tokenRequests

beforeEach(async () => {
  resetGoogleKeyCache()
  signer = await createGoogleSigner()
  tokenRequests = []
  tokenResponse = null
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    if (String(url) === 'https://oauth2.googleapis.com/token') {
      tokenRequests.push(Object.fromEntries(new URLSearchParams(init.body)))
      return tokenResponse()
    }
    return signer.fetchStub(url)
  }))
  env = createEnv()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

async function startSignIn(returnTo = '/admin/settings') {
  const response = await call(startRoute, env, { path: `/api/auth/google/start?returnTo=${encodeURIComponent(returnTo)}` })
  const location = new URL(response.headers.get('location'))
  return { response, location, stateCookie: cookieFrom(response, OAUTH_STATE_COOKIE) }
}

async function completeSignIn(email, { claimOverrides = {}, stateOverride, query } = {}) {
  const { location, stateCookie } = await startSignIn()
  const state = stateOverride ?? location.searchParams.get('state')
  const nonce = location.searchParams.get('nonce')
  const idToken = await signer.sign(googleClaims(email, CLIENT_ID, { nonce, ...claimOverrides }))
  tokenResponse = () => new Response(JSON.stringify({ id_token: idToken }), { headers: { 'content-type': 'application/json' } })

  return call(callbackRoute, env, {
    path: `/api/auth/google/callback?${query ?? new URLSearchParams({ code: 'one-time-code', state })}`,
    cookie: stateCookie,
  })
}

const locationOf = (response) => new URL(response.headers.get('location'))

describe('allow-list parsing', () => {
  it('trims, lowercases, and ignores empty or malformed entries', () => {
    expect([...parseAllowedEmails(' A@x.com, ,b@Y.org,not-an-email,')]).toEqual(['a@x.com', 'b@y.org'])
    expect(parseAllowedEmails(undefined).size).toBe(0)
  })
})

describe('Google ID token verification', () => {
  it('accepts a correctly signed token and lowercases the email', async () => {
    const credential = await signer.sign(googleClaims('Author@Clinic.Test', CLIENT_ID))
    await expect(verifyGoogleIdToken(credential, env, { fetchImpl: signer.fetchStub }))
      .resolves.toEqual({ email: 'author@clinic.test', name: 'Test Author' })
  })

  it.each([
    ['wrong audience', { aud: 'someone-else.apps.googleusercontent.com' }],
    ['wrong issuer', { iss: 'https://evil.example' }],
    ['expired', { exp: Math.floor(Date.now() / 1000) - 3600 }],
    ['issued in the future', { iat: Math.floor(Date.now() / 1000) + 3600 }],
    ['unverified email', { email_verified: false }],
  ])('rejects a token with %s', async (_label, overrides) => {
    const credential = await signer.sign(googleClaims(ADMIN_EMAIL, CLIENT_ID, overrides))
    await expect(verifyGoogleIdToken(credential, env, { fetchImpl: signer.fetchStub }))
      .rejects.toMatchObject({ status: 401 })
  })

  it('rejects a wrong nonce, a foreign key with the same id, tampering, and alg=none', async () => {
    const credential = await signer.sign(googleClaims(ADMIN_EMAIL, CLIENT_ID, { nonce: 'a' }))
    await expect(verifyGoogleIdToken(credential, env, { fetchImpl: signer.fetchStub, nonce: 'b' })).rejects.toMatchObject({ status: 401 })

    const impostor = await createGoogleSigner(signer.kid)
    const forged = await impostor.sign(googleClaims(ADMIN_EMAIL, CLIENT_ID))
    await expect(verifyGoogleIdToken(forged, env, { fetchImpl: signer.fetchStub })).rejects.toMatchObject({ status: 401 })

    const other = await signer.sign(googleClaims('someone@else.test', CLIENT_ID))
    const [header, , signature] = other.split('.')
    const forgedClaims = Buffer.from(JSON.stringify(googleClaims(ADMIN_EMAIL, CLIENT_ID))).toString('base64url')
    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', kid: signer.kid })).toString('base64url')
    for (const bad of [`${header}.${forgedClaims}.${signature}`, `${noneHeader}.${forgedClaims}.`, 'not-a-jwt', 42]) {
      await expect(verifyGoogleIdToken(bad, env, { fetchImpl: signer.fetchStub })).rejects.toMatchObject({ status: 401 })
    }
  })
})

describe('session tokens', () => {
  it('round-trips, and rejects tampering, expiry, and a different secret', async () => {
    const now = 1_800_000_000
    const token = await createSessionToken({ authorId: 1, email: ADMIN_EMAIL }, env, now)

    expect(await readSessionToken(token, env, now)).toMatchObject({ sub: 1, email: ADMIN_EMAIL })
    expect(await readSessionToken(`${token}x`, env, now)).toBeNull()
    expect(await readSessionToken(token, env, now + 9 * 60 * 60)).toBeNull()
    expect(await readSessionToken(token, { SESSION_SECRET: 'a-completely-different-secret-value-0000' }, now)).toBeNull()
  })
})

describe('GET /api/auth/google/start', () => {
  it('redirects to Google with the account chooser forced and a signed state cookie', async () => {
    const { response, location, stateCookie } = await startSignIn()

    expect(response.status).toBe(302)
    expect(location.origin + location.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(location.searchParams.get('prompt')).toBe('select_account')
    expect(location.searchParams.get('client_id')).toBe(CLIENT_ID)
    expect(location.searchParams.get('response_type')).toBe('code')
    expect(location.searchParams.get('scope')).toBe('openid email profile')
    expect(location.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/google/callback`)
    expect(location.searchParams.get('state')).toMatch(/^[\w-]{43}$/)
    expect(location.searchParams.get('nonce')).toMatch(/^[\w-]{43}$/)
    expect(location.toString()).not.toContain('GOCSPX')
    expect(stateCookie).toMatch(new RegExp(`^${OAUTH_STATE_COOKIE}=`))
    expect(response.headers.getSetCookie()[0]).toMatch(/HttpOnly; Secure; SameSite=Lax/)
  })

  it('sends visitors back with a message when sign-in is not configured', async () => {
    env = createEnv({ GOOGLE_OAUTH_KEY: '' })
    const response = await call(startRoute, env, { path: '/api/auth/google/start' })
    expect(locationOf(response).search).toBe('?signin=auth_not_configured')
  })
})

describe('GET /api/auth/google/callback', () => {
  it('signs in an allow-listed account, exchanging the code with the secret server-side', async () => {
    const response = await completeSignIn(ADMIN_EMAIL)

    expect(response.status).toBe(302)
    expect(locationOf(response).pathname).toBe('/admin/settings')
    expect(tokenRequests).toEqual([expect.objectContaining({
      code: 'one-time-code',
      client_id: CLIENT_ID,
      client_secret: 'GOCSPX-test-client-secret',
      grant_type: 'authorization_code',
      redirect_uri: `${ORIGIN}/api/auth/google/callback`,
    })])

    const cookies = response.headers.getSetCookie()
    expect(cookies.find((c) => c.startsWith(`${OAUTH_STATE_COOKIE}=;`))).toMatch(/Max-Age=0/)
    expect(cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`))).toMatch(/HttpOnly; Secure; SameSite=Strict/)
    expect(env.DB.raw.prepare('SELECT email FROM authors').all().map((r) => r.email)).toEqual([ADMIN_EMAIL])
  })

  it('denies an account that is not on the allow-list outright: no session, no record', async () => {
    const response = await completeSignIn('patient@gmail.com')

    expect(locationOf(response).search).toBe('?signin=not_authorized')
    expect(cookieFrom(response, SESSION_COOKIE)).toBeUndefined()
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS c FROM authors').get().c).toBe(0)
  })

  it('rejects a mismatched state, a missing state cookie, and a wrong nonce', async () => {
    expect(locationOf(await completeSignIn(ADMIN_EMAIL, { stateOverride: 'forged' })).search).toBe('?signin=expired')

    const noCookie = await call(callbackRoute, env, { path: '/api/auth/google/callback?code=x&state=y' })
    expect(locationOf(noCookie).search).toBe('?signin=expired')

    const wrongNonce = await completeSignIn(ADMIN_EMAIL, { claimOverrides: { nonce: 'replayed' } })
    expect(locationOf(wrongNonce).search).toBe('?signin=invalid_credential')
    expect(cookieFrom(wrongNonce, SESSION_COOKIE)).toBeUndefined()
  })

  it('reports cancellation and failed code exchanges', async () => {
    const cancelled = await completeSignIn(ADMIN_EMAIL, { query: 'error=access_denied&state=x' })
    expect(locationOf(cancelled).search).toBe('?signin=cancelled')

    const { location, stateCookie } = await startSignIn()
    tokenResponse = () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })
    const failed = await call(callbackRoute, env, {
      path: `/api/auth/google/callback?code=bad&state=${location.searchParams.get('state')}`,
      cookie: stateCookie,
    })
    expect(locationOf(failed).search).toBe('?signin=invalid_credential')
  })

  it('only ever returns to admin paths on this site', () => {
    expect(safeReturnTo('/admin/posts/3/edit')).toBe('/admin/posts/3/edit')
    for (const evil of ['https://evil.example', '//evil.example', '/admin//evil.example', '/blog', '/administrator', '/admin\\evil', null]) {
      expect(safeReturnTo(evil)).toBe('/admin')
    }
  })
})

describe('session lifecycle and admin guard', () => {
  async function signedInCookie() {
    return cookieFrom(await completeSignIn(ADMIN_EMAIL), SESSION_COOKIE)
  }

  it('GET returns the admin with a cookie and 401 without one', async () => {
    const cookie = await signedInCookie()
    const signedIn = await call(sessionRoute, env, { path: '/api/auth/session', cookie })
    expect((await signedIn.json()).author.email).toBe(ADMIN_EMAIL)
    expect((await call(sessionRoute, env, { path: '/api/auth/session' })).status).toBe(401)
  })

  it('blocks admin routes without a session and rejects cross-site writes', async () => {
    expect((await call(adminPostsRoute, env, { path: '/api/admin/posts' })).status).toBe(401)

    const cookie = await signedInCookie()
    const crossSite = await call(adminPostsRoute, env, {
      method: 'POST', path: '/api/admin/posts', cookie, origin: 'https://evil.example', body: { title: 'x', body: 'y', status: 'draft' },
    })
    expect(crossSite.status).toBe(403)

    const formPost = await call(adminPostsRoute, env, {
      method: 'POST', path: '/api/admin/posts', cookie, body: 'title=x', contentType: 'application/x-www-form-urlencoded',
    })
    expect(formPost.status).toBe(415)
  })

  it('revokes access immediately when an email is removed from ALLOWED_EMAILS', async () => {
    const cookie = await signedInCookie()
    expect((await call(adminPostsRoute, env, { path: '/api/admin/posts', cookie })).status).toBe(200)

    env.ALLOWED_EMAILS = 'someone-else@clinic.test'
    expect((await call(adminPostsRoute, env, { path: '/api/admin/posts', cookie })).status).toBe(403)
  })

  it('fails closed when the session secret is weak', async () => {
    env = createEnv({ SESSION_SECRET: 'short' })
    const response = await call(adminPostsRoute, env, { path: '/api/admin/posts' })
    expect(response.status).toBe(503)
  })

  it('DELETE clears the cookie', async () => {
    const response = await call(sessionRoute, env, { method: 'DELETE', path: '/api/auth/session' })
    expect(response.status).toBe(204)
    expect(response.headers.get('set-cookie')).toMatch(/Max-Age=0/)
  })
})
