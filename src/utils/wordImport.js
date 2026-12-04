/**
 * Reads a Word file (or a Word web page, Markdown, or plain-text file) into the
 * editor's document JSON, then separates the post details written at the top
 * (see postMetadata.js) from the body.
 *
 * .docx / .docm / .dotx / .dotm are read straight from the file's XML:
 * Title, Subtitle, and Heading styles; bulleted and numbered lists with
 * nesting (from numbering.xml, including list styles); bold, italic,
 * underline, and strikethrough (direct, or from character styles such as
 * Strong and Emphasis); links (hyperlinks and HYPERLINK fields); quotes (Quote
 * styles or a left border); divider lines; alignment; tabs; and line breaks.
 * Tracked insertions are kept and deletions dropped. Tables become paragraphs.
 * Pictures, text boxes, comments, and footnotes are skipped and reported.
 *
 * .doc (Word 97–2003) is a binary format; its text and paragraphs are read,
 * but not its styles, so headings, lists, and bold come through as plain text.
 *
 * The unzip library loads only when a file is imported.
 */

import { cleanBlocks, extractPostMetadata, nodeText, unquote } from './postMetadata.js'
import { cleanPastedHtml } from './wordPaste.js'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const MAX_FILE_BYTES = 20 * 1024 * 1024

/** File types the importer accepts, for the file picker. */
export const IMPORT_ACCEPT = '.docx,.docm,.dotx,.dotm,.doc,.htm,.html,.md,.markdown,.txt'

/**
 * An import problem to show the author.
 */
export class ImportError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ImportError'
  }
}

function extensionOf(name) {
  return /\.([a-z0-9]+)$/i.exec(name ?? '')?.[1]?.toLowerCase() ?? ''
}

// ---------------------------------------------------------------------------
// Shared document helpers

function sameMarks(a = [], b = []) {
  return a.length === b.length && a.every((mark, index) => mark.type === b[index].type && mark.attrs?.href === b[index].attrs?.href)
}

function pushText(inline, text, marks) {
  if (!text) return
  const last = inline[inline.length - 1]
  if (last?.type === 'text' && sameMarks(last.marks, marks)) {
    last.text += text
    return
  }
  inline.push(marks.length ? { type: 'text', text, marks: marks.map((mark) => ({ ...mark })) } : { type: 'text', text })
}

function trimInline(inline) {
  const result = inline.filter((node) => node.type !== 'text' || node.text !== '')
  while (result[0]?.type === 'hardBreak') result.shift()
  while (result[result.length - 1]?.type === 'hardBreak') result.pop()
  if (result[0]?.type === 'text') result[0] = { ...result[0], text: result[0].text.replace(/^[ \u00a0]+/, '') }
  const lastIndex = result.length - 1
  if (result[lastIndex]?.type === 'text') result[lastIndex] = { ...result[lastIndex], text: result[lastIndex].text.replace(/[ \u00a0]+$/, '') }
  return result.filter((node) => node.type !== 'text' || node.text !== '')
}

/** Headings never start or end with tabs (Word uses them for numbering gaps). */
function headingInline(inline) {
  const result = inline.map((node) => ({ ...node }))
  if (result[0]?.type === 'text') result[0].text = result[0].text.replace(/^[\s\u00a0]+/, '')
  const last = result[result.length - 1]
  if (last?.type === 'text') last.text = last.text.replace(/[\s\u00a0]+$/, '')
  return result.filter((node) => node.type !== 'text' || node.text !== '')
}

function inlineHasText(inline) {
  return inline.some((node) => node.type === 'text' && node.text.trim() !== '')
}

/**
 * Turns a flat run of paragraphs, some marked as list items, into nested
 * bulleted and numbered lists.
 */
function buildLists(items) {
  const out = []
  const stack = []

  for (const item of items) {
    if (!item.list) {
      stack.length = 0
      out.push(item.node)
      continue
    }
    const { level, ordered } = item.list
    while (stack.length && stack[stack.length - 1].level > level) stack.pop()
    if (stack.length && stack[stack.length - 1].level === level && stack[stack.length - 1].ordered !== ordered) stack.pop()
    let top = stack[stack.length - 1]

    if (!top || top.level < level) {
      const list = { type: ordered ? 'orderedList' : 'bulletList', content: [] }
      const parentItem = top?.list.content[top.list.content.length - 1]
      if (parentItem) parentItem.content.push(list)
      else out.push(list)
      top = { level, ordered, list }
      stack.push(top)
    }
    top.list.content.push({ type: 'listItem', content: [item.node] })
  }
  return out
}

/** Groups consecutive quoted paragraphs into blockquotes, building lists inside each group. */
function assemble(items) {
  const out = []
  let index = 0
  while (index < items.length) {
    const quote = Boolean(items[index].quote)
    const group = []
    while (index < items.length && Boolean(items[index].quote) === quote && !items[index].standalone) group.push(items[index++])
    if (group.length === 0) {
      out.push(items[index++].node)
      continue
    }
    const blocks = buildLists(group)
    if (quote) out.push({ type: 'blockquote', content: blocks })
    else out.push(...blocks)
  }
  return out
}

// ---------------------------------------------------------------------------
// .docx

function children(element, localName) {
  const result = []
  for (const child of element?.childNodes ?? []) {
    if (child.nodeType === 1 && child.namespaceURI === W && (!localName || child.localName === localName)) result.push(child)
  }
  return result
}

function child(element, localName) {
  return children(element, localName)[0] ?? null
}

function attr(element, name) {
  return element?.getAttributeNS(W, name) ?? element?.getAttribute(`w:${name}`) ?? null
}

function isOn(element) {
  if (!element) return false
  const value = attr(element, 'val')
  return value === null || !['0', 'false', 'off', 'none'].includes(value.toLowerCase())
}

function parseXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new ImportError('This Word file is damaged and could not be read.')
  return doc
}

function readRunMarks(rPr) {
  if (!rPr) return {}
  const marks = {}
  const set = (name, value) => { if (value !== undefined) marks[name] = value }
  set('bold', child(rPr, 'b') ? isOn(child(rPr, 'b')) : undefined)
  set('italic', child(rPr, 'i') ? isOn(child(rPr, 'i')) : undefined)
  const underline = child(rPr, 'u')
  set('underline', underline ? isOn(underline) : undefined)
  const strike = child(rPr, 'strike') ?? child(rPr, 'dstrike')
  set('strike', strike ? isOn(strike) : undefined)
  set('hidden', child(rPr, 'vanish') ? isOn(child(rPr, 'vanish')) : undefined)
  return marks
}

