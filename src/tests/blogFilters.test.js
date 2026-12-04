import { describe, expect, it } from 'vitest'
import { filterPosts, formatPostDate, slugify } from '../utils/blogFilters.js'

const posts = [
  { id: 1, title: 'Flu shots are here', excerpt: 'Protect your family.', author: { displayName: 'Ro' }, tags: [{ slug: 'seasonal', name: 'Seasonal Health' }] },
  { id: 2, title: 'Eating well', excerpt: 'Simple swaps for heart health.', author: { displayName: 'Ro' }, tags: [{ slug: 'nutrition', name: 'Nutrition' }] },
  { id: 3, title: 'Clinic hours update', excerpt: 'New Saturday hours.', author: { displayName: 'Ro' }, tags: [] },
]

describe('filterPosts', () => {
  it('returns every post when no box is checked and no text is entered', () => {
    expect(filterPosts(posts, {}).map((post) => post.id)).toEqual([1, 2, 3])
  })

  it('matches ANY checked category', () => {
    expect(filterPosts(posts, { categories: ['seasonal'] }).map((post) => post.id)).toEqual([1])
    expect(filterPosts(posts, { categories: ['seasonal', 'nutrition'] }).map((post) => post.id)).toEqual([1, 2])
  })

  it('requires every search word, case- and accent-insensitively, across title, summary, and categories', () => {
    expect(filterPosts(posts, { query: 'HEART health' }).map((post) => post.id)).toEqual([2])
    expect(filterPosts(posts, { query: 'nutritión' }).map((post) => post.id)).toEqual([2])
    expect(filterPosts(posts, { query: 'saturday', categories: ['seasonal'] })).toEqual([])
  })
})

describe('formatting helpers', () => {
  it('formats dates and tolerates missing values', () => {
    expect(formatPostDate('2026-12-03T12:00:00.000Z')).toMatch(/December [23], 2026/)
    expect(formatPostDate(null)).toBe('')
  })

  it('slugifies like the server', () => {
    expect(slugify("What's New: Flu Season 2026!")).toBe('whats-new-flu-season-2026')
  })
})
