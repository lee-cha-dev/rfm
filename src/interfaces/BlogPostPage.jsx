import { useCallback } from 'react'
import { useParams } from 'react-router'
import BlogPostArticle from '../components/BlogPostArticle.jsx'
import { Button, Layout, Section, Shell, Text } from '../components/base/index.js'
import { CLINIC_CONFIG } from '../config/clinic.js'
import { useApiResource } from '../hooks/useApiResource.js'
import { useDocumentMetadata } from '../hooks/useDocumentMetadata.js'
import { blogApi } from '../utils/blogApi.js'
import { BLOG_ERROR_MESSAGES } from '../utils/errorCodes.js'
import ErrorPage from './ErrorPage.jsx'
import './BlogPostPage.css'

/**
 * Loads and presents one published blog post by its /blog/:category/:slug address, sets the
 * document title and description from the post, and falls back to the shared
 * 404 interface for unknown or unpublished slugs.
 *
 * @returns {import('react').JSX.Element} The blog post page.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function BlogPostPage() {
  const { category, slug } = useParams()
  const loadPost = useCallback((options) => blogApi.getPost(`${category}/${slug}`, options), [category, slug])
  const { status, data, error, reload } = useApiResource(loadPost)
  const post = data?.post

  useDocumentMetadata({
    title: post ? `${post.title} | ${CLINIC_CONFIG.brand.name}` : undefined,
    description: post?.summary,
  })

  if (status === 'error' && error?.status === 404) {
    return <ErrorPage error={404} display={{ title: 'Post not found', message: BLOG_ERROR_MESSAGES.postNotFound }} />
  }

  if (status === 'ready' && post) return <BlogPostArticle post={post} />

  return (
    <Section className="blog-post-page__state" ariaLabel="Blog post status">
      <Shell>
        {status === 'loading' ? (
          <Text variant="lede" role="status">Loading post…</Text>
        ) : (
          <Layout className="blog-post-page__error">
            <Text variant="lede" role="alert">{BLOG_ERROR_MESSAGES.blogUnavailable}</Text>
            <Button onClick={reload}>Try again</Button>
          </Layout>
        )}
      </Shell>
    </Section>
  )
}

export default BlogPostPage
