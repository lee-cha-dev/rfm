import { deleteTag, updateTag } from '../../../_lib/blogRepository.js'
import { json, methodRouter, parseId, readJson } from '../../../_lib/http.js'
import { validateTagInput } from '../../../_lib/validation.js'

/**
 * /api/admin/tags/:id
 * PUT    renames or redescribes a category.
 * DELETE removes it; posts keep their other categories.
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async PUT({ request, env, params }) {
    const id = parseId(params.id)
    const input = validateTagInput(await readJson(request))
    await updateTag(env.DB, id, input)
    return json({ tag: { id, ...input } })
  },

  async DELETE({ env, params }) {
    await deleteTag(env.DB, parseId(params.id))
    return json(null, 204)
  },
})
