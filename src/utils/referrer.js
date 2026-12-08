/**
 * Reads the browser's external referrer hostname once in memory for the current
 * page load. No cookies, no localStorage, no sessionStorage, and no URL paths
 * or tracking parameters are ever stored or transmitted.
 */

let captured = false
let externalHost = ''

function readExternalHostname() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return ''
  const raw = document.referrer
  if (!raw) return ''
  try {
    const refUrl = new URL(raw)
    if (refUrl.protocol !== 'http:' && refUrl.protocol !== 'https:') return ''
    const host = refUrl.hostname.toLowerCase()
    if (!host || host === window.location.hostname.toLowerCase()) return ''
    return host
  } catch {
    return ''
  }
}

/**
 * Returns the external referrer hostname that brought the reader to this site
 * during the current page load, or an empty string for direct/same-site visits.
 *
 * @returns {string} Bare external hostname or empty string.
 * @author Lee Charles
 * @since 20261208
 * @company Lazy Software
 */
export function getExternalReferrerHost() {
  if (!captured) {
    captured = true
    externalHost = readExternalHostname()
  }
  return externalHost
}

/**
 * Resets the in-memory referrer cache (for tests).
 *
 * @returns {void}
 */
export function resetExternalReferrer() {
  captured = false
  externalHost = ''
}
