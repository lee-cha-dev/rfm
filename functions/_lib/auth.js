import { HttpError } from './http.js'

/**
 * Server-side administrator authentication for the blog.
 *
 * Flow (OpenID Connect authorization code, server side):
 * 1. /api/auth/google/start sets a short-lived signed state cookie (state,
 *    nonce, return path) and redirects to Google with prompt=select_account,
 *    so Google always shows its account chooser, including "Use another
 *    account", instead of silently using the browser's active account.
 * 2. /api/auth/google/callback checks the state, exchanges the one-time code
 *    for an ID token using the client secret (GOOGLE_OAUTH_KEY, never sent
 *    to the browser), verifies the token's RS256 signature against Google's
 *    keys plus issuer, audience, expiry, nonce, and verified email, and
 *    admits only addresses on ALLOWED_EMAILS.
 * 3. Admitted users receive a short-lived HMAC-signed, HttpOnly session
 *    cookie. Every admin request re-checks the allow-list, so removing an
 *    address revokes access on the next request.
 */

export const SESSION_COOKIE = '__Host-rfm_blog_session'
export const SESSION_TTL_SECONDS = 8 * 60 * 60
export const OAUTH_STATE_COOKIE = '__Host-rfm_blog_oauth'
export const OAUTH_STATE_TTL_SECONDS = 10 * 60
export const ADMIN_HOME = '/admin'

const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs'
const GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com'])
const CLOCK_SKEW_SECONDS = 60
const MIN_SESSION_SECRET_LENGTH = 32

let cachedKeys = { expiresAt: 0, keys: new Map() }

const encoder = new TextEncoder()

function base64UrlToBytes(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function bytesToBase64Url(bytes) {
  let binary = ''
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function decodeJsonSegment(segment) {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment)))
}

