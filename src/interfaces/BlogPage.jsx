import { useCallback, useEffect, useMemo } from 'react'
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
import { readStoredFilters, writeStoredFilters } from '../utils/blogViewStore.js'
import { BLOG_ERROR_MESSAGES } from '../utils/errorCodes.js'
import './BlogPage.css'

/**
 * Composes the public blog index: header, top-of-page search and category
 * filters, and the post directory. Filters live in the URL (?q=…&category=…)
 * so results are shareable and the Back button restores them; the interface
 * owns that state because both the filters and the directory consume it.
 * They are also remembered for the browser tab's session, so arriving at the
 * bare blog address after reading a post brings the same results back.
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

  // A URL that names filters wins; a bare URL falls back to what this tab last used.
  const activeFilters = useMemo(() => {
    if (searchParams.has('q') || searchParams.has('category')) {
      return { query: searchParams.get('q') ?? '', categories: searchParams.getAll('category'), fromUrl: true }
    }
    return { ...(readStoredFilters() ?? { query: '', categories: [] }), fromUrl: false }
  }, [searchParams])

  const query = activeFilters.query
  const knownSlugs = useMemo(() => new Set((data?.tags ?? []).map((tag) => tag.slug)), [data])
  const requestedCategories = activeFilters.categories
  const selectedCategories = data ? requestedCategories.filter((slug) => knownSlugs.has(slug)) : requestedCategories

  const updateFilters = useCallback((nextQuery, nextCategories) => {
    const params = new URLSearchParams()
    if (nextQuery) params.set('q', nextQuery)
    nextCategories.forEach((slug) => params.append('category', slug))
    // Store first so clearing every filter is not undone by the restore below.
    writeStoredFilters({ query: nextQuery, categories: nextCategories })
    setSearchParams(params, { replace: true, preventScrollReset: true })
  }, [setSearchParams])

  // Keep the URL and the remembered filters in step: a link that names filters
  // becomes the remembered set, and a bare URL is rewritten to show them.
  useEffect(() => {
    if (activeFilters.fromUrl) {
      writeStoredFilters(activeFilters)
      return
    }
    if (!activeFilters.query && activeFilters.categories.length === 0) return
    const params = new URLSearchParams()
    if (activeFilters.query) params.set('q', activeFilters.query)
    activeFilters.categories.forEach((slug) => params.append('category', slug))
    setSearchParams(params, { replace: true, preventScrollReset: true })
  }, [activeFilters, setSearchParams])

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
