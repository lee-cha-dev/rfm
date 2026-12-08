import { HttpError } from './http.js'
import { collectImageIds, documentToPlainText, parseStoredBody, textBlocks } from './richText.js'
import { imageSrc } from '../../shared/richTextSchema.js'
import { buildPostPath, GENERAL_CATEGORY_SLUG } from '../../shared/slug.js'

/**
 * All SQL for the blog lives here. Handlers call these functions with the D1
 * binding so queries stay parameterized, reviewable, and testable against the
 * same migrations that production uses. Post bodies are stored as sanitized
 * editor documents (JSON); see richText.js. Pictures are stored as base64 text
 * in the images table; see images.js.
 */

const WORDS_PER_MINUTE = 220
const EXCERPT_LENGTH = 220
export const DELETED_RETENTION_DAYS = 30
export const UNUSED_IMAGE_RETENTION_DAYS = 30
const NOW_SQL = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')"

// Live on the public blog: published, not hidden, not in Recently deleted.
const PUBLIC_SQL = "p.status = 'published' AND p.hidden_at IS NULL AND p.deleted_at IS NULL"

/**
 * Derives the estimated reading time from a document's text.
 *
 * @param {string} plainText The post's plain text.
 * @returns {number} Whole minutes, at least one.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function readingMinutes(plainText) {
  const words = String(plainText ?? '').split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE))
}

/**
 * Returns the stored excerpt or derives one from the document's top-level
 * paragraphs, skipping headings, lists, and quotes so summaries read naturally.
 *
 * @param {string} excerpt The stored excerpt.
 * @param {{content?: object[]}} doc The post document.
 * @returns {string} A short summary.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function summarize(excerpt, doc) {
  if (excerpt) return excerpt

  const blocks = textBlocks(doc)
  const prose = blocks.filter((block) => block.type === 'paragraph' && block.topLevel).map((block) => block.text).join(' ')
  const plain = prose || blocks.map((block) => block.text).join(' ')

  if (plain.length <= EXCERPT_LENGTH) return plain
  return `${plain.slice(0, EXCERPT_LENGTH).replace(/\s+\S*$/, '')}…`
}

async function all(statement) {
  const { results } = await statement.run()
  return results ?? []
}

function isUniqueViolation(error) {
  return /UNIQUE constraint failed/i.test(String(error?.message ?? error))
}

async function tagsByPost(db, postIds) {
  const map = new Map(postIds.map((id) => [id, []]))
  if (postIds.length === 0) return map

  const placeholders = postIds.map((_, index) => `?${index + 1}`).join(', ')
  const rows = await all(db.prepare(
    `SELECT pt.post_id, t.id, t.name, t.slug
       FROM post_tags pt
       JOIN tags t ON t.id = pt.tag_id
      WHERE pt.post_id IN (${placeholders})
      ORDER BY t.name COLLATE NOCASE`,
  ).bind(...postIds))

  for (const row of rows) {
    map.get(row.post_id)?.push({ id: row.id, name: row.name, slug: row.slug })
  }
  return map
}

function toSummary(row, tags, doc = parseStoredBody(row.body)) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: summarize(row.excerpt, doc),
    status: row.status,
    hiddenAt: row.hidden_at ?? null,
    scheduledAt: row.scheduled_at ?? null,
    deletedAt: row.deleted_at ?? null,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
    readingMinutes: readingMinutes(documentToPlainText(doc)),
    author: { displayName: row.post_author_name || row.profile_author_name },
    coverImage: toCoverImage(row),
    tags,
  }
}

/**
 * Shapes a post's blog image. preview is the small JPEG copy made for link
 * previews; it falls back to the picture itself when no copy exists.
 */