function readStyles(xml) {
  const styles = new Map()
  if (!xml) return styles
  const doc = parseXml(xml)
  for (const style of doc.getElementsByTagNameNS(W, 'style')) {
    const id = attr(style, 'styleId')
    if (!id) continue
    const pPr = child(style, 'pPr')
    const numPr = child(pPr, 'numPr')
    styles.set(id, {
      id,
      type: attr(style, 'type'),
      name: (attr(child(style, 'name'), 'val') ?? id).toLowerCase(),
      basedOn: attr(child(style, 'basedOn'), 'val'),
      outline: child(pPr, 'outlineLvl') ? Number(attr(child(pPr, 'outlineLvl'), 'val')) : null,
      numId: numPr ? attr(child(numPr, 'numId'), 'val') : null,
      ilvl: numPr && child(numPr, 'ilvl') ? Number(attr(child(numPr, 'ilvl'), 'val')) : null,
      leftBorder: Boolean(child(child(pPr, 'pBdr'), 'left')),
      marks: readRunMarks(child(style, 'rPr')),
    })
  }
  return styles
}

function styleChain(styles, id) {
  const chain = []
  const seen = new Set()
  for (let current = styles.get(id); current && !seen.has(current.id); current = styles.get(current.basedOn)) {
    seen.add(current.id)
    chain.push(current)
  }
  return chain
}

function readNumbering(xml) {
  const formats = new Map()
  if (!xml) return () => null
  const doc = parseXml(xml)
  const abstracts = new Map()
  for (const abstract of doc.getElementsByTagNameNS(W, 'abstractNum')) {
    const levels = new Map()
    for (const lvl of children(abstract, 'lvl')) levels.set(Number(attr(lvl, 'ilvl')), attr(child(lvl, 'numFmt'), 'val') ?? 'bullet')
    abstracts.set(attr(abstract, 'abstractNumId'), levels)
  }
  for (const num of doc.getElementsByTagNameNS(W, 'num')) {
    const levels = new Map(abstracts.get(attr(child(num, 'abstractNumId'), 'val')) ?? [])
    for (const override of children(num, 'lvlOverride')) {
      const lvl = child(override, 'lvl')
      if (lvl && child(lvl, 'numFmt')) levels.set(Number(attr(override, 'ilvl')), attr(child(lvl, 'numFmt'), 'val'))
    }
    formats.set(attr(num, 'numId'), levels)
  }
  return (numId, level) => formats.get(numId)?.get(level) ?? formats.get(numId)?.get(0) ?? null
}

function readRelationships(xml) {
  const links = new Map()
  if (!xml) return links
  const doc = parseXml(xml)
  for (const rel of doc.getElementsByTagName('Relationship')) links.set(rel.getAttribute('Id'), rel.getAttribute('Target'))
  return links
}

const HEADING_BY_OUTLINE = [2, 3, 4, 4, 4, 4, 4, 4, 4]

function paragraphRole(pPr, styles) {
  const styleId = attr(child(pPr, 'pStyle'), 'val')
  const chain = styleChain(styles, styleId)
  const names = chain.map((style) => style.name)
  const ids = chain.map((style) => style.id.toLowerCase())

  const role = { heading: null, title: false, quote: false, numId: null, ilvl: 0, styleMarks: {} }
  for (const style of [...chain].reverse()) Object.assign(role.styleMarks, style.marks)

  if (names.includes('title') || ids.includes('title')) role.title = true
  else if (names.includes('subtitle') || ids.includes('subtitle')) role.heading = 3
  else {
    const named = names.map((name) => /^heading\s*(\d)$/.exec(name)?.[1]).find(Boolean)
      ?? ids.map((id) => /^heading(\d)$/.exec(id)?.[1]).find(Boolean)
    const outline = child(pPr, 'outlineLvl') ? Number(attr(child(pPr, 'outlineLvl'), 'val')) : chain.find((style) => style.outline !== null)?.outline
    if (named) role.heading = HEADING_BY_OUTLINE[Number(named) - 1] ?? 4
    else if (outline !== undefined && outline !== null && outline < 9) role.heading = HEADING_BY_OUTLINE[outline]
  }

  if (names.some((name) => ['quote', 'intense quote', 'block text'].includes(name))) role.quote = true
  if (child(child(pPr, 'pBdr'), 'left') || chain.some((style) => style.leftBorder)) role.quote = true

  const numPr = child(pPr, 'numPr')
  const styleNum = chain.find((style) => style.numId)
  role.numId = numPr ? attr(child(numPr, 'numId'), 'val') : styleNum?.numId ?? null
  role.ilvl = numPr && child(numPr, 'ilvl') ? Number(attr(child(numPr, 'ilvl'), 'val')) : styleNum?.ilvl ?? 0
  if (role.numId === '0') role.numId = null
  if (!role.numId && names.some((name) => /^list (bullet|number)/.test(name))) {
    role.numId = names.some((name) => name.startsWith('list number')) ? 'style-number' : 'style-bullet'
    role.ilvl = Number(/(\d)$/.exec(names.find((name) => /^list (bullet|number)/.test(name)))?.[1] ?? 1) - 1
  }

  const jc = attr(child(pPr, 'jc'), 'val')
  role.align = { center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' }[jc] ?? null
  role.bottomBorder = Boolean(child(child(pPr, 'pBdr'), 'bottom'))
  return role
}

function hyperlinkTarget(instruction) {
  const match = /HYPERLINK\s+(?:\\[a-z]\s+)*"([^"]+)"/i.exec(instruction) ?? /HYPERLINK\s+(\S+)/i.exec(instruction)
  return match ? match[1] : null
}

