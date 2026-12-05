/* global HTMLRewriter -- provided by the Cloudflare Workers runtime */
import { getPublishedPostBySlug } from '../../_lib/blogRepository.js'
import { isPostPath } from '../../_lib/validation.js'

/**
 * GET /blog/:category/:slug — the blog post page itself (not the API).
 *
 * The site is a single-page app, so every address answers with the same
 * index.html and the browser fills in the post. Link previews (Facebook,
 * LinkedIn, X, iMessage, Android Messages, WhatsApp, Slack…) do not run
 * scripts: they read the title, description, and picture straight from the
 * HTML. This handler writes the post's own values into those tags before the
 * page is sent, so a shared link shows the post's title, summary, and blog
 * image. Anything that is not a published post, and any failure, sends the
 * page unchanged.
 *
 * @param {object} context The Pages Functions context.
 * @returns {Promise<Response>} The page.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export async function onRequest(context) {
  const page = await context.next()
  const { request, env, params } = context

  try {
    const isHtml = (page.headers.get('content-type') ?? '').includes('text/html')
    if (!['GET', 'HEAD'].includes(request.method) || !isHtml || !env.DB || typeof HTMLRewriter === 'undefined') return page

    const path = `${params.category}/${params.slug}`
    const post = isPostPath(path) ? await getPublishedPostBySlug(env.DB, path) : null
    if (!post) return page

    return writePostTags(page, post, new URL(request.url).origin)
  } catch (error) {
    console.error('Link-preview tags could not be written', error)
    return page
  }
}

function escapeAttribute(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function writePostTags(page, post, origin) {
  const title = `${post.title} | Ro's Family Clinic`
  const description = post.summary
  const url = `${origin}/blog/${post.slug}`
  const image = post.coverImage?.preview
  const setContent = (value) => ({ element: (element) => element.setAttribute('content', value) })

  const extra = [
    ['property', 'og:url', url],
    ['property', 'article:published_time', post.publishedAt],
    ['property', 'article:modified_time', post.updatedAt],
    ['property', 'article:author', post.author.displayName],
  ]
  if (image) {
    extra.push(
      ['property', 'og:image', `${origin}${image.src}`],
      ['property', 'og:image:type', image.type],
      ['property', 'og:image:width', image.width],
      ['property', 'og:image:height', image.height],
      ['name', 'twitter:image', `${origin}${image.src}`],
    )
    if (post.coverImage.alt) {
      extra.push(['property', 'og:image:alt', post.coverImage.alt], ['name', 'twitter:image:alt', post.coverImage.alt])
    }
  }
  const tags = extra
    .filter(([, , value]) => value !== null && value !== undefined && value !== '')
    .map(([attribute, name, value]) => `<meta ${attribute}="${name}" content="${escapeAttribute(value)}"/>`)
    .join('')

  return new HTMLRewriter()
    .on('title', { element: (element) => element.setInnerContent(title) })
    .on('meta[name="description"]', setContent(description))
    .on('meta[property="og:type"]', setContent('article'))
    .on('meta[property="og:title"]', setContent(title))
    .on('meta[property="og:description"]', setContent(description))
    // A large picture card when the post has a blog image; the small card otherwise.
    .on('meta[name="twitter:card"]', setContent(image ? 'summary_large_image' : 'summary'))
    .on('meta[name="twitter:title"]', setContent(title))
    .on('meta[name="twitter:description"]', setContent(description))
    .on('head', { element: (element) => element.append(`<link rel="canonical" href="${escapeAttribute(url)}"/>${tags}`, { html: true }) })
    .transform(page)
}
