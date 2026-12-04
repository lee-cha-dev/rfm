/**
 * Shared HTTP helpers for the blog's Cloudflare Pages Functions.
 * They keep every API response JSON-shaped, uncached unless stated, and
 * consistent in error structure so the browser client can map failures.
 */

const NO_STORE = 'no-store'
const MAX_BODY_BYTES = 256 * 1024

/**
 * Raised by handlers to end a request with a specific status and API error.
 * The API middleware converts it to a JSON response.
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export class HttpError extends Error {
  /**
   * @param {number} status The HTTP status code.
   * @param {string} code A stable machine-readable error code.
   * @param {string} message A safe, human-readable explanation.
   * @param {Record<string, string>} [fields] Field-level validation messages.
   */
  constructor(status, code, message, fields) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

/**
 * Creates a JSON response with no-store caching by default.
 *
 * @param {unknown} data The serializable response body.
 * @param {number} [status] The HTTP status code.
 * @param {HeadersInit} [headers] Additional headers.
 * @returns {Response} The JSON response.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function json(data, status = 200, headers = {}) {
  const responseHeaders = new Headers(headers)
  responseHeaders.set('content-type', 'application/json; charset=utf-8')
  if (!responseHeaders.has('cache-control')) responseHeaders.set('cache-control', NO_STORE)
  responseHeaders.set('x-content-type-options', 'nosniff')

  return new Response(status === 204 ? null : JSON.stringify(data), { status, headers: responseHeaders })
}

/**
 * Converts an HttpError into its JSON response shape.
 *
 * @param {HttpError} error The raised API error.
 * @returns {Response} The JSON error response.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function errorResponse(error) {
  return json(
    { error: { code: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) } },
    error.status,
  )
}

/**
 * Dispatches a Pages Functions context to the handler for its HTTP method and
 * answers unsupported methods with 405 instead of falling through to assets.
 *
 * @param {Record<string, (context: object) => Promise<Response>|Response>} handlers Handlers keyed by method.
 * @returns {(context: object) => Promise<Response>} A Pages Functions onRequest handler.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function methodRouter(handlers) {
  return async (context) => {
    const handler = handlers[context.request.method]

    if (!handler) {
      throw new HttpError(405, 'method_not_allowed', 'This method is not supported here.')
    }

    return handler(context)
  }
}

/**
 * Reads and parses a JSON request body with a size limit and content-type check.
 * Requiring application/json also blocks simple cross-site form posts.
 *
 * @param {Request} request The incoming request.
 * @returns {Promise<Record<string, unknown>>} The parsed object body.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function readJson(request) {
  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().startsWith('application/json')) {
    throw new HttpError(415, 'unsupported_media_type', 'Requests must be sent as JSON.')
  }

  const text = await request.text()
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    throw new HttpError(413, 'payload_too_large', 'The request is too large.')
  }

  let body
  try {
    body = JSON.parse(text)
  } catch {
    throw new HttpError(400, 'invalid_json', 'The request body is not valid JSON.')
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'invalid_json', 'The request body must be a JSON object.')
  }

  return body
}

/**
 * Rejects state-changing requests whose Origin header names a different site.
 * Combined with SameSite=Strict cookies and JSON-only bodies, this is the
 * admin API's cross-site request forgery defense.
 *
 * @param {Request} request The incoming request.
 * @returns {void}
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function assertSameOrigin(request) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return

  const origin = request.headers.get('origin')
  if (!origin) return

  if (origin !== new URL(request.url).origin) {
    throw new HttpError(403, 'cross_origin', 'Cross-site requests are not allowed.')
  }
}

/**
 * Parses a positive integer route parameter.
 *
 * @param {unknown} value The raw parameter.
 * @returns {number} The parsed identifier.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function parseId(value) {
  const id = Number(value)
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new HttpError(404, 'not_found', 'The requested item could not be found.')
  }
  return id
}