function readParagraph(p, context) {
  const { styles, links, report } = context
  const pPr = child(p, 'pPr')
  const role = paragraphRole(pPr, styles)
  const inline = []
  const fields = []
  const linkStack = []

  const currentLink = () => {
    const fieldLink = [...fields].reverse().find((field) => field.phase === 'result' && field.href)
    return linkStack[linkStack.length - 1] ?? fieldLink?.href ?? null
  }
  const inInstruction = () => fields.some((field) => field.phase === 'instruction')

  function runMarks(r) {
    const rPr = child(r, 'rPr')
    const charStyle = attr(child(rPr, 'rStyle'), 'val')
    const merged = { ...role.styleMarks }
    for (const style of styleChain(styles, charStyle).reverse()) Object.assign(merged, style.marks)
    const name = styles.get(charStyle)?.name
    if (name === 'strong') merged.bold = true
    if (name === 'emphasis') merged.italic = true
    Object.assign(merged, readRunMarks(rPr))
    if (role.heading || role.title) {
      merged.bold = readRunMarks(rPr).bold ?? false
    }
    const marks = []
    const href = currentLink()
    if (merged.bold) marks.push({ type: 'bold' })
    if (merged.italic) marks.push({ type: 'italic' })
    if (merged.underline && !href) marks.push({ type: 'underline' })
    if (merged.strike) marks.push({ type: 'strike' })
    if (href) marks.push({ type: 'link', attrs: { href } })
    return { marks, hidden: merged.hidden }
  }

  function readRun(r) {
    const { marks, hidden } = runMarks(r)
    for (const node of children(r)) {
      switch (node.localName) {
        case 'fldChar': {
          const type = attr(node, 'fldCharType')
          if (type === 'begin') fields.push({ phase: 'instruction', instruction: '' })
          else if (type === 'separate' && fields.length) {
            const field = fields[fields.length - 1]
            field.phase = 'result'
            field.href = hyperlinkTarget(field.instruction)
          } else if (type === 'end') fields.pop()
          break
        }
        case 'instrText':
          if (fields.length) fields[fields.length - 1].instruction += node.textContent
          break
        case 't':
          if (!hidden && !inInstruction()) pushText(inline, node.textContent, marks)
          break
        case 'tab':
        case 'ptab':
          if (!inInstruction()) pushText(inline, '\t', marks)
          break
        case 'br':
          if (!inInstruction() && attr(node, 'type') !== 'page' && attr(node, 'type') !== 'column') inline.push({ type: 'hardBreak' })
          break
        case 'cr':
          if (!inInstruction()) inline.push({ type: 'hardBreak' })
          break
        case 'noBreakHyphen':
          if (!inInstruction()) pushText(inline, '-', marks)
          break
        case 'sym':
          break
        case 'drawing':
        case 'pict':
        case 'object':
          report.images += 1
          break
        case 'footnoteReference':
        case 'endnoteReference':
          report.notes += 1
          break
        case 'commentReference':
          report.comments += 1
          break
        default:
          break
      }
    }
  }

  function walk(container) {
    for (const node of container.childNodes) {
      if (node.nodeType !== 1) continue
      if (node.namespaceURI !== W) {
        // mc:AlternateContent and similar wrappers: read the fallback text only if it is plain runs.
        if (node.localName === 'AlternateContent') report.images += 1
        continue
      }
      switch (node.localName) {
        case 'r':
          readRun(node)
          break
        case 'hyperlink': {
          const id = node.getAttributeNS(R, 'id') ?? node.getAttribute('r:id')
          const target = id ? links.get(id) : null
          linkStack.push(target ?? null)
          walk(node)
          linkStack.pop()
          break
        }
        case 'fldSimple': {
          const href = hyperlinkTarget(attr(node, 'instr') ?? '')
          linkStack.push(href)
          walk(node)
          linkStack.pop()
          break
        }
        case 'ins':
        case 'moveTo':
        case 'smartTag':
        case 'customXml':
        case 'sdtContent':
        case 'dir':
        case 'bdo':
          walk(node)
          break
        case 'sdt':
          walk(child(node, 'sdtContent') ?? node)
          break
        default:
          // del, moveFrom, pPr, bookmarks, proofing marks, and so on.
          break
      }
    }
  }

  walk(p)
  let content = trimInline(inline)

  if (!inlineHasText(content)) {
    // An empty paragraph with only a bottom border is Word's divider line.
    return role.bottomBorder && !role.numId ? { node: { type: 'horizontalRule' }, standalone: true } : null
  }

  if (role.title) return { node: { type: 'heading', attrs: { level: 2 }, content: headingInline(content), wordTitle: true }, standalone: true }
  if (role.heading && !role.numId) {
    return { node: { type: 'heading', attrs: { level: role.heading, ...(role.align ? { textAlign: role.align } : {}) }, content: headingInline(content) }, standalone: !role.quote, quote: role.quote }
  }

  // Quote styles are usually italic throughout; keep the words, not the styling.
  if (role.quote && content.every((node) => node.type !== 'text' || node.marks?.some((mark) => mark.type === 'italic'))) {
    content = content.map((node) => (node.type === 'text' && node.marks
      ? (() => {
          const marks = node.marks.filter((mark) => mark.type !== 'italic')
          return marks.length ? { ...node, marks } : { type: 'text', text: node.text }
        })()
      : node))
  }

  const paragraph = { type: 'paragraph', ...(role.align && !role.numId ? { attrs: { textAlign: role.align } } : {}), content }
  let list = null
  if (role.numId) {
    const format = role.numId === 'style-number' ? 'decimal' : role.numId === 'style-bullet' ? 'bullet' : context.numbering(role.numId, role.ilvl)
    list = { level: role.ilvl, ordered: Boolean(format) && format !== 'bullet' && format !== 'none' }
  }
  return { node: paragraph, list, quote: role.quote }
}

function readBody(element, context, items) {
  for (const node of children(element)) {
    switch (node.localName) {
      case 'p': {
        const item = readParagraph(node, context)
        if (item) items.push(item)
        break
      }
      case 'tbl':
        context.report.tables += 1
        for (const row of children(node, 'tr')) {
          for (const cell of children(row, 'tc')) readBody(cell, context, items)
        }
        break
      case 'sdt':
        readBody(child(node, 'sdtContent') ?? node, context, items)
        break
      case 'customXml':
      case 'ins':
        readBody(node, context, items)
        break
      default:
        break
    }
  }
}

