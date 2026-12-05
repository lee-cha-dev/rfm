import { getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { buildPostDocx } from '../utils/postDocx.js'
import { extractPostMetadata, matchCategories } from '../utils/postMetadata.js'
import { importPostFile } from '../utils/wordImport.js'

const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)) } : {}) })
const p = (...content) => ({ type: 'paragraph', content })
const h = (level, text) => ({ type: 'heading', attrs: { level }, content: [t(text)] })
const item = (...content) => ({ type: 'listItem', content })
const fileOf = (bytes, name) => new File([bytes], name)
const cell = (type, attrs, ...content) => ({ type, attrs: { colspan: 1, rowspan: 1, colwidth: null, background: null, verticalAlign: 'top', ...attrs }, content })
const row = (...content) => ({ type: 'tableRow', content })
const table = (attrs, ...content) => ({ type: 'table', attrs: { borders: 'all', banded: false, width: 'full', align: 'left', ...attrs }, content })
const image = (attrs) => ({ type: 'image', attrs: { alt: '', caption: '', width: 100, align: 'center', wrap: false, frame: 'none', href: null, naturalWidth: null, naturalHeight: null, ...attrs } })

// A real 1×1 PNG.
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (char) => char.charCodeAt(0))

const TAGS = [
  { id: 1, name: 'General', slug: 'general' },
  { id: 4, name: "Men's Health", slug: 'mens-health' },
  { id: 5, name: 'Seasonal Health', slug: 'seasonal-health' },
]

describe('importing a file made by "Download as Word"', () => {
  it('reads the details block into fields and returns the body exactly as it was written', async () => {
    const content = {
      type: 'doc',
      content: [
        { type: 'blockquote', content: [
          p(t('The short version', 'bold')),
          { type: 'bulletList', content: [item(p(t('Test early.'))), item(p(t('Rest.')))] },
        ] },
        p(t('Plain, '), t('bold', 'bold'), t(', '), t('italic', 'italic'), t(', '), t('under', 'underline'), t(', '), t('struck', 'strike'), t(', and a '),
          t('link', { type: 'link', attrs: { href: 'https://www.cdc.gov/flu' } }), t('.')),
        h(2, 'Section'),
        h(3, 'Subsection'),
        h(4, 'Small heading'),
        { type: 'bulletList', content: [
          item(p(t('Outer')), { type: 'orderedList', content: [item(p(t('First'))), item(p(t('Second')))] }),
          item(p(t('Outer two'))),
        ] },
        { type: 'orderedList', content: [item(p(t('Step one'))), item(p(t('Step two')))] },
        { type: 'horizontalRule' },
        { type: 'paragraph', attrs: { textAlign: 'center' }, content: [t('Centered')] },
        p(t('Line one'), { type: 'hardBreak' }, t('Line\ttwo')),
      ],
    }
    const post = {
      title: 'Flu, COVID, RSV, or a Cold?',
      slug: 'seasonal-health/flu-covid-rsv-or-a-cold',
      status: 'published',
      publishedAt: '2026-12-01T15:00:00.000Z',
      updatedAt: '2026-12-03T18:30:00.000Z',
      excerpt: 'How to tell them apart and when to call.',
      author: { displayName: 'Roberta Henry, APRN' },
      tags: [{ name: 'Seasonal Health' }, { name: "Men's Health" }],
      content,
    }
    const blob = await buildPostDocx(post, { origin: 'https://rosfamilyclinic.com' })

    const result = await importPostFile(fileOf(new Uint8Array(await blob.arrayBuffer()), 'Flu.docx'))

    expect(result.metadata).toMatchObject({
      title: 'Flu, COVID, RSV, or a Cold?',
      author: 'Roberta Henry, APRN',
      status: 'Published',
      categories: ['Seasonal Health', "Men's Health"],
      excerpt: 'How to tell them apart and when to call.',
      webAddress: 'https://rosfamilyclinic.com/blog/seasonal-health/flu-covid-rsv-or-a-cold',
    })
    expect(result.content).toEqual(content)
    expect(matchCategories(result.metadata, TAGS)).toEqual({ tagIds: [4, 5], matched: ['Seasonal Health', "Men's Health"], unknown: [] })
  })

  it('removes quotes wrapped around the title', async () => {
    const blob = await buildPostDocx({
      title: '"Ticks in Arkansas"', slug: 'general/ticks', status: 'draft', author: { displayName: 'Lee Charles' }, tags: [],
      content: { type: 'doc', content: [p(t('Body.'))] },
    }, { origin: 'http://localhost:5173' })
    const result = await importPostFile(fileOf(new Uint8Array(await blob.arrayBuffer()), 'Ticks.docx'))
    expect(result.metadata).toMatchObject({ title: 'Ticks in Arkansas', author: 'Lee Charles', categories: ['General'] })
    expect(result.content.content).toEqual([p(t('Body.'))])
  })
})

