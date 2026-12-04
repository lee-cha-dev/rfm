import { useEffect } from 'react'

/**
 * Overrides the route-level document title and description once dynamic
 * content, such as a loaded blog post, is known. RouteChangeEffects sets the
 * route defaults first; this hook runs after data arrives.
 *
 * @param {{title?: string, description?: string}} metadata The page-specific values.
 * @returns {void}
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function useDocumentMetadata({ title, description }) {
  useEffect(() => {
    if (title) {
      document.title = title
      document.querySelector('meta[property="og:title"]')?.setAttribute('content', title)
      document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', title)
    }
    if (description) {
      document.querySelector('meta[name="description"]')?.setAttribute('content', description)
      document.querySelector('meta[property="og:description"]')?.setAttribute('content', description)
      document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', description)
    }
  }, [title, description])
}
