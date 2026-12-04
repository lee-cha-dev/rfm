/**
 * Exports a blog post to a Word document (.docx) for backups. The "docx"
 * library is loaded only when an author downloads, so it never adds weight to
 * the public site. The document carries the post's title, a details block
 * (author, status, dates, web address, categories, summary), and the body with
 * its headings, bold/italic/underline/strikethrough, links, bulleted and
 * numbered lists (with nesting), quotes, divider lines, alignment, and tabs.
 */

const BULLET_REFERENCE = 'blog-bullets'
const NUMBER_REFERENCE = 'blog-numbers'

function formatDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
}

function absoluteUrl(href, origin) {
  return href.startsWith('/') ? `${origin}${href}` : href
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
 * @param {{origin: string}} options The site origin, for absolute links and the web address.
 * @returns {Promise<Blob>} The Word document.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export async function buildPostDocx(post, { origin }) {
  const docx = await import('docx')
  const {
    AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, LevelFormat,
    Packer, Paragraph, Tab, TextRun,
  } = docx

  const ALIGN = { center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }
  const HEADING = { 2: HeadingLevel.HEADING_1, 3: HeadingLevel.HEADING_2, 4: HeadingLevel.HEADING_3 }
  let numberedInstance = 0

  function runOptions(node, extra = {}) {
    const marks = new Set((node.marks ?? []).map((mark) => mark.type))
    const children = []
    node.text.split('\t').forEach((piece, index) => {
      if (index > 0) children.push(new Tab())
      if (piece) children.push(piece)
    })
    return {
      bold: marks.has('bold') || undefined,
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

  function blocks(nodes = [], context = {}) {
    const out = []
    for (const node of nodes) {
      const alignment = ALIGN[node.attrs?.textAlign]
      switch (node.type) {
        case 'paragraph':
          out.push(new Paragraph({
            alignment,
            children: inline(node.content, { italics: context.quote }),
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
    },
    sections: [{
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
