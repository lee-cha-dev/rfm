// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { createSessionToken, SESSION_COOKIE } from '../../functions/_lib/auth.js'
import { upsertAuthor } from '../../functions/_lib/blogRepository.js'
import { recordPostView } from '../../functions/_lib/blogStats.js'
import { normalizeReferrer } from '../../functions/_lib/referrer.js'
import { onRequest as adminPostRoute } from '../../functions/api/admin/posts/[id].js'
import { onRequest as adminPostsRoute } from '../../functions/api/admin/posts/index.js'
import { onRequest as adminStatsRoute } from '../../functions/api/admin/stats.js'
import { onRequest as blogIndexRoute } from '../../functions/api/blog/index.js'
import { onRequest as blogPostRoute } from '../../functions/api/blog/posts/[category]/[slug].js'
import { ADMIN_EMAIL, call, createEnv } from './apiHarness.js'

let env
let cookie

beforeEach(async () => {
  env = createEnv()
  const author = await upsertAuthor(env.DB, { email: ADMIN_EMAIL, name: 'Dr. Ro' })
  cookie = `${SESSION_COOKIE}=${await createSessionToken({ authorId: author.id, email: author.email }, env)}`
})

const admin = (handler, options) => call(handler, env, { cookie, ...options })
const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

async function createPublishedPost(title) {
  const response = await admin(adminPostsRoute, {
    method: 'POST',
    path: '/api/admin/posts',
    body: { title, content: doc(`Body for ${title}.`), status: 'published', tagIds: [] },
  })
  expect(response.status).toBe(201)
  return (await response.json()).post
}

const getPublic = (slug, options = {}) => {
  const [category, postSlug] = slug.split('/')
  return call(blogPostRoute, env, { path: `/api/blog/posts/${slug}`, params: { category, slug: postSlug }, ...options })
}

describe('referrer normalization', () => {
  it('maps major platforms, strips paths/queries, and treats own host or empty as Direct', () => {
    expect(normalizeReferrer('', 'rosfamilyclinic.com')).toBe('Direct')
    expect(normalizeReferrer(null, 'rosfamilyclinic.com')).toBe('Direct')
    expect(normalizeReferrer('https://www.rosfamilyclinic.com/blog', 'rosfamilyclinic.com')).toBe('Direct')
    expect(normalizeReferrer('https://www.google.com/search?q=clinic+fayetteville', 'rosfamilyclinic.com')).toBe('Google')
    expect(normalizeReferrer('https://www.google.co.uk/', 'rosfamilyclinic.com')).toBe('Google')
    expect(normalizeReferrer('https://l.facebook.com/l.php?u=abc&fbclid=secret', 'rosfamilyclinic.com')).toBe('Facebook')
    expect(normalizeReferrer('m.facebook.com', 'rosfamilyclinic.com')).toBe('Facebook')
    expect(normalizeReferrer('https://l.instagram.com/?e=123', 'rosfamilyclinic.com')).toBe('Instagram')
    expect(normalizeReferrer('https://t.co/xyz', 'rosfamilyclinic.com')).toBe('X (Twitter)')
    expect(normalizeReferrer('https://www.linkedin.com/feed/', 'rosfamilyclinic.com')).toBe('LinkedIn')
    expect(normalizeReferrer('https://duckduckgo.com/', 'rosfamilyclinic.com')).toBe('DuckDuckGo')
    expect(normalizeReferrer('https://www.fayettevilleflyer.com/2026/news?utm_source=mail', 'rosfamilyclinic.com')).toBe('fayettevilleflyer.com')
  })
})

