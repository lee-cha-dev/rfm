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
})
