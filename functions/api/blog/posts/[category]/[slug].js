import { isAllowedEmail, readCookie, readSessionToken, SESSION_COOKIE } from '../../../../_lib/auth.js'
import { getPublishedPostBySlug } from '../../../../_lib/blogRepository.js'
import { recordPostView, transientClientIp } from '../../../../_lib/blogStats.js'
import { HttpError, json, methodRouter } from '../../../../_lib/http.js'
import { isPostPath } from '../../../../_lib/validation.js'

async function isSignedInAdmin(request, env) {
  const token = readCookie(request, SESSION_COOKIE)
  if (!token) return false
  try {
    const session = await readSessionToken(token, env)
    return Boolean(session && isAllowedEmail(session.email, env))
  } catch {
    return false
  }
}

/**
 * GET /api/blog/posts/:category/:slug — one published post by its web
 * address. Drafts are never exposed. Records a privacy-first view count and
 * normalized referrer for non-admin visitors.
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET({ request, env, params }) {
    const path = `${params.category}/${params.slug}`
    const post = isPostPath(path) ? await getPublishedPostBySlug(env.DB, path) : null
    if (!post) throw new HttpError(404, 'not_found', 'This post could not be found.')

    // Record aggregate view statistics for public readers without ever blocking
    // post delivery. Signed-in clinic administrators are skipped so previews
    // do not inflate reader numbers.
    try {
      if (!(await isSignedInAdmin(request, env))) {
        const siteHost = new URL(request.url).hostname
        const rawReferrer = request.headers.get('x-blog-referrer') || request.headers.get('referer') || ''
        await recordPostView(env.DB, {
          postId: post.id,
          rawReferrer,
          siteHost,
          clientIp: transientClientIp(request),
          secret: env.SESSION_SECRET,
        })
      }
    } catch (error) {
      console.error('Blog view recording failed', error)
    }

    const publicPost = { ...post }
    delete publicPost.status
    return json({ post: publicPost })
  },
})
