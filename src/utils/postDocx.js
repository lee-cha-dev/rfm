/**
 * Exports a blog post to a Word document (.docx) for backups. The "docx"
 * library is loaded only when an author downloads, so it never adds weight to
 * the public site. The document carries the post's title, a details block
 * (author, status, dates, web address, categories, summary), and the body with
 * its headings, bold/italic/underline/strikethrough, links, bulleted and
 * numbered lists (with nesting), quotes, divider lines, alignment, tabs,
 * tables, and pictures.
 *
 * Tables keep their rows, header cells, merged cells, shading, column widths,
 * vertical alignment, border choice, and position on the page. Word has no
 * simple equivalent of "banded rows" or "fit to content" without a table
 * style, so those two settings are not written.
 *
 * Pictures are stored on the site as WebP, which Word cannot show, so each one
 * is fetched and redrawn as PNG (or JPEG when the PNG would be very large)
 * before the document is built. A picture that cannot be loaded is written as
 * an italic "[Picture: …]" line instead, so a download never fails because of
 * one picture. Width, alignment, text wrapping, alt text, link, and caption
 * are kept; the frame style (border, rounded, shadow) is not.
 *
 * wordImport.js reads these documents back, so what is written here (the
 * "Caption" style under a picture, explicit left alignment, the table's
 * first-row flag) is chosen to survive that round trip.
 */

import { CELL_BACKGROUNDS, IMAGE_WIDTH } from '../../shared/richTextSchema.js'

const BULLET_REFERENCE = 'blog-bullets'
const NUMBER_REFERENCE = 'blog-numbers'
const CAPTION_STYLE = 'Caption'

// The text column of a Letter page with one-inch margins: 6.5 inches.
const COLUMN_PIXELS = 624
const COLUMN_TWIPS = 9360
const TWIPS_PER_PIXEL = 15
// A PNG larger than this is written as JPEG instead, to keep the file a sensible size.
const MAX_PNG_BYTES = 2 * 1024 * 1024
const WORD_IMAGE_TYPES = ['png', 'jpg', 'gif', 'bmp']

function formatDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
}

function absoluteUrl(href, origin) {
  return href.startsWith('/') ? `${origin}${href}` : href
}

function wholeNumber(value, fallback) {
  const number = Math.floor(Number(value))
  return Number.isFinite(number) && number >= 1 ? number : fallback
}

/** Every picture address used in a document, including inside lists, quotes, and table cells. */
function pictureSources(nodes, found = new Set()) {
  for (const node of nodes ?? []) {
    if (node?.type === 'image' && typeof node.attrs?.src === 'string' && node.attrs.src) found.add(node.attrs.src)
    if (node?.content) pictureSources(node.content, found)
  }
  return found
}

function canvasBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/**
 * Loads a picture in the browser and redraws it in a format Word can show.
 * Returns null wherever that is not possible (no canvas support, as in Node,
 * or a picture that will not load).
 */
async function loadBrowserImage(src, origin) {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined' || typeof fetch !== 'function') return null
  try {
    const response = await fetch(absoluteUrl(src, origin ?? ''))
    if (!response.ok) return null
    const bitmap = await createImageBitmap(await response.blob())
    const { width, height } = bitmap
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context || !width || !height) return null
    context.drawImage(bitmap, 0, 0)
    bitmap.close?.()

    let type = 'png'
    let blob = await canvasBlob(canvas, 'image/png')
    if (blob && blob.size > MAX_PNG_BYTES) {
      // JPEG has no transparency, so see-through areas are painted white first.
      context.globalCompositeOperation = 'destination-over'
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, width, height)
      const jpeg = await canvasBlob(canvas, 'image/jpeg', 0.92)
      if (jpeg && jpeg.size < blob.size) {
        blob = jpeg
        type = 'jpg'
      }
    }
    if (!blob) return null
    return { bytes: new Uint8Array(await blob.arrayBuffer()), type, width, height }
  } catch {
    return null
  }
}

