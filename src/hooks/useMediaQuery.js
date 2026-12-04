import { useEffect, useState } from 'react'

/**
 * Tracks whether a CSS media query matches, so components can switch layout
 * behavior (such as the Schedule page's fit-to-screen desktop layout) in step
 * with the stylesheet's breakpoints.
 *
 * @param {string} query The media query.
 * @returns {boolean} Whether it matches.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches === true)

  useEffect(() => {
    const list = window.matchMedia?.(query)
    if (!list) return undefined
    const update = () => setMatches(list.matches)
    update()
    list.addEventListener('change', update)
    return () => list.removeEventListener('change', update)
  }, [query])

  return matches
}
