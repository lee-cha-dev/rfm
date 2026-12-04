import { getSettings, updateAuthorProfile, updateSettings } from '../../_lib/blogRepository.js'
import { json, methodRouter, readJson } from '../../_lib/http.js'
import { validateProfileInput, validateSettingsInput } from '../../_lib/validation.js'

/**
 * /api/admin/settings
 * GET returns the blog settings and the signed-in author's profile.
 * PUT saves either { settings } or { profile } (or both).
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET({ env, data }) {
    return json({ settings: await getSettings(env.DB), profile: { displayName: data.admin.displayName } })
  },

  async PUT({ request, env, data }) {
    const body = await readJson(request)
    const settingsInput = body.settings ? validateSettingsInput(body.settings) : null
    const profileInput = body.profile ? validateProfileInput(body.profile) : null

    const settings = settingsInput ? await updateSettings(env.DB, settingsInput) : await getSettings(env.DB)
    if (profileInput) await updateAuthorProfile(env.DB, data.admin.id, profileInput)

    return json({
      settings,
      profile: { displayName: profileInput?.displayName ?? data.admin.displayName },
    })
  },
})
