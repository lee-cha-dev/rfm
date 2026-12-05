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
 *
 * Tables keep their rows, cells, and merged cells. Each cell's shading,
 * vertical alignment, and width are copied into `data-background` (one of the
 * blog's shading names), `data-vertical-align`, and `data-colwidth` (pixels,
 * one number per column the cell covers) for the editor to read. Rows inside
 * <thead> become header cells, and a table inside a table cell is replaced by
 * its contents, because the editor has no tables inside tables.
 *
 * Pictures: Word's HTML only points at temporary files on the author's
 * computer (`file:///…`), which a browser may not read. The picture data
 * itself is on the clipboard in Word's RTF format; `extractRtfImages` pulls it
 * out, and `cleanPastedHtml` puts each one into the matching <img>. Pictures
 * that cannot be matched are removed instead of being left broken.
 *
 * HTML from other sources (Google Docs, web pages, Word online) passes through.
 */

import { TABLE_LIMITS, nearestCellBackground } from '../../shared/richTextSchema.js'

const WORD_MARKERS = /urn:schemas-microsoft-com|mso-|class="?Mso/i
const ORDERED_MARKER = /^[([]?([0-9]{1,3}|[a-z]|[ivxlcdm]{1,6})[.)\]]/i

// The sixteen basic color names, which Word sometimes writes in place of a hex value.
const NAMED_COLORS = Object.freeze({
  white: 'ffffff', silver: 'c0c0c0', gray: '808080', grey: '808080', black: '000000',
  red: 'ff0000', maroon: '800000', yellow: 'ffff00', olive: '808000',
  lime: '00ff00', green: '008000', aqua: '00ffff', teal: '008080',
  blue: '0000ff', navy: '000080', fuchsia: 'ff00ff', purple: '800080',
})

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

// ---------------------------------------------------------------------------
// Tables

/** Reads an element's inline style into a map of property name to value. */
function styleMap(element) {
  const map = new Map()
  for (const declaration of styleOf(element).split(';')) {
    const colon = declaration.indexOf(':')
    if (colon > 0) map.set(declaration.slice(0, colon).trim().toLowerCase(), declaration.slice(colon + 1).trim())
  }
  return map
}

/** Turns a CSS color (hex, rgb(), or a basic name) into six hex digits, or null. */
function colorToHex(value) {
  const text = String(value ?? '').trim().toLowerCase()
  if (/^#?([0-9a-f]{3}|[0-9a-f]{6})$/.test(text)) return text
  if (NAMED_COLORS[text]) return NAMED_COLORS[text]
  const rgb = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/.exec(text)
  if (!rgb) return null
  return rgb.slice(1).map((channel) => Math.min(255, Number(channel)).toString(16).padStart(2, '0')).join('')
}

function cellBackground(cell, style) {
  const candidates = [style.get('background-color'), ...(style.get('background') ?? '').split(/\s+/), cell.getAttribute('bgcolor')]
  for (const candidate of candidates) {
    const hex = colorToHex(candidate)
    if (hex) return nearestCellBackground(hex)
  }
  return null
}

/** A cell's width in pixels, from a px or pt style or a plain-number width attribute; percentages are ignored. */
function cellPixels(cell, style) {
  const styled = /^([\d.]+)\s*(px|pt)$/i.exec(style.get('width') ?? '')
  if (styled) return Number(styled[1]) * (styled[2].toLowerCase() === 'pt' ? 96 / 72 : 1)
  const attribute = /^\s*([\d.]+)\s*(px)?\s*$/i.exec(cell.getAttribute('width') ?? '')
  return attribute ? Number(attribute[1]) : null
}

function cleanTables(document) {
  // The editor has no tables inside tables: a nested table gives way to what its cells hold.
  for (const nested of [...document.body.querySelectorAll('td table, th table')].reverse()) {
    const contents = document.createDocumentFragment()
    for (const cell of nested.querySelectorAll('td, th')) contents.append(...cell.childNodes)
    nested.replaceWith(contents)
  }

  for (const cell of [...document.body.querySelectorAll('thead > tr > td')]) renameElement(cell, 'th')

  for (const cell of [...document.body.querySelectorAll('td, th')]) {
    const style = styleMap(cell)

    const background = cellBackground(cell, style)
    if (background) cell.setAttribute('data-background', background)

    const vertical = (style.get('vertical-align') ?? cell.getAttribute('valign') ?? '').toLowerCase()
    const verticalAlign = { top: 'top', middle: 'middle', center: 'middle', bottom: 'bottom' }[vertical]
    if (verticalAlign) cell.setAttribute('data-vertical-align', verticalAlign)

    const pixels = cellPixels(cell, style)
    if (pixels > 0) {
      const columns = Math.max(1, parseInt(cell.getAttribute('colspan') ?? '1', 10) || 1)
      const each = Math.min(TABLE_LIMITS.maxColumnWidth, Math.max(TABLE_LIMITS.minColumnWidth, Math.round(pixels / columns)))
      cell.setAttribute('data-colwidth', new Array(columns).fill(each).join(','))
    }
  }
}

// ---------------------------------------------------------------------------
// Pictures

/**
 * Gives each picture Word left as a `file:` address its data from the
 * clipboard's RTF, in document order. When the two lists do not line up
 * one-to-one there is no telling which data belongs to which picture, so the
 * unreadable pictures are removed. Pictures already carrying their data
 * (`data:`) or a web address are left as they are.
 */
function fixImages(document, rtfImages) {
  const images = [...document.body.querySelectorAll('img')]
  const unreadable = images.filter((image) => !/^\s*(data:|https?:)/i.test(image.getAttribute('src') ?? ''))
  const matched = Array.isArray(rtfImages) && rtfImages.length === unreadable.length

  unreadable.forEach((image, index) => {
    const dataUrl = matched ? rtfImages[index]?.dataUrl : null
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) image.setAttribute('src', dataUrl)
    else image.remove()
  })

  // Word's sizes are for the printed page; the editor sizes pictures itself. Only the address and alt text stay.
  for (const image of images) {
    for (const attribute of [...image.attributes]) {
      if (attribute.name !== 'src' && attribute.name !== 'alt') image.removeAttribute(attribute.name)
    }
  }
}

