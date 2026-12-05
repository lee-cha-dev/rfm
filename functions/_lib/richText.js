import {
  CELL_BACKGROUNDS, CELL_VERTICAL_ALIGNMENTS, IMAGE_ALIGNMENTS, IMAGE_FRAMES, IMAGE_LIMITS, IMAGE_SRC, IMAGE_WIDTH,
  TABLE_ALIGNMENTS, TABLE_BORDERS, TABLE_LIMITS, TABLE_WIDTHS, imageIdFromSrc,
} from '../../shared/richTextSchema.js'

/**
 * Server-side rules for blog post documents. The admin editor (TipTap)
 * produces a JSON document tree; before it is stored, this module rebuilds
 * the tree from an allow-list of node types, marks, and attributes, dropping
 * anything else (scripts, styles, unknown nodes, unsafe links, and pictures
 * that were not uploaded to this site). Public pages render the stored tree
 * through React, never as HTML. Picture and table attributes at their default
 * value are left out so stored documents stay small.
 */

const BLOCK_TYPES = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'horizontalRule', 'image', 'table'])
const MARK_TYPES = new Set(['bold', 'italic', 'underline', 'strike', 'link'])
const ALIGNMENTS = new Set(['left', 'center', 'right', 'justify'])
const HEADING_LEVELS = new Set([2, 3, 4])
const SAFE_HREF = /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i
const MAX_DEPTH = 12

/**
 * Reports whether a link destination is safe to keep.
 *
 * @param {unknown} href The destination.
 * @returns {boolean} Whether it uses an allowed scheme or site path.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function isSafeHref(href) {
  return typeof href === 'string' && href.length <= 2048 && SAFE_HREF.test(href.trim())
}

function cleanMarks(marks) {
  if (!Array.isArray(marks)) return undefined
  const seen = new Set()
  const result = []

  for (const mark of marks) {
    if (!mark || !MARK_TYPES.has(mark.type) || seen.has(mark.type)) continue
    if (mark.type === 'link') {
      if (!isSafeHref(mark.attrs?.href)) continue
      result.push({ type: 'link', attrs: { href: mark.attrs.href.trim() } })
    } else {
      result.push({ type: mark.type })
    }
    seen.add(mark.type)
  }

  return result.length > 0 ? result : undefined
}

function alignment(attrs) {
  return ALIGNMENTS.has(attrs?.textAlign) && attrs.textAlign !== 'left' ? attrs.textAlign : null
}

function wholeNumber(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max ? value : null
}

function shortText(value, limit) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : ''
}

function cleanInline(nodes) {
  const result = []
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (node?.type === 'text' && typeof node.text === 'string' && node.text.length > 0) {
      const marks = cleanMarks(node.marks)
      result.push(marks ? { type: 'text', text: node.text, marks } : { type: 'text', text: node.text })
    } else if (node?.type === 'hardBreak') {
      result.push({ type: 'hardBreak' })
    }
  }
  return result
}

/** A picture is kept only when it points at a file uploaded to this site. */
function cleanImage(attrs) {
  if (typeof attrs?.src !== 'string' || !IMAGE_SRC.test(attrs.src)) return null

  const alt = shortText(attrs.alt, IMAGE_LIMITS.alt)
  const caption = shortText(attrs.caption, IMAGE_LIMITS.caption)
  const width = wholeNumber(attrs.width, IMAGE_WIDTH.min, IMAGE_WIDTH.max) ?? IMAGE_WIDTH.default
  const align = IMAGE_ALIGNMENTS.includes(attrs.align) ? attrs.align : 'center'
  const naturalWidth = wholeNumber(attrs.naturalWidth, 1, IMAGE_LIMITS.dimension)
  const naturalHeight = wholeNumber(attrs.naturalHeight, 1, IMAGE_LIMITS.dimension)

  return {
    type: 'image',
    attrs: {
      src: attrs.src,
      ...(alt ? { alt } : {}),
      ...(caption ? { caption } : {}),
      ...(width !== IMAGE_WIDTH.default ? { width } : {}),
      ...(align !== 'center' ? { align } : {}),
      // Text can only flow around a picture that sits to one side.
      ...(attrs.wrap === true && align !== 'center' ? { wrap: true } : {}),
      ...(IMAGE_FRAMES.includes(attrs.frame) && attrs.frame !== 'none' ? { frame: attrs.frame } : {}),
      ...(isSafeHref(attrs.href) ? { href: attrs.href.trim() } : {}),
      ...(naturalWidth && naturalHeight ? { naturalWidth, naturalHeight } : {}),
    },
  }
}

