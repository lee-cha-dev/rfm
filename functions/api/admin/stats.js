import { getBlogStats } from '../../_lib/blogStats.js'
import { HttpError, json, methodRouter } from '../../_lib/http.js'

/**
 * GET /api/admin/stats — aggregate blog statistics (total views, unique views,
 * ranked referrers, and per-post totals) with optional range (all, 30d, 7d)
 * and postId filters. Protected by /api/admin/_middleware.js.
 *
 * @author Lee Charles
 * @since 20261208
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET({ request, env }) {
    const url = new URL(request.url)
    const range = url.searchParams.get('range') || 'all'
    const rawPostId = url.searchParams.get('postId')

    let postId = null
    if (rawPostId !== null && rawPostId !== '') {
      if (!/^\d+$/.test(rawPostId) || Number(rawPostId) <= 0) {
        throw new HttpError(422, 'validation_failed', 'Choose a valid post.', {
          postId: 'Post id must be a positive integer.',
        })
      }
      postId = Number(rawPostId)
    }

    const stats = await getBlogStats(env.DB, { range, postId })
    return json(stats)
  },
})
