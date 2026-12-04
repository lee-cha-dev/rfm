import { createTag, listTags } from '../../../_lib/blogRepository.js'
import { json, methodRouter, readJson } from '../../../_lib/http.js'
import { validateTagInput } from '../../../_lib/validation.js'

/**
 * /api/admin/tags
 * GET  lists categories with published and total post counts.
 * POST creates a category.
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET({ env }) {
    return json({ tags: await listTags(env.DB) })
  },

  async POST({ request, env }) {
    const tag = await createTag(env.DB, validateTagInput(await readJson(request)))
    return json({ tag }, 201)
  },
})
