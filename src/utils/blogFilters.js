/**
 * Pure search, category-filter, and formatting helpers for the blog index.
 * Category checkboxes follow standard facet behavior: no boxes checked shows
 * every post; one or more checked shows posts in ANY checked category.
 */

/**
 * Normalizes text for accent- and case-insensitive matching.
 *
 * @param {string} value The text to normalize.
 * @returns {string} Lowercase text without diacritics.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function normalizeSearchText(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

/**
 * Filters post summaries by free text and selected category slugs. Every
 * search word must appear in the title, summary, category names, or author.
 *
 * @param {readonly object[]} posts Published post summaries.
 * @param {{query?: string, categories?: readonly string[]}} filters The active filters.
 * @returns {object[]} Matching posts in their original order.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function filterPosts(posts, { query = '', categories = [] } = {}) {
  const words = normalizeSearchText(query).split(/\s+/).filter(Boolean)
  const selected = new Set(categories)

  return posts.filter((post) => {
    if (selected.size > 0 && !post.tags.some((tag) => selected.has(tag.slug))) return false
    if (words.length === 0) return true

    const haystack = normalizeSearchText([
      post.title,
      post.excerpt,
      post.author?.displayName,
      ...post.tags.map((tag) => tag.name),
    ].join(' '))

    return words.every((word) => haystack.includes(word))
  })
}

/**
 * Formats an ISO timestamp as a long, human-readable date.
 *
 * @param {string|null|undefined} isoDate The timestamp.
 * @returns {string} The formatted date, or an empty string.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function formatPostDate(isoDate) {
  if (!isoDate) return ''
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long', day: 'numeric' }).format(date)
}

export { slugify } from '../../shared/slug.js'
