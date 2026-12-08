import { buildPostPath, isPostPath, isSlug, slugify } from '../../shared/slug.js'
import { collectImageIds, documentToPlainText, sanitizeDocument } from './richText.js'
import { IMAGE_ID, IMAGE_LIMITS } from '../../shared/richTextSchema.js'
import { HttpError } from './http.js'

/**
 * Input validation and normalization for blog API payloads. Limits mirror the
 * CHECK constraints in migrations/0001_blog_schema.sql so users receive field
 * messages instead of database constraint failures.
 */

export const LIMITS = Object.freeze({
  title: 160,
  slug: 100,
  excerpt: 300,
  body: 100000,
  tagsPerPost: 12,
  imagesPerPost: 60,
  imageAlt: IMAGE_LIMITS.alt,
  tagName: 40,
  tagSlug: 50,
  tagDescription: 160,
  displayName: 80,
  eyebrow: 60,
  heading: 120,
  lede: 400,
  postsPerPageMin: 3,
  postsPerPageMax: 48,
})

export { buildPostPath, isPostPath, isSlug, slugify }

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function throwIfInvalid(fields) {
  if (Object.keys(fields).length > 0) {
    throw new HttpError(422, 'validation_failed', 'Please correct the highlighted fields.', fields)
  }
}

/**
 * Validates a create or update post payload. The web address is not accepted
 * from the client; the repository derives it from the title and categories.
 *
 * @param {Record<string, unknown>} body The parsed request body.
 * @returns {{title: string, excerpt: string, authorName: string|null, coverImageId: string|null, coverImageAlt: string, content: object, plainText: string, status: 'draft'|'published', tagIds: number[]}} The normalized post.
 * The author name is optional; blank means the signed-in author's profile name.
 * The blog image is optional; its description is kept only with a picture.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function validatePostInput(body) {
  const fields = {}
  const title = text(body.title)
  const excerpt = text(body.excerpt)
  const authorName = text(body.authorName).replace(/\s+/g, ' ')
  const content = sanitizeDocument(body.content)
  const plainText = documentToPlainText(content)
  const status = body.status
  const rawTagIds = Array.isArray(body.tagIds) ? body.tagIds : []
  const coverImageId = body.coverImageId === undefined || body.coverImageId === null || body.coverImageId === '' ? null : body.coverImageId
  const coverImageAlt = text(body.coverImageAlt).replace(/\s+/g, ' ')

  if (!title) fields.title = 'Enter a title.'
  else if (title.length > LIMITS.title) fields.title = `Use ${LIMITS.title} characters or fewer.`

  if (excerpt.length > LIMITS.excerpt) fields.excerpt = `Use ${LIMITS.excerpt} characters or fewer.`

  if (body.authorName !== undefined && body.authorName !== null && typeof body.authorName !== 'string') {
    fields.authorName = 'Enter the author name as text.'
  } else if (authorName.length > LIMITS.displayName) {
    fields.authorName = `Use ${LIMITS.displayName} characters or fewer.`
  }

  if (coverImageId !== null && (typeof coverImageId !== 'string' || !IMAGE_ID.test(coverImageId))) {
    fields.coverImageId = 'Upload the blog image again.'
  }
  if (coverImageAlt.length > LIMITS.imageAlt) fields.coverImageAlt = `Use ${LIMITS.imageAlt} characters or fewer.`

  if (!plainText) fields.content = 'Write the post before saving.'
  else if (JSON.stringify(content).length > LIMITS.body) fields.content = 'This post is too long to save. Split it into two posts.'
  else if (collectImageIds(content).length > LIMITS.imagesPerPost) fields.content = `Use ${LIMITS.imagesPerPost} pictures or fewer in one post.`

  if (status !== 'draft' && status !== 'published') fields.status = 'Choose draft or published.'

  const tagIds = [...new Set(rawTagIds.map(Number))]
  if ((body.tagIds !== undefined && !Array.isArray(body.tagIds))
    || tagIds.some((id) => !Number.isSafeInteger(id) || id < 1)) {
    fields.tagIds = 'Choose categories from the list.'
  } else if (tagIds.length > LIMITS.tagsPerPost) {
    fields.tagIds = `Choose ${LIMITS.tagsPerPost} categories or fewer.`
  }

  throwIfInvalid(fields)

  return {
    title, excerpt, authorName: authorName || null, coverImageId, coverImageAlt: coverImageId ? coverImageAlt : '',
    content, plainText, status, tagIds,
  }
}

/**
 * Validates a create or update category (tag) payload.
 *
 * @param {Record<string, unknown>} body The parsed request body.
 * @returns {{name: string, slug: string, description: string}} The normalized tag.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function validateTagInput(body) {
  const fields = {}
  const name = text(body.name)
  const slug = text(body.slug) || slugify(name, LIMITS.tagSlug)
  const description = text(body.description)

  if (!name) fields.name = 'Enter a category name.'
  else if (name.length > LIMITS.tagName) fields.name = `Use ${LIMITS.tagName} characters or fewer.`

  if (!slug) fields.slug = 'Use at least one letter or number in the name.'
  else if (slug.length > LIMITS.tagSlug || !isSlug(slug)) {
    fields.slug = 'Use lowercase letters, numbers, and single hyphens only.'
  }

  if (description.length > LIMITS.tagDescription) {
    fields.description = `Use ${LIMITS.tagDescription} characters or fewer.`
  }

  throwIfInvalid(fields)

  return { name, slug, description }
}

/**
 * Validates the blog-settings payload.
 *
 * @param {Record<string, unknown>} body The parsed request body.
 * @returns {{eyebrow: string, heading: string, lede: string, postsPerPage: number}} The normalized settings.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function validateSettingsInput(body) {
  const fields = {}
  const eyebrow = text(body.eyebrow)
  const heading = text(body.heading)
  const lede = text(body.lede)
  const postsPerPage = Number(body.postsPerPage)

  for (const [name, value] of [['eyebrow', eyebrow], ['heading', heading], ['lede', lede]]) {
    if (!value) fields[name] = 'This field is required.'
    else if (value.length > LIMITS[name]) fields[name] = `Use ${LIMITS[name]} characters or fewer.`
  }

  if (!Number.isInteger(postsPerPage)
    || postsPerPage < LIMITS.postsPerPageMin
    || postsPerPage > LIMITS.postsPerPageMax) {
    fields.postsPerPage = `Choose a number from ${LIMITS.postsPerPageMin} to ${LIMITS.postsPerPageMax}.`
  }

  throwIfInvalid(fields)

  return { eyebrow, heading, lede, postsPerPage }
}

/**
 * Validates an author-profile payload.
 *
 * @param {Record<string, unknown>} body The parsed request body.
 * @returns {{displayName: string}} The normalized profile.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function validateProfileInput(body) {
  const displayName = text(body.displayName)
  const fields = {}

  if (!displayName) fields.displayName = 'Enter the name readers should see.'
  else if (displayName.length > LIMITS.displayName) fields.displayName = `Use ${LIMITS.displayName} characters or fewer.`

  throwIfInvalid(fields)

  return { displayName }
}
