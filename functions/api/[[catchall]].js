import { HttpError } from '../_lib/http.js'

/**
 * Answers unknown /api paths with a JSON 404 instead of the SPA's index.html.
 *
 * @returns {never}
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function onRequest() {
  throw new HttpError(404, 'not_found', 'This API route does not exist.')
}