function cleanCell(cell, depth) {
  const colspan = wholeNumber(cell.attrs?.colspan, 1, TABLE_LIMITS.columns) ?? 1
  const rowspan = wholeNumber(cell.attrs?.rowspan, 1, TABLE_LIMITS.rows) ?? 1
  const widths = cell.attrs?.colwidth
  const colwidth = Array.isArray(widths) && widths.length === colspan
    && widths.every((width) => wholeNumber(width, TABLE_LIMITS.minColumnWidth, TABLE_LIMITS.maxColumnWidth) !== null)
    ? widths
    : null
  const background = Object.hasOwn(CELL_BACKGROUNDS, cell.attrs?.background ?? '') ? cell.attrs.background : null
  const verticalAlign = CELL_VERTICAL_ALIGNMENTS.includes(cell.attrs?.verticalAlign) ? cell.attrs.verticalAlign : 'top'
  const attrs = {
    ...(colspan > 1 ? { colspan } : {}),
    ...(rowspan > 1 ? { rowspan } : {}),
    ...(colwidth ? { colwidth } : {}),
    ...(background ? { background } : {}),
    ...(verticalAlign !== 'top' ? { verticalAlign } : {}),
  }
  const content = cleanBlocks(cell.content, depth + 1, true).filter((child) => child.type !== 'listItem')

  return {
    type: cell.type,
    ...(Object.keys(attrs).length ? { attrs } : {}),
    content: content.length ? content : [{ type: 'paragraph' }],
  }
}

function cleanTable(node, depth) {
  const rows = []
  for (const row of Array.isArray(node.content) ? node.content : []) {
    if (row?.type !== 'tableRow' || rows.length >= TABLE_LIMITS.rows) continue
    const cells = (Array.isArray(row.content) ? row.content : [])
      .filter((cell) => cell?.type === 'tableCell' || cell?.type === 'tableHeader')
      .slice(0, TABLE_LIMITS.columns)
      .map((cell) => cleanCell(cell, depth + 1))
    if (cells.length) rows.push({ type: 'tableRow', content: cells })
  }
  if (!rows.length) return null

  const borders = TABLE_BORDERS.includes(node.attrs?.borders) ? node.attrs.borders : 'all'
  const width = TABLE_WIDTHS.includes(node.attrs?.width) ? node.attrs.width : 'full'
  const align = TABLE_ALIGNMENTS.includes(node.attrs?.align) ? node.attrs.align : 'left'
  const attrs = {
    ...(borders !== 'all' ? { borders } : {}),
    ...(node.attrs?.banded === true ? { banded: true } : {}),
    ...(width !== 'full' ? { width } : {}),
    ...(align !== 'left' ? { align } : {}),
  }
  return { type: 'table', ...(Object.keys(attrs).length ? { attrs } : {}), content: rows }
}

