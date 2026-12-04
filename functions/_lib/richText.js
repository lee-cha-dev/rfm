/**
 * Server-side rules for blog post documents. The admin editor (TipTap)
 * produces a JSON document tree; before it is stored, this module rebuilds
 * the tree from an allow-list of node types, marks, and attributes, dropping
 * anything else (scripts, styles, images, unknown nodes, unsafe links). Public
 * pages render the stored tree through React, never as HTML.
 */

const BLOCK_TYPES = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'horizontalRule'])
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

function cleanBlocks(nodes, depth) {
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
        const items = cleanBlocks(node.content, depth + 1).filter((child) => child.type === 'listItem')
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
        const content = cleanBlocks(node.content, depth + 1).filter((child) => child.type !== 'listItem')
        result.push({ type: 'listItem', content: content.length ? content : [{ type: 'paragraph' }] })
        break
      }
      case 'blockquote': {
        const content = cleanBlocks(node.content, depth + 1).filter((child) => child.type !== 'listItem')
        if (content.length) result.push({ type: 'blockquote', content })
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
 * document (not inside lists or quotes) are flagged topLevel.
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
