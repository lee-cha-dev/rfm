import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import App from '../App.jsx'

/**
 * Renders the full routed application at a path.
 *
 * @param {string} path The initial URL.
 * @returns {ReturnType<typeof render>} Testing Library helpers.
 */
export function renderApp(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

/**
 * Stubs fetch with a route table of `METHOD /path` handlers returning
 * [status, body] pairs, and records every call.
 *
 * @param {Record<string, (init: RequestInit) => [number, unknown]>} routes The handlers.
 * @returns {import('vitest').Mock} The fetch mock.
 */
export function mockApi(routes) {
  const fetchMock = vi.fn(async (input, init = {}) => {
    const url = new URL(String(input), 'http://localhost')
    const key = `${init.method ?? 'GET'} ${url.pathname}`
    const handler = routes[key]
    if (!handler) return new Response(JSON.stringify({ error: { code: 'not_found', message: key } }), { status: 404, headers: { 'content-type': 'application/json' } })
    const [status, body] = handler(init, url)
    return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/**
 * Builds a published post summary.
 *
 * @param {number} id The post id.
 * @param {object} [overrides] Field overrides.
 * @returns {object} The post summary.
 */
export function postSummary(id, overrides = {}) {
  return {
    id,
    slug: `general/post-${id}`,
    title: `Post ${id}`,
    excerpt: `Summary ${id}`,
    publishedAt: `2026-11-${String(30 - id).padStart(2, '0')}T12:00:00.000Z`,
    updatedAt: `2026-11-${String(30 - id).padStart(2, '0')}T12:00:00.000Z`,
    readingMinutes: 3,
    author: { displayName: 'Ro Henry' },
    tags: [],
    ...overrides,
  }
}
