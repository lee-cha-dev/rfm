import InteriorPageHeader from './InteriorPageHeader.jsx'
import { Article, Figure, Heading, Image, Layout, RichText, RouteLink, Section, Shell, Text, Time } from './base/index.js'
import { ROUTES } from '../config/routes.js'
import { formatPostDate } from '../utils/blogFilters.js'
import './BlogPostArticle.css'

/**
 * Renders one published blog post: the shared interior-page header with the
 * byline, the blog image (when the post has one) directly under it, the
 * formatted body, and links back to the post's categories and to the blog
 * index.
 *
 * @param {object} props The article properties.
 * @param {object} props.post The full published post from the blog API.
 * @returns {import('react').JSX.Element} The blog post.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function BlogPostArticle({ post }) {
  const eyebrow = post.tags.length > 0 ? post.tags.map((tag) => tag.name).join(' · ') : 'Clinic blog'
  const wasUpdated = post.updatedAt && post.publishedAt
    && new Date(post.updatedAt).getTime() > new Date(post.publishedAt).getTime()
    && formatPostDate(post.updatedAt) !== formatPostDate(post.publishedAt)

  return (
    <Article ariaLabelledby="interior-page-heading" className="blog-post-article">
      <InteriorPageHeader eyebrow={eyebrow} heading={post.title} lede={post.summary}>
        <Layout variant="row" className="blog-post-article__byline">
          <Text as="span" variant="note">By {post.author.displayName}</Text>
          <Text as="span" variant="note">
            <Time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt)}</Time>
          </Text>
          <Text as="span" variant="note">{post.readingMinutes} min read</Text>
        </Layout>
      </InteriorPageHeader>

      <Section className="blog-post-article__content" ariaLabel="Post content">
        <Shell className="blog-post-article__shell">
          {post.coverImage ? (
            <Figure className="blog-post-article__cover">
              <Image
                src={post.coverImage.src}
                alt={post.coverImage.alt}
                width={post.coverImage.width}
                height={post.coverImage.height}
                loading="eager"
              />
            </Figure>
          ) : null}
          <RichText document={post.content} />

          {wasUpdated ? (
            <Text variant="note" className="blog-post-article__updated">
              Updated <Time dateTime={post.updatedAt}>{formatPostDate(post.updatedAt)}</Time>
            </Text>
          ) : null}

          <Layout className="blog-post-article__footer">
            {post.tags.length > 0 ? (
              <Layout className="blog-post-article__categories">
                <Heading level={2} className="blog-post-article__footer-heading">Filed under</Heading>
                <Layout variant="actions">
                  {post.tags.map((tag) => (
                    <RouteLink
                      key={tag.slug}
                      to={`${ROUTES.blog}?category=${encodeURIComponent(tag.slug)}`}
                      className="blog-post-article__category"
                    >
                      {tag.name}
                    </RouteLink>
                  ))}
                </Layout>
              </Layout>
            ) : null}
            <RouteLink to={ROUTES.blog} variant="ghost">Back to all posts</RouteLink>
          </Layout>
        </Shell>
      </Section>
    </Article>
  )
}

export default BlogPostArticle