function cleanBlocks(nodes, depth, inTable = false) {
  if (depth > MAX_DEPTH) return []
  const result = []

  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || !BLOCK_TYPES.has(node.type)) continue

    switch (node.type) {
      case 'paragraph': {
        const textAlign = alignment(node.attrs)
        const content = cleanInline(node.content)
        result.push({
          type: 'paragraph',
          ...(textAlign ? { attrs: { textAlign } } : {}),
          ...(content.length ? { content } : {}),
        })
        break
      }
      case 'heading': {
        const level = HEADING_LEVELS.has(node.attrs?.level) ? node.attrs.level : 2
        const textAlign = alignment(node.attrs)
        const content = cleanInline(node.content)
        if (content.length) result.push({ type: 'heading', attrs: { level, ...(textAlign ? { textAlign } : {}) }, content })
        break
      }
      case 'bulletList':
      case 'orderedList': {
        const items = cleanBlocks(node.content, depth + 1, inTable).filter((child) => child.type === 'listItem')
        if (!items.length) break
        const start = Number(node.attrs?.start)
        result.push({
          type: node.type,
          ...(node.type === 'orderedList' && Number.isInteger(start) && start > 1 && start < 10000 ? { attrs: { start } } : {}),
          content: items,
        })
        break
      }
      case 'listItem': {
        const content = cleanBlocks(node.content, depth + 1, inTable).filter((child) => child.type !== 'listItem')
        result.push({ type: 'listItem', content: content.length ? content : [{ type: 'paragraph' }] })
        break
      }
      case 'blockquote': {
        const content = cleanBlocks(node.content, depth + 1, inTable).filter((child) => child.type !== 'listItem')
        if (content.length) result.push({ type: 'blockquote', content })
        break
      }
      case 'image': {
        const image = cleanImage(node.attrs)
        if (image) result.push(image)
        break
      }
      case 'table': {
        // Tables do not nest: one inside a cell is dropped.
        const table = inTable ? null : cleanTable(node, depth)
        if (table) result.push(table)
        break
      }
      default:
        result.push({ type: 'horizontalRule' })
    }
  }

  return result
}

/**
 * Rebuilds an editor document from the allow-list.
 *
 * @param {unknown} doc The submitted document.
 * @returns {{type: 'doc', content: object[]}} The sanitized document.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function sanitizeDocument(doc) {
  const content = doc && typeof doc === 'object' && doc.type === 'doc' ? cleanBlocks(doc.content, 0) : []
  return { type: 'doc', content }
}

/**
 * Lists the ids of the uploaded pictures a document uses, without repeats.
 *
 * @param {{content?: object[]}} doc The sanitized document.
 * @returns {string[]} Picture ids in reading order.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function collectImageIds(doc) {
  const ids = new Set()
  const visit = (node) => {
    if (node?.type === 'image') {
      const id = imageIdFromSrc(node.attrs?.src)
      if (id) ids.add(id)
    }
    for (const child of node?.content ?? []) visit(child)
  }
  visit(doc)
  return [...ids]
}

function collectText(node, blocks, current, topLevel) {
  if (node.type === 'text') {
    current.push(node.text)
    return
  }
  if (node.type === 'hardBreak') {
    current.push(' ')
    return
  }

  const isTextBlock = node.type === 'paragraph' || node.type === 'heading'
  const target = isTextBlock ? [] : current
  for (const child of node.content ?? []) collectText(child, blocks, target, false)
  if (isTextBlock) blocks.push({ type: node.type, topLevel, text: target.join('').replace(/\s+/g, ' ').trim() })
}

/**
 * Lists a document's text blocks in reading order. Paragraphs directly in the
 * document (not inside lists, quotes, or tables) are flagged topLevel.
 *
 * @param {{content?: object[]}} doc The document.
 * @returns {{type: 'paragraph'|'heading', topLevel: boolean, text: string}[]} Text blocks.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function textBlocks(doc) {
  const blocks = []
  for (const node of doc?.content ?? []) collectText(node, blocks, [], true)
  return blocks.filter((block) => block.text)
}

/**
 * Flattens a document to plain text for reading time and summaries.
 *
 * @param {{content?: object[]}} doc The document.
 * @returns {string} Plain text.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function documentToPlainText(doc) {
  return textBlocks(doc).map((block) => block.text).join(' ')
}

/**
 * Converts legacy plain-text bodies (posts saved before the rich editor) into
 * a document of paragraphs so they still render and can be edited.
 *
 * @param {string} text The legacy body.
 * @returns {{type: 'doc', content: object[]}} The document.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function textToDocument(text) {
  const paragraphs = String(text ?? '').replace(/\r\n?/g, '\n').split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean)
  return { type: 'doc', content: paragraphs.map((paragraph) => ({ type: 'paragraph', content: [{ type: 'text', text: paragraph }] })) }
}

/**
 * Reads a stored post body into a sanitized document.
 *
 * @param {string} body The stored body column.
 * @returns {{type: 'doc', content: object[]}} The document.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function parseStoredBody(body) {
  try {
    const parsed = JSON.parse(body)
    if (parsed?.type === 'doc') return sanitizeDocument(parsed)
  } catch {
    // Not JSON: a legacy plain-text body.
  }
  return textToDocument(body)
}
