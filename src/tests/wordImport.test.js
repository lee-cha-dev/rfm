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
    expect(result.report).toMatchObject({ images: 1, tables: 1 })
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
      p(t('Cell A')),
      p(t('Cell B')),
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
