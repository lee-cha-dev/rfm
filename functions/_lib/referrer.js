/**
 * Privacy-first referrer normalization for blog statistics.
 *
 * Only the referring hostname is ever inspected; paths, query parameters,
 * and tracking tokens (fbclid, gclid, utm_*, etc.) are discarded immediately
 * so no personal or session-level data is stored.
 */

export const DIRECT_REFERRER = 'Direct'

const MAX_REFERRER_LENGTH = 80
const HOSTNAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/
const STRIP_PREFIXES = /^(?:www|m|l|lm|mobile|out|t)\./

const PLATFORM_RULES = Object.freeze([
  Object.freeze({ label: 'Google', match: (host) => host === 'google.com' || /^google\.[a-z.]+$/.test(host) || host.endsWith('.google.com') || host === 'googleapis.com' || host.endsWith('.googleapis.com') || host === 'ampproject.org' || host.endsWith('.ampproject.org') }),
  Object.freeze({ label: 'Facebook', match: (host) => matchesDomain(host, ['facebook.com', 'fb.com', 'fb.me', 'messenger.com']) }),
  Object.freeze({ label: 'Instagram', match: (host) => matchesDomain(host, ['instagram.com', 'ig.me']) }),
  Object.freeze({ label: 'Bing', match: (host) => matchesDomain(host, ['bing.com']) }),
  Object.freeze({ label: 'DuckDuckGo', match: (host) => matchesDomain(host, ['duckduckgo.com']) }),
  Object.freeze({ label: 'Yahoo', match: (host) => matchesDomain(host, ['yahoo.com']) }),
  Object.freeze({ label: 'X (Twitter)', match: (host) => matchesDomain(host, ['x.com', 'twitter.com', 't.co']) }),
  Object.freeze({ label: 'LinkedIn', match: (host) => matchesDomain(host, ['linkedin.com', 'lnkd.in']) }),
  Object.freeze({ label: 'Pinterest', match: (host) => matchesDomain(host, ['pinterest.com', 'pin.it']) }),
  Object.freeze({ label: 'Reddit', match: (host) => matchesDomain(host, ['reddit.com', 'redd.it']) }),
  Object.freeze({ label: 'YouTube', match: (host) => matchesDomain(host, ['youtube.com', 'youtu.be']) }),
  Object.freeze({ label: 'TikTok', match: (host) => matchesDomain(host, ['tiktok.com']) }),
  Object.freeze({ label: 'Nextdoor', match: (host) => matchesDomain(host, ['nextdoor.com']) }),
  Object.freeze({ label: 'Yelp', match: (host) => matchesDomain(host, ['yelp.com']) }),
  Object.freeze({ label: 'Apple', match: (host) => matchesDomain(host, ['apple.com']) }),
  Object.freeze({ label: 'Ecosia', match: (host) => matchesDomain(host, ['ecosia.org']) }),
  Object.freeze({ label: 'Brave Search', match: (host) => matchesDomain(host, ['brave.com']) }),
  Object.freeze({ label: 'ChatGPT', match: (host) => matchesDomain(host, ['chatgpt.com', 'openai.com']) }),
  Object.freeze({ label: 'Perplexity', match: (host) => matchesDomain(host, ['perplexity.ai']) }),
  Object.freeze({ label: 'Claude', match: (host) => matchesDomain(host, ['claude.ai']) }),
])

function matchesDomain(host, domains) {
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`))
}

function stripHostPrefix(host) {
  let current = host
  while (STRIP_PREFIXES.test(current)) {
    const next = current.replace(STRIP_PREFIXES, '')
    if (!next.includes('.')) break
    current = next
  }
  return current
}

function extractHostname(raw) {
  const value = String(raw ?? '').trim()
  if (!value) return ''

  if (/^https?:\/\//i.test(value)) {
    try {
      return new URL(value).hostname.toLowerCase()
    } catch {
      return ''
    }
  }

  const candidate = value.toLowerCase().split('/')[0].split(':')[0]
  return HOSTNAME_PATTERN.test(candidate) ? candidate : ''
}

/**
 * Normalizes a raw referrer URL or hostname into a coarse platform label
 * (e.g. "Google", "Facebook", "Instagram"), a bare external domain, or
 * "Direct" when empty, invalid, or matching the clinic's own host.
 *
 * @param {string|null|undefined} raw The raw Referer header or hostname.
 * @param {string|null|undefined} [siteHost] The current site's hostname.
 * @returns {string} A clean referrer label suitable for aggregate stats.
 * @author Lee Charles
 * @since 20261208
 * @company Lazy Software
 */
export function normalizeReferrer(raw, siteHost = '') {
  const extracted = extractHostname(raw)
  if (!extracted) return DIRECT_REFERRER

  const cleaned = stripHostPrefix(extracted)
  const normalizedSite = stripHostPrefix(extractHostname(siteHost) || String(siteHost ?? '').trim().toLowerCase())
  if (normalizedSite && (cleaned === normalizedSite || extracted === normalizedSite)) {
    return DIRECT_REFERRER
  }

  // Exact match for t.co before prefix stripping turns it into something else.
  if (extracted === 't.co') return 'X (Twitter)'

  for (const rule of PLATFORM_RULES) {
    if (rule.match(cleaned) || rule.match(extracted)) return rule.label
  }

  return cleaned.slice(0, MAX_REFERRER_LENGTH)
}
