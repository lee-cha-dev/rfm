/**
 * Finds the post details written at the top of a document — the block that
 * "Download as Word" puts there (Title, Author, Status, Web address,
 * Categories, dates, Card summary, then a divider), a "title: / excerpt: /
 * categories:" front-matter block between "---" lines, or the same lines typed
 * by hand — and separates them from the body.
 *
 * Works on the editor's document JSON, so pasted content and uploaded files
 * share one set of rules.
 */

import { slugify } from '../../shared/slug.js'

const LABELS = Object.freeze({
  title: 'title',
  'post title': 'title',
  author: 'author',
  'author name': 'author',
  by: 'author',
  byline: 'author',
  'written by': 'author',
  status: 'status',
  'web address': 'webAddress',
  url: 'webAddress',
  address: 'webAddress',
  link: 'webAddress',
  slug: 'webAddress',
  categories: 'categories',
  category: 'categories',
  tags: 'categories',
  tag: 'categories',
  'card summary': 'excerpt',
  summary: 'excerpt',
  excerpt: 'excerpt',
  description: 'excerpt',
  'first published': 'publishedAt',
  published: 'publishedAt',
  date: 'publishedAt',
  'last updated': 'updatedAt',
  updated: 'updatedAt',
  exported: 'exported',
})

const LINE = /^\s*([A-Za-z][A-Za-z ]{0,24}?)\s*:\s*(.*)$/
const FENCE = /^\s*(-{3,}|_{3,}|\*{3,})\s*$/
const MAX_HEADER_LINES = 20

/**
 * Reads the plain text of a block, keeping line breaks.
 *
 * @param {object} node A document node.
 * @returns {string} The text.
 */
export function nodeText(node) {
  if (!node) return ''
  if (node.type === 'text') return node.text ?? ''
  if (node.type === 'hardBreak') return '\n'
  return (node.content ?? []).map(nodeText).join('')
}

function isEmpty(node) {
  return node?.type === 'paragraph' && nodeText(node).trim() === ''
}

function isDivider(node) {
  return node?.type === 'horizontalRule' || (node?.type === 'paragraph' && FENCE.test(nodeText(node)))
}

/**
 * Removes one pair of quotes wrapped around a value ("…", '…', “…”).
 *
 * @param {string} value The raw value.
 * @returns {string} The value without wrapping quotes.
 */