async function readDocx(buffer) {
  const { unzipSync, strFromU8 } = await import('fflate')
  let files
  try {
    files = unzipSync(new Uint8Array(buffer))
  } catch {
    throw new ImportError('This file is not a Word document (.docx), or it is damaged.')
  }
  const text = (path) => (files[path] ? strFromU8(files[path]) : null)

  // Find the main document part from the package's relationships (usually word/document.xml).
  let mainPath = 'word/document.xml'
  const rootRels = text('_rels/.rels')
  if (rootRels) {
    const rels = parseXml(rootRels)
    for (const rel of rels.getElementsByTagName('Relationship')) {
      if (/\/officeDocument$/.test(rel.getAttribute('Type') ?? '')) mainPath = rel.getAttribute('Target').replace(/^\//, '')
    }
  }
  const main = text(mainPath)
  if (!main) throw new ImportError('This file is not a Word document (.docx), or it is damaged.')

  const folder = mainPath.includes('/') ? mainPath.slice(0, mainPath.lastIndexOf('/') + 1) : ''
  const fileName = mainPath.slice(folder.length)
  const report = { images: 0, tables: 0, notes: 0, comments: 0 }
  const context = {
    styles: readStyles(text(`${folder}styles.xml`)),
    numbering: readNumbering(text(`${folder}numbering.xml`)),
    links: readRelationships(text(`${folder}_rels/${fileName}.rels`)),
    report,
  }

  const doc = parseXml(main)
  const body = doc.getElementsByTagNameNS(W, 'body')[0]
  const items = []
  if (body) readBody(body, context, items)

  // A divider directly after the details block is part of the header, which postMetadata removes.
  return { blocks: assemble(items), report, properties: readCoreProperties(text('docProps/core.xml')) }
}

function readCoreProperties(xml) {
  if (!xml) return {}
  const doc = parseXml(xml)
  const value = (name) => doc.getElementsByTagNameNS('*', name)[0]?.textContent?.trim() || undefined
  return { title: value('title'), author: value('creator') }
}

// ---------------------------------------------------------------------------
// .doc (Word 97–2003 binary)

function readCompoundFile(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const signature = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
  if (!signature.every((byte, index) => bytes[index] === byte)) {
    throw new ImportError('This .doc file could not be read. Open it in Word and save it as .docx, then upload that.')
  }
  const sectorSize = 1 << view.getUint16(30, true)
  const miniSectorSize = 1 << view.getUint16(32, true)
  const fatSectorCount = view.getUint32(44, true)
  const firstDirSector = view.getUint32(48, true)
  const miniCutoff = view.getUint32(56, true)
  const firstMiniFatSector = view.getUint32(60, true)
  let difatSector = view.getUint32(68, true)
  const offset = (sector) => (sector + 1) * sectorSize

  const fatSectors = []
  for (let index = 0; index < 109 && fatSectors.length < fatSectorCount; index += 1) fatSectors.push(view.getUint32(76 + index * 4, true))
  const guard = new Set()
  while (difatSector < 0xfffffffa && fatSectors.length < fatSectorCount && !guard.has(difatSector)) {
    guard.add(difatSector)
    const base = offset(difatSector)
    for (let index = 0; index < sectorSize / 4 - 1 && fatSectors.length < fatSectorCount; index += 1) fatSectors.push(view.getUint32(base + index * 4, true))
    difatSector = view.getUint32(base + sectorSize - 4, true)
  }

  const fat = []
  for (const sector of fatSectors) {
    const base = offset(sector)
    for (let index = 0; index < sectorSize / 4; index += 1) fat.push(view.getUint32(base + index * 4, true))
  }

  const chain = (start, table) => {
    const sectors = []
    const seen = new Set()
    for (let sector = start; sector < 0xfffffffa && !seen.has(sector) && sector < table.length; sector = table[sector]) {
      seen.add(sector)
      sectors.push(sector)
    }
    return sectors
  }
  const readChain = (start, size) => {
    const out = new Uint8Array(size)
    let written = 0
    for (const sector of chain(start, fat)) {
      const part = bytes.subarray(offset(sector), Math.min(offset(sector) + sectorSize, bytes.length))
      out.set(part.subarray(0, Math.min(part.length, size - written)), written)
      written += part.length
      if (written >= size) break
    }
    return out
  }

  const dirSectors = chain(firstDirSector, fat)
  const entries = []
  for (const sector of dirSectors) {
    for (let index = 0; index < sectorSize / 128; index += 1) {
      const base = offset(sector) + index * 128
      const nameLength = view.getUint16(base + 64, true)
      let name = ''
      for (let char = 0; char < Math.max(0, nameLength / 2 - 1); char += 1) name += String.fromCharCode(view.getUint16(base + char * 2, true))
      entries.push({ name, type: bytes[base + 66], start: view.getUint32(base + 116, true), size: view.getUint32(base + 120, true) })
    }
  }

  const root = entries[0]
  const miniStream = root ? readChain(root.start, root.size) : new Uint8Array()
  const miniFat = []
  if (firstMiniFatSector < 0xfffffffa) {
    for (const sector of chain(firstMiniFatSector, fat)) {
      const base = offset(sector)
      for (let index = 0; index < sectorSize / 4; index += 1) miniFat.push(view.getUint32(base + index * 4, true))
    }
  }

  return (name) => {
    const entry = entries.find((candidate) => candidate.type === 2 && candidate.name === name)
    if (!entry) return null
    if (entry.size >= miniCutoff) return readChain(entry.start, entry.size)
    const out = new Uint8Array(entry.size)
    let written = 0
    for (const sector of chain(entry.start, miniFat)) {
      const part = miniStream.subarray(sector * miniSectorSize, sector * miniSectorSize + miniSectorSize)
      out.set(part.subarray(0, Math.min(part.length, entry.size - written)), written)
      written += part.length
      if (written >= entry.size) break
    }
    return out
  }
}

const CP1252 = { 0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ' }

// Operand sizes by sprm type (MS-DOC 2.2.5.1); 6 = variable, first byte is the size.
const SPRM_SIZE = [1, 1, 2, 4, 2, 2, 6, 3]

/** Reads a grpprl (list of property modifiers) into a map of sprm to operand offset. */
function readSprms(bytes, start, end) {
  const result = new Map()
  let position = start
  while (position + 2 <= end) {
    const sprm = bytes[position] | (bytes[position + 1] << 8)
    position += 2
    let size = SPRM_SIZE[sprm >> 13]
    if (size === 6) {
      if (sprm === 0xd608 || sprm === 0xd606) {
        // Table definitions carry a 2-byte size.
        size = ((bytes[position] | (bytes[position + 1] << 8)) - 1) + 2
      } else {
        if (sprm === 0xc615 && bytes[position] === 255) break // rare tab-stop form: stop reading
        size = bytes[position] + 1
      }
    }
    if (position + size > end) break
    result.set(sprm, position)
    position += size
  }
  return result
}

const u16 = (bytes, at) => bytes[at] | (bytes[at + 1] << 8)
const u32 = (bytes, at) => (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0

const SPRM = Object.freeze({
  pIlvl: 0x260a,
  pIlfo: 0x460b,
  pJc: 0x2461,
  pJc80: 0x2403,
  pOutLvl: 0x2640,
  pBrcLeft80: 0x6425,
  pBrcLeft: 0xc64f,
  pBrcBottom80: 0x6426,
  pBrcBottom: 0xc650,
  cBold: 0x0835,
  cItalic: 0x0836,
  cStrike: 0x0837,
  cDStrike: 0x2a53,
  cKul: 0x2a3e,
  cVanish: 0x083c,
  cIstd: 0x4a30,
})

function toggle(value, inherited) {
  if (value === 0x80) return inherited
  if (value === 0x81) return !inherited
  return value !== 0
}

function charMarks(bytes, sprms, base = {}) {
  const marks = { ...base }
  const flag = (sprm, name) => { if (sprms.has(sprm)) marks[name] = toggle(bytes[sprms.get(sprm)], Boolean(base[name])) }
  flag(SPRM.cBold, 'bold')
  flag(SPRM.cItalic, 'italic')
  flag(SPRM.cStrike, 'strike')
  if (sprms.has(SPRM.cDStrike) && bytes[sprms.get(SPRM.cDStrike)]) marks.strike = true
  flag(SPRM.cVanish, 'hidden')
  if (sprms.has(SPRM.cKul)) marks.underline = bytes[sprms.get(SPRM.cKul)] !== 0
  return marks
}

function paragraphProps(bytes, sprms, base = {}) {
  const props = { ...base }
  if (sprms.has(SPRM.pIlfo)) props.ilfo = u16(bytes, sprms.get(SPRM.pIlfo))
  if (sprms.has(SPRM.pIlvl)) props.ilvl = bytes[sprms.get(SPRM.pIlvl)]
  const jc = sprms.has(SPRM.pJc) ? bytes[sprms.get(SPRM.pJc)] : sprms.has(SPRM.pJc80) ? bytes[sprms.get(SPRM.pJc80)] : undefined
  if (jc !== undefined) props.align = { 1: 'center', 2: 'right', 3: 'justify', 4: 'justify', 5: 'justify' }[jc] ?? null
  if (sprms.has(SPRM.pOutLvl)) props.outline = bytes[sprms.get(SPRM.pOutLvl)]
  // A border is present when its line style (brcType) is set. Brc80: byte 1; Brc (with size byte first): byte 1 + 5.
  const border = (old, modern) => (sprms.has(modern) ? bytes[sprms.get(modern) + 1 + 5] !== 0
    : sprms.has(old) ? bytes[sprms.get(old) + 1] !== 0 : undefined)
  const left = border(SPRM.pBrcLeft80, SPRM.pBrcLeft)
  const bottom = border(SPRM.pBrcBottom80, SPRM.pBrcBottom)
  if (left !== undefined) props.leftBorder = left
  if (bottom !== undefined) props.bottomBorder = bottom
  return props
}

const EMPTY_STYLE = Object.freeze({ para: {}, marks: {}, names: [], stis: [] })

/** Reads the style sheet into a lookup of resolved paragraph and character properties by style index. */
function readDocStyles(table, fcStshf, lcbStshf) {
  if (!lcbStshf) return () => EMPTY_STYLE
  const styles = []
  const cbStshi = u16(table, fcStshf)
  const stshi = fcStshf + 2
  const cstd = u16(table, stshi)
  const cbStdBase = u16(table, stshi + 2)
  let position = stshi + cbStshi
  const end = fcStshf + lcbStshf

  for (let istd = 0; istd < cstd && position + 2 <= end; istd += 1) {
    const cbStd = u16(table, position)
    const start = position + 2
    position = start + cbStd
    if (cbStd === 0) {
      styles.push(null)
      continue
    }
    const sti = u16(table, start) & 0x0fff
    const stk = u16(table, start + 2) & 0x000f
    const istdBase = u16(table, start + 2) >> 4
    const cupx = u16(table, start + 4) & 0x000f
    let cursor = start + cbStdBase
    const cch = u16(table, cursor)
    let name = ''
    for (let index = 0; index < cch; index += 1) name += String.fromCharCode(u16(table, cursor + 2 + index * 2))
    cursor += 2 + cch * 2 + 2
    const upx = []
    for (let index = 0; index < cupx && cursor + 2 <= position; index += 1) {
      const cb = u16(table, cursor)
      upx.push([cursor + 2, cursor + 2 + cb])
      cursor += 2 + cb + (cb % 2)
    }
    const style = { sti, istdBase, name: name.toLowerCase(), papx: null, chpx: null }
    if (stk === 1) {
      // Paragraph style: UpxPapx (istd, then sprms), then UpxChpx.
      if (upx[0]) style.papx = readSprms(table, upx[0][0] + 2, upx[0][1])
      if (upx[1]) style.chpx = readSprms(table, upx[1][0], upx[1][1])
    } else if (stk === 2 && upx[0]) {
      style.chpx = readSprms(table, upx[0][0], upx[0][1])
    }
    styles.push(style)
  }

  const resolved = new Map()
  const resolve = (istd, seen = new Set()) => {
    if (resolved.has(istd)) return resolved.get(istd)
    const style = styles[istd]
    if (!style || seen.has(istd)) return EMPTY_STYLE
    seen.add(istd)
    const parent = style.istdBase !== 0x0fff ? resolve(style.istdBase, seen) : EMPTY_STYLE
    const value = {
      para: style.papx ? paragraphProps(table, style.papx, parent.para) : { ...parent.para },
      marks: style.chpx ? charMarks(table, style.chpx, parent.marks) : { ...parent.marks },
      names: [style.name, ...parent.names],
      stis: [style.sti, ...parent.stis],
    }
    resolved.set(istd, value)
    return value
  }
  return (istd) => resolve(istd)
}

/** Reads list definitions: (list override index, level) to a number format (23 = bullet). */
function readDocLists(table, fcLst, lcbLst, fcLfo, lcbLfo) {
  const formats = new Map()
  if (lcbLst) {
    const count = u16(table, fcLst)
    const lists = []
    for (let index = 0; index < count; index += 1) {
      const at = fcLst + 2 + index * 28
      lists.push({ lsid: u32(table, at), simple: Boolean(table[at + 26] & 0x01) })
    }
    let position = fcLst + 2 + count * 28
    for (const list of lists) {
      const levels = []
      for (let level = 0; level < (list.simple ? 1 : 9); level += 1) {
        const nfc = table[position + 4]
        const cbChpx = table[position + 24]
        const cbPapx = table[position + 25]
        position += 28 + cbPapx + cbChpx
        position += 2 + u16(table, position) * 2
        levels.push(nfc)
      }
      formats.set(list.lsid, levels)
    }
  }
  const overrides = []
  if (lcbLfo) {
    const count = u32(table, fcLfo)
    for (let index = 0; index < count; index += 1) overrides.push(u32(table, fcLfo + 4 + index * 16))
  }
  return (ilfo, ilvl) => {
    const levels = formats.get(overrides[ilfo - 1])
    return levels ? levels[Math.min(ilvl, levels.length - 1)] : null
  }
}

/** Reads a paragraph or character property table (PlcBte + FKP pages) into sorted FC ranges. */
function readFkpRanges(word, table, fcPlc, lcbPlc, kind) {
  const ranges = []
  if (!lcbPlc) return ranges
  const count = (lcbPlc - 4) / 8
  for (let index = 0; index < count; index += 1) {
    const page = (u32(table, fcPlc + (count + 1) * 4 + index * 4) & 0x3fffff) * 512
    if (page + 512 > word.length) continue
    const crun = word[page + 511]
    for (let run = 0; run < crun; run += 1) {
      const fcStart = u32(word, page + run * 4)
      const fcEnd = u32(word, page + (run + 1) * 4)
      if (kind === 'chp') {
        const offset = word[page + (crun + 1) * 4 + run] * 2
        const cb = offset ? word[page + offset] : 0
        ranges.push({ fcStart, fcEnd, sprms: offset ? readSprms(word, page + offset + 1, page + offset + 1 + cb) : new Map(), bytes: word })
      } else {
        const offset = word[page + (crun + 1) * 4 + run * 13] * 2
        if (!offset) {
          ranges.push({ fcStart, fcEnd, istd: 0, sprms: new Map(), bytes: word })
          continue
        }
        let cb = word[page + offset]
        let start = page + offset + 1
        if (cb === 0) {
          cb = word[start] * 2
          start += 1
        } else {
          cb = cb * 2 - 1
        }
        ranges.push({ fcStart, fcEnd, istd: u16(word, start), sprms: readSprms(word, start + 2, start + cb), bytes: word })
      }
    }
  }
  return ranges.sort((a, b) => a.fcStart - b.fcStart)
}

function findRange(ranges, fc) {
  let low = 0
  let high = ranges.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    const range = ranges[middle]
    if (fc < range.fcStart) high = middle - 1
    else if (fc >= range.fcEnd) low = middle + 1
    else return range
  }
  return null
}

function withoutMark(node, type) {
  const marks = (node.marks ?? []).filter((mark) => mark.type !== type)
  return marks.length ? { ...node, marks } : { type: 'text', text: node.text }
}

function dropBold(node) {
  return node.type === 'text' && node.marks ? withoutMark(node, 'bold') : node
}

function readDoc(buffer) {
  const bytes = new Uint8Array(buffer)
  const stream = readCompoundFile(bytes)
  const word = stream('WordDocument')
  if (!word || word.length < 0x01aa) throw new ImportError('This .doc file has no Word text in it.')
  if (u16(word, 0) !== 0xa5ec) throw new ImportError('This .doc file is from a Word version older than Word 97. Save it as .docx, then upload that.')
  const flags = u16(word, 0x0a)
  if (flags & 0x0100) throw new ImportError('This .doc file is password-protected. Remove the password in Word, then upload it again.')
  const table = stream(flags & 0x0200 ? '1Table' : '0Table')
  if (!table) throw new ImportError('This .doc file is damaged and could not be read.')

  // FibRgFcLcb97 entries: 1 style sheet, 12 character runs, 13 paragraph runs, 33 pieces, 73 lists, 74 list overrides.
  const fcLcb = (index) => [u32(word, 0x9a + index * 8), u32(word, 0x9a + index * 8 + 4)]
  const ccpText = u32(word, 0x004c)
  const [fcClx, lcbClx] = fcLcb(33)
  const report = { images: 0, tables: 0, notes: 0, comments: 0 }

  // Main-document text, with each character's byte position (FC) in the WordDocument stream.
  let position = fcClx
  while (position < fcClx + lcbClx && table[position] === 0x01) position += 3 + u16(table, position + 1)
  if (table[position] !== 0x02) throw new ImportError('This .doc file is damaged and could not be read.')
  const plc = position + 5
  const pieceCount = (u32(table, position + 1) - 4) / 12
  const chars = []
  for (let index = 0; index < pieceCount && chars.length < ccpText; index += 1) {
    const cpStart = u32(table, plc + index * 4)
    const cpEnd = u32(table, plc + (index + 1) * 4)
    const fcValue = u32(table, plc + (pieceCount + 1) * 4 + index * 8 + 2)
    const compressed = Boolean(fcValue & 0x40000000)
    const fc = fcValue & 0x3fffffff
    const count = Math.min(cpEnd - cpStart, ccpText - chars.length)
    for (let char = 0; char < count; char += 1) {
      if (compressed) {
        const at = fc / 2 + char
        chars.push({ ch: CP1252[word[at]] ?? String.fromCharCode(word[at]), fc: at })
      } else {
        const at = fc + char * 2
        chars.push({ ch: String.fromCharCode(u16(word, at)), fc: at })
      }
    }
  }

  let style = () => EMPTY_STYLE
  let listFormat = () => null
  let papRanges = []
  let chpRanges = []
  try {
    style = readDocStyles(table, ...fcLcb(1))
    listFormat = readDocLists(table, ...fcLcb(73), ...fcLcb(74))
    papRanges = readFkpRanges(word, table, ...fcLcb(13), 'pap')
    chpRanges = readFkpRanges(word, table, ...fcLcb(12), 'chp')
  } catch {
    // Formatting tables unreadable: the text still comes through as paragraphs.
  }

  const items = []
  let inline = []
  const fields = []

  const endParagraph = (markFc) => {
    const papx = findRange(papRanges, markFc)
    const base = style(papx?.istd ?? 0)
    const para = papx ? paragraphProps(papx.bytes, papx.sprms, base.para) : base.para
    let content = trimInline(inline)
    inline = []
    if (!inlineHasText(content)) {
      if (para.bottomBorder && !para.ilfo) items.push({ node: { type: 'horizontalRule' }, standalone: true })
      return
    }

    const { names, stis } = base
    const isTitle = stis[0] === 62 || names[0] === 'title'
    const isSubtitle = stis[0] === 74 || names[0] === 'subtitle'
    const headingNumber = stis.find((sti) => sti >= 1 && sti <= 9)
      ?? Number(names.map((name) => /^heading (\d)$/.exec(name)?.[1]).find(Boolean) ?? 0)
    const outline = para.outline !== undefined && para.outline < 9 ? para.outline + 1 : 0
    const level = isSubtitle ? 2 : (headingNumber || outline)
    const quote = names.some((name) => ['quote', 'intense quote', 'block text'].includes(name)) || Boolean(para.leftBorder)

    if (isTitle) {
      items.push({ node: { type: 'heading', attrs: { level: 2 }, content: headingInline(content.map(dropBold)), wordTitle: true }, standalone: true })
      return
    }
    if (level && !para.ilfo) {
      const attrs = { level: HEADING_BY_OUTLINE[level - 1] ?? 4, ...(para.align ? { textAlign: para.align } : {}) }
      items.push({ node: { type: 'heading', attrs, content: headingInline(content.map(dropBold)) }, standalone: !quote, quote })
      return
    }
    if (quote && content.every((node) => node.type !== 'text' || node.marks?.some((mark) => mark.type === 'italic'))) {
      content = content.map((node) => (node.type === 'text' && node.marks ? withoutMark(node, 'italic') : node))
    }
    let list = null
    if (para.ilfo && para.ilfo < 2000) {
      const nfc = listFormat(para.ilfo, para.ilvl ?? 0)
      const named = names.find((name) => /^list (bullet|number)/.test(name))
      const ordered = nfc === null || nfc === undefined ? Boolean(named?.startsWith('list number')) : nfc !== 23 && nfc !== 255
      list = { level: para.ilvl ?? 0, ordered }
    }
    items.push({ node: { type: 'paragraph', ...(para.align && !list ? { attrs: { textAlign: para.align } } : {}), content }, list, quote })
  }

  for (const { ch, fc } of chars) {
    const code = ch.charCodeAt(0)
    if (code === 0x13) {
      fields.push({ phase: 'instruction', instruction: '' })
      continue
    }
    if (code === 0x14) {
      const field = fields[fields.length - 1]
      if (field) {
        field.phase = 'result'
        field.href = hyperlinkTarget(field.instruction)
      }
      continue
    }
    if (code === 0x15) {
      fields.pop()
      continue
    }
    if (fields.some((field) => field.phase === 'instruction')) {
      fields[fields.length - 1].instruction += ch
      continue
    }
    if (code === 0x0d || code === 0x0c) {
      endParagraph(fc)
      continue
    }
    if (code === 0x07) {
      // Table cell or row end: each cell's text becomes its own paragraph.
      report.tables = 1
      endParagraph(fc)
      continue
    }
    if (code === 0x01 || code === 0x08) {
      report.images += 1
      continue
    }
    if (code === 0x02) {
      report.notes += 1
      continue
    }
    if (code === 0x05) {
      report.comments += 1
      continue
    }
    if (code === 0x0b) {
      inline.push({ type: 'hardBreak' })
      continue
    }
    if ((code < 0x20 && code !== 0x09 && code !== 0x1e)) continue

    const chpx = findRange(chpRanges, fc)
    let base = style(findRange(papRanges, fc)?.istd ?? 0).marks
    if (chpx?.sprms.has(SPRM.cIstd)) {
      const charStyle = style(u16(chpx.bytes, chpx.sprms.get(SPRM.cIstd)))
      base = { ...base, ...charStyle.marks }
      if (charStyle.names[0] === 'strong') base.bold = true
      if (charStyle.names[0] === 'emphasis') base.italic = true
    }
    const marks = chpx ? charMarks(chpx.bytes, chpx.sprms, base) : base
    if (marks.hidden) continue
    const href = [...fields].reverse().find((field) => field.phase === 'result' && field.href)?.href
    const runMarks = []
    if (marks.bold) runMarks.push({ type: 'bold' })
    if (marks.italic) runMarks.push({ type: 'italic' })
    if (marks.underline && !href) runMarks.push({ type: 'underline' })
    if (marks.strike) runMarks.push({ type: 'strike' })
    if (href) runMarks.push({ type: 'link', attrs: { href } })
    pushText(inline, code === 0x1e ? '-' : ch, runMarks)
  }
  if (inline.length) endParagraph(chars[chars.length - 1]?.fc ?? 0)

  return { blocks: assemble(items), report }
}

function textToBlocks(text) {
  return text.split(/\r\n|\r|\n/).map((line) => {
    const parts = line.split('\u000b')
    const content = []
    parts.forEach((part, index) => {
      if (index > 0) content.push({ type: 'hardBreak' })
      if (part) content.push({ type: 'text', text: part })
    })
    const trimmed = trimInline(content)
    return inlineHasText(trimmed) ? { type: 'paragraph', content: trimmed } : null
  }).filter(Boolean)
}

// ---------------------------------------------------------------------------
// Markdown and plain text

function markdownInline(text) {
  const nodes = []
  const pattern = /\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*(.+?)\*|_(.+?)_|\[(.+?)\]\((\S+?)\)/g
  let last = 0
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) pushText(nodes, text.slice(last, match.index), [])
    if (match[1] ?? match[2]) nodes.push(...markdownInline(match[1] ?? match[2]).map((node) => addMark(node, { type: 'bold' })))
    else if (match[3]) nodes.push(...markdownInline(match[3]).map((node) => addMark(node, { type: 'strike' })))
    else if (match[4] ?? match[5]) nodes.push(...markdownInline(match[4] ?? match[5]).map((node) => addMark(node, { type: 'italic' })))
    else nodes.push(...markdownInline(match[6]).map((node) => addMark(node, { type: 'link', attrs: { href: match[7] } })))
    last = match.index + match[0].length
  }
  if (last < text.length) pushText(nodes, text.slice(last), [])
  return nodes
}