const BACKSLASH = 92
const OPEN_BRACE = 123
const CLOSE_BRACE = 125

// Groups that hold a second, lower-quality copy of a picture (for old programs), or bullet pictures.
const RTF_SKIPPED_GROUPS = new Set(['nonshppict', 'shprslt', 'listpicture'])
const RTF_PICTURE_TYPES = Object.freeze({ pngblip: 'image/png', jpegblip: 'image/jpeg' })

function isLetter(code) {
  return (code >= 97 && code <= 122) || (code >= 65 && code <= 90)
}

/**
 * Reads the RTF control at a backslash: a word such as `\pict` or `\bin1024`
 * (with its number), or a one-character symbol such as `\{` or `\'e9`.
 */
function readControl(rtf, start) {
  let index = start + 1
  if (!isLetter(rtf.charCodeAt(index))) {
    // \'hh is a character given as two hex digits; any other symbol is one character.
    return { word: '', value: 0, end: Math.min(rtf.length, index + (rtf[index] === "'" ? 3 : 1)) }
  }
  while (isLetter(rtf.charCodeAt(index))) index += 1
  const word = rtf.slice(start + 1, index)

  const numberStart = index
  if (rtf[index] === '-') index += 1
  while (rtf.charCodeAt(index) >= 48 && rtf.charCodeAt(index) <= 57) index += 1
  const digits = rtf.slice(numberStart, index)
  const value = digits && digits !== '-' ? Number(digits) : 0
  if (digits === '-') index = numberStart
  if (rtf[index] === ' ') index += 1
  return { word, value, end: index }
}

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length >> 1)
  const nibble = (code) => (code <= 57 ? code - 48 : (code | 32) - 87)
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = (nibble(hex.charCodeAt(index * 2)) << 4) | nibble(hex.charCodeAt(index * 2 + 1))
  }
  return bytes
}

function toBase64(bytes) {
  // In pieces, so a large picture does not overflow the argument limit; each piece is a multiple of 3 bytes.
  const pieces = []
  for (let index = 0; index < bytes.length; index += 32766) {
    pieces.push(btoa(String.fromCharCode.apply(null, bytes.subarray(index, index + 32766))))
  }
  return pieces.join('')
}

/**
 * Reads one `{\pict …}` group, starting just after `\pict`, up to its closing
 * brace. The picture's bytes are the hex digits written directly in the group;
 * anything in a nested group (picture properties, ids) is not picture data.
 */
