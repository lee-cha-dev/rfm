import { getSettings, listPublishedPosts, listTags } from '../../_lib/blogRepository.js'
import { json, methodRouter } from '../../_lib/http.js'

function withoutStatus(post) {
  const publicPost = { ...post }
  delete publicPost.status
  return publicPost
}

/**
 * GET /api/blog — everything the public blog index needs in one request:
 * settings, categories that have published posts, and published summaries.
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async GET({ env }) {
    const [settings, tags, posts] = await Promise.all([
      getSettings(env.DB),
      listTags(env.DB),
      listPublishedPosts(env.DB),
    ])

    return json(
      {
        settings,
        tags: tags
          .filter((tag) => tag.publishedCount > 0)
          .map(({ id, name, slug, description, publishedCount }) => ({ id, name, slug, description, postCount: publishedCount })),
        posts: posts.map(withoutStatus),
      },
    )
  },
})
