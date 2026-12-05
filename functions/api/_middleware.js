import { publishDuePosts } from '../_lib/blogRepository.js'
import { assertSameOrigin, errorResponse, HttpError } from '../_lib/http.js'

/**
 * Wraps every /api request: rejects cross-site writes, confirms the D1
 * binding exists, publishes scheduled drafts that are due, and converts
 * thrown errors into JSON responses without leaking internal details.
 *
 * @param {object} context The Pages Functions context.
 * @returns {Promise<Response>} The downstream or error response.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function onRequest(context) {
  try {
    assertSameOrigin(context.request)

    if (!context.env.DB) {
      throw new HttpError(503, 'database_not_configured', 'The blog database is not configured on this server.')
    }

    // Pages has no scheduled jobs: publish any scheduled drafts that are due
    // before answering, so readers see them from the scheduled time onward.
    // Picture files skip the check; a page of pictures should not run it once each.
    if (!new URL(context.request.url).pathname.startsWith('/api/images/')) {
      try {
        await publishDuePosts(context.env.DB)
      } catch (error) {
        console.error('Scheduled publishing check failed', error)
      }
    }

    return await context.next()
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error)

    console.error('Unhandled API error', error)
    return errorResponse(new HttpError(500, 'internal_error', 'Something went wrong. Please try again.'))
  }
}
