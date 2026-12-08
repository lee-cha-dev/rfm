import { createPost, deletePosts, listAllPosts, purgeExpiredPosts, purgeUnusedImages } from '../../../_lib/blogRepository.js'
import { HttpError, json, methodRouter, readJson } from '../../../_lib/http.js'
import { validatePostInput } from '../../../_lib/validation.js'

/**
 * /api/admin/posts
 * GET    lists every post, drafts and hidden posts included (and first removes
 *        posts that have been in Recently deleted for more than 30 days, then
 *        pictures uploaded more than 30 days ago that no post uses).
 * POST   creates a post authored by the signed-in administrator.
 * DELETE moves several posts to Recently deleted: { ids: number[] } (1–100 ids).
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET({ env }) {
    await purgeExpiredPosts(env.DB)
    try {
      await purgeUnusedImages(env.DB)
    } catch (error) {
      console.error('Unused picture cleanup failed', error)
    }
    return json({ posts: await listAllPosts(env.DB) })
  },

  async POST({ request, env, data }) {
    const input = validatePostInput(await readJson(request))
    const post = await createPost(env.DB, input, data.admin.id)
    return json({ post }, 201)
  },

  async DELETE({ request, env }) {
    const { ids } = await readJson(request)
    const unique = [...new Set(Array.isArray(ids) ? ids.map(Number) : [])]
    if (unique.length === 0 || unique.length > 100 || unique.some((id) => !Number.isSafeInteger(id) || id < 1)) {
      throw new HttpError(422, 'validation_failed', 'Choose between 1 and 100 posts to delete.')
    }
    return json({ deleted: await deletePosts(env.DB, unique) })
  },
})
