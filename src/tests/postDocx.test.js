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
})