// A .docx as Microsoft Word writes it: localized style ids, list numbering
// from numbering.xml, a HYPERLINK field, character styles, tracked changes,
// a table, and a picture.
function wordDocx() {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
  const styles = `<?xml version="1.0"?><w:styles ${W}>
    <w:style w:type="paragraph" w:styleId="Titel"><w:name w:val="Title"/></w:style>
    <w:style w:type="paragraph" w:styleId="berschrift1"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="berschrift2"><w:name w:val="heading 2"/><w:basedOn w:val="berschrift1"/></w:style>
    <w:style w:type="paragraph" w:styleId="Zitat"><w:name w:val="Quote"/><w:rPr><w:i/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:pPr><w:numPr><w:numId w:val="7"/></w:numPr></w:pPr></w:style>
    <w:style w:type="character" w:styleId="Fett"><w:name w:val="Strong"/><w:rPr><w:b/></w:rPr></w:style>
  </w:styles>`
  const numbering = `<?xml version="1.0"?><w:numbering ${W}>
    <w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="lowerLetter"/></w:lvl></w:abstractNum>
    <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>
    <w:num w:numId="3"><w:abstractNumId w:val="0"/></w:num>
    <w:num w:numId="7"><w:abstractNumId w:val="1"/></w:num>
  </w:numbering>`
  const run = (text, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`
  const para = (inner, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inner}</w:p>`
  const document = `<?xml version="1.0"?><w:document ${W}><w:body>
    ${para(run('Annual Wellness Visits'), '<w:pStyle w:val="Titel"/>')}
    ${para(run('Author: Roberta Henry, APRN'))}
    ${para(run('Categories: Seasonal Health, Podiatry'))}
    ${para(run('Summary: What Medicare covers each year.'))}
    ${para('')}
    ${para(run('Why it matters'), '<w:pStyle w:val="berschrift1"/>')}
    ${para(run('Covered ') + `<w:r><w:rPr><w:rStyle w:val="Fett"/></w:rPr><w:t>once a year</w:t></w:r>` + run(' by ') +
      '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> HYPERLINK "https://www.medicare.gov/" \\o "tip" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' +
      run('Medicare', '<w:rStyle w:val="Hyperlink"/><w:u w:val="single"/>') + '<w:r><w:fldChar w:fldCharType="end"/></w:r>' +
      '<w:del w:id="1"><w:r><w:delText>deleted</w:delText></w:r></w:del>' +
      '<w:ins w:id="2"><w:r><w:t>.</w:t></w:r></w:ins>' +
      '<w:r><w:drawing/></w:r>', '<w:jc w:val="both"/>')}
    ${para(run('What to bring'), '<w:pStyle w:val="berschrift2"/>')}
    ${para(run('Your medications'), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr>')}
    ${para(run('Doses'), '<w:numPr><w:ilvl w:val="1"/><w:numId w:val="3"/></w:numPr>')}
    ${para(run('Your card'), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr>')}
    ${para(run('A bullet from a list style'), '<w:pStyle w:val="ListBullet"/>')}
    ${para(run('Prevention is the point.'), '<w:pStyle w:val="Zitat"/>')}
    <w:tbl><w:tr><w:tc>${para(run('Cell A'))}</w:tc><w:tc>${para(run('Cell B'))}</w:tc></w:tr></w:tbl>
    ${para(run('Hidden note', '<w:vanish/>') + run('Done', '<w:strike/>'))}
    <w:sectPr/>
  </w:body></w:document>`
  return zipSync({
    '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
    '_rels/.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': strToU8(document),
    'word/styles.xml': strToU8(styles),
    'word/numbering.xml': strToU8(numbering),
  })
}

describe('importing a Word-authored .docx', () => {
  it('maps Word styles, numbering, fields, and character styles onto the blog editor', async () => {
    const result = await importPostFile(fileOf(wordDocx(), 'Wellness.docx'))

    expect(result.metadata).toEqual({
      title: 'Annual Wellness Visits',
      author: 'Roberta Henry, APRN',
      categories: ['Seasonal Health', 'Podiatry'],
      excerpt: 'What Medicare covers each year.',
    })
    expect(matchCategories(result.metadata, TAGS)).toMatchObject({ tagIds: [5], unknown: ['Podiatry'] })
    // The table is kept as a table, so nothing is counted as flattened; the empty drawing is left out.
    expect(result.report).toEqual({ images: 1, tables: 0, notes: 0, comments: 0, picturesKept: 0, tablesTooLarge: 0 })
    expect(result.pictures).toEqual([])
    expect(result.content.content).toEqual([
      h(2, 'Why it matters'),
      { type: 'paragraph', attrs: { textAlign: 'justify' }, content: [
        t('Covered '), t('once a year', 'bold'), t(' by '),
        t('Medicare', { type: 'link', attrs: { href: 'https://www.medicare.gov/' } }), t('.'),
      ] },
      h(3, 'What to bring'),
      { type: 'orderedList', content: [
        item(p(t('Your medications')), { type: 'orderedList', content: [item(p(t('Doses')))] }),
        item(p(t('Your card'))),
      ] },
      { type: 'bulletList', content: [item(p(t('A bullet from a list style')))] },
      { type: 'blockquote', content: [p(t('Prevention is the point.'))] },
      table({}, row(cell('tableCell', {}, p(t('Cell A'))), cell('tableCell', {}, p(t('Cell B'))))),
      p(t('Done', 'strike')),
    ])
  })

  it('explains files it cannot read', async () => {
    await expect(importPostFile(fileOf(strToU8('not a zip'), 'broken.docx'))).rejects.toThrow(/not a Word document/)
    await expect(importPostFile(fileOf(strToU8('x'), 'photo.png'))).rejects.toThrow(/Upload a Word file/)
    await expect(importPostFile(fileOf(new Uint8Array(8).fill(0xd0), 'old.doc'))).rejects.toThrow(/could not be read/)
  })
})

describe('importing Markdown and text', () => {
  it('reads front matter and Markdown formatting', async () => {
    const markdown = [
      '---',
      'title: "Ticks in Arkansas: What to Know"',
      'excerpt: Which ticks live here.',
      'categories: general',
      'draft: true',
      '---',
      '> **The short version**',
      '> - Check for ticks.',
      '',
      'Pull it *straight* out. See the [CDC](https://www.cdc.gov/ticks).',
      '',
      '## Prevention',
      '',
      '1. Permethrin',
      '   - On clothes',
      '2. Repellent',
    ].join('\n')

    const result = await importPostFile(fileOf(strToU8(markdown), 'ticks.md'))

    expect(result.metadata).toEqual({ title: 'Ticks in Arkansas: What to Know', excerpt: 'Which ticks live here.', categories: ['general'] })
    expect(result.content.content).toEqual([
      { type: 'blockquote', content: [p(t('The short version', 'bold')), { type: 'bulletList', content: [item(p(t('Check for ticks.')))] }] },
      p(t('Pull it '), t('straight', 'italic'), t(' out. See the '), t('CDC', { type: 'link', attrs: { href: 'https://www.cdc.gov/ticks' } }), t('.')),
      h(2, 'Prevention'),
      { type: 'orderedList', content: [item(p(t('Permethrin')), { type: 'bulletList', content: [item(p(t('On clothes')))] }), item(p(t('Repellent')))] },
    ])
  })
})

describe('files without a details block', () => {
  it('uses a short first line as the title, but not an opening sentence', async () => {
    const titled = await importPostFile(fileOf(strToU8('Flu Season Tips\nWash your hands.\nStay home when sick.'), 'tips.txt'))
    expect(titled.metadata).toEqual({ title: 'Flu Season Tips' })
    expect(titled.content.content).toEqual([p(t('Wash your hands.')), p(t('Stay home when sick.'))])

    const untitled = await importPostFile(fileOf(strToU8('Wash your hands.\nStay home when sick.'), 'tips.txt'))
    expect(untitled.metadata).toEqual({})
    expect(untitled.content.content).toHaveLength(2)
  })
})

describe('finding the details block', () => {
  const blocks = (...lines) => lines.map((line) => (typeof line === 'string' ? p(t(line)) : line))

  it('takes a heading or first line as the title only when details follow it', () => {
    expect(extractPostMetadata(blocks(h(2, 'My post'), 'Author: Ro', 'Body.'))).toMatchObject({
      found: true, metadata: { title: 'My post', author: 'Ro' }, blocks: [p(t('Body.'))],
    })
    expect(extractPostMetadata(blocks('My post', 'Author: Ro', 'Category: General', 'Body.')).metadata).toEqual({ title: 'My post', author: 'Ro', categories: ['General'] })
    // A single "Label:" line under a plain paragraph is ordinary writing.
    expect(extractPostMetadata(blocks('Intro line', 'Summary: not a header', 'Body.')).found).toBe(false)
  })

  it('leaves ordinary writing alone', () => {
    const body = blocks('Note: bring your card.', 'We open at 8.')
    expect(extractPostMetadata(body)).toEqual({ found: false, metadata: {}, blocks: body })
  })

  it('reads several details from one paragraph split by line breaks', () => {
    const header = { type: 'paragraph', content: [t('Author: Ro'), { type: 'hardBreak' }, t('Card summary: Short.')] }
    expect(extractPostMetadata([h(2, 'Title'), header, p(t('Body'))]).metadata).toEqual({ title: 'Title', author: 'Ro', excerpt: 'Short.' })
  })

  it('reads categories from the web address when none are listed', () => {
    expect(matchCategories({ webAddress: 'https://x.test/blog/mens-health/some-post' }, TAGS)).toMatchObject({ tagIds: [4] })
  })
})

// A small .docx made by hand: the body XML plus any pictures and their relationships.
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
  + 'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
  + 'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:v="urn:schemas-microsoft-com:vml"'
const wRun = (text, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`
const wPara = (inner, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inner}</w:p>`
const wCell = (inner, tcPr = '') => `<w:tc>${tcPr ? `<w:tcPr>${tcPr}</w:tcPr>` : ''}${inner}</w:tc>`

function docxOf(body, { relationships = '', media = {} } = {}) {
  const files = {
    '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
    'word/document.xml': strToU8(`<?xml version="1.0"?><w:document ${NS}><w:body>${body}<w:sectPr/></w:body></w:document>`),
    'word/_rels/document.xml.rels': strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships}</Relationships>`),
  }
  for (const [path, bytes] of Object.entries(media)) files[path] = bytes
  return zipSync(files)
}

const imageRel = (id, target) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${target}"/>`
const blip = (id) => `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="${id}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic>`
const inlinePicture = (id, { cx = 2971800, descr = '' } = {}) => '<w:r><w:drawing><wp:inline>'
  + `<wp:extent cx="${cx}" cy="1000000"/><wp:docPr id="1" name="Picture 1"${descr ? ` descr="${descr}"` : ''}/>${blip(id)}</wp:inline></w:drawing></w:r>`

describe('importing tables from a .docx', () => {
  it('keeps header rows, merged cells, shading, widths, alignment, and formatting inside cells', async () => {
    const body = wPara(wRun('Opening line.')) + `<w:tbl>
      <w:tblPr><w:jc w:val="center"/><w:tblLook w:val="04A0"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="4500"/><w:gridCol w:w="1500"/></w:tblGrid>
      <w:tr>
        ${wCell(wPara(wRun('Visit', '<w:b/>')), '<w:shd w:val="clear" w:color="auto" w:fill="D9E2F3"/>')}
        ${wCell(wPara(wRun('What happens', '<w:b/>')), '<w:gridSpan w:val="2"/><w:vAlign w:val="center"/>')}
      </w:tr>
      <w:tr>
        ${wCell(wPara(wRun('Yearly')), '<w:vMerge w:val="restart"/>')}
        ${wCell(wPara(wRun('Blood ') + wRun('pressure', '<w:i/>')))}
        ${wCell(wPara(''), '<w:vAlign w:val="bottom"/>')}
      </w:tr>
      <w:tr>
        ${wCell(wPara(''), '<w:vMerge/>')}
        ${wCell(wPara(wRun('Bring a list'), '<w:pStyle w:val="ListBullet"/>'))}
        ${wCell(`<w:tbl><w:tr>${wCell(wPara(wRun('Inner one')))}${wCell(wPara(wRun('Inner two')))}</w:tr></w:tbl>${wPara('')}`)}
      </w:tr>
    </w:tbl>` + wPara(wRun('Closing line.'))
    const styles = `<?xml version="1.0"?><w:styles ${NS}><w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/></w:style></w:styles>`
    const zip = docxOf(body, { media: { 'word/styles.xml': strToU8(styles) } })

    const result = await importPostFile(fileOf(zip, 'Table.docx'))

    expect(result.content.content).toEqual([
      p(t('Opening line.')),
      table({ align: 'center' },
        // "Header row" is on in the table's options (bit 0x0020 of 04A0), so the first row is a header; its bold is implied.
        row(
          cell('tableHeader', { colwidth: [200], background: 'blue' }, p(t('Visit'))),
          cell('tableHeader', { colspan: 2, colwidth: [300, 100], verticalAlign: 'middle' }, p(t('What happens'))),
        ),
        row(
          cell('tableCell', { rowspan: 2, colwidth: [200] }, p(t('Yearly'))),
          cell('tableCell', { colwidth: [300] }, p(t('Blood '), t('pressure', 'italic'))),
          cell('tableCell', { colwidth: [100], verticalAlign: 'bottom' }, { type: 'paragraph' }),
        ),
        row(
          cell('tableCell', { colwidth: [300] }, { type: 'bulletList', content: [item(p(t('Bring a list')))] }),
          // A table inside a cell becomes paragraphs, and is counted.
          cell('tableCell', { colwidth: [100] }, p(t('Inner one')), p(t('Inner two'))),
        ),
      ),
      p(t('Closing line.')),
    ])
    expect(result.report).toMatchObject({ tables: 1, tablesTooLarge: 0 })
  })

  it('reads header rows marked on the row, the newer first-row flag, and the borders set on the table', async () => {
    const twoRows = (tblPr, trPr = '') => `<w:tbl><w:tblPr>${tblPr}</w:tblPr>
      <w:tr>${trPr ? `<w:trPr>${trPr}</w:trPr>` : ''}${wCell(wPara(wRun('A')))}</w:tr><w:tr>${wCell(wPara(wRun('B')))}</w:tr></w:tbl>`
    const body = wPara(wRun('Three tables follow.'))
      + twoRows('<w:tblBorders><w:top w:val="single"/><w:bottom w:val="single"/><w:insideH w:val="single"/><w:insideV w:val="nil"/></w:tblBorders><w:tblLook w:firstRow="0" w:val="04A0"/>')
      + wPara(wRun('Between.'))
      + twoRows('<w:jc w:val="right"/><w:tblBorders><w:top w:val="single"/><w:left w:val="single"/><w:insideH w:val="none"/></w:tblBorders><w:tblLook w:firstRow="1"/>')
      + wPara(wRun('Between again.'))
      + twoRows('<w:tblBorders><w:top w:val="none"/></w:tblBorders>', '<w:tblHeader/>')

    const { content } = await importPostFile(fileOf(docxOf(body), 'Tables.docx'))
    const tables = content.content.filter((node) => node.type === 'table')

    expect(tables.map((node) => node.attrs)).toEqual([
      { borders: 'rows', banded: false, width: 'full', align: 'left' },
      { borders: 'outer', banded: false, width: 'full', align: 'right' },
      { borders: 'none', banded: false, width: 'full', align: 'left' },
    ])
    expect(tables.map((node) => node.content.map((tableRow) => tableRow.content[0].type))).toEqual([
      ['tableCell', 'tableCell'],
      ['tableHeader', 'tableCell'],
      ['tableHeader', 'tableCell'],
    ])
  })

  it('turns a table wider than the editor allows into paragraphs and reports it', async () => {
    const cells = Array.from({ length: 21 }, (_, index) => wCell(wPara(wRun(`C${index + 1}`)))).join('')
    const body = wPara(wRun('A very wide table follows.')) + `<w:tbl><w:tr>${cells}</w:tr></w:tbl>`

    const result = await importPostFile(fileOf(docxOf(body), 'Wide.docx'))

    expect(result.content.content).toHaveLength(22)
    expect(result.content.content[1]).toEqual(p(t('C1')))
    expect(result.content.content.some((node) => node.type === 'table')).toBe(false)
    expect(result.report).toMatchObject({ tables: 1, tablesTooLarge: 1 })
  })
})

describe('importing pictures from a .docx', () => {
  it('places a picture after its paragraph text and returns its bytes for uploading', async () => {
    const body = wPara(wRun('First paragraph.'))
      + wPara(wRun('Text before the picture.') + inlinePicture('rId5', { descr: 'A nurse taking blood pressure' }) + wRun(' Text after it.'))
      + wPara(wRun('Last paragraph.'))
    const zip = docxOf(body, { relationships: imageRel('rId5', 'media/image1.png'), media: { 'word/media/image1.png': PNG } })

    const result = await importPostFile(fileOf(zip, 'Picture.docx'))

    expect(result.content.content).toEqual([
      p(t('First paragraph.')),
      p(t('Text before the picture. Text after it.')),
      // 2,971,800 EMU is half of a 6.5 inch column; it shares a left-aligned paragraph with text, so it sits left.
      image({ src: 'import:1', alt: 'A nurse taking blood pressure', width: 50, align: 'left' }),
      p(t('Last paragraph.')),
    ])
    expect(result.pictures).toEqual([{ src: 'import:1', bytes: PNG, type: 'image/png', name: 'image1.png' }])
    expect(result.report).toMatchObject({ images: 0, picturesKept: 1 })
  })

  it('reads alignment, floating pictures, links, captions, old-style pictures, and pictures in table cells', async () => {
    const floating = '<w:r><w:drawing><wp:anchor><wp:positionH relativeFrom="column"><wp:align>right</wp:align></wp:positionH>'
      + `<wp:extent cx="1485900" cy="1000000"/><wp:wrapSquare wrapText="bothSides"/><wp:docPr id="2" name="Picture 2"><a:hlinkClick r:id="rId9"/></wp:docPr>${blip('rId6')}</wp:anchor></w:drawing></w:r>`
    const legacy = '<w:r><w:pict><v:shape style="width:234pt;height:100pt" alt="Clinic sign"><v:imagedata r:id="rId7"/></v:shape></w:pict></w:r>'
    const body = wPara(wRun('Intro.'))
      + wPara(inlinePicture('rId5', { cx: 5943600 }))
      + wPara(wRun('Figure 1: The waiting room'), '<w:pStyle w:val="Caption"/>')
      + wPara(floating + wRun('Wrapped text.'))
      + wPara(legacy, '<w:jc w:val="right"/>')
      + `<w:tbl><w:tblGrid><w:gridCol w:w="4680"/></w:tblGrid><w:tr>${wCell(wPara(inlinePicture('rId5', { cx: 1485900 }), '<w:jc w:val="center"/>'))}</w:tr></w:tbl>`
    const styles = `<?xml version="1.0"?><w:styles ${NS}><w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/><w:rPr><w:i/></w:rPr></w:style></w:styles>`
    const zip = docxOf(body, {
      relationships: imageRel('rId5', 'media/image1.png') + imageRel('rId6', '/word/media/photo.JPG') + imageRel('rId7', 'media/sign.gif')
        + '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.org/" TargetMode="External"/>',
      media: { 'word/media/image1.png': PNG, 'word/media/photo.JPG': PNG, 'word/media/sign.gif': PNG, 'word/styles.xml': strToU8(styles) },
    })

    const result = await importPostFile(fileOf(zip, 'Pictures.docx'))

    expect(result.content.content).toEqual([
      p(t('Intro.')),
      // Alone in a paragraph with no alignment set: centered. The Caption-styled line under it is its caption.
      image({ src: 'import:1', width: 100, align: 'center', caption: 'Figure 1: The waiting room' }),
      p(t('Wrapped text.')),
      image({ src: 'import:2', width: 25, align: 'right', wrap: true, href: 'https://example.org/' }),
      image({ src: 'import:3', width: 50, align: 'right', alt: 'Clinic sign' }),
      // Inside a cell the width is a share of the cell (3.25 inches here), not of the page.
      table({}, row(cell('tableCell', { colwidth: [312] }, image({ src: 'import:4', width: 50, align: 'center' })))),
    ])
    expect(result.pictures.map(({ src, type, name }) => ({ src, type, name }))).toEqual([
      { src: 'import:1', type: 'image/png', name: 'image1.png' },
      { src: 'import:2', type: 'image/jpeg', name: 'photo.JPG' },
      { src: 'import:3', type: 'image/gif', name: 'sign.gif' },
      { src: 'import:4', type: 'image/png', name: 'image1.png' },
    ])
    expect(result.report).toMatchObject({ images: 0, picturesKept: 4 })
  })

  it('leaves out pictures in formats the site cannot use, and counts them', async () => {
    const linked = '<w:r><w:drawing><wp:inline><wp:extent cx="1000" cy="1000"/><wp:docPr id="3" name="Picture 3"/>'
      + '<a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:link="rId8"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
    const body = wPara(wRun('A chart follows.') + inlinePicture('rId5')) + wPara(inlinePicture('rId6')) + wPara(linked) + wPara(wRun('The end.'))
    const zip = docxOf(body, {
      relationships: imageRel('rId5', 'media/image1.emf') + imageRel('rId6', 'media/missing.png')
        + '<Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="file:///C:/photo.png" TargetMode="External"/>',
      media: { 'word/media/image1.emf': PNG },
    })

    const result = await importPostFile(fileOf(zip, 'Chart.docx'))

    expect(result.content.content).toEqual([p(t('A chart follows.')), p(t('The end.'))])
    expect(result.pictures).toEqual([])
    expect(result.report).toMatchObject({ images: 3, picturesKept: 0 })
  })
})

describe('tables and pictures made by "Download as Word"', () => {
  const postOf = (content) => ({
    title: 'Round trip', slug: 'general/round-trip', status: 'draft', author: { displayName: 'Lee Charles' }, tags: [],
    content: { type: 'doc', content },
  })
  const roundTrip = async (content, loadImage) => {
    const blob = await buildPostDocx(postOf(content), { origin: 'https://rosfamilyclinic.com', loadImage })
    return importPostFile(fileOf(new Uint8Array(await blob.arrayBuffer()), 'Round trip.docx'))
  }

  it('come back as the same table', async () => {
    const content = [
      p(t('Before the table.')),
      table({ borders: 'rows', align: 'center' },
        row(cell('tableHeader', { colspan: 2, colwidth: [200, 300], background: 'gold' }, p(t('Visit types')))),
        row(
          cell('tableCell', { rowspan: 2, colwidth: [200], verticalAlign: 'middle', background: 'purple' }, p(t('Yearly'))),
          cell('tableCell', { colwidth: [300] }, p(t('Blood '), t('pressure', 'bold')), { type: 'bulletList', content: [item(p(t('Fasting')))] }),
        ),
        row(cell('tableCell', { colwidth: [300], verticalAlign: 'bottom' }, { type: 'paragraph' })),
      ),
      table({ borders: 'none', align: 'right' }, row(cell('tableCell', { colwidth: [312] }, p(t('One'))), cell('tableCell', { colwidth: [312] }, p(t('Two'))))),
      table({ borders: 'outer' }, row(cell('tableCell', { colwidth: [624] }, p(t('Alone'))))),
      p(t('After the tables.')),
    ]

    const result = await roundTrip(content)

    expect(result.content.content).toEqual(content)
    expect(result.report).toMatchObject({ tables: 0, tablesTooLarge: 0 })
  })

  it('come back as the same pictures, in the same places', async () => {
    const loaded = []
    const loadImage = async (src) => {
      loaded.push(src)
      return src === '/api/images/missing' ? null : { bytes: PNG, type: 'png', width: 200, height: 100 }
    }
    const first = image({ src: '/api/images/aaaa', alt: 'A nurse taking blood pressure', caption: 'Checking blood pressure', width: 50, align: 'right', wrap: true, href: 'https://example.org/visit' })
    const second = image({ src: '/api/images/bbbb', width: 80, align: 'left' })
    const inCell = image({ src: '/api/images/aaaa', alt: 'Small copy', width: 40, align: 'center' })
    const content = [
      p(t('Before the picture.')),
      first,
      p(t('Between the pictures.')),
      second,
      table({}, row(cell('tableCell', { colwidth: [300] }, p(t('Shown here:')), inCell), cell('tableCell', { colwidth: [324] }, p(t('Text'))))),
      image({ src: '/api/images/missing', alt: 'Lost picture' }),
      p(t('After the pictures.')),
    ]

    const result = await roundTrip(content, loadImage)

    expect(loaded.sort()).toEqual(['/api/images/aaaa', '/api/images/bbbb', '/api/images/missing'])
    expect(result.content.content).toEqual([
      content[0],
      { ...first, attrs: { ...first.attrs, src: 'import:1' } },
      content[2],
      { ...second, attrs: { ...second.attrs, src: 'import:2' } },
      table({}, row(cell('tableCell', { colwidth: [300] }, p(t('Shown here:')), { ...inCell, attrs: { ...inCell.attrs, src: 'import:3' } }), cell('tableCell', { colwidth: [324] }, p(t('Text'))))),
      // A picture that could not be loaded for the download is written as a line of text.
      { type: 'paragraph', attrs: { textAlign: 'center' }, content: [t('[Picture: Lost picture]', 'italic')] },
      content[6],
    ])
    expect(result.pictures.map(({ src, type }) => ({ src, type }))).toEqual([
      { src: 'import:1', type: 'image/png' }, { src: 'import:2', type: 'image/png' }, { src: 'import:3', type: 'image/png' },
    ])
    expect(result.pictures[0].bytes).toEqual(PNG)
    expect(result.report).toMatchObject({ images: 0, picturesKept: 3 })
  })
})

describe('importing a Word web page (.htm)', () => {
  it('reads the text, returns no pictures, and reports the pictures it had to leave out', async () => {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>
<p class=MsoTitle>Clinic News</p>
<p class=MsoNormal>Author: Ro Henry</p>
<p class=MsoNormal>Summary: What is new.</p>
<p class=MsoNormal>We moved. <img width=100 height=50 src="News_files/image001.png" alt="The new building"></p>
<p class=MsoNormal>Come and see us.</p>
</body></html>`

    const result = await importPostFile(fileOf(strToU8(html), 'News.htm'), { schema: getSchema([StarterKit]) })

    expect(result.metadata).toMatchObject({ title: 'Clinic News', author: 'Ro Henry', excerpt: 'What is new.' })
    expect(result.content.content).toEqual([p(t('We moved.')), p(t('Come and see us.'))])
    expect(result.pictures).toEqual([])
    expect(result.report).toEqual({ images: 1, tables: 0, notes: 0, comments: 0, picturesKept: 0, tablesTooLarge: 0 })
  })
})