function addMark(node, mark) {
  return node.type === 'text' ? { ...node, marks: [...(node.marks ?? []), mark] } : node
}

const LIST_LINE = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/

function markdownBlocks(lines) {
  const out = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) { index += 1; continue }

    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
    if (heading) {
      const level = Math.min(4, Math.max(2, heading[1].length === 1 ? 2 : heading[1].length))
      out.push({ type: 'heading', attrs: { level }, content: markdownInline(heading[2]) })
      index += 1
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push({ type: 'horizontalRule' })
      index += 1
    } else if (/^\s*>/.test(line)) {
      const inner = []
      while (index < lines.length && /^\s*>/.test(lines[index])) inner.push(lines[index++].replace(/^\s*> ?/, ''))
      out.push({ type: 'blockquote', content: markdownBlocks(inner) })
    } else if (LIST_LINE.test(line)) {
      const items = []
      while (index < lines.length && LIST_LINE.test(lines[index])) {
        const [, indent, marker, body] = LIST_LINE.exec(lines[index++])
        items.push({ node: { type: 'paragraph', content: markdownInline(body) }, list: { level: Math.floor(indent.replace(/\t/g, '    ').length / 2), ordered: /\d/.test(marker) } })
      }
      out.push(...buildLists(items))
    } else {
      const text = []
      while (index < lines.length && lines[index].trim() && !/^(#{1,6}\s|\s*>|\s*([-*_])(\s*\2){2,}\s*$)/.test(lines[index]) && !LIST_LINE.test(lines[index])) {
        text.push(lines[index++].trim())
      }
      out.push({ type: 'paragraph', content: markdownInline(text.join(' ')) })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// HTML (Word "Web Page", .htm)

function htmlToBlocks(html, schema) {
  if (!schema) throw new ImportError('The editor is still loading. Try the upload again in a moment.')
  const cleaned = cleanPastedHtml(html)
  const dom = new DOMParser().parseFromString(cleaned, 'text/html')
  // Word web pages mark the title with class MsoTitle (renamed to h2 by cleanPastedHtml) — keep it as the title.
  return import('@tiptap/pm/model').then(({ DOMParser: ProseMirrorParser }) => {
    const doc = ProseMirrorParser.fromSchema(schema).parse(dom.body)
    return doc.toJSON().content ?? []
  })
}

// ---------------------------------------------------------------------------

/**
 * Reads an uploaded file into post details and a body document.
 *
 * @param {File|Blob & {name: string}} file The uploaded file.
 * @param {{schema?: import('@tiptap/pm/model').Schema}} [options] The editor schema, for HTML files.
 * @returns {Promise<{metadata: object, content: {type: 'doc', content: object[]}, report: {images: number, tables: number, notes: number, comments: number}}>} The import.
 * @author Lee Charles
 * @since 20261204
 * @company Lazy Software
 */
export async function importPostFile(file, { schema } = {}) {
  if (!file) throw new ImportError('Choose a file to upload.')
  if (file.size > MAX_FILE_BYTES) throw new ImportError('This file is larger than 20 MB. Remove pictures from it in Word, then upload it again.')

  const extension = extensionOf(file.name)
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer.slice(0, 8))
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b
  const isCompound = bytes[0] === 0xd0 && bytes[1] === 0xcf

  let blocks
  let report = { images: 0, tables: 0, notes: 0, comments: 0 }
  let properties = {}
  let frontMatter = null

  if (isZip || ['docx', 'docm', 'dotx', 'dotm'].includes(extension)) {
    ({ blocks, report, properties } = await readDocx(buffer))
  } else if (isCompound || extension === 'doc') {
    ({ blocks, report } = readDoc(buffer))
  } else if (['htm', 'html'].includes(extension)) {
    blocks = await htmlToBlocks(new TextDecoder().decode(buffer), schema)
  } else if (['md', 'markdown', 'txt'].includes(extension)) {
    const text = new TextDecoder().decode(buffer).replace(/^\ufeff/, '')
    const lines = text.split(/\r\n|\r|\n/)
    // YAML-style front matter is read as details lines.
    if (FRONT_MATTER_FENCE.test(lines[0] ?? '')) {
      const close = lines.findIndex((line, index) => index > 0 && FRONT_MATTER_FENCE.test(line))
      if (close > 0) {
        frontMatter = lines.slice(1, close)
        lines.splice(0, close + 1)
      }
    }
    blocks = extension === 'txt' ? textToBlocks(lines.join('\n')) : markdownBlocks(lines)
    if (frontMatter) blocks = [{ type: 'horizontalRule' }, ...frontMatter.filter((line) => line.trim()).map((line) => ({ type: 'paragraph', content: [{ type: 'text', text: line }] })), { type: 'horizontalRule' }, ...blocks]
  } else {
    throw new ImportError('Upload a Word file (.docx or .doc), a web page (.htm), or a text file (.md or .txt).')
  }

  const extracted = extractPostMetadata(blocks)
  const metadata = { ...extracted.metadata }
  let body = cleanBlocks(extracted.blocks)
  // No details block and no Title style: a short first line (a heading, or a
  // line without closing punctuation) is the document's title, as in Word.
  if (!metadata.title) {
    const first = body[0]
    const text = first && (first.type === 'heading' || first.type === 'paragraph') ? nodeText(first).replace(/\s+/g, ' ').trim() : ''
    if (text && text.length <= 160 && (first.type === 'heading' || !/[.!?:;,]$/.test(text)) && body.length > 1) {
      metadata.title = unquote(text)
      body = body.slice(1)
    } else if (properties.title) {
      metadata.title = properties.title
    }
  }
  if (body.length === 0 && !metadata.title) throw new ImportError('This file has no text in it.')

  return {
    metadata,
    content: { type: 'doc', content: body.length ? body : [{ type: 'paragraph' }] },
    report,
  }
}

const FRONT_MATTER_FENCE = /^\s*-{3,}\s*$/
