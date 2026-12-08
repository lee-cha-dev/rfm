import { BLOG_ERROR_MESSAGES, ERROR_CODES } from './errorCodes.js'
import { getExternalReferrerHost } from './referrer.js'

/**
 * Browser client for the blog's Cloudflare Pages Functions API. Every call
 * sends same-origin credentials and JSON (picture uploads send the file
 * itself), and failures become ApiError values carrying a status, a stable
 * code, a safe message, and any field errors.
 */

/**
 * A failed blog API request.
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export class ApiError extends Error {
  /**
   * @param {number} status The HTTP status, or 0 for network failures.
   * @param {string} code The stable error code.
   * @param {string} message A safe, human-readable message.
   * @param {Record<string, string>} [fields] Field-level messages.
   */
  constructor(status, code, message, fields = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}

async function request(path, { method = 'GET', body, file, signal, headers: extraHeaders } = {}) {
  let response
  try {
    const headers = { accept: 'application/json', ...extraHeaders }
    if (file) headers['content-type'] = file.type
    else if (body !== undefined) headers['content-type'] = 'application/json'
    response = await fetch(path, {
      method,
      signal,
      credentials: 'same-origin',
      headers,
      body: file ?? (body === undefined ? undefined : JSON.stringify(body)),
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new ApiError(0, 'network', BLOG_ERROR_MESSAGES.network)
  }

  if (response.status === 204) return null

  const isJson = (response.headers.get('content-type') ?? '').includes('application/json')
  const payload = isJson ? await response.json().catch(() => null) : null

  if (!response.ok || !isJson) {
    const code = payload?.error?.code ?? 'unknown'
    const status = response.ok ? 502 : response.status
    const message = BLOG_ERROR_MESSAGES[code]
      ?? payload?.error?.message
      ?? ERROR_CODES[status]?.message
      ?? ERROR_CODES.default.message
    throw new ApiError(status, code, message, payload?.error?.fields ?? {})
  }

  return payload
}

/**
 * Builds the URL that starts Google sign-in for blog administrators. It is a
 * full-page navigation (not fetch) because Google shows its account chooser.
 *
 * @param {string} returnTo The admin path to open after sign-in.
 * @returns {string} The sign-in start URL.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function adminSignInUrl(returnTo) {
  return `/api/auth/google/start?${new URLSearchParams({ returnTo })}`
}

/**
 * Public and admin blog API calls, consumed by blog hooks and admin features.
 *
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export const blogApi = Object.freeze({
  getBlogIndex: (options) => request('/api/blog', options),
  getPost: (path, options) => {
    const referrerHost = getExternalReferrerHost()
    const headers = referrerHost ? { 'x-blog-referrer': referrerHost } : undefined
    return request(`/api/blog/posts/${String(path).split('/').map(encodeURIComponent).join('/')}`, { ...options, headers })
  },

  getSession: (options) => request('/api/auth/session', options),
  getAuthStatus: (options) => request('/api/auth/status', options),
  signOut: () => request('/api/auth/session', { method: 'DELETE' }),

  listAdminPosts: (options) => request('/api/admin/posts', options),
  getAdminPost: (id, options) => request(`/api/admin/posts/${encodeURIComponent(id)}`, options),
  createPost: (post) => request('/api/admin/posts', { method: 'POST', body: post }),
  updatePost: (id, post) => request(`/api/admin/posts/${encodeURIComponent(id)}`, { method: 'PUT', body: post }),
  deletePost: (id) => request(`/api/admin/posts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  deletePosts: (ids) => request('/api/admin/posts', { method: 'DELETE', body: { ids } }),
  setPostHidden: (id, hidden) => request(`/api/admin/posts/${encodeURIComponent(id)}`, { method: 'PATCH', body: { hidden } }),
  schedulePost: (id, scheduledAt) => request(`/api/admin/posts/${encodeURIComponent(id)}`, { method: 'PATCH', body: { scheduledAt } }),
  unpublishPost: (id) => request(`/api/admin/posts/${encodeURIComponent(id)}`, { method: 'PATCH', body: { unpublish: true } }),

  /** Stores a prepared picture file; previewOf marks it as another picture's link-preview copy. */
  uploadImage: (file, { previewOf } = {}) => request(
    `/api/admin/images${previewOf ? `?${new URLSearchParams({ previewOf })}` : ''}`,
    { method: 'POST', file },
  ),

  listDeletedPosts: (options) => request('/api/admin/deleted', options),
  restorePosts: (ids) => request('/api/admin/deleted', { method: 'POST', body: { action: 'restore', ids } }),
  purgePosts: (ids) => request('/api/admin/deleted', { method: 'POST', body: { action: 'purge', ids } }),
  emptyDeleted: () => request('/api/admin/deleted', { method: 'POST', body: { action: 'purgeAll' } }),

  listTags: (options) => request('/api/admin/tags', options),
  createTag: (tag) => request('/api/admin/tags', { method: 'POST', body: tag }),
  updateTag: (id, tag) => request(`/api/admin/tags/${encodeURIComponent(id)}`, { method: 'PUT', body: tag }),
  deleteTag: (id) => request(`/api/admin/tags/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getSettings: (options) => request('/api/admin/settings', options),
  saveSettings: (body) => request('/api/admin/settings', { method: 'PUT', body }),
  getStats: ({ range = 'all', postId = null } = {}, options) => {
    const params = new URLSearchParams()
    if (range && range !== 'all') params.set('range', range)
    if (postId !== null && postId !== '') params.set('postId', String(postId))
    const query = params.toString()
    return request(query ? `/api/admin/stats?${query}` : '/api/admin/stats', options)
  },
})
