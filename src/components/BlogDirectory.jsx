import { useState } from 'react'
import BlogPostCard from './BlogPostCard.jsx'
import { Button, Heading, Layout, List, Section, Shell, Text } from './base/index.js'
import './BlogDirectory.css'

const RECENT_COUNT = 4

/**
 * Renders the blog index body. Without filters it introduces the newest
 * post, lists the next most recent posts, then lets readers browse every
 * post in pages. With filters it shows only the matching posts.
 *
 * @param {object} props The directory properties.
 * @param {readonly object[]} props.posts All published post summaries, newest first.
 * @param {readonly object[]} props.matchingPosts Posts matching the active filters.
 * @param {boolean} props.isFiltering Whether search or category filters are active.
 * @param {number} props.pageSize How many posts each browse page reveals.
 * @param {() => void} props.onClearFilters Clears every filter.
 * @returns {import('react').JSX.Element} The blog directory.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function BlogDirectory({ posts, matchingPosts, isFiltering, pageSize, onClearFilters }) {
  const [visibleCount, setVisibleCount] = useState(pageSize)
  const [listKey, setListKey] = useState(() => (isFiltering ? 'filtered' : 'all'))
  const currentKey = isFiltering ? 'filtered' : 'all'

  // Reset paging whenever the reader switches between browsing and filtering.
  if (listKey !== currentKey) {
    setListKey(currentKey)
    setVisibleCount(pageSize)
  }

  if (posts.length === 0) {
    return (
      <Section className="blog-directory" ariaLabelledby="blog-empty-heading">
        <Shell className="blog-directory__empty">
          <Heading level={2} id="blog-empty-heading" className="blog-directory__heading">No posts yet.</Heading>
          <Text variant="lede">The care team is preparing the first articles. Please check back soon.</Text>
        </Shell>
      </Section>
    )
  }

  const browsePosts = isFiltering ? matchingPosts : posts
  const visiblePosts = browsePosts.slice(0, visibleCount)
  const remaining = browsePosts.length - visiblePosts.length
  const [featured, ...others] = posts
  const recent = others.slice(0, RECENT_COUNT)

  return (
    <Section className="blog-directory" ariaLabel="Blog posts">
      <Shell className="blog-directory__shell">
        {!isFiltering ? (
          <Layout className="blog-directory__latest">
            <Layout className="blog-directory__featured">
              <Text variant="eyebrow">Latest post</Text>
              <BlogPostCard post={featured} variant="featured" headingLevel={2} />
            </Layout>
            {recent.length > 0 ? (
              <Layout className="blog-directory__recent">
                <Heading level={2} id="blog-recent-heading" className="blog-directory__recent-heading">
                  Recent posts
                </Heading>
                <List
                  ariaLabel="Recent posts"
                  className="blog-directory__recent-list"
                  items={recent.map((post) => <BlogPostCard key={post.id} post={post} variant="compact" />)}
                />
              </Layout>
            ) : null}
          </Layout>
        ) : null}

        <Layout className="blog-directory__browse">
          <Layout className="blog-directory__browse-header">
            <Text variant="eyebrow">{isFiltering ? 'Search results' : 'Browse'}</Text>
            <Heading level={2} id="blog-browse-heading" className="blog-directory__heading">
              {isFiltering ? 'Matching posts' : 'All posts'}
            </Heading>
          </Layout>

          {visiblePosts.length > 0 ? (
            <List
              ariaLabel={isFiltering ? 'Matching posts' : 'All posts'}
              className="blog-directory__grid"
              items={visiblePosts.map((post) => <BlogPostCard key={post.id} post={post} />)}
            />
          ) : (
            <Layout className="blog-directory__no-results">
              <Text variant="lede">No posts match your search and categories.</Text>
              <Button variant="ghost" onClick={onClearFilters}>Clear all filters</Button>
            </Layout>
          )}

          {remaining > 0 ? (
            <Layout variant="actions" className="blog-directory__more">
              <Button variant="ghost" onClick={() => setVisibleCount((count) => count + pageSize)}>
                Show more posts
              </Button>
              <Text as="span" variant="note">
                Showing {visiblePosts.length} of {browsePosts.length}
              </Text>
            </Layout>
          ) : null}
        </Layout>
      </Shell>
    </Section>
  )
}

export default BlogDirectory
