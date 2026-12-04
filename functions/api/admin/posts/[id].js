import { deletePost, getPostById, schedulePost, setPostHidden, unpublishPost, updatePost } from '../../../_lib/blogRepository.js'
import { HttpError, json, methodRouter, parseId, readJson } from '../../../_lib/http.js'
import { validatePostInput } from '../../../_lib/validation.js'

/**
 * /api/admin/posts/:id
 * GET    loads a post of any status for editing.
 * PUT    replaces its fields and categories.
 * PATCH  one change at a time:
 *        { hidden: boolean }            hide a published post or show it again;
 *        { scheduledAt: string|null }   schedule a draft (UTC ISO time) or cancel;
 *        { unpublish: true }            move a published post back to drafts.
 * DELETE moves it to Recently deleted (restorable for 30 days).
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET({ env, params }) {
    const post = await getPostById(env.DB, parseId(params.id))
    if (!post) throw new HttpError(404, 'not_found', 'This post no longer exists.')
    return json({ post })
  },

  async PUT({ request, env, params }) {
    const id = parseId(params.id)
    const input = validatePostInput(await readJson(request))
    return json({ post: await updatePost(env.DB, id, input) })
  },

  async PATCH({ request, env, params }) {
    const id = parseId(params.id)
    const body = await readJson(request)
    if (typeof body.hidden === 'boolean') return json({ post: await setPostHidden(env.DB, id, body.hidden) })
    if ('scheduledAt' in body) return json({ post: await schedulePost(env.DB, id, body.scheduledAt) })
    if (body.unpublish === true) return json({ post: await unpublishPost(env.DB, id) })
    throw new HttpError(422, 'validation_failed', 'Send hidden, scheduledAt, or unpublish.')
  },

  async DELETE({ env, params }) {
    await deletePost(env.DB, parseId(params.id))
    return json(null, 204)
  },
})
