import { onRequest as apiMiddleware } from '../../functions/api/_middleware.js'
import { onRequest as adminMiddleware } from '../../functions/api/admin/_middleware.js'
import { createTestD1 } from './d1Shim.js'

/**
 * Test harness that mimics Cloudflare Pages Functions routing closely enough
 * to run real handlers: /api middleware, then /api/admin middleware for admin
 * paths, then the route handler, sharing one context.data object.
 */

export const ORIGIN = 'https://clinic.test'
export const CLIENT_ID = 'test-client.apps.googleusercontent.com'
export const ADMIN_EMAIL = 'author@clinic.test'
export const SECOND_ADMIN_EMAIL = 'editor@clinic.test'

/**
 * Builds a Pages environment with a migrated database and auth secrets.
 *
 * @param {object} [overrides] Environment overrides.
 * @returns {object} The environment.
 */
export function createEnv(overrides = {}) {
  return {
    DB: createTestD1(),
    GOOGLE_CLIENT_ID: CLIENT_ID,
    ALLOWED_EMAILS: ` ${ADMIN_EMAIL.toUpperCase()} , ${SECOND_ADMIN_EMAIL}`,
    GOOGLE_OAUTH_KEY: 'GOCSPX-test-client-secret',
    SESSION_SECRET: 'test-session-secret-that-is-long-enough-123456',
    ...overrides,
  }
}

/**
 * Calls a route handler through the middleware chain.
 *
 * @param {Function} handler The route's onRequest export.
 * @param {object} env The environment.
 * @param {object} options Request options.
 * @returns {Promise<Response>} The response.
 */
export async function call(handler, env, {
  method = 'GET',
  path = '/api',
  params = {},
  body,
  cookie,
  origin = ORIGIN,
  contentType = 'application/json',
  headers: extraHeaders = {},
} = {}) {
  const headers = new Headers(extraHeaders)
  if (cookie) headers.set('cookie', cookie)
  if (origin && method !== 'GET') headers.set('origin', origin)
  if (body !== undefined) headers.set('content-type', contentType)

  const request = new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    // Text and bytes (a picture upload) are sent as they are; anything else as JSON.
    body: body === undefined ? undefined : (typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body)),
  })

  const chain = path.startsWith('/api/admin') ? [adminMiddleware, handler] : [handler]
  const data = {}

  const run = (index) => chain[index]({ request, env, params, data, next: () => run(index + 1) })

  return apiMiddleware({ request, env, params, data, next: () => run(0) })
}

/**
 * Extracts the session cookie pair from a Set-Cookie header.
 *
 * @param {Response} response A sign-in response.
 * @param {string} [name] The cookie name; defaults to the first cookie.
 * @returns {string|undefined} The `name=value` cookie pair.
 */
export function cookieFrom(response, name) {
  const cookies = response.headers.getSetCookie()
  const match = name ? cookies.find((cookie) => cookie.startsWith(`${name}=`)) : cookies[0]
  return match?.split(';')[0]
}