function toCoverImage(row) {
  if (!row.cover_image_id || !row.cover_width) return null
  const picture = { src: imageSrc(row.cover_image_id), width: row.cover_width, height: row.cover_height }
  return {
    id: row.cover_image_id,
    ...picture,
    alt: row.cover_image_alt ?? '',
    preview: row.cover_preview_id
      ? { src: imageSrc(row.cover_preview_id), width: row.cover_preview_width, height: row.cover_preview_height, type: row.cover_preview_type }
      : { ...picture, type: row.cover_type },
  }
}

const POST_COLUMNS = `p.id, p.slug, p.title, p.excerpt, p.body, p.status, p.published_at, p.hidden_at, p.deleted_at, p.scheduled_at,
  p.created_at, p.updated_at, p.author_id, p.author_name AS post_author_name, a.display_name AS profile_author_name,
  p.cover_image_id, p.cover_image_alt, ci.width AS cover_width, ci.height AS cover_height, ci.content_type AS cover_type,
  cp.id AS cover_preview_id, cp.width AS cover_preview_width, cp.height AS cover_preview_height, cp.content_type AS cover_preview_type`

// The picture rows are joined for their size only; the file data is never selected here.
const POST_FROM = `posts p
       JOIN authors a ON a.id = p.author_id
       LEFT JOIN images ci ON ci.id = p.cover_image_id
       LEFT JOIN images cp ON cp.preview_of = p.cover_image_id`

/**
 * Lists published posts, newest first, as summaries without bodies.
 *
 * @param {D1Database} db The D1 binding.
 * @returns {Promise<object[]>} Published post summaries.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function listPublishedPosts(db) {
  const rows = await all(db.prepare(
    `SELECT ${POST_COLUMNS}
       FROM ${POST_FROM}
      WHERE ${PUBLIC_SQL}
      ORDER BY p.published_at DESC, p.id DESC`,
  ))
  const tags = await tagsByPost(db, rows.map((row) => row.id))
  return rows.map((row) => toSummary(row, tags.get(row.id)))
}

/**
 * Lists every post for administrators (drafts and hidden posts included,
 * Recently deleted excluded), most recently updated first.
 *
 * @param {D1Database} db The D1 binding.
 * @returns {Promise<object[]>} Post summaries including drafts.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function listAllPosts(db) {
  const rows = await all(db.prepare(
    `SELECT ${POST_COLUMNS},
            COALESCE(s.total_views, 0) AS total_views,
            COALESCE(s.unique_views, 0) AS unique_views
       FROM ${POST_FROM}
       LEFT JOIN (
         SELECT post_id, SUM(total_views) AS total_views, SUM(unique_views) AS unique_views
           FROM post_daily_stats
          GROUP BY post_id
       ) s ON s.post_id = p.id
      WHERE p.deleted_at IS NULL
      ORDER BY p.updated_at DESC, p.id DESC`,
  ))
  const tags = await tagsByPost(db, rows.map((row) => row.id))
  return rows.map((row) => ({
    ...toSummary(row, tags.get(row.id)),
    totalViews: row.total_views ?? 0,
    uniqueViews: row.unique_views ?? 0,
  }))
}

async function getPost(db, whereSql, value) {
  const row = await db.prepare(
    `SELECT ${POST_COLUMNS}
       FROM ${POST_FROM}
      WHERE ${whereSql}`,
  ).bind(value).first()
  if (!row) return null

  const tags = await tagsByPost(db, [row.id])
  const doc = parseStoredBody(row.body)
  return {
    ...toSummary(row, tags.get(row.id), doc),
    excerpt: row.excerpt,
    summary: summarize(row.excerpt, doc),
    content: doc,
    createdAt: row.created_at,
  }
}

/**
 * Loads one published post by its "category/title" path.
 *
 * @param {D1Database} db The D1 binding.
 * @param {string} slug The post path.
 * @returns {Promise<object|null>} The full post or null.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function getPublishedPostBySlug(db, slug) {
  return getPost(db, `p.slug = ?1 AND ${PUBLIC_SQL}`, slug)
}

/**
 * Loads one post of any status by id, for administrators. Posts in Recently
 * deleted are not editable until restored.
 *
 * @param {D1Database} db The D1 binding.
 * @param {number} id The post id.
 * @returns {Promise<object|null>} The full post or null.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function getPostById(db, id) {
  return getPost(db, 'p.id = ?1 AND p.deleted_at IS NULL', id)
}

async function resolveCategories(db, tagIds) {
  if (tagIds.length === 0) {
    const general = await db.prepare('SELECT id, name, slug FROM tags WHERE slug = ?1').bind(GENERAL_CATEGORY_SLUG).first()
    if (!general) throw new HttpError(500, 'general_missing', 'The General category is missing. Apply the database migrations.')
    return [general]
  }

  const placeholders = tagIds.map((_, index) => `?${index + 1}`).join(', ')
  const { results = [] } = await db.prepare(`SELECT id, name, slug FROM tags WHERE id IN (${placeholders})`)
    .bind(...tagIds).run()
  if (results.length !== tagIds.length) {
    throw new HttpError(422, 'validation_failed', 'Please correct the highlighted fields.', {
      tagIds: 'One or more categories no longer exist. Refresh and try again.',
    })
  }
  return results
}

async function uniquePostPath(db, basePath, excludeId) {
  for (let attempt = 1; attempt < 1000; attempt += 1) {
    const suffix = attempt === 1 ? '' : `-${attempt}`
    const candidate = `${basePath.slice(0, 100 - suffix.length).replace(/-+$/, '')}${suffix}`
    const taken = await db.prepare('SELECT id FROM posts WHERE slug = ?1 AND id IS NOT ?2').bind(candidate, excludeId ?? null).first()
    if (!taken) return candidate
  }
  throw new HttpError(409, 'slug_taken', 'Too many posts share this title. Choose a different title.')
}

const tagLinkStatements = (db, postSelector, value, tagIds) => tagIds.map((tagId) => db
  .prepare(`INSERT INTO post_tags (post_id, tag_id) SELECT id, ?2 FROM posts WHERE ${postSelector} = ?1`)
  .bind(value, tagId))

/**
 * Records which uploaded pictures a post's body uses, so unused pictures can
 * be cleaned up later. Ids that match no stored picture are skipped.
 */