/** Loads every picture once, before the document is built, because building is not asynchronous. */
async function loadPictures(nodes, load) {
  const loaded = new Map()
  await Promise.all([...pictureSources(nodes)].map(async (src) => {
    let picture = null
    try {
      picture = await load(src)
    } catch {
      picture = null
    }
    const usable = picture && picture.bytes?.length > 0 && WORD_IMAGE_TYPES.includes(picture.type) && picture.width > 0 && picture.height > 0
    loaded.set(src, usable ? picture : null)
  }))
  return loaded
}

/**
 * Works out which column each cell of a table starts in, allowing for cells
 * merged across columns and down rows.
 */
function layoutTable(rows) {
  const taken = rows.map(() => new Set())
  let columns = 0
  const placed = rows.map((row, rowIndex) => {
    let column = 0
    const cells = []
    for (const cell of row.content ?? []) {
      while (taken[rowIndex].has(column)) column += 1
      const colspan = wholeNumber(cell.attrs?.colspan, 1)
      const rowspan = Math.min(wholeNumber(cell.attrs?.rowspan, 1), rows.length - rowIndex)
      for (let down = 1; down < rowspan; down += 1) {
        for (let across = 0; across < colspan; across += 1) taken[rowIndex + down].add(column + across)
      }
      cells.push({ cell, column, colspan, rowspan })
      column += colspan
    }
    while (taken[rowIndex].has(column)) column += 1
    columns = Math.max(columns, column)
    return cells
  })
  return { placed, columns }
}

/** Column widths in twips: the widths set in the editor, or an even share of the page for the rest. */
function columnTwips(placed, columns) {
  const pixels = new Array(columns).fill(null)
  for (const { cell, column, colspan } of placed.flat()) {
    const widths = cell.attrs?.colwidth
    if (!Array.isArray(widths)) continue
    for (let index = 0; index < colspan; index += 1) {
      if (Number(widths[index]) > 0 && pixels[column + index] === null) pixels[column + index] = Number(widths[index])
    }
  }
  const known = pixels.filter((width) => width !== null)
  const fallback = known.length ? known.reduce((sum, width) => sum + width, 0) / known.length : COLUMN_PIXELS / Math.max(1, columns)
  return pixels.map((width) => Math.round((width ?? fallback) * TWIPS_PER_PIXEL))
}

