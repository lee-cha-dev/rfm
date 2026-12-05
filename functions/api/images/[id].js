import { getImage } from '../../_lib/blogRepository.js'
import { HttpError, methodRouter } from '../../_lib/http.js'
import { base64ToBytes } from '../../_lib/images.js'
import { IMAGE_ID } from '../../../shared/richTextSchema.js'

const ONE_YEAR = 'public, max-age=31536000, immutable'

/**
 * GET /api/images/:id — serves one stored picture.
 *
 * A picture's id is random and its file never changes, so the response is
 * cacheable forever: by browsers, and by Cloudflare's cache at each location,
 * which means the database is read at most once per picture per location.
 * Pictures in drafts are reachable only by someone who has their address.
 *
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET({ request, env, params, waitUntil }) {
    const id = String(params.id ?? '')
    if (!IMAGE_ID.test(id)) throw new HttpError(404, 'not_found', 'This picture could not be found.')

    const etag = `"${id}"`
    if (request.headers.get('if-none-match') === etag) {
      return new Response(null, { status: 304, headers: { etag, 'cache-control': ONE_YEAR } })
    }

    // caches.default exists on Cloudflare; tests and some local tools lack it.
    const cache = typeof caches !== 'undefined' ? caches.default : undefined
    const cacheKey = new Request(new URL(`/api/images/${id}`, request.url), { method: 'GET' })
    const cached = await cache?.match(cacheKey)
    if (cached) return cached

    const image = await getImage(env.DB, id)
    if (!image) throw new HttpError(404, 'not_found', 'This picture could not be found.')

    const bytes = base64ToBytes(image.data)
    const response = new Response(bytes, {
      headers: {
        'content-type': image.contentType,
        'content-length': String(bytes.byteLength),
        'cache-control': ONE_YEAR,
        etag,
        'x-content-type-options': 'nosniff',
        // A picture opened directly can never run scripts or load anything.
        'content-security-policy': "default-src 'none'; sandbox",
      },
    })
    if (cache) {
      const store = cache.put(cacheKey, response.clone())
      if (typeof waitUntil === 'function') waitUntil(store)
      else await store
    }
    return response
  },
})
