import { useCallback, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router'
import AdminLoadState from '../components/AdminLoadState.jsx'
import AdminPanel from '../components/AdminPanel.jsx'
import PaginationToolbar from '../components/PaginationToolbar.jsx'
import {
  Article,
  Button,
  CHART_PALETTE,
  DonutChart,
  FormField,
  Heading,
  Layout,
  List,
  PostComparisonChart,
  RouteLink,
  Sparkline,
  Text,
  Time,
  TrendAreaChart,
} from '../components/base/index.js'
import { adminEditPostPath } from '../config/routes.js'
import { useAdminResource } from '../hooks/useAdminResource.js'
import { blogApi } from '../utils/blogApi.js'
import { formatPostDate, normalizeSearchText } from '../utils/blogFilters.js'
import './AdminStatsPage.css'

const RANGE_OPTIONS = Object.freeze([
  { value: '7d', label: 'Last 7 days', priorLabel: 'prior 7d' },
  { value: '30d', label: 'Last 30 days', priorLabel: 'prior 30d' },
  { value: 'all', label: 'All time', priorLabel: null },
])

const SORT_OPTIONS = Object.freeze([
  { value: 'views_desc', label: 'Most views' },
  { value: 'unique_desc', label: 'Most unique views' },
  { value: 'engagement_desc', label: 'Highest engagement' },
  { value: 'published_desc', label: 'Newest published' },
  { value: 'published_asc', label: 'Oldest published' },
  { value: 'title_asc', label: 'Title A–Z' },
])

const ACTIVITY_OPTIONS = Object.freeze([
  { value: 'all', label: 'All posts' },
  { value: 'active', label: 'With views' },
  { value: 'zero', label: 'No views yet' },
])

const POSTS_PER_PAGE = 25

function formatDelta(current, previous, priorLabel) {
  if (!priorLabel || previous === null || previous === undefined) return null
  if (previous === 0) {
    if (current === 0) return { text: `0% vs ${priorLabel}`, tone: 'neutral' }
    return { text: `New vs ${priorLabel}`, tone: 'up' }
  }
  const pct = Math.round(((current - previous) / previous) * 100)
  const sign = pct > 0 ? '+' : ''
  return {
    text: `${sign}${pct}% vs ${priorLabel}`,
    tone: pct > 0 ? 'up' : pct < 0 ? 'down' : 'neutral',
  }
}

function engagementRatio(post) {
  if (!post || post.uniqueViews <= 0) return 0
  return post.totalViews / post.uniqueViews
}

/**
 * The Stats panel: a privacy-first blog analytics dashboard featuring KPI cards
 * with period deltas and sparklines, a top-performing post spotlight and
 * side-by-side post comparison chart, a daily views trend chart, an interactive
 * referrer distribution donut + ranked breakdown, and a searchable, sortable,
 * paginated post explorer. All filter changes update in place smoothly.
 *
 * @returns {import('react').JSX.Element} The blog statistics admin panel.
 * @author Lee Charles
 * @since 20261208
 * @company Lazy Software
 */
function AdminStatsPage() {
  const { expire } = useOutletContext()
  const [range, setRange] = useState('30d')
  const [postId, setPostId] = useState('')
  const [hoveredReferrer, setHoveredReferrer] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState('views_desc')
  const [activityFilter, setActivityFilter] = useState('all')
  const [page, setPage] = useState(1)

  const loadStats = useCallback(
    (options) => blogApi.getStats({ range, postId: postId || null }, options),
    [range, postId],
  )
  const { status, data, error, reload } = useAdminResource(loadStats, expire)

  const posts = useMemo(() => data?.posts ?? [], [data])
  const referrers = useMemo(() => data?.referrers ?? [], [data])
  const timeline = useMemo(() => data?.timeline ?? [], [data])
  const totals = data?.totals ?? { totalViews: 0, uniqueViews: 0 }
  const previousTotals = data?.previousTotals ?? null
  const isUpdating = Boolean(data) && status === 'loading'

  const activeRangeMeta = RANGE_OPTIONS.find((item) => item.value === range) ?? RANGE_OPTIONS[2]
  const totalDelta = formatDelta(totals.totalViews, previousTotals?.totalViews, activeRangeMeta.priorLabel)
  const uniqueDelta = formatDelta(totals.uniqueViews, previousTotals?.uniqueViews, activeRangeMeta.priorLabel)

  const selectedPost = postId ? posts.find((item) => String(item.id) === String(postId)) : null
  const topReferrer = referrers[0] ?? null
  const lowestReferrer = referrers.length > 1 ? referrers[referrers.length - 1] : null

  const totalViewsAcrossPosts = useMemo(
    () => posts.reduce((sum, p) => sum + p.totalViews, 0),
    [posts],
  )
  const activePostCount = useMemo(
    () => posts.filter((p) => p.totalViews > 0).length,
    [posts],
  )
  const topPosts = useMemo(
    () => [...posts].sort((a, b) => b.totalViews - a.totalViews || b.uniqueViews - a.uniqueViews).slice(0, 6),
    [posts],
  )
  const topPerformer = topPosts[0] ?? null

  const overallEngagement = totals.uniqueViews > 0 ? (totals.totalViews / totals.uniqueViews).toFixed(2) : '—'
  const uniqueSharePct = totals.totalViews > 0 ? Math.round((totals.uniqueViews / totals.totalViews) * 100) : 0

  const donutSlices = useMemo(() => {
    if (referrers.length === 0) return []
    const top = referrers.slice(0, 6)
    const rest = referrers.slice(6)
    const restTotal = rest.reduce((sum, r) => sum + r.totalViews, 0)
    const combined = restTotal > 0 ? [...top, { referrer: 'Other', totalViews: restTotal }] : top
    return combined.map((entry) => ({
      label: entry.referrer,
      value: entry.totalViews,
      share: totals.totalViews > 0 ? Math.round((entry.totalViews / totals.totalViews) * 100) : 0,
    }))
  }, [referrers, totals.totalViews])

  const filteredPosts = useMemo(() => {
    const words = normalizeSearchText(searchQuery).split(/\s+/).filter(Boolean)
    const list = posts.filter((post) => {
      if (activityFilter === 'active' && post.totalViews === 0) return false
      if (activityFilter === 'zero' && post.totalViews > 0) return false
      if (words.length === 0) return true
      const haystack = normalizeSearchText(`${post.title} ${post.topReferrer ?? ''} ${post.slug}`)
      return words.every((word) => haystack.includes(word))
    })

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'unique_desc':
          return b.uniqueViews - a.uniqueViews || b.totalViews - a.totalViews
        case 'engagement_desc':
          return engagementRatio(b) - engagementRatio(a) || b.totalViews - a.totalViews
        case 'published_desc':
          return String(b.publishedAt ?? '').localeCompare(String(a.publishedAt ?? ''))
        case 'published_asc':
          return String(a.publishedAt ?? '').localeCompare(String(b.publishedAt ?? ''))
        case 'title_asc':
          return a.title.localeCompare(b.title)
        case 'views_desc':
        default:
          return b.totalViews - a.totalViews || b.uniqueViews - a.uniqueViews
      }
    })
  }, [posts, searchQuery, sortBy, activityFilter])

  const totalPages = Math.max(1, Math.ceil(filteredPosts.length / POSTS_PER_PAGE))
  const safePage = Math.min(page, totalPages)
  const pageStart = (safePage - 1) * POSTS_PER_PAGE
  const pagedPosts = filteredPosts.slice(pageStart, pageStart + POSTS_PER_PAGE)

  function handleSearchChange(value) {
    setSearchQuery(value)
    setPage(1)
  }

  function handleSortChange(value) {
    setSortBy(value)
    setPage(1)
  }

  function handleActivityChange(value) {
    setActivityFilter(value)
    setPage(1)
  }

  return (
    <AdminPanel
      eyebrow="Analytics"
      heading="Blog stats"
      description="Monitor readership trends, compare top-performing posts, and see which platforms send the most readers."
    >
      {data ? (
        <Layout className="admin-stats">
          {/* Top toolbar: range switcher + active post filter indicator */}
          <Layout className="admin-card admin-stats__toolbar">
            <Layout variant="row" className="admin-stats__range-group" ariaLabel="Time range">
              {RANGE_OPTIONS.map((option) => (
                <Button
                  key={option.value}
                  variant={range === option.value ? 'primary' : 'ghost'}
                  className={`admin-stats__range-btn${range === option.value ? ' admin-stats__range-btn--active' : ''}`}
                  ariaPressed={range === option.value}
                  onClick={() => setRange(option.value)}
                >
                  {option.label}
                </Button>
              ))}
            </Layout>

            {selectedPost ? (
              <Layout variant="row" className="admin-stats__active-filter">
                <Text as="span" variant="note" className="admin-stats__filter-chip">
                  Filtering: {selectedPost.title}
                </Text>
                <Button variant="ghost" className="admin-stats__clear-filter" onClick={() => setPostId('')}>
                  Show all posts
                </Button>
              </Layout>
            ) : (
              <Text as="span" variant="note" className="admin-stats__scope-note">
                Showing all {posts.length} published {posts.length === 1 ? 'post' : 'posts'}
              </Text>
            )}
          </Layout>

          {/* 4-card KPI overview with deltas and sparklines */}
          <Layout className={`admin-stats__kpis${isUpdating ? ' admin-stats__updating' : ''}`} ariaLabel="Key performance metrics">
            <Layout className="admin-card admin-stats__kpi admin-stats__kpi--primary">
              <Layout variant="row" className="admin-stats__kpi-top">
                <Text variant="kicker" className="admin-stats__kpi-label">Total views</Text>
                {totalDelta ? (
                  <Text as="span" variant="note" className={`admin-stats__delta admin-stats__delta--${totalDelta.tone}`}>
                    {totalDelta.text}
                  </Text>
                ) : null}
              </Layout>
              <Text as="strong" className="admin-stats__kpi-value">{totals.totalViews.toLocaleString()}</Text>
              <Sparkline values={timeline.map((d) => d.totalViews)} tone="purple" />
              <Text variant="note" className="admin-stats__kpi-sub">
                {timeline.length > 0
                  ? `Avg ${(totals.totalViews / timeline.length).toFixed(1)} views / day`
                  : 'Across selected period'}
              </Text>
            </Layout>

            <Layout className="admin-card admin-stats__kpi">
              <Layout variant="row" className="admin-stats__kpi-top">
                <Text variant="kicker" className="admin-stats__kpi-label">Unique views</Text>
                {uniqueDelta ? (
                  <Text as="span" variant="note" className={`admin-stats__delta admin-stats__delta--${uniqueDelta.tone}`}>
                    {uniqueDelta.text}
                  </Text>
                ) : null}
              </Layout>
              <Text as="strong" className="admin-stats__kpi-value">{totals.uniqueViews.toLocaleString()}</Text>
              <Sparkline values={timeline.map((d) => d.uniqueViews)} tone="gold" />
              <Text variant="note" className="admin-stats__kpi-sub">
                {totals.totalViews > 0 ? `${uniqueSharePct}% of total views` : 'Daily unique readers'}
              </Text>
            </Layout>

            <Layout className="admin-card admin-stats__kpi">
              <Layout variant="row" className="admin-stats__kpi-top">
                <Text variant="kicker" className="admin-stats__kpi-label">Views per reader</Text>
              </Layout>
              <Text as="strong" className="admin-stats__kpi-value">
                {overallEngagement}
              </Text>
              <Text variant="note" className="admin-stats__kpi-sub">
                Average reads per unique visitor
              </Text>
              <Text variant="note" className="admin-stats__kpi-foot">
                {activePostCount} of {posts.length} {posts.length === 1 ? 'post' : 'posts'} with views
              </Text>
            </Layout>

            <Layout className="admin-card admin-stats__kpi">
              <Layout variant="row" className="admin-stats__kpi-top">
                <Text variant="kicker" className="admin-stats__kpi-label">Best vs. lowest referrer</Text>
              </Layout>
              <Text as="strong" className="admin-stats__kpi-value admin-stats__kpi-value--text">
                {topReferrer ? topReferrer.referrer : '—'}
              </Text>
              <Text variant="note" className="admin-stats__kpi-sub">
                {topReferrer
                  ? `${topReferrer.totalViews.toLocaleString()} ${topReferrer.totalViews === 1 ? 'view' : 'views'} (${totals.totalViews > 0 ? Math.round((topReferrer.totalViews / totals.totalViews) * 100) : 0}% share)`
                  : 'No referrer data yet'}
              </Text>
              {lowestReferrer ? (
                <Text variant="note" className="admin-stats__kpi-foot">
                  Lowest: {lowestReferrer.referrer} ({lowestReferrer.totalViews.toLocaleString()})
                </Text>
              ) : null}
            </Layout>
          </Layout>

          {/* Views Over Time chart */}
          <Layout className={`admin-card admin-stats__trend-card${isUpdating ? ' admin-stats__updating' : ''}`}>
            <Layout className="admin-stats__section-header">
              <Heading level={2} className="admin-card__heading">
                Readership over time{selectedPost ? ` — ${selectedPost.title}` : ''}
              </Heading>
              <Text variant="note">
                Daily total views compared with unique readers.
              </Text>
            </Layout>
            <TrendAreaChart data={timeline} ariaLabel="Daily blog views over time" />
          </Layout>

          {/* Top Performing Post Spotlight + Side-by-Side Post Comparison */}
          <Layout className="admin-stats__performance-grid">
            <Layout className="admin-card admin-stats__spotlight">
              <Layout variant="row" className="admin-stats__spotlight-header">
                <Text variant="kicker" className="admin-stats__spotlight-kicker">Top performing post</Text>
                {topPerformer && totalViewsAcrossPosts > 0 ? (
                  <Text as="span" variant="note" className="admin-stats__share-pill">
                    {Math.round((topPerformer.totalViews / totalViewsAcrossPosts) * 100)}% of traffic
                  </Text>
                ) : null}
              </Layout>

              {topPerformer ? (
                <>
                  <Heading level={2} className="admin-stats__spotlight-title">
                    <RouteLink to={adminEditPostPath(topPerformer.id)}>{topPerformer.title}</RouteLink>
                  </Heading>
                  {topPerformer.publishedAt ? (
                    <Text variant="note" className="admin-stats__spotlight-date">
                      Published <Time dateTime={topPerformer.publishedAt}>{formatPostDate(topPerformer.publishedAt)}</Time>
                    </Text>
                  ) : null}

                  <Layout className="admin-stats__spotlight-metrics">
                    <Layout className="admin-stats__spotlight-stat">
                      <Text variant="note" className="admin-stats__spotlight-stat-label">Total views</Text>
                      <Text as="strong" className="admin-stats__spotlight-stat-value">
                        {topPerformer.totalViews.toLocaleString()}
                      </Text>
                    </Layout>
                    <Layout className="admin-stats__spotlight-stat">
                      <Text variant="note" className="admin-stats__spotlight-stat-label">Unique views</Text>
                      <Text as="strong" className="admin-stats__spotlight-stat-value">
                        {topPerformer.uniqueViews.toLocaleString()}
                      </Text>
                    </Layout>
                    <Layout className="admin-stats__spotlight-stat">
                      <Text variant="note" className="admin-stats__spotlight-stat-label">Views / reader</Text>
                      <Text as="strong" className="admin-stats__spotlight-stat-value">
                        {topPerformer.uniqueViews > 0 ? (topPerformer.totalViews / topPerformer.uniqueViews).toFixed(2) : '—'}
                      </Text>
                    </Layout>
                    <Layout className="admin-stats__spotlight-stat">
                      <Text variant="note" className="admin-stats__spotlight-stat-label">Top referrer</Text>
                      <Text as="strong" className="admin-stats__spotlight-stat-value">
                        {topPerformer.topReferrer ?? '—'}
                      </Text>
                    </Layout>
                  </Layout>

                  <Layout variant="actions" className="admin-stats__spotlight-actions">
                    <Button
                      variant="ghost"
                      onClick={() => setPostId(String(postId) === String(topPerformer.id) ? '' : String(topPerformer.id))}
                    >
                      {String(postId) === String(topPerformer.id) ? 'Show all posts' : 'Inspect this post'}
                    </Button>
                    <RouteLink to={adminEditPostPath(topPerformer.id)} variant="text">Edit post</RouteLink>
                  </Layout>
                </>
              ) : (
                <Text variant="note">Publish a blog post to see top-performer insights.</Text>
              )}
            </Layout>

            <Layout className="admin-card admin-stats__comparison">
              <Layout className="admin-stats__section-header">
                <Heading level={2} className="admin-card__heading">Top posts comparison</Heading>
                <Text variant="note">
                  Compare views, unique readers, and return ratio across your leading posts. Click any post to inspect its referrers.
                </Text>
              </Layout>
              <PostComparisonChart
                posts={topPosts}
                totalBlogViews={totalViewsAcrossPosts}
                selectedPostId={postId}
                onSelectPost={setPostId}
              />
            </Layout>
          </Layout>

          {/* Referrers breakdown: Donut + ranked list */}
          <Layout className={`admin-card admin-stats__referrers${isUpdating ? ' admin-stats__updating' : ''}`}>
            <Layout className="admin-stats__section-header">
              <Heading level={2} className="admin-card__heading">
                Referrers{selectedPost ? ` — ${selectedPost.title}` : ''}
              </Heading>
              <Text variant="note">
                Ranked from best to worst so you know which platforms bring the most engaged readers.
              </Text>
            </Layout>

            {referrers.length > 0 ? (
              <Layout className="admin-stats__referrers-grid">
                <DonutChart
                  slices={donutSlices}
                  centerValue={totals.totalViews.toLocaleString()}
                  centerLabel="total views"
                  activeLabel={hoveredReferrer}
                  onHoverLabel={setHoveredReferrer}
                />

                <Layout className="admin-stats__referrer-column">
                  <Layout variant="row" className="admin-stats__bar-legend">
                    <Layout variant="row" className="admin-stats__bar-legend-item">
                      <Layout className="admin-stats__bar-legend-swatch admin-stats__bar-legend-swatch--unique" ariaHidden />
                      <Text as="span" variant="note">Unique views</Text>
                    </Layout>
                    <Layout variant="row" className="admin-stats__bar-legend-item">
                      <Layout className="admin-stats__bar-legend-swatch admin-stats__bar-legend-swatch--total" ariaHidden />
                      <Text as="span" variant="note">Total views (% of all traffic)</Text>
                    </Layout>
                  </Layout>
                  <List
                    ariaLabel="Referrers ranked by views"
                    className="admin-stats__referrer-list"
                    items={referrers.map((entry, index) => {
                      const share = totals.totalViews > 0 ? Math.round((entry.totalViews / totals.totalViews) * 100) : 0
                      const uniqueShare = totals.totalViews > 0 ? Math.round((entry.uniqueViews / totals.totalViews) * 100) : 0
                      const swatchColor = CHART_PALETTE[index % CHART_PALETTE.length]
                      const isHighlighted = hoveredReferrer === entry.referrer
                      return (
                        <Layout
                          key={entry.referrer}
                          className={`admin-stats__referrer-row${isHighlighted ? ' admin-stats__referrer-row--active' : ''}`}
                        >
                          <Layout variant="row" className="admin-stats__referrer-head">
                            <Layout variant="row" className="admin-stats__referrer-title-group">
                              <Layout className="admin-stats__swatch" style={{ backgroundColor: swatchColor }} ariaHidden />
                              <Text as="span" variant="note" className="admin-stats__referrer-rank">#{index + 1}</Text>
                              <Text as="strong" className="admin-stats__referrer-name">{entry.referrer}</Text>
                            </Layout>
                            <Text as="span" variant="note" className="admin-stats__referrer-counts">
                              {entry.totalViews.toLocaleString()} {entry.totalViews === 1 ? 'view' : 'views'} · {entry.uniqueViews.toLocaleString()} unique ({share}%)
                            </Text>
                          </Layout>
                          <Layout className="admin-stats__bar-track" ariaHidden>
                            <Layout className="admin-stats__bar-fill admin-stats__bar-fill--total" style={{ width: `${Math.max(share, 2)}%` }} />
                            <Layout className="admin-stats__bar-fill admin-stats__bar-fill--unique" style={{ width: `${Math.max(uniqueShare, 1)}%` }} />
                          </Layout>
                        </Layout>
                      )
                    })}
                  />
                </Layout>
              </Layout>
            ) : (
              <Text variant="note">No views recorded for this selection yet.</Text>
            )}
          </Layout>

          {/* Searchable, sortable, paginated post explorer */}
          <Layout className="admin-card admin-stats__posts">
            <Layout className="admin-stats__section-header">
              <Heading level={2} className="admin-card__heading">All posts breakdown</Heading>
              <Text variant="note">
                Search, sort, and compare every published post.
              </Text>
            </Layout>

            <Layout className="admin-stats__post-controls">
              <FormField
                id="admin-stats-search"
                label="Search posts"
                control="search"
                value={searchQuery}
                onChange={(event) => handleSearchChange(event.target.value)}
                placeholder="Search by title or top referrer"
                autoComplete="off"
              />
              <FormField
                id="admin-stats-sort"
                label="Sort by"
                control="select"
                value={sortBy}
                onChange={(event) => handleSortChange(event.target.value)}
                options={SORT_OPTIONS}
              />
              <FormField
                id="admin-stats-activity"
                label="Activity"
                control="select"
                value={activityFilter}
                onChange={(event) => handleActivityChange(event.target.value)}
                options={ACTIVITY_OPTIONS}
              />
            </Layout>

            <Text as="span" variant="note" role="status" ariaLive="polite" className="admin-stats__post-count">
              {filteredPosts.length === 0
                ? 'No posts match your search.'
                : `${filteredPosts.length.toLocaleString()} ${filteredPosts.length === 1 ? 'post' : 'posts'}`}
            </Text>

            {pagedPosts.length > 0 ? (
              <Layout className="admin-stats__post-scroll">
                <List
                  ariaLabel="Views by post"
                  className="admin-stats__post-list"
                  items={pagedPosts.map((post) => {
                    const isSelected = String(post.id) === String(postId)
                    const sharePct = totalViewsAcrossPosts > 0 ? Math.round((post.totalViews / totalViewsAcrossPosts) * 100) : 0
                    const viewsPerReader = post.uniqueViews > 0 ? (post.totalViews / post.uniqueViews).toFixed(1) : null
                    return (
                      <Article
                        key={post.id}
                        ariaLabelledby={`admin-stats-post-${post.id}`}
                        className={`admin-stats__post-row${isSelected ? ' admin-stats__post-row--selected' : ''}`}
                      >
                        <Layout className="admin-stats__post-main">
                          <Heading level={3} id={`admin-stats-post-${post.id}`} className="admin-stats__post-title">
                            <RouteLink to={adminEditPostPath(post.id)}>{post.title}</RouteLink>
                          </Heading>
                          <Layout variant="row" className="admin-stats__post-meta">
                            {post.publishedAt ? (
                              <Text as="span" variant="note">
                                Published <Time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt)}</Time>
                              </Text>
                            ) : null}
                            <Text as="span" variant="note">
                              {post.totalViews.toLocaleString()} {post.totalViews === 1 ? 'view' : 'views'} ({sharePct}% of traffic)
                            </Text>
                            <Text as="span" variant="note">
                              {post.uniqueViews.toLocaleString()} unique
                            </Text>
                            {viewsPerReader ? (
                              <Text as="span" variant="note">
                                {viewsPerReader} views/reader
                              </Text>
                            ) : null}
                            {post.topReferrer ? (
                              <Text as="span" variant="note">Top referrer: {post.topReferrer}</Text>
                            ) : null}
                          </Layout>
                        </Layout>
                        <Button
                          variant={isSelected ? 'primary' : 'ghost'}
                          className="admin-stats__post-filter"
                          onClick={() => setPostId(isSelected ? '' : String(post.id))}
                        >
                          {isSelected ? 'Inspecting' : 'Inspect'}
                        </Button>
                      </Article>
                    )
                  })}
                />
              </Layout>
            ) : null}

            <PaginationToolbar
              page={safePage}
              pageSize={POSTS_PER_PAGE}
              totalItems={filteredPosts.length}
              itemLabel="posts"
              onPageChange={setPage}
            />
          </Layout>

          <Text variant="note" className="admin-stats__privacy">
            Privacy-first analytics: no cookies, browser storage, or personal reader data are collected. Only normalized referrer domains and anonymous daily view counts are stored.
          </Text>
        </Layout>
      ) : (
        <AdminLoadState status={status} message={error?.message} onRetry={reload} />
      )}
    </AdminPanel>
  )
}

export default AdminStatsPage