/**
 * Builds a safe .docx file name from a post title.
 *
 * @param {string} title The post title.
 * @returns {string} The file name.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function docxFileName(title) {
  const base = String(title ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, ' ').slice(0, 80)
  return `${base || 'Blog post'}.docx`
}

/**
 * Creates the .docx for a post.
 *
 * @param {object} post A full post from the admin API (title, content, tags, dates, status, slug).
 * @param {{origin: string, loadImage?: (src: string) => Promise<{bytes: Uint8Array, type: 'png'|'jpg', width: number, height: number}|null>}} options
 *   The site origin, for absolute links and the web address, and optionally how to load a picture in a format Word
 *   can show (its bytes and its size in pixels). Without it, pictures are fetched and redrawn in the browser; where
 *   that is not possible, or a picture gives null, an italic "[Picture: …]" line is written in its place.
 * @returns {Promise<Blob>} The Word document.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function buildPostDocx(post, { origin, loadImage } = {}) {
  const docx = await import('docx')
  const {
    AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, HorizontalPositionAlign,
    HorizontalPositionRelativeFrom, ImageRun, LevelFormat, Packer, Paragraph, ShadingType, Tab, Table, TableCell,
    TableRow, TextRun, TextWrappingSide, TextWrappingType, VerticalAlignTable, VerticalPositionRelativeFrom, WidthType,
  } = docx

  const pictures = await loadPictures(post.content?.content, loadImage ?? ((src) => loadBrowserImage(src, origin)))

  const ALIGN = { center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }
  // Pictures and tables always say where they sit, so that "left" reads back as left.
  const PLACE = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT }
  const HEADING = { 2: HeadingLevel.HEADING_1, 3: HeadingLevel.HEADING_2, 4: HeadingLevel.HEADING_3 }
  const VERTICAL = { middle: VerticalAlignTable.CENTER, bottom: VerticalAlignTable.BOTTOM }
  const LINE = { style: BorderStyle.SINGLE, size: 4, color: 'A39BA5' }
  const NO_LINE = { style: BorderStyle.NONE, size: 0, color: 'auto' }
  let numberedInstance = 0
  let pictureNumber = 0

  function runOptions(node, extra = {}) {
    const marks = new Set((node.marks ?? []).map((mark) => mark.type))
    const children = []
    node.text.split('\t').forEach((piece, index) => {
      if (index > 0) children.push(new Tab())
      if (piece) children.push(piece)
    })
    return {
      bold: marks.has('bold') || extra.bold || undefined,
      italics: marks.has('italic') || extra.italics || undefined,
      underline: marks.has('underline') ? {} : undefined,
      strike: marks.has('strike') || undefined,
      children,
    }
  }

  function inline(nodes = [], extra = {}) {
    return nodes.flatMap((node) => {
      if (node.type === 'hardBreak') return [new TextRun({ break: 1 })]
      if (node.type !== 'text') return []
      const link = node.marks?.find((mark) => mark.type === 'link')
      if (!link) return [new TextRun(runOptions(node, extra))]
      return [new ExternalHyperlink({
        link: absoluteUrl(link.attrs.href, origin),
        children: [new TextRun({ ...runOptions(node, extra), style: 'Hyperlink' })],
      })]
    })
  }

  /** A picture: its own paragraph, then its caption (if any) in the Caption style. */
  function picture(node, context) {
    const attrs = node.attrs ?? {}
    const alt = String(attrs.alt ?? '').trim()
    const caption = String(attrs.caption ?? '').trim()
    const align = PLACE[attrs.align] ? attrs.align : 'center'
    const loaded = pictures.get(attrs.src)
    const out = []

    if (!loaded) {
      const label = alt || caption
      out.push(new Paragraph({
        alignment: PLACE[align],
        children: [new TextRun({ text: label ? `[Picture: ${label}]` : '[Picture]', italics: true, color: '675E68' })],
      }))
      return out
    }

    const percent = Math.min(IMAGE_WIDTH.max, Math.max(IMAGE_WIDTH.min, Math.round(Number(attrs.width) || IMAGE_WIDTH.default)))
    const width = Math.max(1, Math.round((context.columnPixels ?? COLUMN_PIXELS) * percent / 100))
    const height = Math.max(1, Math.round(width * loaded.height / loaded.width))
    const wrapped = attrs.wrap === true && align !== 'center'
    pictureNumber += 1

    out.push(new Paragraph({
      alignment: PLACE[align],
      children: [new ImageRun({
        type: loaded.type,
        data: loaded.bytes,
        transformation: { width, height },
        altText: { name: `Picture ${pictureNumber}`, description: alt, title: '' },
        ...(attrs.href ? { link: absoluteUrl(String(attrs.href), origin) } : {}),
        ...(wrapped ? {
          floating: {
            horizontalPosition: {
              relative: HorizontalPositionRelativeFrom.COLUMN,
              align: align === 'right' ? HorizontalPositionAlign.RIGHT : HorizontalPositionAlign.LEFT,
            },
            verticalPosition: { relative: VerticalPositionRelativeFrom.PARAGRAPH, offset: 0 },
            wrap: { type: TextWrappingType.SQUARE, side: TextWrappingSide.BOTH_SIDES },
            margins: { top: 0, bottom: 114300, left: align === 'right' ? 152400 : 0, right: align === 'right' ? 0 : 152400 },
          },
        } : {}),
      })],
    }))
    if (caption) out.push(new Paragraph({ style: CAPTION_STYLE, children: [new TextRun(caption)] }))
    return out
  }

  /** The words of a table that cannot be written as one (a table inside a table cell). */
  function flattenTable(node, context) {
    return (node.content ?? []).flatMap((row) => (row.content ?? []).flatMap((cell) => blocks(cell.content, context)))
  }

  function table(node) {
    const rows = (node.content ?? []).filter((row) => row?.type === 'tableRow' && row.content?.length)
    if (rows.length === 0) return []
    const { placed, columns } = layoutTable(rows)
    const widths = columnTwips(placed, columns)
    const attrs = node.attrs ?? {}
    const isHeaderRow = (row) => row.content.every((cell) => cell.type === 'tableHeader')

    const borders = {
      all: { top: LINE, bottom: LINE, left: LINE, right: LINE, insideHorizontal: LINE, insideVertical: LINE },
      rows: { top: LINE, bottom: LINE, left: NO_LINE, right: NO_LINE, insideHorizontal: LINE, insideVertical: NO_LINE },
      outer: { top: LINE, bottom: LINE, left: LINE, right: LINE, insideHorizontal: NO_LINE, insideVertical: NO_LINE },
      none: { top: NO_LINE, bottom: NO_LINE, left: NO_LINE, right: NO_LINE, insideHorizontal: NO_LINE, insideVertical: NO_LINE },
    }[attrs.borders] ?? undefined

    return [new Table({
      rows: rows.map((row, rowIndex) => new TableRow({
        tableHeader: isHeaderRow(row) || undefined,
        children: placed[rowIndex].map(({ cell, column, colspan, rowspan }) => {
          const header = cell.type === 'tableHeader'
          const twips = widths.slice(column, column + colspan).reduce((sum, width) => sum + width, 0)
          const shade = CELL_BACKGROUNDS[cell.attrs?.background]?.color
          const children = blocks(cell.content, {
            cell: true,
            header,
            columnPixels: Math.max(1, Math.round(twips / TWIPS_PER_PIXEL)),
          })
          return new TableCell({
            children: children.length ? children : [new Paragraph({ children: [] })],
            width: { size: twips, type: WidthType.DXA },
            ...(colspan > 1 ? { columnSpan: colspan } : {}),
            ...(rowspan > 1 ? { rowSpan: rowspan } : {}),
            ...(shade ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: shade.replace('#', '').toUpperCase() } } : {}),
            ...(VERTICAL[cell.attrs?.verticalAlign] ? { verticalAlign: VERTICAL[cell.attrs.verticalAlign] } : {}),
          })
        }),
      })),
      columnWidths: widths,
      // "Fit" tables are left for Word to size from their columns.
      ...(attrs.width === 'fit' ? {} : { width: { size: 100, type: WidthType.PERCENTAGE } }),
      alignment: PLACE[attrs.align] ?? AlignmentType.LEFT,
      ...(borders ? { borders } : {}),
      // Only a real header row sets "first row", because the importer reads that flag as "the first row is a header".
      tableLook: { firstRow: isHeaderRow(rows[0]), lastRow: false, firstColumn: false, lastColumn: false, noHBand: true, noVBand: true },
    })]
  }

  function blocks(nodes = [], context = {}) {
    const out = []
    for (const node of nodes ?? []) {
      const alignment = ALIGN[node.attrs?.textAlign]
      switch (node.type) {
        case 'paragraph':
          out.push(new Paragraph({
            alignment,
            children: inline(node.content, { italics: context.quote, bold: context.header }),
            ...(context.list ? { numbering: context.list } : {}),
            ...(context.quote ? { indent: { left: 720 }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: 'D0B366', space: 12 } } } : {}),
          }))
          break
        case 'heading':
          out.push(new Paragraph({ heading: HEADING[node.attrs?.level] ?? HeadingLevel.HEADING_1, alignment, children: inline(node.content) }))
          break
        case 'bulletList':
        case 'orderedList': {
          const level = context.list ? context.list.level + 1 : 0
          const ordered = node.type === 'orderedList'
          const instance = ordered ? (numberedInstance += 1) : 0
          for (const item of node.content ?? []) {
            let first = true
            for (const child of item.content ?? []) {
              if (child.type === 'bulletList' || child.type === 'orderedList') {
                out.push(...blocks([child], { ...context, list: { reference: ordered ? NUMBER_REFERENCE : BULLET_REFERENCE, level, instance } }))
              } else if (first) {
                out.push(...blocks([child], { ...context, list: { reference: ordered ? NUMBER_REFERENCE : BULLET_REFERENCE, level, instance } }))
                first = false
              } else {
                // A second paragraph inside one list item continues without a new bullet.
                out.push(...blocks([child], { ...context, list: undefined }))
              }
            }
          }
          break
        }
        case 'blockquote':
          out.push(...blocks(node.content, { ...context, quote: true }))
          break
        case 'horizontalRule':
          out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'C9B6D6', space: 1 } }, children: [] }))
          break
        case 'image':
          out.push(...picture(node, context))
          break
        case 'table':
          // Word allows a table inside a cell, but the blog does not: write its words instead.
          if (context.cell) {
            out.push(...flattenTable(node, context))
          } else {
            // Word joins two tables that touch into one, so an empty line keeps them apart.
            if (out[out.length - 1] instanceof Table) out.push(new Paragraph({ children: [] }))
            out.push(...table(node))
          }
          break
        default:
          break
      }
    }
    return out
  }

  const webAddress = `${origin}/blog/${post.slug}`
  const status = post.status === 'published' ? (post.hiddenAt ? 'Published (hidden from the blog)' : 'Published') : 'Draft'
  const detail = (label, value) => new Paragraph({
    spacing: { after: 40 },
    children: [new TextRun({ text: `${label}: `, bold: true, color: '675E68', size: 18 }), new TextRun({ text: value, color: '675E68', size: 18 })],
  })

  const levels = (format, text) => Array.from({ length: 9 }, (_, level) => ({
    level,
    format,
    text: typeof text === 'function' ? text(level) : text,
    alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
  }))

  const document = new Document({
    creator: post.author?.displayName ?? 'Blog author',
    title: post.title,
    description: post.summary || post.excerpt || '',
    numbering: {
      config: [
        { reference: BULLET_REFERENCE, levels: levels(LevelFormat.BULLET, (level) => ['•', '◦', '▪'][level % 3]) },
        { reference: NUMBER_REFERENCE, levels: levels(LevelFormat.DECIMAL, (level) => `%${level + 1}.`) },
      ],
    },
    styles: {
      default: { document: { run: { font: 'Calibri', size: 24 } } },
      paragraphStyles: [{
        // Word's own style for the line under a picture; the importer reads it back as the picture's caption.
        id: CAPTION_STYLE,
        name: 'Caption',
        basedOn: 'Normal',
        next: 'Normal',
        quickFormat: true,
        run: { italics: true, size: 18, color: '675E68' },
        paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 60, after: 200 } },
      }],
    },
    sections: [{
      // US Letter with one-inch margins, so the text column is the 6.5 inches that picture and table widths assume.
      properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
      children: [
        new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(post.title)] }),
        detail('Author', post.author?.displayName ?? '—'),
        detail('Status', status),
        detail('Web address', webAddress),
        detail('Categories', post.tags?.map((tag) => tag.name).join(', ') || 'General'),
        detail('First published', formatDate(post.publishedAt)),
        detail('Last updated', formatDate(post.updatedAt)),
        detail('Exported', formatDate(new Date().toISOString())),
        ...(post.excerpt ? [detail('Card summary', post.excerpt)] : []),
        new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D0B366', space: 1 } }, spacing: { after: 240 }, children: [] }),
        ...blocks(post.content?.content),
      ],
    }],
  })

  return Packer.toBlob(document)
}

/**
 * Downloads a post as a .docx in the browser.
 *
 * @param {object} post A full post from the admin API.
 * @returns {Promise<void>}
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function downloadPostDocx(post) {
  const blob = await buildPostDocx(post, { origin: window.location.origin })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = docxFileName(post.title)
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
