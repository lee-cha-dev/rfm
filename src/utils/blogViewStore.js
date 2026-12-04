/**
 * Remembers how a reader left the blog index, on this browser only.
 *
 * The search text and checked categories are kept for the browser tab's
 * session, so leaving for a post and returning brings the same results back
 * while a later visit starts fresh. Whether the category list is expanded is
 * a layout preference, so it is kept until the reader changes it.
 */

const FILTERS_KEY = 'rfm.blog.filters'
const CATEGORIES_OPEN_KEY = 'rfm.blog.categoriesOpen'

/**
 * Reads the filters the reader last applied in this tab.
 *
 * @returns {{query: string, categories: string[]}|null} The stored filters, or null when none are active.
 * @author Lee Charles
 * @since 20261204
 * @company Lazy Software
 */
export function readStoredFilters() {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(FILTERS_KEY) ?? 'null')
    if (!parsed || typeof parsed !== 'object') return null
    const query = typeof parsed.query === 'string' ? parsed.query : ''
    const categories = Array.isArray(parsed.categories)
      ? parsed.categories.filter((slug) => typeof slug === 'string')
      : []
    return query || categories.length > 0 ? { query, categories } : null
  } catch {
    return null
  }
}

/**
 * Stores the active filters, or forgets them when none remain.
 *
 * @param {{query: string, categories: readonly string[]}} filters The active filters.
 * @returns {void}
 * @author Lee Charles
 * @since 20261204
 * @company Lazy Software
 */
export function writeStoredFilters({ query, categories }) {
  try {
    if (!query && categories.length === 0) {
      window.sessionStorage.removeItem(FILTERS_KEY)
      return
    }
    window.sessionStorage.setItem(FILTERS_KEY, JSON.stringify({ query, categories }))
  } catch {
    // Storage can be unavailable (private mode); remembering filters is a convenience only.
  }
}

/**
 * Reads whether the reader left the category list expanded.
 *
 * @returns {boolean} True when expanded; collapsed by default.
 * @author Lee Charles
 * @since 20261204
 * @company Lazy Software
 */
export function readCategoriesOpen() {
  try {
    return window.localStorage.getItem(CATEGORIES_OPEN_KEY) === 'true'
  } catch {
    return false
  }
}

/**
 * Stores whether the category list is expanded.
 *
 * @param {boolean} open Whether the list is expanded.
 * @returns {void}
 * @author Lee Charles
 * @since 20261204
 * @company Lazy Software
 */
export function writeCategoriesOpen(open) {
  try {
    window.localStorage.setItem(CATEGORIES_OPEN_KEY, String(open))
  } catch {
    // Storage can be unavailable (private mode); the list simply starts collapsed.
  }
}
