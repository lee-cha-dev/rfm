/**
 * URL-slug rules shared by the browser editor (live slug preview) and the
 * Pages Functions API (authoritative validation), so both always agree.
 */

/**
 * Converts free text into a lowercase, hyphenated URL slug.
 *
 * @param {string} value The source text.
 * @param {number} [maxLength] The maximum slug length.
 * @returns {string} The slug, possibly empty.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function slugify(value, maxLength = 100) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '')
}

/**
 * Reports whether a value is a valid stored slug.
 *
 * @param {string} value The candidate slug.
 * @returns {boolean} Whether it matches the slug format.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function isSlug(value) {
  return typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
}

export const GENERAL_CATEGORY_SLUG = 'general'
const MAX_POST_PATH = 100

/**
 * Builds a post's web address path ("category/title") from its title and the
 * slugs of its categories. The first category alphabetically by name is used;
 * posts without a category fall under General.
 *
 * @param {string} title The post title.
 * @param {readonly {name: string, slug: string}[]} categories The post's categories.
 * @returns {string} The post path, without the /blog prefix.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function buildPostPath(title, categories) {
  const [first] = [...categories].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
  const categorySlug = first?.slug || GENERAL_CATEGORY_SLUG
  const titleSlug = slugify(title, MAX_POST_PATH - categorySlug.length - 1) || 'post'
  return `${categorySlug}/${titleSlug}`
}

/**
 * Reports whether a value is a valid "category/title" post path.
 *
 * @param {unknown} value The candidate path.
 * @returns {boolean} Whether both segments are valid slugs.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function isPostPath(value) {
  if (typeof value !== 'string' || value.length > MAX_POST_PATH) return false
  const segments = value.split('/')
  return segments.length === 2 && segments.every(isSlug)
}
