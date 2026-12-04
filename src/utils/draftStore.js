/**
 * Browser-side autosave for the blog editor. While an author writes, the
 * working copy is kept in localStorage so a crash, refresh, or accidental
 * navigation never loses work. Two kinds of entry exist:
 *   local:<id>  a new post that has not been saved to the server yet
 *   post:<id>   unsaved changes to a post that exists on the server
 * Entries are removed once the server save succeeds. Only the post's title,
 * summary, body document, and category ids are stored, on this browser only.
 */

const PREFIX = 'rfm.blogAdmin.draft.'

function storage() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/**
 * Builds the storage key for a new (local) draft or an existing post.
 *
 * @param {{localId?: string, postId?: number}} owner The draft owner.
 * @returns {string} The draft key.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function draftKey({ localId, postId }) {
  return postId ? `post:${postId}` : `local:${localId}`
}

/**
 * Creates a new, unguessable local draft id.
 *
 * @returns {string} The id.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function newLocalDraftId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Reads one working copy.
 *
 * @param {string} key The draft key.
 * @returns {{title: string, excerpt: string, content: object, tagIds: number[], savedAt: string, baseUpdatedAt?: string|null}|null} The working copy.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function readDraft(key) {
  try {
    const value = JSON.parse(storage()?.getItem(PREFIX + key) ?? 'null')
    return value && typeof value === 'object' && value.content?.type === 'doc' ? value : null
  } catch {
    return null
  }
}

/**
 * Saves one working copy, stamping the time.
 *
 * @param {string} key The draft key.
 * @param {{title: string, excerpt: string, content: object, tagIds: number[], baseUpdatedAt?: string|null}} draft The working copy.
 * @returns {string|null} The saved timestamp, or null when storage is unavailable or full.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function writeDraft(key, draft) {
  const savedAt = new Date().toISOString()
  try {
    storage()?.setItem(PREFIX + key, JSON.stringify({ ...draft, savedAt }))
    return storage() ? savedAt : null
  } catch {
    return null
  }
}

/**
 * Removes one working copy.
 *
 * @param {string} key The draft key.
 * @returns {void}
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function removeDraft(key) {
  try {
    storage()?.removeItem(PREFIX + key)
  } catch {
    // Storage unavailable: nothing to remove.
  }
}

/**
 * Lists every working copy on this browser, newest first.
 *
 * @returns {{key: string, kind: 'local'|'post', id: string, draft: object}[]} Working copies.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function listDrafts() {
  const store = storage()
  if (!store) return []

  const entries = []
  for (let index = 0; index < store.length; index += 1) {
    const fullKey = store.key(index)
    if (!fullKey?.startsWith(PREFIX)) continue
    const key = fullKey.slice(PREFIX.length)
    const [kind, id] = key.split(':')
    const draft = readDraft(key)
    if (draft && (kind === 'local' || kind === 'post') && id) entries.push({ key, kind, id, draft })
  }
  return entries.sort((a, b) => b.draft.savedAt.localeCompare(a.draft.savedAt))
}

/**
 * Reports whether a document has any text.
 *
 * @param {{content?: object[]}} doc The document.
 * @returns {boolean} Whether it contains text.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function documentHasText(doc) {
  const visit = (node) => (node?.type === 'text' && node.text.trim() !== '') || (node?.content ?? []).some(visit)
  return visit(doc)
}
