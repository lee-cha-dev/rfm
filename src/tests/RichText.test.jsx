import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import RichText from '../components/base/RichText.jsx'

describe('RichText', () => {
  it('renders headings, alignment, marks, nested lists, quotes, links, and tabs', () => {
    const document = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 3, textAlign: 'center' }, content: [{ type: 'text', text: 'Sub' }] },
        { type: 'paragraph', content: [
          { type: 'text', text: '\tIndented ' },
          { type: 'text', text: 'all', marks: [{ type: 'bold' }, { type: 'italic' }, { type: 'underline' }, { type: 'strike' }] },
          { type: 'hardBreak' },
          { type: 'text', text: 'site', marks: [{ type: 'link', attrs: { href: '/blog' } }, { type: 'bold' }] },
          { type: 'text', text: ' and ' },
          { type: 'text', text: 'web', marks: [{ type: 'link', attrs: { href: 'https://example.com' } }] },
        ] },
        { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'three' }] },
          { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'nested' }] }] }] },
        ] }] },
        { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Quoted' }] }] },
        { type: 'horizontalRule' },
      ],
    }
    const { container } = render(<MemoryRouter><RichText document={document} /></MemoryRouter>)

    expect(screen.getByRole('heading', { level: 3, name: 'Sub' })).toHaveClass('rich-text__align--center')
    expect(container.querySelector('strong > em > u > s, s')).toHaveTextContent('all')
    expect(container.querySelector('p').textContent.startsWith('\tIndented')).toBe(true)
    expect(screen.getByRole('link', { name: 'site' })).toHaveAttribute('href', '/blog')
    expect(screen.getByRole('link', { name: 'site' }).querySelector('strong')).not.toBeNull()
    expect(screen.getByRole('link', { name: /web/ })).toHaveAttribute('target', '_blank')
    expect(container.querySelector('ol')).toHaveAttribute('start', '3')
    expect(container.querySelector('ol li ul li')).toHaveTextContent('nested')
    expect(container.querySelector('blockquote')).toHaveTextContent('Quoted')
    expect(container.querySelector('hr')).not.toBeNull()
  })

  it('renders stored pictures with their size, position, caption, and link, and ignores others', () => {
    const src = `/api/images/${'a'.repeat(32)}`
    const document = {
      type: 'doc',
      content: [
        { type: 'image', attrs: { src, alt: 'The front desk', caption: 'Our desk', width: 50, align: 'right', wrap: true, frame: 'shadow', href: 'https://example.com', naturalWidth: 1600, naturalHeight: 900 } },
        { type: 'image', attrs: { src } },
        { type: 'image', attrs: { src: 'https://elsewhere.example/pixel.gif' } },
      ],
    }
    const { container } = render(<MemoryRouter><RichText document={document} /></MemoryRouter>)

    const figures = container.querySelectorAll('figure')
    expect(figures).toHaveLength(2)
    expect(figures[0]).toHaveClass('rich-text__figure--right', 'rich-text__figure--wrap', 'rich-text__figure--shadow')
    expect(figures[0].style.getPropertyValue('--figure-width')).toBe('50%')
    expect(screen.getByRole('img', { name: 'The front desk' })).toHaveAttribute('width', '1600')
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://example.com')
    expect(figures[0].querySelector('figcaption')).toHaveTextContent('Our desk')
    // Defaults: centered, full width, decorative when no description was given.
    expect(figures[1]).toHaveClass('rich-text__figure--center')
    expect(figures[1].style.getPropertyValue('--figure-width')).toBe('100%')
    expect(figures[1].querySelector('img')).toHaveAttribute('alt', '')
  })

  it('renders tables with header cells, merged cells, shading, and column widths', () => {
    const cell = (type, text, attrs) => ({ type, ...(attrs ? { attrs } : {}), content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
    const document = {
      type: 'doc',
      content: [{
        type: 'table',
        attrs: { borders: 'rows', banded: true },
        content: [
          { type: 'tableRow', content: [cell('tableHeader', 'Age', { colwidth: [100] }), cell('tableHeader', 'Vaccine', { colwidth: [300] })] },
          { type: 'tableRow', content: [cell('tableHeader', 'Adults'), cell('tableCell', 'Flu shot', { background: 'gold', verticalAlign: 'middle' })] },
          { type: 'tableRow', content: [cell('tableCell', 'Call us', { colspan: 2 })] },
        ],
      }],
    }
    const { container } = render(<MemoryRouter><RichText document={document} /></MemoryRouter>)

    const table = screen.getByRole('table')
    expect(table).toHaveAttribute('data-borders', 'rows')
    expect(table).toHaveAttribute('data-banded', 'true')
    expect([...container.querySelectorAll('col')].map((col) => col.style.width)).toEqual(['25%', '75%'])
    expect(screen.getByRole('columnheader', { name: 'Vaccine' })).toHaveAttribute('scope', 'col')
    expect(screen.getByRole('rowheader', { name: 'Adults' })).toHaveAttribute('scope', 'row')
    const shaded = screen.getByRole('cell', { name: 'Flu shot' })
    expect(shaded).toHaveAttribute('data-vertical-align', 'middle')
    expect(shaded.style.backgroundColor).not.toBe('')
    expect(screen.getByRole('cell', { name: 'Call us' })).toHaveAttribute('colspan', '2')
  })
})
