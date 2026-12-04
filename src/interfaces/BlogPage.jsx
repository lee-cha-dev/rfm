import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import BlogAuthorAccess from '../components/BlogAuthorAccess.jsx'
import BlogDirectory from '../components/BlogDirectory.jsx'
import BlogFilters from '../components/BlogFilters.jsx'
import InteriorPageHeader from '../components/InteriorPageHeader.jsx'
import { Button, Layout, Section, Shell, Text } from '../components/base/index.js'
import { CLINIC_CONFIG } from '../config/clinic.js'
import { useApiResource } from '../hooks/useApiResource.js'
import { blogApi } from '../utils/blogApi.js'
import { filterPosts } from '../utils/blogFilters.js'
import { BLOG_ERROR_MESSAGES } from '../utils/errorCodes.js'
import './BlogPage.css'

/**
 * Composes the public blog index: header, top-of-page search and category
 * filters, and the post directory. Filters live in the URL (?q=…&category=…)
 * so results are shareable and the Back button restores them; the interface
 * owns that state because both the filters and the directory consume it.
 *
 * @returns {import('react').JSX.Element} The blog index.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function BlogPage() {
  const loadIndex = useCallback((options) => blogApi.getBlogIndex(options), [])
  const { status, data, reload } = useApiResource(loadIndex)
  const [searchParams, setSearchParams] = useSearchParams()

  const query = searchParams.get('q') ?? ''
  const knownSlugs = useMemo(() => new Set((data?.tags ?? []).map((tag) => tag.slug)), [data])
  const requestedCategories = searchParams.getAll('category')
  const selectedCategories = data ? requestedCategories.filter((slug) => knownSlugs.has(slug)) : requestedCategories

  const updateFilters = useCallback((nextQuery, nextCategories) => {
    const params = new URLSearchParams()
    if (nextQuery) params.set('q', nextQuery)
    nextCategories.forEach((slug) => params.append('category', slug))
    setSearchParams(params, { replace: true, preventScrollReset: true })
  }, [setSearchParams])

  const posts = useMemo(() => data?.posts ?? [], [data])
  const matchingPosts = useMemo(
    () => filterPosts(posts, { query, categories: selectedCategories }),
    // selectedCategories is derived from the URL each render; key on its contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [posts, query, selectedCategories.join('|')],
  )
  const isFiltering = Boolean(query.trim()) || selectedCategories.length > 0
  const header = data?.settings ?? CLINIC_CONFIG.pageContent.blog

  const resultSummary = isFiltering
    ? `${matchingPosts.length} of ${posts.length} ${posts.length === 1 ? 'post' : 'posts'} match`
    : `${posts.length} ${posts.length === 1 ? 'post' : 'posts'}`

  return (
    <Layout className="blog-page">
      <InteriorPageHeader eyebrow={header.eyebrow} heading={header.heading} lede={header.lede} />

      {status === 'ready' ? (
        <>
          <BlogFilters
            query={query}
            selectedCategories={selectedCategories}
            categories={data.tags}
            onQueryChange={(value) => updateFilters(value, selectedCategories)}
            onCategoryToggle={(slug, checked) => updateFilters(
              query,
              checked ? [...selectedCategories, slug] : selectedCategories.filter((item) => item !== slug),
            )}
            onCategoriesChange={(slugs) => updateFilters(query, slugs)}
            onClear={() => updateFilters('', [])}
            resultSummary={resultSummary}
          />
          <BlogDirectory
            posts={posts}
            matchingPosts={matchingPosts}
            isFiltering={isFiltering}
            pageSize={data.settings.postsPerPage}
            onClearFilters={() => updateFilters('', [])}
          />
        </>
      ) : (
        <Section className="blog-page__state" ariaLabel="Blog status">
          <Shell>
            {status === 'loading' ? (
              <Text variant="lede" role="status">Loading posts…</Text>
            ) : (
              <Layout className="blog-page__error">
                <Text variant="lede" role="alert">{BLOG_ERROR_MESSAGES.blogUnavailable}</Text>
                <Button onClick={reload}>Try again</Button>
              </Layout>
            )}
          </Shell>
        </Section>
      )}

      <BlogAuthorAccess clinic={CLINIC_CONFIG} />
    </Layout>
  )
}

export default BlogPage