/**
 * Parses the comma-separated ALLOWED_EMAILS value into a normalized set.
 *
 * @param {string|undefined} value The raw secret value.
 * @returns {Set<string>} Lowercase allowed addresses.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function parseAllowedEmails(value) {
  return new Set(
    String(value ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.includes('@')),
  )
}

/**
 * Reports whether an email address is on the administrator allow-list.
 *
 * @param {string} email The address to check.
 * @param {object} env The Pages Functions environment.
 * @returns {boolean} Whether the address may administer the blog.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function isAllowedEmail(email, env) {
  return typeof email === 'string' && parseAllowedEmails(env.ALLOWED_EMAILS).has(email.trim().toLowerCase())
}

/**
 * Confirms the environment has everything authentication needs, failing
 * closed with a 503 when a deployment is misconfigured.
 *
 * @param {object} env The Pages Functions environment.
 * @returns {void}
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function assertAuthConfigured(env) {
  if (!env.GOOGLE_CLIENT_ID
    || !env.GOOGLE_OAUTH_KEY
    || parseAllowedEmails(env.ALLOWED_EMAILS).size === 0
    || String(env.SESSION_SECRET ?? '').length < MIN_SESSION_SECRET_LENGTH) {
    throw new HttpError(503, 'auth_not_configured', 'Administrator sign-in is not configured on this server.')
  }
}

async function loadGoogleKeys(fetchImpl) {
  const now = Date.now()
  if (cachedKeys.expiresAt > now && cachedKeys.keys.size > 0) return cachedKeys.keys

  const response = await fetchImpl(GOOGLE_CERTS_URL)
  if (!response.ok) {
    throw new HttpError(502, 'google_keys_unavailable', 'Google sign-in could not be verified. Please try again.')
  }

  const { keys = [] } = await response.json()
  const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get('cache-control') ?? '')?.[1] ?? 3600)
  const imported = new Map()

  for (const jwk of keys) {
    if (jwk.kty !== 'RSA' || !jwk.kid) continue
    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    )
    imported.set(jwk.kid, key)
  }

  cachedKeys = { expiresAt: now + Math.min(maxAge, 86400) * 1000, keys: imported }
  return imported
}

/**
 * Clears the in-memory Google signing-key cache. Used by tests.
 *
 * @returns {void}
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function resetGoogleKeyCache() {
  cachedKeys = { expiresAt: 0, keys: new Map() }
}

/**
 * Verifies a Google ID token and returns its identity claims.
 *
 * @param {string} credential The compact JWT from Google Identity Services.
 * @param {object} env The Pages Functions environment.
 * @param {{fetchImpl?: typeof fetch, nowSeconds?: number, nonce?: string}} [options] The expected nonce and test seams.
 * @returns {Promise<{email: string, name: string}>} The verified identity.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function verifyGoogleIdToken(credential, env, { fetchImpl = fetch, nowSeconds, nonce } = {}) {
  const invalid = () => new HttpError(401, 'invalid_credential', 'Google sign-in could not be verified. Please try again.')

  if (typeof credential !== 'string' || credential.length > 8192) throw invalid()
  const segments = credential.split('.')
  if (segments.length !== 3) throw invalid()

  let header
  let claims
  try {
    header = decodeJsonSegment(segments[0])
    claims = decodeJsonSegment(segments[1])
  } catch {
    throw invalid()
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw invalid()

  let keys = await loadGoogleKeys(fetchImpl)
  if (!keys.has(header.kid)) {
    // Google rotates keys; refetch once before rejecting an unknown key id.
    resetGoogleKeyCache()
    keys = await loadGoogleKeys(fetchImpl)
  }
  const key = keys.get(header.kid)
  if (!key) throw invalid()

  const signatureValid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    base64UrlToBytes(segments[2]),
    encoder.encode(`${segments[0]}.${segments[1]}`),
  )
  if (!signatureValid) throw invalid()

  const now = nowSeconds ?? Math.floor(Date.now() / 1000)
  if (!GOOGLE_ISSUERS.has(claims.iss)) throw invalid()
  if (claims.aud !== env.GOOGLE_CLIENT_ID) throw invalid()
  if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_SECONDS < now) throw invalid()
  if (typeof claims.iat === 'number' && claims.iat - CLOCK_SKEW_SECONDS > now) throw invalid()
  if (claims.email_verified !== true || typeof claims.email !== 'string') throw invalid()
  if (nonce !== undefined && claims.nonce !== nonce) throw invalid()

  return {
    email: claims.email.toLowerCase(),
    name: typeof claims.name === 'string' && claims.name.trim() ? claims.name.trim() : claims.email.split('@')[0],
  }
}

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

async function signValue(data, env) {
  const payload = bytesToBase64Url(encoder.encode(JSON.stringify(data)))
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(env.SESSION_SECRET), encoder.encode(payload))
  return `${payload}.${bytesToBase64Url(signature)}`
}

async function readSignedValue(token, env, nowSeconds) {
  if (typeof token !== 'string') return null
  const [payload, signature, extra] = token.split('.')
  if (!payload || !signature || extra !== undefined) return null

  try {
    const valid = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(env.SESSION_SECRET),
      base64UrlToBytes(signature),
      encoder.encode(payload),
    )
    if (!valid) return null

    const data = decodeJsonSegment(payload)
    if (typeof data.exp !== 'number' || data.exp <= nowSeconds) return null
    return data
  } catch {
    return null
  }
}

/**
 * Creates a signed session token for an administrator.
 *
 * @param {{authorId: number, email: string}} session The session subject.
 * @param {object} env The Pages Functions environment.
 * @param {number} [nowSeconds] The current Unix time, for tests.
 * @returns {Promise<string>} The signed token.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function createSessionToken({ authorId, email }, env, nowSeconds = Math.floor(Date.now() / 1000)) {
  return signValue({ kind: 'session', sub: authorId, email, exp: nowSeconds + SESSION_TTL_SECONDS }, env)
}

/**
 * Verifies a signed session token and returns its payload, or null.
 *
 * @param {string|undefined} token The cookie value.
 * @param {object} env The Pages Functions environment.
 * @param {number} [nowSeconds] The current Unix time, for tests.
 * @returns {Promise<{sub: number, email: string, exp: number}|null>} The session payload.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function readSessionToken(token, env, nowSeconds = Math.floor(Date.now() / 1000)) {
  const session = await readSignedValue(token, env, nowSeconds)
  if (!session || session.kind !== 'session') return null
  if (!Number.isSafeInteger(session.sub) || typeof session.email !== 'string') return null
  return session
}

/**
 * Creates a URL-safe random value for OAuth state and nonce parameters.
 *
 * @returns {string} 256 bits of randomness, base64url-encoded.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function randomToken() {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)))
}

/**
 * Restricts post-sign-in redirects to admin paths on this site.
 *
 * @param {unknown} value The requested return path.
 * @returns {string} A safe admin path.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function safeReturnTo(value) {
  const path = typeof value === 'string' ? value : ''
  const isAdminPath = path === ADMIN_HOME || path.startsWith(`${ADMIN_HOME}/`)
  return isAdminPath && !/[\\\s]/.test(path) && !path.includes('//') ? path : ADMIN_HOME
}

/**
 * Creates the signed, short-lived OAuth state cookie value.
 *
 * @param {{state: string, nonce: string, returnTo: string}} data The pending sign-in.
 * @param {object} env The Pages Functions environment.
 * @param {number} [nowSeconds] The current Unix time, for tests.
 * @returns {Promise<string>} The signed value.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function createOAuthState(data, env, nowSeconds = Math.floor(Date.now() / 1000)) {
  return signValue({ kind: 'oauth', ...data, exp: nowSeconds + OAUTH_STATE_TTL_SECONDS }, env)
}

/**
 * Verifies the OAuth state cookie value.
 *
 * @param {string|undefined} token The cookie value.
 * @param {object} env The Pages Functions environment.
 * @param {number} [nowSeconds] The current Unix time, for tests.
 * @returns {Promise<{state: string, nonce: string, returnTo: string}|null>} The pending sign-in.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function readOAuthState(token, env, nowSeconds = Math.floor(Date.now() / 1000)) {
  const data = await readSignedValue(token, env, nowSeconds)
  if (!data || data.kind !== 'oauth' || typeof data.state !== 'string' || typeof data.nonce !== 'string') return null
  return { state: data.state, nonce: data.nonce, returnTo: safeReturnTo(data.returnTo) }
}

/**
 * Builds the OAuth redirect URI for this deployment. Google requires it to
 * exactly match an Authorized redirect URI on the OAuth client.
 *
 * @param {Request} request The incoming request.
 * @returns {string} The callback URL.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function oauthCallbackUrl(request) {
  return `${new URL(request.url).origin}/api/auth/google/callback`
}

/**
 * Builds Google's authorization URL. prompt=select_account makes Google show
 * the account chooser (with "Use another account") on every sign-in.
 *
 * @param {{clientId: string, redirectUri: string, state: string, nonce: string}} options The request values.
 * @returns {string} The authorization URL.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function googleAuthorizationUrl({ clientId, redirectUri, state, nonce }) {
  const url = new URL(GOOGLE_AUTHORIZE_URL)
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    state,
    nonce,
  }).toString()
  return url.toString()
}

/**
 * Exchanges an authorization code for Google's ID token, server to server.
 *
 * @param {string} code The one-time authorization code.
 * @param {string} redirectUri The redirect URI used in the authorization request.
 * @param {object} env The Pages Functions environment.
 * @param {typeof fetch} [fetchImpl] A fetch implementation, for tests.
 * @returns {Promise<string>} The compact ID token.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function exchangeAuthorizationCode(code, redirectUri, env, fetchImpl = fetch) {
  const response = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_OAUTH_KEY,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }).toString(),
  })

  const payload = await response.json().catch(() => ({}))
  if (!response.ok || typeof payload.id_token !== 'string') {
    throw new HttpError(401, 'invalid_credential', 'Google sign-in could not be verified. Please try again.')
  }
  return payload.id_token
}

/**
 * Reads one cookie value from a request.
 *
 * @param {Request} request The incoming request.
 * @param {string} name The cookie name.
 * @returns {string|undefined} The cookie value.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function readCookie(request, name) {
  const header = request.headers.get('cookie') ?? ''
  for (const part of header.split(';')) {
    const separator = part.indexOf('=')
    if (separator === -1) continue
    if (part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim()
  }
  return undefined
}

/**
 * Builds the Set-Cookie header value for a new or cleared session.
 *
 * @param {string} value The token, or an empty string to clear.
 * @param {number} maxAge The cookie lifetime in seconds.
 * @param {string} [name] The cookie name.
 * @param {'Strict'|'Lax'} [sameSite] Lax only for the OAuth state cookie, which must survive Google's top-level redirect back.
 * @returns {string} The Set-Cookie header value.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function sessionCookie(value, maxAge, name = SESSION_COOKIE, sameSite = 'Strict') {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=${sameSite}`
}

/**
 * Resolves the signed-in administrator for an admin API request, or throws.
 * The allow-list is re-checked on every call so revocation is immediate.
 *
 * @param {{request: Request, env: object}} context The Pages Functions context.
 * @returns {Promise<{id: number, email: string, displayName: string}>} The administrator.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function requireAdmin({ request, env }) {
  assertAuthConfigured(env)

  const session = await readSessionToken(readCookie(request, SESSION_COOKIE), env)
  if (!session) {
    throw new HttpError(401, 'not_signed_in', 'Your session has ended. Please sign in again.')
  }

  if (!isAllowedEmail(session.email, env)) {
    throw new HttpError(403, 'not_authorized', 'This account is not authorized to manage the blog.')
  }

  const author = await env.DB
    .prepare('SELECT id, email, display_name FROM authors WHERE id = ?1 AND email = ?2')
    .bind(session.sub, session.email)
    .first()

  if (!author) {
    throw new HttpError(401, 'not_signed_in', 'Your session has ended. Please sign in again.')
  }

  return { id: author.id, email: author.email, displayName: author.display_name }
}
