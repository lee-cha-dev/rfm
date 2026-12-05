// @vitest-environment node
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { buildPostDocx, docxFileName } from '../utils/postDocx.js'

const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)) } : {}) })
const p = (...content) => ({ type: 'paragraph', content })

describe('postDocx', () => {
  it('names files safely', () => {
    expect(docxFileName('Flu shots: what/to "know"?')).toBe('Flu shots whatto know.docx')
    expect(docxFileName('')).toBe('Blog post.docx')
  })

  it('exports the title, details, formatting, links, and lists into a valid .docx', async () => {
    const post = {
      title: 'Flu shots', slug: 'seasonal-health/flu-shots', status: 'published', hiddenAt: '2026-12-02T00:00:00.000Z',
      publishedAt: '2026-12-01T15:00:00.000Z', updatedAt: '2026-12-03T18:30:00.000Z', excerpt: 'Short summary',
      author: { displayName: 'Ro Henry' }, tags: [{ name: 'Seasonal Health' }],
      content: { type: 'doc', content: [
        p(t('Bold', 'bold'), t(' and '), t('site', { type: 'link', attrs: { href: '/blog' } })),
        { type: 'heading', attrs: { level: 2 }, content: [t('Heading two')] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('Bullet item'))] }] },
        { type: 'orderedList', content: [{ type: 'listItem', content: [p(t('Numbered item'))] }] },
      ] },
    }
    const blob = await buildPostDocx(post, { origin: 'https://rosfamilyclinic.com' })
    // fflate ships with docx; it unzips the package so the XML can be inspected.
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    const xml = strFromU8(files['word/document.xml'])
    const rels = strFromU8(files['word/_rels/document.xml.rels'])

    for (const text of ['Flu shots', 'Ro Henry', 'Published (hidden from the blog)', 'https://rosfamilyclinic.com/blog/seasonal-health/flu-shots', 'Seasonal Health', 'Short summary', 'Heading two', 'Bullet item', 'Numbered item']) {
      expect(xml).toContain(text)
    }
    expect(xml).toMatch(/<w:b\/>.*?Bold/s)
    expect(xml).toContain('<w:pStyle w:val="Heading1"/>')
    expect((xml.match(/<w:numId /g) ?? []).length).toBe(2)
    expect(rels).toContain('https://rosfamilyclinic.com/blog')
  })

  const cell = (type, attrs, ...content) => ({ type, attrs: { colspan: 1, rowspan: 1, colwidth: null, background: null, verticalAlign: 'top', ...attrs }, content })
  const row = (...content) => ({ type: 'tableRow', content })
  const exportBody = async (content, options = {}) => {
    const post = { title: 'Tables and pictures', slug: 'general/tables', status: 'draft', tags: [], content: { type: 'doc', content } }
    const blob = await buildPostDocx(post, { origin: 'https://rosfamilyclinic.com', ...options })
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    return { files, xml: strFromU8(files['word/document.xml']), rels: strFromU8(files['word/_rels/document.xml.rels']) }
  }

  it('exports tables with header rows, merged cells, shading, widths, and the chosen borders', async () => {
    const { xml } = await exportBody([
      { type: 'table', attrs: { borders: 'rows', banded: false, width: 'full', align: 'center' }, content: [
        row(cell('tableHeader', { colspan: 2, colwidth: [200, 300], background: 'gold' }, p(t('Visit types')))),
        row(cell('tableCell', { rowspan: 2, colwidth: [200], verticalAlign: 'middle' }, p(t('Yearly'))), cell('tableCell', { colwidth: [300] }, p(t('Blood pressure')))),
        row(cell('tableCell', { colwidth: [300] }, p(t('Weight')))),
      ] },
      { type: 'table', attrs: { borders: 'none', banded: false, width: 'fit', align: 'left' }, content: [
        row(cell('tableCell', {}, p(t('No widths'))), cell('tableCell', {}, { type: 'table', content: [row(cell('tableCell', {}, p(t('Nested words'))))] })),
      ] },
    ])
    const [first, second] = xml.split('<w:tbl>').slice(1)

    expect(xml.match(/<w:tbl>/g)).toHaveLength(2)
    expect(first).toContain('<w:tblW w:type="pct" w:w="5000"/>')
    expect(first).toContain('<w:jc w:val="center"/>')
    expect(first).toContain('<w:gridCol w:w="3000"/><w:gridCol w:w="4500"/>')
    expect(first).toMatch(/<w:tblLook w:firstRow="true"/)
    expect(first).toMatch(/<w:insideH w:val="single"[^>]*\/><w:insideV w:val="none"/)
    // The header row repeats on each page, spans both columns, is shaded gold, and is bold.
    expect(first).toMatch(/<w:trPr><w:tblHeader\/><\/w:trPr><w:tc><w:tcPr>.*?<w:gridSpan w:val="2"\/><w:shd w:fill="F3E6BD"[^>]*\/><\/w:tcPr><w:p><w:r><w:rPr><w:b\/>/)
    expect(first).toContain('<w:vMerge w:val="restart"/><w:vAlign w:val="center"/>')
    expect(first).toContain('<w:vMerge w:val="continue"/>')
    // An empty line keeps the two tables from joining in Word.
    expect(first).toMatch(/<\/w:tbl><w:p\/?>/)

    expect(second).not.toContain('<w:tblW w:type="pct"')
    expect(second).toMatch(/<w:tblLook w:firstRow="false"/)
    expect(second).toMatch(/<w:top w:val="none"/)
    expect(second).toContain('<w:gridCol w:w="4680"/><w:gridCol w:w="4680"/>')
    expect(second).toContain('Nested words')
  })

  it('embeds pictures it is given, with their size, place, alt text, link, and caption', async () => {
    const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (char) => char.charCodeAt(0))
    const image = (attrs) => ({ type: 'image', attrs: { alt: '', caption: '', width: 100, align: 'center', wrap: false, frame: 'none', href: null, naturalWidth: null, naturalHeight: null, ...attrs } })
    const asked = []
    const { files, xml, rels } = await exportBody([
      image({ src: '/api/images/aaaa', alt: 'A nurse & a patient', caption: 'At the clinic', width: 50, href: '/services' }),
      image({ src: '/api/images/bbbb', width: 25, align: 'left', wrap: true }),
      { type: 'table', content: [row(cell('tableCell', { colwidth: [312] }, image({ src: '/api/images/aaaa', width: 100 })), cell('tableCell', { colwidth: [312] }, p(t('Beside it'))))] },
    ], {
      loadImage: async (src) => {
        asked.push(src)
        return { bytes: PNG, type: 'png', width: 400, height: 200 }
      },
    })

    // Each picture is loaded once, however often it is used.
    expect(asked.sort()).toEqual(['/api/images/aaaa', '/api/images/bbbb'])
    expect(Object.keys(files).filter((path) => path.startsWith('word/media/'))).toEqual(['word/media/image1.png'])
    expect(files['word/media/image1.png']).toEqual(PNG)

    // Half of the 6.5 inch column, keeping the 2:1 shape: 312 × 156 pixels, in EMU.
    expect(xml).toMatch(/<w:jc w:val="center"\/><\/w:pPr><w:r><w:drawing><wp:inline[^>]*><wp:extent cx="2971800" cy="1485900"\/>/)
    expect(xml).toContain('descr="A nurse &amp; a patient"')
    expect(rels).toContain('Target="https://rosfamilyclinic.com/services"')
    expect(xml).toMatch(/<w:pStyle w:val="Caption"\/><\/w:pPr><w:r><w:t[^>]*>At the clinic/)
    // Text flows around the second picture, which floats at the left.
    expect(xml).toMatch(/<wp:anchor.*?<wp:align>left<\/wp:align>.*?<wp:extent cx="1485900" cy="742950"\/>.*?<wp:wrapSquare/)
    // In a table cell, the width is a share of the cell.
    expect(xml).toMatch(/<w:tc>.*?<wp:extent cx="2971800" cy="1485900"\/>.*?<\/w:tc>/)
  })

  it('writes a line of text for a picture it cannot load, and never fails because of one', async () => {
    const image = (attrs) => ({ type: 'image', attrs: { src: '/api/images/aaaa', alt: '', caption: '', width: 100, align: 'center', wrap: false, frame: 'none', href: null, ...attrs } })
    const content = [image({ alt: 'The front desk' }), image({ src: '/api/images/bbbb', caption: 'Only a caption' }), image({ src: '/api/images/cccc' })]

    // Node has no canvas to redraw pictures with, so the built-in loader gives nothing.
    const plain = await exportBody(content)
    expect(plain.xml).toMatch(/<w:i\/>.*?\[Picture: The front desk\]/)
    expect(plain.xml).toContain('[Picture: Only a caption]')
    expect(plain.xml).toContain('[Picture]')
    expect(Object.keys(plain.files).some((path) => path.startsWith('word/media/'))).toBe(false)

    const failing = await exportBody(content, {
      loadImage: async (src) => {
        if (src.endsWith('aaaa')) throw new Error('offline')
        return src.endsWith('bbbb') ? { bytes: new Uint8Array(), type: 'png', width: 1, height: 1 } : { bytes: new Uint8Array([1]), type: 'webp', width: 1, height: 1 }
      },
    })
    expect(failing.xml).toContain('[Picture: The front desk]')
    expect(Object.keys(failing.files).some((path) => path.startsWith('word/media/'))).toBe(false)
  })
})
