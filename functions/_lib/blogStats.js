import { HttpError } from './http.js'
import { normalizeReferrer } from './referrer.js'

/**
 * Privacy-first blog statistics repository.
 *
 * Zero cookies, zero client storage, and zero personal data are collected.
 * Unique views are deduplicated per post per UTC day using a one-way SHA-256
 * hash of (server secret + UTC date + post id + network IP). Raw IPs are never
 * persisted, hashes cannot be correlated across posts or days, and hashes from
 * prior days are deleted automatically.
 */

const VALID_RANGES = Object.freeze({ all: null, '30d': 30, '7d': 7 })
const FALLBACK_SALT = 'rfm-blog-stats-dev-salt'
const encoder = new TextEncoder()

async function all(statement) {
  const { results } = await statement.run()
  return results ?? []
}

function utcDateString(date = new Date()) {
  return date.toISOString().slice(0, 10)
}

function shiftUtcDays(date, deltaDays) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + deltaDays))
}

function cutoffDate(days, now = new Date()) {
  if (!days) return null
  return utcDateString(shiftUtcDays(now, -(days - 1)))
}

/**
 * Computes a one-way daily per-post hash for unique-view deduplication.
 *
 * @param {{secret?: string, viewDate: string, postId: number, clientIp: string}} input Hash inputs.
 * @returns {Promise<string>} 64-character lowercase hex SHA-256 digest.
 */
async function dailyVisitorHash({ secret, viewDate, postId, clientIp }) {
  const material = `${secret || FALLBACK_SALT}|blog-view|${viewDate}|${postId}|${clientIp || 'unknown'}`
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(material))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Extracts the client IP from standard Cloudflare / proxy headers without
 * storing or logging it.
 *
 * @param {Request} request The incoming request.
 * @returns {string} The transient client IP, or "unknown".
 */
export function transientClientIp(request) {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim()
  if (cfIp) return cfIp
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  if (forwarded) return forwarded
  return 'unknown'
}

/**
 * Records a single view of a published post, incrementing total views and
 * (if not already seen for this post today) unique views under the normalized
 * referrer label. Purges deduplication hashes from previous days.
 *
 * @param {D1Database} db The D1 binding.
 * @param {{postId: number, rawReferrer?: string|null, siteHost?: string, clientIp?: string, secret?: string, now?: Date}} input View details.
 * @returns {Promise<{referrer: string, unique: boolean, viewDate: string}>} What was counted.
 * @author Lee Charles
 * @since 20261208
 * @company Lazy Software
 */
export async function recordPostView(db, {
  postId,
  rawReferrer = '',
  siteHost = '',
  clientIp = 'unknown',
  secret = '',
  now = new Date(),
}) {
  const viewDate = utcDateString(now)
  const referrer = normalizeReferrer(rawReferrer, siteHost)
  const visitorHash = await dailyVisitorHash({ secret, viewDate, postId, clientIp })

  const dedup = await db.prepare(
    'INSERT OR IGNORE INTO post_view_dedup (view_date, post_id, visitor_hash) VALUES (?1, ?2, ?3)',
  ).bind(viewDate, postId, visitorHash).run()
  const isUnique = dedup.meta.changes === 1 ? 1 : 0

  await db.batch([
    db.prepare(
      `INSERT INTO post_daily_stats (post_id, view_date, referrer, total_views, unique_views)
       VALUES (?1, ?2, ?3, 1, ?4)
       ON CONFLICT (post_id, view_date, referrer)
       DO UPDATE SET
         total_views = total_views + 1,
         unique_views = unique_views + excluded.unique_views`,
    ).bind(postId, viewDate, referrer, isUnique),
    db.prepare('DELETE FROM post_view_dedup WHERE view_date < ?1').bind(viewDate),
  ])

  return { referrer, unique: isUnique === 1, viewDate }
}

