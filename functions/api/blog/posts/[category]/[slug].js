import { getPublishedPostBySlug } from '../../../../_lib/blogRepository.js'
import { HttpError, json, methodRouter } from '../../../../_lib/http.js'
import { isPostPath } from '../../../../_lib/validation.js'

/**
 * GET /api/blog/posts/:category/:slug — one published post by its web
 * address. Drafts are never exposed.
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET({ env, params }) {
    const path = `${params.category}/${params.slug}`
    const post = isPostPath(path) ? await getPublishedPostBySlug(env.DB, path) : null
    if (!post) throw new HttpError(404, 'not_found', 'This post could not be found.')

    const publicPost = { ...post }
    delete publicPost.status
    return json({ post: publicPost })
  },
})
