import { listDeletedPosts, purgeDeletedPosts, purgeExpiredPosts, restorePosts } from '../../_lib/blogRepository.js'
import { HttpError, json, methodRouter, readJson } from '../../_lib/http.js'

function parseIds(ids) {
  const unique = [...new Set(Array.isArray(ids) ? ids.map(Number) : [])]
  if (unique.length === 0 || unique.length > 100 || unique.some((id) => !Number.isSafeInteger(id) || id < 1)) {
    throw new HttpError(422, 'validation_failed', 'Choose between 1 and 100 posts.')
  }
  return unique
}

/**
 * /api/admin/deleted — Recently deleted.
 * GET  lists deleted posts (after removing any past the 30-day window).
 * POST { action: 'restore', ids }    restores posts (published ones come back hidden).
 *      { action: 'purge', ids }      permanently deletes posts.
 *      { action: 'purgeAll' }        empties Recently deleted.
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET({ env }) {
    await purgeExpiredPosts(env.DB)
    return json({ posts: await listDeletedPosts(env.DB) })
  },

  async POST({ request, env }) {
    const { action, ids } = await readJson(request)
    if (action === 'restore') return json({ restored: await restorePosts(env.DB, parseIds(ids)) })
    if (action === 'purge') return json({ deleted: await purgeDeletedPosts(env.DB, parseIds(ids)) })
    if (action === 'purgeAll') return json({ deleted: await purgeDeletedPosts(env.DB, 'all') })
    throw new HttpError(422, 'validation_failed', 'Choose restore, purge, or purgeAll.')
  },
})