describe('privacy-first blog statistics', () => {
  it('tracks total views, daily unique views, and ranked referrers without storing IPs or counting admins', async () => {
    const postA = await createPublishedPost('Flu Shots')
    const postB = await createPublishedPost('Spring Allergies')

    // Visitor 1 from Google views postA twice today -> 2 total, 1 unique
    await getPublic(postA.slug, { headers: { 'cf-connecting-ip': '203.0.113.10', 'x-blog-referrer': 'www.google.com' } })
    await getPublic(postA.slug, { headers: { 'cf-connecting-ip': '203.0.113.10', 'x-blog-referrer': 'www.google.com' } })

    // Visitor 2 from Facebook views postA -> +1 total, +1 unique
    await getPublic(postA.slug, { headers: { 'cf-connecting-ip': '203.0.113.11', 'x-blog-referrer': 'l.facebook.com' } })

    // Visitor 3 from Instagram views postB -> +1 total, +1 unique
    await getPublic(postB.slug, { headers: { 'cf-connecting-ip': '203.0.113.12', 'x-blog-referrer': 'l.instagram.com' } })

    // Signed-in admin preview should NOT be counted
    await getPublic(postA.slug, { cookie, headers: { 'cf-connecting-ip': '203.0.113.99', 'x-blog-referrer': 'www.bing.com' } })

    // Ensure no raw IP address is persisted anywhere
    const dedupRows = env.DB.raw.prepare('SELECT visitor_hash FROM post_view_dedup').all()
    expect(dedupRows.length).toBe(3)
    for (const row of dedupRows) {
      expect(row.visitor_hash).toMatch(/^[a-f0-9]{64}$/)
      expect(row.visitor_hash).not.toContain('203.0.113')
    }

    // Unauthenticated access to stats is rejected
    expect((await call(adminStatsRoute, env, { path: '/api/admin/stats' })).status).toBe(401)

    // Admin stats reflect totals, ranked referrers, and per-post breakdowns
    const res = await admin(adminStatsRoute, { path: '/api/admin/stats' })
    expect(res.status).toBe(200)
    const stats = await res.json()

    expect(stats.totals).toEqual({ totalViews: 4, uniqueViews: 3 })
    expect(stats.referrers).toEqual([
      { referrer: 'Google', totalViews: 2, uniqueViews: 1 },
      { referrer: 'Facebook', totalViews: 1, uniqueViews: 1 },
      { referrer: 'Instagram', totalViews: 1, uniqueViews: 1 },
    ])
    expect(stats.posts.map((p) => ({ title: p.title, totalViews: p.totalViews, uniqueViews: p.uniqueViews, topReferrer: p.topReferrer }))).toEqual([
      { title: 'Flu Shots', totalViews: 3, uniqueViews: 2, topReferrer: 'Google' },
      { title: 'Spring Allergies', totalViews: 1, uniqueViews: 1, topReferrer: 'Instagram' },
    ])

    // Filter by postId
    const postBStats = await (await admin(adminStatsRoute, { path: `/api/admin/stats?postId=${postB.id}` })).json()
    expect(postBStats.totals).toEqual({ totalViews: 1, uniqueViews: 1 })
    expect(postBStats.referrers).toEqual([{ referrer: 'Instagram', totalViews: 1, uniqueViews: 1 }])

    // Admin post list also includes view counts
    const adminList = await (await admin(adminPostsRoute, { path: '/api/admin/posts' })).json()
    expect(adminList.posts.find((p) => p.id === postA.id)).toMatchObject({ totalViews: 3, uniqueViews: 2 })
  })

  it('purges previous-day dedup hashes and supports 7d / 30d / all time ranges', async () => {
    const post = await createPublishedPost('Seasonal Wellness')

    await recordPostView(env.DB, {
      postId: post.id,
      rawReferrer: 'https://www.facebook.com/page',
      clientIp: '198.51.100.5',
      secret: env.SESSION_SECRET,
      now: new Date('2026-10-01T12:00:00.000Z'),
    })
    // Same IP on a later day is counted as unique again, and old dedup rows are purged
    await recordPostView(env.DB, {
      postId: post.id,
      rawReferrer: 'https://www.google.com/',
      clientIp: '198.51.100.5',
      secret: env.SESSION_SECRET,
      now: new Date('2026-12-08T12:00:00.000Z'),
    })

    const dedupDates = env.DB.raw.prepare('SELECT DISTINCT view_date FROM post_view_dedup').all().map((r) => r.view_date)
    expect(dedupDates).toEqual(['2026-12-08'])

    const allStats = await (await admin(adminStatsRoute, { path: '/api/admin/stats?range=all' })).json()
    expect(allStats.totals).toEqual({ totalViews: 2, uniqueViews: 2 })
    expect(allStats.previousTotals).toBeNull()
    expect(allStats.timeline.length).toBeGreaterThanOrEqual(7)
    expect(allStats.timeline[0]).toEqual({ date: '2026-10-01', totalViews: 1, uniqueViews: 1 })
    expect(allStats.timeline.find((d) => d.date === '2026-12-08')).toEqual({ date: '2026-12-08', totalViews: 1, uniqueViews: 1 })

    const sevenDayStats = await (await admin(adminStatsRoute, { path: '/api/admin/stats?range=7d' })).json()
    expect(sevenDayStats.timeline).toHaveLength(7)
    expect(sevenDayStats.previousTotals).toEqual({ totalViews: 0, uniqueViews: 0 })

    // Invalid range and postId return 422
    expect((await admin(adminStatsRoute, { path: '/api/admin/stats?range=999d' })).status).toBe(422)
    expect((await admin(adminStatsRoute, { path: '/api/admin/stats?postId=abc' })).status).toBe(422)
  })

  it('sets scheduled posts updatedAt to scheduledAt so prewritten posts reflect publication date cleanly', async () => {
    const draft = (await (await admin(adminPostsRoute, {
      method: 'POST',
      path: '/api/admin/posts',
      body: { title: 'Prewritten Post', content: doc('Written weeks earlier.'), status: 'draft', tagIds: [] },
    })).json()).post

    const scheduledTime = '2026-01-15T15:00:00.000Z'
    env.DB.raw.prepare('UPDATE posts SET scheduled_at = ? WHERE id = ?').run(scheduledTime, draft.id)

    // Trigger publishDuePosts via public blog index
    await call(blogIndexRoute, env, { path: '/api/blog' })

    const published = (await (await admin(adminPostRoute, { path: `/api/admin/posts/${draft.id}`, params: { id: String(draft.id) } })).json()).post
    expect(published.publishedAt).toBe(scheduledTime)
    expect(published.updatedAt).toBe(scheduledTime)
  })
})