function imageLinkStatements(db, postSelector, value, content) {
  const ids = collectImageIds(content)
  if (ids.length === 0) return []
  return [db.prepare(
    `INSERT OR IGNORE INTO post_images (post_id, image_id)
     SELECT p.id, i.id FROM posts p JOIN images i ON i.id IN (${idPlaceholders(ids, 1)}) AND i.preview_of IS NULL
      WHERE p.${postSelector} = ?1`,
  ).bind(value, ...ids)]
}

/** The blog image must be a stored picture, and not another picture's preview copy. */
async function assertCoverImage(db, coverImageId) {
  if (!coverImageId) return
  const image = await db.prepare('SELECT id FROM images WHERE id = ?1 AND preview_of IS NULL').bind(coverImageId).first()
  if (!image) {
    throw new HttpError(422, 'validation_failed', 'Please correct the highlighted fields.', {
      coverImageId: 'This picture is no longer available. Upload it again.',
    })
  }
}

/**
 * Creates a post and its category links atomically. The web address is
 * derived from the title and the first category alphabetically (General when
 * none is chosen) and made unique with a numeric suffix when needed.
 *
 * @param {D1Database} db The D1 binding.
 * @param {ReturnType<import('./validation.js').validatePostInput>} input The validated post.
 * @param {number} authorId The creating administrator.
 * @returns {Promise<object>} The created post.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function createPost(db, input, authorId) {
  const categories = await resolveCategories(db, input.tagIds)
  await assertCoverImage(db, input.coverImageId)
  const path = await uniquePostPath(db, buildPostPath(input.title, categories))

  try {
    // One batch is one transaction in D1: the post and its links land together.
    await db.batch([
      db.prepare(
        `INSERT INTO posts (slug, title, excerpt, body, status, author_id, author_name, cover_image_id, cover_image_alt, published_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9,
           CASE WHEN ?5 = 'published' THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') END)`,
      ).bind(
        path, input.title, input.excerpt, JSON.stringify(input.content), input.status, authorId, input.authorName ?? null,
        input.coverImageId ?? null, input.coverImageId ? (input.coverImageAlt ?? '') : '',
      ),
      ...tagLinkStatements(db, 'slug', path, categories.map((category) => category.id)),
      ...imageLinkStatements(db, 'slug', path, input.content),
    ])
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError(409, 'save_conflict', 'Another post was saved at the same moment. Please save again.')
    throw error
  }

  return getPost(db, 'p.slug = ?1', path)
}

/**
 * Updates a post and replaces its category links atomically. Until the post
 * is first published its web address follows the title and categories; after
 * that it stays fixed so shared links keep working. The first publication
 * time is kept when a post is republished.
 *
 * @param {D1Database} db The D1 binding.
 * @param {number} id The post id.
 * @param {ReturnType<import('./validation.js').validatePostInput>} input The validated post.
 * @returns {Promise<object>} The updated post.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function updatePost(db, id, input) {
  const existing = await db.prepare('SELECT id, slug, published_at FROM posts WHERE id = ?1 AND deleted_at IS NULL').bind(id).first()
  if (!existing) throw new HttpError(404, 'not_found', 'This post no longer exists.')

  const categories = await resolveCategories(db, input.tagIds)
  await assertCoverImage(db, input.coverImageId)
  const path = existing.published_at
    ? existing.slug
    : await uniquePostPath(db, buildPostPath(input.title, categories), id)

  try {
    await db.batch([
      db.prepare(
        `UPDATE posts
            SET slug = ?2, title = ?3, excerpt = ?4, body = ?5, status = ?6, author_name = ?7,
                cover_image_id = ?8, cover_image_alt = ?9,
                published_at = CASE
                  WHEN ?6 = 'published' THEN COALESCE(published_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                  ELSE published_at
                END,
                -- Publishing a draft makes it live; moving to drafts makes it private.
                -- Saving edits to a hidden post keeps it hidden.
                hidden_at = CASE WHEN ?6 = 'draft' OR status = 'draft' THEN NULL ELSE hidden_at END,
                scheduled_at = CASE WHEN ?6 = 'published' THEN NULL ELSE scheduled_at END,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE id = ?1`,
      ).bind(
        id, path, input.title, input.excerpt, JSON.stringify(input.content), input.status, input.authorName ?? null,
        input.coverImageId ?? null, input.coverImageId ? (input.coverImageAlt ?? '') : '',
      ),
      db.prepare('DELETE FROM post_tags WHERE post_id = ?1').bind(id),
      ...tagLinkStatements(db, 'id', id, categories.map((category) => category.id)),
      db.prepare('DELETE FROM post_images WHERE post_id = ?1').bind(id),
      ...imageLinkStatements(db, 'id', id, input.content),
    ])
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError(409, 'save_conflict', 'Another post was saved at the same moment. Please save again.')
    throw error
  }

  return getPostById(db, id)
}

function idPlaceholders(ids, offset = 0) {
  return ids.map((_, index) => `?${index + 1 + offset}`).join(', ')
}

/**
 * Moves one post to Recently deleted.
 *
 * @param {D1Database} db The D1 binding.
 * @param {number} id The post id.
 * @returns {Promise<void>}
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function deletePost(db, id) {
  if (await deletePosts(db, [id]) === 0) throw new HttpError(404, 'not_found', 'This post no longer exists.')
}

/**
 * Moves several posts to Recently deleted, where they can be restored for
 * DELETED_RETENTION_DAYS days.
 *
 * @param {D1Database} db The D1 binding.
 * @param {number[]} ids The post ids.
 * @returns {Promise<number>} How many posts were moved.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function deletePosts(db, ids) {
  const result = await db.prepare(
    `UPDATE posts SET deleted_at = ${NOW_SQL}, scheduled_at = NULL WHERE deleted_at IS NULL AND id IN (${idPlaceholders(ids)})`,
  ).bind(...ids).run()
  return result.meta.changes
}

/**
 * Hides a published post from the public blog, or shows it again. The web
 * address and first-publish date are kept.
 *
 * @param {D1Database} db The D1 binding.
 * @param {number} id The post id.
 * @param {boolean} hidden Whether the post should be hidden.
 * @returns {Promise<object>} The updated post.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function setPostHidden(db, id, hidden) {
  const existing = await db.prepare('SELECT status FROM posts WHERE id = ?1 AND deleted_at IS NULL').bind(id).first()
  if (!existing) throw new HttpError(404, 'not_found', 'This post no longer exists.')
  if (existing.status !== 'published') {
    throw new HttpError(409, 'not_published', 'Only published posts can be hidden. Drafts are already private.')
  }
  await db.prepare(
    `UPDATE posts SET hidden_at = ${hidden ? `COALESCE(hidden_at, ${NOW_SQL})` : 'NULL'}, updated_at = ${NOW_SQL} WHERE id = ?1`,
  ).bind(id).run()
  return getPostById(db, id)
}

const MAX_SCHEDULE_DAYS = 2 * 366

/**
 * Schedules a draft to be published at a UTC time, or clears its schedule.
 *
 * @param {D1Database} db The D1 binding.
 * @param {number} id The post id.
 * @param {string|null} scheduledAt An ISO 8601 time in the future, or null to cancel.
 * @param {number} [nowMs] The current time, for tests.
 * @returns {Promise<object>} The updated post.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function schedulePost(db, id, scheduledAt, nowMs = Date.now()) {
  const existing = await db.prepare('SELECT status FROM posts WHERE id = ?1 AND deleted_at IS NULL').bind(id).first()
  if (!existing) throw new HttpError(404, 'not_found', 'This post no longer exists.')
  if (existing.status !== 'draft') {
    throw new HttpError(409, 'not_draft', 'Only drafts can be scheduled. This post is already published.')
  }

  let value = null
  if (scheduledAt !== null) {
    const time = new Date(scheduledAt)
    if (typeof scheduledAt !== 'string' || Number.isNaN(time.getTime())) {
      throw new HttpError(422, 'validation_failed', 'Choose a valid date and time.', { scheduledAt: 'Choose a valid date and time.' })
    }
    if (time.getTime() < nowMs + 60_000) {
      throw new HttpError(422, 'validation_failed', 'Choose a time at least a minute from now.', { scheduledAt: 'Choose a time at least a minute from now.' })
    }
    if (time.getTime() > nowMs + MAX_SCHEDULE_DAYS * 86_400_000) {
      throw new HttpError(422, 'validation_failed', 'Choose a time within the next two years.', { scheduledAt: 'Choose a time within the next two years.' })
    }
    value = time.toISOString()
  }

  await db.prepare(`UPDATE posts SET scheduled_at = ?2, updated_at = ${NOW_SQL} WHERE id = ?1`).bind(id, value).run()
  return getPostById(db, id)
}

/**
 * Publishes every draft whose scheduled time has passed, using the scheduled
 * time as its publish date. Runs at the start of each API request.
 *
 * @param {D1Database} db The D1 binding.
 * @returns {Promise<number>} How many posts went live.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function publishDuePosts(db) {
  const result = await db.prepare(
    `UPDATE posts
        SET status = 'published',
            published_at = COALESCE(published_at, scheduled_at),
            hidden_at = NULL,
            scheduled_at = NULL,
            updated_at = COALESCE(published_at, scheduled_at)
      WHERE scheduled_at IS NOT NULL AND scheduled_at <= ${NOW_SQL}
        AND status = 'draft' AND deleted_at IS NULL`,
  ).run()
  return result.meta.changes
}

/**
 * Moves a published (live or hidden) post back to drafts. Its web address is kept.
 *
 * @param {D1Database} db The D1 binding.
 * @param {number} id The post id.
 * @returns {Promise<object>} The updated post.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function unpublishPost(db, id) {
  const existing = await db.prepare('SELECT status FROM posts WHERE id = ?1 AND deleted_at IS NULL').bind(id).first()
  if (!existing) throw new HttpError(404, 'not_found', 'This post no longer exists.')
  if (existing.status !== 'published') throw new HttpError(409, 'not_published', 'This post is already a draft.')
  await db.prepare(`UPDATE posts SET status = 'draft', hidden_at = NULL, updated_at = ${NOW_SQL} WHERE id = ?1`).bind(id).run()
  return getPostById(db, id)
}

/**
 * Permanently removes posts that have been in Recently deleted longer than
 * the retention period. Called whenever admin lists load (Pages has no cron).
 *
 * @param {D1Database} db The D1 binding.
 * @returns {Promise<number>} How many posts were removed.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function purgeExpiredPosts(db) {
  const result = await db.prepare(
    `DELETE FROM posts WHERE deleted_at IS NOT NULL
       AND deleted_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${DELETED_RETENTION_DAYS} days')`,
  ).run()
  return result.meta.changes
}

/**
 * Lists posts in Recently deleted, most recently deleted first, with the
 * date each will be permanently removed.
 *
 * @param {D1Database} db The D1 binding.
 * @returns {Promise<object[]>} Deleted post summaries.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function listDeletedPosts(db) {
  const rows = await all(db.prepare(
    `SELECT ${POST_COLUMNS},
            strftime('%Y-%m-%dT%H:%M:%fZ', p.deleted_at, '+${DELETED_RETENTION_DAYS} days') AS purge_at
       FROM ${POST_FROM}
      WHERE p.deleted_at IS NOT NULL
      ORDER BY p.deleted_at DESC, p.id DESC`,
  ))
  const tags = await tagsByPost(db, rows.map((row) => row.id))
  return rows.map((row) => ({ ...toSummary(row, tags.get(row.id)), purgeAt: row.purge_at }))
}

/**
 * Restores posts from Recently deleted. Drafts return as drafts; published
 * posts return hidden, so nothing goes live again without the author's say.
 *
 * @param {D1Database} db The D1 binding.
 * @param {number[]} ids The post ids.
 * @returns {Promise<number>} How many posts were restored.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function restorePosts(db, ids) {
  const result = await db.prepare(
    `UPDATE posts
        SET deleted_at = NULL,
            hidden_at = CASE WHEN status = 'published' THEN COALESCE(hidden_at, ${NOW_SQL}) ELSE hidden_at END,
            updated_at = ${NOW_SQL}
      WHERE deleted_at IS NOT NULL AND id IN (${idPlaceholders(ids)})`,
  ).bind(...ids).run()
  return result.meta.changes
}

/**
 * Permanently deletes posts that are already in Recently deleted.
 *
 * @param {D1Database} db The D1 binding.
 * @param {number[]|'all'} ids The post ids, or 'all' to empty Recently deleted.
 * @returns {Promise<number>} How many posts were removed.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function purgeDeletedPosts(db, ids) {
  const result = ids === 'all'
    ? await db.prepare('DELETE FROM posts WHERE deleted_at IS NOT NULL').run()
    : await db.prepare(`DELETE FROM posts WHERE deleted_at IS NOT NULL AND id IN (${idPlaceholders(ids)})`).bind(...ids).run()
  return result.meta.changes
}

/**
 * Stores an uploaded picture. A preview copy replaces any earlier preview of
 * the same picture.
 *
 * @param {D1Database} db The D1 binding.
 * @param {{id: string, contentType: string, width: number, height: number, data: string, previewOf?: string|null, uploadedBy: number}} image The picture; data is base64.
 * @returns {Promise<void>}
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export async function createImage(db, { id, contentType, width, height, data, previewOf = null, uploadedBy }) {
  if (previewOf) {
    const original = await db.prepare('SELECT id FROM images WHERE id = ?1 AND preview_of IS NULL').bind(previewOf).first()
    if (!original) throw new HttpError(404, 'not_found', 'The picture this preview belongs to no longer exists.')
  }
  await db.batch([
    ...(previewOf ? [db.prepare('DELETE FROM images WHERE preview_of = ?1').bind(previewOf)] : []),
    db.prepare(
      'INSERT INTO images (id, content_type, width, height, data, preview_of, uploaded_by) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)',
    ).bind(id, contentType, width, height, data, previewOf, uploadedBy),
  ])
}

/**
 * Loads one stored picture with its file data.
 *
 * @param {D1Database} db The D1 binding.
 * @param {string} id The picture id.
 * @returns {Promise<{contentType: string, data: string}|null>} The picture (data is base64), or null.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export async function getImage(db, id) {
  const row = await db.prepare('SELECT content_type, data FROM images WHERE id = ?1').bind(id).first()
  return row ? { contentType: row.content_type, data: row.data } : null
}

/**
 * Deletes pictures that were uploaded more than UNUSED_IMAGE_RETENTION_DAYS
 * days ago and are not used: not in any post's body, not any post's blog
 * image, and not the preview copy of one that is. The wait protects pictures
 * in work an author has not saved to the server yet. Called whenever the
 * admin post list loads (there are no scheduled jobs).
 *
 * @param {D1Database} db The D1 binding.
 * @returns {Promise<number>} How many pictures were removed.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export async function purgeUnusedImages(db) {
  const result = await db.prepare(
    `DELETE FROM images
      WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${UNUSED_IMAGE_RETENTION_DAYS} days')
        AND COALESCE(preview_of, id) NOT IN (SELECT image_id FROM post_images)
        AND COALESCE(preview_of, id) NOT IN (SELECT cover_image_id FROM posts WHERE cover_image_id IS NOT NULL)`,
  ).run()
  return result.meta.changes
}

/**
 * Lists categories with published and total post counts, flagging the
 * protected General category.
 *
 * @param {D1Database} db The D1 binding.
 * @returns {Promise<object[]>} Categories sorted by name.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function listTags(db) {
  const rows = await all(db.prepare(
    `SELECT t.id, t.name, t.slug, t.description,
            (t.slug = 'general') AS isDefault,
            COUNT(p.id) AS postCount,
            COUNT(CASE WHEN ${PUBLIC_SQL} THEN 1 END) AS publishedCount
       FROM tags t
       LEFT JOIN post_tags pt ON pt.tag_id = t.id
       LEFT JOIN posts p ON p.id = pt.post_id AND p.deleted_at IS NULL
      GROUP BY t.id
      ORDER BY t.name COLLATE NOCASE`,
  ))
  return rows.map((row) => ({ ...row, isDefault: Boolean(row.isDefault) }))
}

async function assertNotGeneral(db, id) {
  const tag = await db.prepare('SELECT slug FROM tags WHERE id = ?1').bind(id).first()
  if (tag?.slug === GENERAL_CATEGORY_SLUG) {
    throw new HttpError(409, 'tag_protected', 'General is the default category and cannot be renamed or deleted.')
  }
}

function tagTaken() {
  return new HttpError(409, 'tag_taken', 'A category with this name already exists.', {
    name: 'A category with this name already exists.',
  })
}

/**
 * Creates a category.
 *
 * @param {D1Database} db The D1 binding.
 * @param {{name: string, slug: string, description: string}} input The validated category.
 * @returns {Promise<object>} The created category.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function createTag(db, input) {
  try {
    const result = await db.prepare('INSERT INTO tags (name, slug, description) VALUES (?1, ?2, ?3)')
      .bind(input.name, input.slug, input.description).run()
    return { id: result.meta.last_row_id, ...input, postCount: 0, publishedCount: 0 }
  } catch (error) {
    if (isUniqueViolation(error)) throw tagTaken()
    throw error
  }
}

/**
 * Renames or redescribes a category.
 *
 * @param {D1Database} db The D1 binding.
 * @param {number} id The category id.
 * @param {{name: string, slug: string, description: string}} input The validated category.
 * @returns {Promise<void>}
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function updateTag(db, id, input) {
  await assertNotGeneral(db, id)
  try {
    const result = await db.prepare('UPDATE tags SET name = ?2, slug = ?3, description = ?4 WHERE id = ?1')
      .bind(id, input.name, input.slug, input.description).run()
    if (result.meta.changes === 0) throw new HttpError(404, 'not_found', 'This category no longer exists.')
  } catch (error) {
    if (isUniqueViolation(error)) throw tagTaken()
    throw error
  }
}

/**
 * Deletes a category; posts keep their other categories. General, the
 * default category, cannot be deleted.
 *
 * @param {D1Database} db The D1 binding.
 * @param {number} id The category id.
 * @returns {Promise<void>}
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function deleteTag(db, id) {
  await assertNotGeneral(db, id)
  const result = await db.prepare('DELETE FROM tags WHERE id = ?1').bind(id).run()
  if (result.meta.changes === 0) throw new HttpError(404, 'not_found', 'This category no longer exists.')
}

/**
 * Reads the single blog-settings row.
 *
 * @param {D1Database} db The D1 binding.
 * @returns {Promise<{eyebrow: string, heading: string, lede: string, postsPerPage: number}>} Settings.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function getSettings(db) {
  const row = await db.prepare(
    'SELECT eyebrow, heading, lede, posts_per_page FROM blog_settings WHERE id = 1',
  ).first()
  if (!row) throw new HttpError(500, 'settings_missing', 'Blog settings are missing. Apply the database migrations.')
  return { eyebrow: row.eyebrow, heading: row.heading, lede: row.lede, postsPerPage: row.posts_per_page }
}

/**
 * Updates the single blog-settings row.
 *
 * @param {D1Database} db The D1 binding.
 * @param {{eyebrow: string, heading: string, lede: string, postsPerPage: number}} input Validated settings.
 * @returns {Promise<object>} The saved settings.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function updateSettings(db, input) {
  await db.prepare(
    `UPDATE blog_settings
        SET eyebrow = ?1, heading = ?2, lede = ?3, posts_per_page = ?4,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = 1`,
  ).bind(input.eyebrow, input.heading, input.lede, input.postsPerPage).run()
  return getSettings(db)
}

/**
 * Creates or refreshes the author record for an allow-listed account at
 * sign-in. An existing display name is preserved so profile edits stick.
 *
 * @param {D1Database} db The D1 binding.
 * @param {{email: string, name: string}} identity The verified Google identity.
 * @returns {Promise<{id: number, email: string, displayName: string}>} The author.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function upsertAuthor(db, { email, name }) {
  await db.prepare(
    'INSERT INTO authors (email, display_name) VALUES (?1, ?2) ON CONFLICT (email) DO NOTHING',
  ).bind(email, name.slice(0, 80)).run()
  const row = await db.prepare('SELECT id, email, display_name FROM authors WHERE email = ?1').bind(email).first()
  return { id: row.id, email: row.email, displayName: row.display_name }
}

/**
 * Updates the reader-facing name of an author.
 *
 * @param {D1Database} db The D1 binding.
 * @param {number} authorId The author id.
 * @param {{displayName: string}} input The validated profile.
 * @returns {Promise<void>}
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function updateAuthorProfile(db, authorId, { displayName }) {
  await db.prepare('UPDATE authors SET display_name = ?2 WHERE id = ?1').bind(authorId, displayName).run()
}
