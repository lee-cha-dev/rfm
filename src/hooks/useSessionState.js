import { useCallback, useState } from 'react'

function readValue(key, initialValue, isValid) {
  try {
    const raw = window.sessionStorage.getItem(key)
    if (raw === null) return initialValue
    const parsed = JSON.parse(raw)
    return isValid(parsed) ? parsed : initialValue
  } catch {
    return initialValue
  }
}

/**
 * Works like useState, but keeps the value for the browser tab's session so
 * a search or filter is still in place when the author leaves a panel (to
 * edit a post, for example) and comes back. Stored values that no longer
 * pass validation fall back to the initial value.
 *
 * @template T
 * @param {string} key The storage key, namespaced by feature.
 * @param {T} initialValue The value used when nothing valid is stored.
 * @param {(value: unknown) => boolean} [isValid] Accepts a stored value; defaults to a type match with the initial value.
 * @returns {[T, (value: T | ((current: T) => T)) => void]} The current value and its setter.
 * @author Lee Charles
 * @since 20261204
 * @company Lazy Software
 */
export function useSessionState(key, initialValue, isValid = (value) => typeof value === typeof initialValue) {
  const [value, setValue] = useState(() => readValue(key, initialValue, isValid))

  const update = useCallback((next) => {
    setValue((current) => {
      const resolved = typeof next === 'function' ? next(current) : next
      try {
        window.sessionStorage.setItem(key, JSON.stringify(resolved))
      } catch {
        // Storage can be unavailable (private mode); remembering the value is a convenience only.
      }
      return resolved
    })
  }, [key])

  return [value, update]
}

/**
 * Forgets every remembered value whose key starts with the given prefix.
 * Signing out uses it so the next person at this browser does not inherit
 * the previous author's searches, filters, or planned schedule.
 *
 * @param {string} prefix The key namespace to clear, such as `rfm.blogAdmin.`.
 * @returns {void}
 * @author Lee Charles
 * @since 20261204
 * @company Lazy Software
 */
export function clearSessionState(prefix) {
  try {
    Object.keys(window.sessionStorage)
      .filter((key) => key.startsWith(prefix))
      .forEach((key) => window.sessionStorage.removeItem(key))
  } catch {
    // Storage can be unavailable (private mode); there is nothing to clear.
  }
}
