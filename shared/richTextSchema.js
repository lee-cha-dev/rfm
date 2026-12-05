/**
 * The picture and table vocabulary of blog post documents, shared by the API
 * (which sanitizes against it), the public renderer, the admin editor, and the
 * Word import/export tools, so every layer agrees on the allowed values.
 *
 * Picture node:
 *   { type: 'image', attrs: { src, alt, caption, width, align, wrap, frame, href, naturalWidth, naturalHeight } }
 *   src            '/api/images/<32 hex>' once uploaded (see IMAGE_SRC)
 *   width          whole percent of the text column, IMAGE_WIDTH.min–max
 *   align          'left' | 'center' | 'right'
 *   wrap           true lets text flow around a left- or right-aligned picture
 *   frame          one of IMAGE_FRAMES
 *   href           optional link opened when the picture is clicked
 *
 * Table nodes:
 *   { type: 'table', attrs: { borders, banded, width, align }, content: tableRow[] }
 *   { type: 'tableRow', content: (tableCell | tableHeader)[] }
 *   { type: 'tableCell' | 'tableHeader',
 *     attrs: { colspan, rowspan, colwidth, background, verticalAlign }, content: block[] }
 *   colwidth       null, or one pixel width per spanned column
 *   background     null or a key of CELL_BACKGROUNDS
 */

export const IMAGE_SRC = /^\/api\/images\/[0-9a-f]{32}$/
export const IMAGE_ID = /^[0-9a-f]{32}$/
export const IMAGE_ALIGNMENTS = Object.freeze(['left', 'center', 'right'])
export const IMAGE_FRAMES = Object.freeze(['none', 'border', 'rounded', 'shadow'])
export const IMAGE_WIDTH = Object.freeze({ min: 10, max: 100, default: 100 })
export const IMAGE_LIMITS = Object.freeze({ alt: 300, caption: 300, dimension: 8192 })

export const TABLE_BORDERS = Object.freeze(['all', 'rows', 'outer', 'none'])
export const TABLE_WIDTHS = Object.freeze(['full', 'fit'])
export const TABLE_ALIGNMENTS = Object.freeze(['left', 'center', 'right'])
export const CELL_VERTICAL_ALIGNMENTS = Object.freeze(['top', 'middle', 'bottom'])
export const TABLE_LIMITS = Object.freeze({ columns: 20, rows: 100, minColumnWidth: 25, maxColumnWidth: 2000 })

/** Cell shading choices: key → { label, color }. Stored by key, never as a raw color. */
export const CELL_BACKGROUNDS = Object.freeze({
  cream: { label: 'Cream', color: '#f4ecdc' },
  gold: { label: 'Gold', color: '#f3e6bd' },
  purple: { label: 'Lavender', color: '#eadcf3' },
  gray: { label: 'Gray', color: '#ebe8ea' },
  green: { label: 'Green', color: '#dff0e2' },
  blue: { label: 'Blue', color: '#dbe9f6' },
  red: { label: 'Rose', color: '#f8dfe1' },
})

/**
 * Builds the class list a picture's <figure> carries in the editor and on the
 * public page (styled in src/components/base/RichText.css).
 *
 * @param {{align?: string, wrap?: boolean, frame?: string}} attrs The picture's attributes.
 * @returns {string} The figure's classes.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function pictureClasses(attrs) {
  const align = IMAGE_ALIGNMENTS.includes(attrs?.align) ? attrs.align : 'center'
  const frame = IMAGE_FRAMES.includes(attrs?.frame) ? attrs.frame : 'none'
  return [
    'rich-text__figure',
    `rich-text__figure--${align}`,
    attrs?.wrap && align !== 'center' ? 'rich-text__figure--wrap' : '',
    frame !== 'none' ? `rich-text__figure--${frame}` : '',
  ].filter(Boolean).join(' ')
}

/**
 * Builds the public address of an uploaded picture.
 *
 * @param {string} id The picture id (32 hex characters).
 * @returns {string} The site path that serves it.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function imageSrc(id) {
  return `/api/images/${id}`
}

/**
 * Reads the picture id out of an uploaded picture's address.
 *
 * @param {unknown} src The picture address.
 * @returns {string|null} The id, or null when the address is not an uploaded picture.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function imageIdFromSrc(src) {
  return typeof src === 'string' && IMAGE_SRC.test(src) ? src.slice(src.lastIndexOf('/') + 1) : null
}

/**
 * Finds the shading key closest to a color, for content pasted or imported
 * from Word. White and near-white mean "no shading".
 *
 * @param {string} color A CSS hex color (#rgb, #rrggbb, or rrggbb).
 * @returns {string|null} A CELL_BACKGROUNDS key, or null.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function nearestCellBackground(color) {
  const rgb = parseHex(color)
  if (!rgb || Math.min(...rgb) >= 245) return null

  let best = null
  let bestDistance = Infinity
  for (const [key, { color: candidate }] of Object.entries(CELL_BACKGROUNDS)) {
    const other = parseHex(candidate)
    const distance = rgb.reduce((sum, channel, index) => sum + (channel - other[index]) ** 2, 0)
    if (distance < bestDistance) {
      best = key
      bestDistance = distance
    }
  }
  return best
}

function parseHex(color) {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(color ?? '').trim())
  if (!match) return null
  const hex = match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join('') : match[1]
  return [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16))
}
