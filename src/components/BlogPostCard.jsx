import { Article, Heading, Layout, RouteLink, Text, Time } from './base/index.js'
import { blogPostPath } from '../config/routes.js'
import { formatPostDate } from '../utils/blogFilters.js'
import './BlogPostCard.css'

/**
 * Renders one published post preview. The featured variant introduces the
 * newest post on the blog index; the standard variant fills browse grids;
 * the compact variant lists recent posts. The heading link stretches over
 * the whole card so the full surface is clickable with one tab stop.
 *
 * @param {object} props The card properties.
 * @param {object} props.post A published post summary from the blog API.
 * @param {'featured'|'standard'|'compact'} [props.variant] The visual treatment.
 * @param {2|3} [props.headingLevel] The heading level that fits the surrounding outline.
 * @returns {import('react').JSX.Element} A post preview.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function BlogPostCard({ post, variant = 'standard', headingLevel = 3 }) {
  const headingId = `blog-post-card-${variant}-${post.id}`
  const categories = post.tags.map((tag) => tag.name).join(' · ')

  return (
    <Article ariaLabelledby={headingId} className={`blog-post-card blog-post-card--${variant}`}>
      {variant !== 'compact' && categories ? (
        <Text variant="kicker" className="blog-post-card__categories">{categories}</Text>
      ) : null}
      <Heading level={headingLevel} id={headingId} className="blog-post-card__title">
        <RouteLink to={blogPostPath(post.slug)} className="blog-post-card__link">{post.title}</RouteLink>
      </Heading>
      {variant !== 'compact' ? <Text className="blog-post-card__excerpt">{post.excerpt}</Text> : null}
      <Layout variant="row" className="blog-post-card__meta">
        <Text as="span" variant="note">
          <Time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt)}</Time>
        </Text>
        <Text as="span" variant="note">{post.readingMinutes} min read</Text>
        {variant === 'featured' ? <Text as="span" variant="note">By {post.author.displayName}</Text> : null}
      </Layout>
    </Article>
  )
}

export default BlogPostCard