function parseUtcDate(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function buildTimeline(rows, days, now) {
  const byDate = new Map(rows.map((row) => [
    row.view_date,
    { date: row.view_date, totalViews: row.total_views ?? 0, uniqueViews: row.unique_views ?? 0 },
  ]))

  if (days) {
    const series = []
    for (let offset = days - 1; offset >= 0; offset -= 1) {
      const dateKey = utcDateString(shiftUtcDays(now, -offset))
      series.push(byDate.get(dateKey) ?? { date: dateKey, totalViews: 0, uniqueViews: 0 })
    }
    return series
  }

  if (rows.length === 0) return []

  // For "All time", build a continuous timeline from the earliest recorded view
  // (at least 7 days back so single-day history still plots a real curve) to today.
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const earliestData = parseUtcDate(rows[0].view_date)
  const minStart = shiftUtcDays(todayUtc, -6)
  const start = earliestData < minStart ? earliestData : minStart
  const latestData = parseUtcDate(rows[rows.length - 1].view_date)
  const end = latestData > todayUtc ? latestData : todayUtc

  const totalDays = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1

  if (totalDays <= 90) {
    const series = []
    for (let offset = 0; offset < totalDays; offset += 1) {
      const dateKey = utcDateString(shiftUtcDays(start, offset))
      series.push(byDate.get(dateKey) ?? { date: dateKey, totalViews: 0, uniqueViews: 0 })
    }
    return series
  }

  // Bucket longer spans by 7-day weeks so the chart stays readable and continuous.
  const series = []
  for (let offset = 0; offset < totalDays; offset += 7) {
    const bucketStart = shiftUtcDays(start, offset)
    let totalViews = 0
    let uniqueViews = 0
    for (let d = 0; d < 7 && offset + d < totalDays; d += 1) {
      const entry = byDate.get(utcDateString(shiftUtcDays(start, offset + d)))
      if (entry) {
        totalViews += entry.totalViews
        uniqueViews += entry.uniqueViews
      }
    }
    series.push({ date: utcDateString(bucketStart), totalViews, uniqueViews })
  }
  return series
}

/**
 * Loads aggregate blog statistics for the admin dashboard: overall totals,
 * prior-period totals for delta comparison, daily timeline, referrers ranked
 * from best to worst, and per-post view totals with each post's top referrer.
 *
 * @param {D1Database} db The D1 binding.
 * @param {{range?: string, postId?: number|null, now?: Date}} [options] Query filters.
 * @returns {Promise<{range: string, postId: number|null, totals: {totalViews: number, uniqueViews: number}, previousTotals: {totalViews: number, uniqueViews: number}|null, timeline: object[], referrers: object[], posts: object[]}>} Blog statistics.
 * @author Lee Charles
 * @since 20261208
 * @company Lazy Software
 */
export async function getBlogStats(db, { range = 'all', postId = null, now = new Date() } = {}) {
  if (!Object.hasOwn(VALID_RANGES, range)) {
    throw new HttpError(422, 'validation_failed', 'Choose a valid time range.', {
      range: 'Range must be all, 30d, or 7d.',
    })
  }

  const days = VALID_RANGES[range]
  const since = cutoffDate(days, now)
  const whereClauses = ['p.deleted_at IS NULL']
  const refBindings = []
  if (since) {
    refBindings.push(since)
    whereClauses.push(`s.view_date >= ?${refBindings.length}`)
  }
  if (postId !== null) {
    refBindings.push(postId)
    whereClauses.push(`s.post_id = ?${refBindings.length}`)
  }
  const refWhere = whereClauses.join(' AND ')

  const [referrerRows, timelineRows] = await Promise.all([
    all(db.prepare(
      `SELECT s.referrer,
              SUM(s.total_views) AS total_views,
              SUM(s.unique_views) AS unique_views
         FROM post_daily_stats s
         JOIN posts p ON p.id = s.post_id
        WHERE ${refWhere}
        GROUP BY s.referrer
        ORDER BY total_views DESC, unique_views DESC, s.referrer COLLATE NOCASE ASC`,
    ).bind(...refBindings)),
    all(db.prepare(
      `SELECT s.view_date,
              SUM(s.total_views) AS total_views,
              SUM(s.unique_views) AS unique_views
         FROM post_daily_stats s
         JOIN posts p ON p.id = s.post_id
        WHERE ${refWhere}
        GROUP BY s.view_date
        ORDER BY s.view_date ASC`,
    ).bind(...refBindings)),
  ])

  let previousTotals = null
  if (days) {
    const prevStart = utcDateString(shiftUtcDays(now, -(days * 2 - 1)))
    const prevEnd = utcDateString(shiftUtcDays(now, -days))
    const prevBindings = [prevStart, prevEnd]
    let prevPostClause = ''
    if (postId !== null) {
      prevBindings.push(postId)
      prevPostClause = ` AND s.post_id = ?${prevBindings.length}`
    }
    const prevRow = await db.prepare(
      `SELECT COALESCE(SUM(s.total_views), 0) AS total_views,
              COALESCE(SUM(s.unique_views), 0) AS unique_views
         FROM post_daily_stats s
         JOIN posts p ON p.id = s.post_id
        WHERE p.deleted_at IS NULL
          AND s.view_date >= ?1 AND s.view_date <= ?2${prevPostClause}`,
    ).bind(...prevBindings).first()
    previousTotals = {
      totalViews: prevRow?.total_views ?? 0,
      uniqueViews: prevRow?.unique_views ?? 0,
    }
  }

  const referrers = referrerRows.map((row) => ({
    referrer: row.referrer,
    totalViews: row.total_views ?? 0,
    uniqueViews: row.unique_views ?? 0,
  }))

  const totals = referrers.reduce(
    (acc, item) => ({
      totalViews: acc.totalViews + item.totalViews,
      uniqueViews: acc.uniqueViews + item.uniqueViews,
    }),
    { totalViews: 0, uniqueViews: 0 },
  )

  const timeline = buildTimeline(timelineRows, days, now)

  const postJoinDateFilter = since ? 'AND s.view_date >= ?1' : ''
  const postBindings = since ? [since] : []

  const [postRows, topReferrerRows] = await Promise.all([
    all(db.prepare(
      `SELECT p.id, p.slug, p.title, p.status, p.published_at, p.hidden_at,
              COALESCE(SUM(s.total_views), 0) AS total_views,
              COALESCE(SUM(s.unique_views), 0) AS unique_views
         FROM posts p
         LEFT JOIN post_daily_stats s ON s.post_id = p.id ${postJoinDateFilter}
        WHERE p.deleted_at IS NULL AND p.published_at IS NOT NULL
        GROUP BY p.id
        ORDER BY total_views DESC, p.published_at DESC, p.id DESC`,
    ).bind(...postBindings)),
    all(db.prepare(
      `SELECT s.post_id, s.referrer, SUM(s.total_views) AS total_views
         FROM post_daily_stats s
         JOIN posts p ON p.id = s.post_id
        WHERE p.deleted_at IS NULL AND p.published_at IS NOT NULL ${postJoinDateFilter}
        GROUP BY s.post_id, s.referrer
        ORDER BY s.post_id ASC, total_views DESC, s.referrer COLLATE NOCASE ASC`,
    ).bind(...postBindings)),
  ])

  const topReferrerByPost = new Map()
  for (const row of topReferrerRows) {
    if (!topReferrerByPost.has(row.post_id)) {
      topReferrerByPost.set(row.post_id, row.referrer)
    }
  }

  const posts = postRows.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    status: row.status,
    publishedAt: row.published_at,
    hiddenAt: row.hidden_at ?? null,
    totalViews: row.total_views ?? 0,
    uniqueViews: row.unique_views ?? 0,
    topReferrer: topReferrerByPost.get(row.id) ?? null,
  }))

  return { range, postId, totals, previousTotals, timeline, referrers, posts }
}