export function unquote(value) {
  const text = String(value ?? '').trim()
  const match = /^(["'“‘])([\s\S]*)(["'”’])$/.exec(text)
  if (match && text.length >= 2 && ('"\''.includes(match[1]) ? match[1] === match[3] : true)) return match[2].trim()
  return text
}

/**
 * Splits one block into "Label: value" pairs, or returns null when any line is
 * not one. A Word paragraph may hold several lines separated by line breaks.
 */
function headerLines(node, lenient = false) {
  if (node?.type !== 'paragraph') return null
  const lines = nodeText(node).split('\n').map((line) => line.trim()).filter(Boolean)
  if (lines.length === 0) return null
  const pairs = []
  for (const line of lines) {
    const match = LINE.exec(line)
    if (!match) return null
    const field = LABELS[match[1].trim().toLowerCase().replace(/\s+/g, ' ')]
    if (field) pairs.push([field, match[2].trim()])
    else if (!lenient) return null
  }
  return pairs
}

function assign(metadata, pairs) {
  for (const [field, raw] of pairs) {
    const value = unquote(raw)
    if (!value || value === '—' || value === '-') continue
    if (field === 'categories') {
      metadata.categories = value.replace(/^\[|\]$/g, '').split(/\s*[,;]\s*/).map(unquote).filter(Boolean)
    } else {
      metadata[field] = value
    }
  }
}

/**
 * Collects header lines starting at an index.
 *
 * @returns {{end: number, pairs: [string, string][]}} Where the header ends and what it held.
 */
function collectHeader(blocks, start, lenient = false) {
  const pairs = []
  let index = start
  while (index < blocks.length && index - start < MAX_HEADER_LINES) {
    const lines = headerLines(blocks[index], lenient)
    if (!lines) break
    pairs.push(...lines)
    index += 1
  }
  return { end: index, pairs }
}

function skipEmpty(blocks, index) {
  let next = index
  while (next < blocks.length && isEmpty(blocks[next])) next += 1
  return next
}

/**
 * Separates the post details at the top of a document from its body.
 *
 * A header is recognized when it is (a) front matter between two "---"
 * lines, (b) two or more known "Label: value" lines, or (c) one known line
 * directly under a title. A title is the Title-styled paragraph of a Word file,
 * or a heading or short line directly above the header lines.
 *
 * @param {object[]} blocks The document's top-level blocks.
 * @returns {{found: boolean, metadata: {title?: string, author?: string, status?: string, webAddress?: string, categories?: string[], excerpt?: string, publishedAt?: string, updatedAt?: string}, blocks: object[]}} The details and the remaining body.
 * @author Lee Charles
 * @since 20261204
 * @company Lazy Software
 */
export function extractPostMetadata(blocks) {
  const source = Array.isArray(blocks) ? blocks : []
  const metadata = {}
  let index = skipEmpty(source, 0)

  // A Word "Title"-styled paragraph is always the title.
  let titleNode = null
  if (source[index]?.wordTitle) {
    titleNode = source[index]
    index = skipEmpty(source, index + 1)
  }

  // Front matter: --- / key: value lines / ---
  if (isDivider(source[index])) {
    const { end, pairs } = collectHeader(source, index + 1, true)
    if (pairs.length > 0 && isDivider(source[end])) {
      assign(metadata, pairs)
      if (titleNode && !metadata.title) metadata.title = nodeText(titleNode).replace(/\s+/g, ' ').trim()
      return finish(source, end + 1, metadata)
    }
  }

  // Detail lines, optionally under a heading or short first line used as the title.
  let { end, pairs } = collectHeader(source, index)
  if (!titleNode && pairs.length === 0) {
    const candidate = source[index]
    const text = nodeText(candidate).replace(/\s+/g, ' ').trim()
    if ((candidate?.type === 'heading' || candidate?.type === 'paragraph') && text && text.length <= 200) {
      const after = collectHeader(source, skipEmpty(source, index + 1))
      if (after.pairs.length >= (candidate.type === 'heading' ? 1 : 2)) {
        titleNode = candidate
        ;({ end, pairs } = after)
      }
    }
  }

  const enough = pairs.length >= 2 || (pairs.length === 1 && titleNode)
  if (!enough) {
    if (!titleNode) return { found: false, metadata: {}, blocks: source }
    metadata.title = nodeText(titleNode).replace(/\s+/g, ' ').trim()
    return finish(source, index, metadata)
  }

  assign(metadata, pairs)
  if (titleNode) {
    // An explicit "Title:" line wins over the styled title only when they differ in emptiness.
    const styled = unquote(nodeText(titleNode).replace(/\s+/g, ' '))
    if (styled) metadata.title = metadata.title || styled
  }

  let next = skipEmpty(source, end)
  if (isDivider(source[next])) next += 1
  return finish(source, next, metadata)
}

function finish(source, start, metadata) {
  if (metadata.title) metadata.title = unquote(metadata.title)
  const rest = source.slice(skipEmpty(source, start)).map(stripTitleFlag)
  return { found: Object.keys(metadata).length > 0, metadata, blocks: rest }
}

function stripTitleFlag(node) {
  if (!node?.wordTitle) return node
  const { wordTitle: _ignored, ...rest } = node
  return rest
}

/**
 * Removes import-only flags from a document's blocks.
 *
 * @param {object[]} blocks The blocks.
 * @returns {object[]} Clean blocks.
 * @author Lee Charles
 * @since 20261204
 * @company Lazy Software
 */
export function cleanBlocks(blocks) {
  return (blocks ?? []).map(stripTitleFlag)
}

/**
 * Matches category names (or slugs) from a document to the blog's categories.
 * When no names are given, the category in a "Web address" path is used.
 *
 * @param {{categories?: string[], webAddress?: string}} metadata The extracted details.
 * @param {readonly {id: number, name: string, slug: string}[]} tags The available categories.
 * @returns {{tagIds: number[], matched: string[], unknown: string[]}} The matching ids, their names, and names with no match.
 * @author Lee Charles
 * @since 20261204
 * @company Lazy Software
 */
export function matchCategories(metadata, tags) {
  let names = metadata?.categories ?? []
  if (names.length === 0 && metadata?.webAddress) {
    const path = /\/blog\/([^/?#]+)\/[^/?#]+/.exec(metadata.webAddress)
    if (path) names = [path[1]]
  }

  const tagIds = []
  const matched = []
  const unknown = []
  for (const name of names) {
    const key = slugify(name)
    const tag = tags.find((candidate) => candidate.slug === key || slugify(candidate.name) === key
      || candidate.name.toLowerCase() === name.toLowerCase())
    if (!tag) unknown.push(name)
    else if (!tagIds.includes(tag.id)) {
      tagIds.push(tag.id)
      matched.push(tag.name)
    }
  }
  return { tagIds: tagIds.sort((a, b) => a - b), matched, unknown }
}