function readRtfPicture(rtf, start) {
  let index = start
  let depth = 0
  let type = null
  let raw = false
  const pieces = []

  while (index < rtf.length) {
    const code = rtf.charCodeAt(index)
    if (code === OPEN_BRACE) {
      depth += 1
      index += 1
    } else if (code === CLOSE_BRACE) {
      if (depth === 0) break
      depth -= 1
      index += 1
    } else if (code === BACKSLASH) {
      const control = readControl(rtf, index)
      index = control.end
      if (control.word === 'bin') {
        // Raw bytes instead of hex: they do not survive the clipboard as text, so the picture is unusable.
        index = Math.min(rtf.length, index + Math.max(0, control.value))
        if (depth === 0) raw = true
      } else if (depth === 0 && RTF_PICTURE_TYPES[control.word]) {
        type = RTF_PICTURE_TYPES[control.word]
      }
    } else if (depth === 0 && type) {
      const from = index
      while (index < rtf.length) {
        const next = rtf.charCodeAt(index)
        if (next === BACKSLASH || next === OPEN_BRACE || next === CLOSE_BRACE) break
        index += 1
      }
      pieces.push(rtf.slice(from, index))
    } else {
      index += 1
    }
  }

  let image = null
  if (type && !raw) {
    const hex = pieces.join('').replace(/[^0-9a-fA-F]/g, '')
    const bytes = hex.length >= 8 && hex.length % 2 === 0 ? hexToBytes(hex) : null
    // The data must really be what the group says it is.
    const genuine = bytes && (type === 'image/png'
      ? bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
      : bytes[0] === 0xff && bytes[1] === 0xd8)
    if (genuine) image = { type, dataUrl: `data:${type};base64,${toBase64(bytes)}` }
  }
  return { image, end: index }
}

/**
 * Finds the pictures in RTF copied from Word (the clipboard's `text/rtf`),
 * in document order, as data addresses an <img> can show.
 *
 * Word writes each picture twice: the real one, and a copy for old programs
 * inside `\nonshppict` (or `\shprslt` for floating pictures). The copies and
 * bullet pictures are ignored. A picture that is neither PNG nor JPEG (EMF,
 * WMF…) keeps its place in the list as null, so that the list still lines up
 * with the pictures in the HTML.
 *
 * @param {string} rtf The RTF text.
 * @returns {({type: 'image/png'|'image/jpeg', dataUrl: string}|null)[]} One entry per picture.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function extractRtfImages(rtf) {
  if (typeof rtf !== 'string' || !rtf.includes('\\pict')) return []

  const images = []
  const skipped = [] // one entry per open group: whether pictures inside it are ignored
  let index = 0

  // One pass over the text, tracking braces, so even very large clipboard contents are read in linear time.
  while (index < rtf.length) {
    const code = rtf.charCodeAt(index)
    if (code === OPEN_BRACE) {
      skipped.push(skipped[skipped.length - 1] ?? false)
      index += 1
    } else if (code === CLOSE_BRACE) {
      skipped.pop()
      index += 1
    } else if (code === BACKSLASH) {
      const control = readControl(rtf, index)
      index = control.end
      if (control.word === 'bin') {
        index = Math.min(rtf.length, index + Math.max(0, control.value))
      } else if (RTF_SKIPPED_GROUPS.has(control.word)) {
        if (skipped.length) skipped[skipped.length - 1] = true
      } else if (control.word === 'pict' && !skipped[skipped.length - 1]) {
        const picture = readRtfPicture(rtf, index)
        images.push(picture.image)
        index = picture.end
      }
    } else {
      index += 1
    }
  }
  return images
}

/**
 * Converts Word clipboard HTML into clean, structured HTML for the editor.
 *
 * @param {string} html The pasted HTML.
 * @param {{rtfImages?: ({type: string, dataUrl: string}|null)[]}} [options] The clipboard's pictures, from
 *   `extractRtfImages`. They are used only when there is exactly one for each picture in the HTML that has no
 *   readable address; otherwise (and when this is left out) those pictures are removed.
 * @returns {string} The cleaned HTML, or the input when it is not from Word.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function cleanPastedHtml(html, options = {}) {
  if (typeof html !== 'string' || !WORD_MARKERS.test(html)) return html

  const document = new DOMParser().parseFromString(html, 'text/html')
  removeOfficeMarkup(document)
  buildLists(document)
  normalizeBlocks(document)
  cleanTables(document)
  fixImages(document, options?.rtfImages)
  return document.body.innerHTML
}
