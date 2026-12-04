/**
 * Cleans HTML pasted from Microsoft Word (desktop) before the editor reads it.
 *
 * Word puts bulleted and numbered lists on the clipboard as ordinary
 * paragraphs styled `mso-list:l0 level1 lfo1`, with the bullet or number as
 * literal text inside a `mso-list:Ignore` span. This module rebuilds those as
 * real nested <ul>/<ol> lists, maps Word's Title/Subtitle and heading levels
 * onto the blog's heading levels, keeps paragraph alignment, and removes
 * Office-only markup. Bold, italic, underline, strikethrough, and links are
 * then picked up by the editor's own HTML rules, which drop everything else.
 * HTML from other sources (Google Docs, web pages, Word online) passes through.
 */

const WORD_MARKERS = /urn:schemas-microsoft-com|mso-|class="?Mso/i
const ORDERED_MARKER = /^[([]?([0-9]{1,3}|[a-z]|[ivxlcdm]{1,6})[.)\]]/i

function styleOf(element) {
  return element.getAttribute('style') ?? ''
}

function isListParagraph(element) {
  return element?.tagName === 'P' && /mso-list:\s*l\d+/i.test(styleOf(element))
}

function listId(element) {
  return /mso-list:\s*(l\d+)/i.exec(styleOf(element))?.[1]
}

function listLevel(element) {
  return Number(/level(\d+)/i.exec(styleOf(element))?.[1] ?? 1)
}

function renameElement(element, tagName) {
  const replacement = element.ownerDocument.createElement(tagName)
  for (const attribute of [...element.attributes]) replacement.setAttribute(attribute.name, attribute.value)
  replacement.append(...element.childNodes)
  element.replaceWith(replacement)
  return replacement
}

function takeMarker(paragraph) {
  const ignored = [...paragraph.querySelectorAll('span')].filter((span) => /mso-list:\s*ignore/i.test(styleOf(span)))
  const marker = ignored.map((span) => span.textContent).join('').replace(/\u00a0/g, ' ').trim()
  ignored.forEach((span) => span.remove())
  return marker
}

function buildLists(document) {
  const paragraphs = [...document.body.querySelectorAll('p')].filter(isListParagraph)
  const handled = new Set()

  for (const first of paragraphs) {
    if (handled.has(first)) continue

    // Collect the run of adjacent paragraphs that belong to the same Word list.
    const run = []
    for (let node = first; isListParagraph(node) && listId(node) === listId(first); node = node.nextElementSibling) run.push(node)

    const anchor = document.createElement('div')
    first.before(anchor)
    const stack = []

    for (const paragraph of run) {
      handled.add(paragraph)
      const level = listLevel(paragraph)
      const ordered = ORDERED_MARKER.test(takeMarker(paragraph))

      while (stack.length && stack[stack.length - 1].level > level) stack.pop()
      // Same level but bullets switched to numbers (or back): start a sibling list.
      if (stack.length && stack[stack.length - 1].level === level && stack[stack.length - 1].ordered !== ordered) stack.pop()
      let top = stack[stack.length - 1]

      if (!top || top.level < level) {
        const list = document.createElement(ordered ? 'ol' : 'ul')
        const parentItem = top?.list.lastElementChild
        if (parentItem) parentItem.append(list)
        else anchor.append(list)
        top = { level, ordered, list }
        stack.push(top)
      }

      const item = document.createElement('li')
      const body = document.createElement('p')
      body.append(...paragraph.childNodes)
      item.append(body)
      top.list.append(item)
      paragraph.remove()
    }

    anchor.replaceWith(...anchor.childNodes)
  }
}

function normalizeBlocks(document) {
  for (const element of [...document.body.querySelectorAll('[align]')]) {
    const align = element.getAttribute('align').toLowerCase()
    if (['left', 'center', 'right', 'justify'].includes(align)) {
      element.setAttribute('style', `${styleOf(element)};text-align:${align}`)
    }
  }

  for (const heading of [...document.body.querySelectorAll('h1')]) renameElement(heading, 'h2')
  for (const heading of [...document.body.querySelectorAll('h5, h6')]) renameElement(heading, 'h4')
  for (const title of [...document.body.querySelectorAll('p.MsoTitle')]) renameElement(title, 'h2')
  for (const subtitle of [...document.body.querySelectorAll('p.MsoSubtitle')]) renameElement(subtitle, 'h3')
}

function removeOfficeMarkup(document) {
  document.querySelectorAll('style, meta, link, title, script, xml').forEach((node) => node.remove())
  for (const element of [...document.body.getElementsByTagName('*')]) {
    if (element.tagName.includes(':')) element.replaceWith(...element.childNodes)
  }

  const walker = document.createTreeWalker(document.body, 128 /* NodeFilter.SHOW_COMMENT */)
  const comments = []
  while (walker.nextNode()) comments.push(walker.currentNode)
  comments.forEach((comment) => comment.remove())
}

/**
 * Converts Word clipboard HTML into clean, structured HTML for the editor.
 *
 * @param {string} html The pasted HTML.
 * @returns {string} The cleaned HTML, or the input when it is not from Word.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function cleanPastedHtml(html) {
  if (typeof html !== 'string' || !WORD_MARKERS.test(html)) return html

  const document = new DOMParser().parseFromString(html, 'text/html')
  removeOfficeMarkup(document)
  buildLists(document)
  normalizeBlocks(document)
  return document.body.innerHTML
}
