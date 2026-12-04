import { useCallback, useState } from 'react'

const STORAGE_KEY = 'rfm.blogAdmin.recentlyOpened'
const MAX_ENTRIES = 3

function readEntries() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(parsed)
      ? parsed.filter((entry) => Number.isSafeInteger(entry?.id) && typeof entry.title === 'string').slice(0, MAX_ENTRIES)
      : []
  } catch {
    return []
  }
}

function writeEntries(entries) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
  } catch {
    // Storage can be unavailable (private mode); the list is a convenience only.
  }
}

/**
 * Remembers the last few posts an author opened in the editor, on this
 * browser only, so the admin navigation and Blogs panel can offer quick
 * return links. Only ids and titles are stored.
 *
 * @returns {{entries: {id: number, title: string}[], remember: (post: {id: number, title: string}) => void, forget: (id: number) => void}} Recent entries and updaters.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function useRecentlyOpenedPosts() {
  const [entries, setEntries] = useState(readEntries)

  const remember = useCallback(({ id, title }) => {
    setEntries((current) => {
      const next = [{ id, title }, ...current.filter((entry) => entry.id !== id)].slice(0, MAX_ENTRIES)
      writeEntries(next)
      return next
    })
  }, [])

  const forget = useCallback((id) => {
    setEntries((current) => {
      const next = current.filter((entry) => entry.id !== id)
      writeEntries(next)
      return next
    })
  }, [])

  return { entries, remember, forget }
}
