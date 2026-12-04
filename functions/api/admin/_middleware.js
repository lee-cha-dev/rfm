import { requireAdmin } from '../../_lib/auth.js'

/**
 * Guards every /api/admin route. Handlers receive the verified administrator
 * as context.data.admin and never run for signed-out or revoked accounts.
 *
 * @param {object} context The Pages Functions context.
 * @returns {Promise<Response>} The downstream response.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function onRequest(context) {
  context.data.admin = await requireAdmin(context)
  return context.next()
}
