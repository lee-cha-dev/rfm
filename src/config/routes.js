/**
 * Defines every application path in one immutable catalog so navigation,
 * routing, recovery actions, and tests never scatter URL literals.
 *
 * @type {Readonly<Record<string, string>>}
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
export const ROUTES = Object.freeze({
  home: '/',
  about: '/about',
  plans: '/plans',
  blog: '/blog',
  blogPost: '/blog/:category/:slug',
  admin: '/admin',
  adminPosts: '/admin/posts',
  adminStats: '/admin/stats',
  adminDrafts: '/admin/drafts',
  adminSchedule: '/admin/schedule',
  adminDeleted: '/admin/deleted',
  adminNewPost: '/admin/posts/new',
  adminEditPost: '/admin/posts/:postId/edit',
  adminSettings: '/admin/settings',
  faq: '/faq',
  privacy: '/privacy',
  contact: '/#contact',
  notFound: '*',
})

/**
 * Supplies search and social metadata for each public route from one catalog.
 *
 * @type {ReadonlyArray<Readonly<{id: string, path: string, title: string, description: string, indexable: boolean}>>}
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
export const ROUTE_DEFINITIONS = Object.freeze([
  Object.freeze({
    id: 'home',
    path: ROUTES.home,
    title: '',
    description: "Ro's Family Clinic provides primary care in Fayetteville, AR, including wellness visits, sick visits, and chronic condition management. Call to schedule.",
    indexable: true,
  }),
  Object.freeze({
    id: 'about',
    path: ROUTES.about,
    title: 'About',
    description: "Meet the provider behind Ro's Family Clinic in Fayetteville, AR, and learn about our approach to personal primary care for individuals and families.",
    indexable: true,
  }),
  Object.freeze({
    id: 'plans',
    path: ROUTES.plans,
    title: 'Plans',
    description: "See monthly membership plans and upfront pricing at Ro's Family Medicine in Fayetteville, AR, for individuals, two members, and families.",
    indexable: true,
  }),
  Object.freeze({
    id: 'blog',
    path: ROUTES.blog,
    title: 'Blog',
    description: "Read health guidance, seasonal reminders, and clinic updates from the Ro's Family Clinic care team in Fayetteville, AR.",
    indexable: true,
  }),
  Object.freeze({
    id: 'faq',
    path: ROUTES.faq,
    title: 'Frequently Asked Questions',
    description: "Find answers from Ro's Family Clinic about new patients, first visits, insurance, the patient portal, prescription refills, and test results.",
    indexable: true,
  }),
  Object.freeze({
    id: 'privacy',
    path: ROUTES.privacy,
    title: 'Privacy',
    description: "Read privacy information from Ro's Family Clinic, with links to Tebra patient-portal terms, security resources, and HIPAA notice guidance.",
    indexable: true,
  }),
])

const BLOG_POST_METADATA = Object.freeze({
  id: 'blog-post',
  path: ROUTES.blogPost,
  title: 'Blog',
  description: "Health guidance and clinic updates from the Ro's Family Clinic care team.",
  indexable: true,
})

const ADMIN_METADATA = Object.freeze({
  id: 'admin',
  path: ROUTES.admin,
  title: 'Blog Admin',
  description: "Ro's Family Clinic blog administration.",
  indexable: false,
})

/**
 * Builds the public path for a blog post.
 *
 * @param {string} slug The post's "category/title" path.
 * @returns {string} The post path.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function blogPostPath(slug) {
  return `${ROUTES.blog}/${String(slug).split('/').map(encodeURIComponent).join('/')}`
}

/**
 * Builds the admin editor path for a post.
 *
 * @param {number|string} postId The post id.
 * @returns {string} The editor path.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function adminEditPostPath(postId) {
  return `${ROUTES.adminPosts}/${encodeURIComponent(postId)}/edit`
}

const NOT_FOUND_METADATA = Object.freeze({
  id: 'not-found',
  path: ROUTES.notFound,
  title: 'Page Not Found',
  description: 'The requested page could not be found.',
  indexable: false,
})

/**
 * Resolves display metadata for a known route or the wildcard interface.
 *
 * @param {string} pathname The active location pathname.
 * @param {string} brandName The clinic brand name.
 * @returns {Readonly<{id: string, path: string, title: string, description: string, indexable: boolean, documentTitle: string}>} Route metadata.
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
export function getRouteMetadata(pathname, brandName) {
  const route = ROUTE_DEFINITIONS.find((candidate) => candidate.path === pathname)
    ?? (/^\/blog\/[^/]+\/[^/]+\/?$/.test(pathname) ? BLOG_POST_METADATA : null)
    ?? (pathname === ROUTES.admin || pathname.startsWith(`${ROUTES.admin}/`) ? ADMIN_METADATA : null)
    ?? NOT_FOUND_METADATA

  return Object.freeze({
    ...route,
    documentTitle: route.id === 'home' ? brandName : `${route.title} | ${brandName}`,
  })
}

/**
 * Produces an intentional document title for every declared or wildcard route.
 *
 * @param {string} pathname The active location pathname.
 * @param {string} brandName The clinic brand name.
 * @returns {string} The route-specific document title.
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
export function getRouteTitle(pathname, brandName) {
  return getRouteMetadata(pathname, brandName).documentTitle
}

/**
 * Reports whether a configured routed destination identifies the active page.
 * Hash recovery links remain useful without claiming page-level currency.
 *
 * @param {string} href The configured internal destination.
 * @param {string} pathname The active route pathname.
 * @returns {boolean} Whether the destination is the active page.
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
export function isRouteActive(href, pathname) {
  const routePath = href.split('#')[0] || ROUTES.home
  if (href.includes('#')) return false
  // A section route stays current on its child pages, such as /blog/:slug.
  return routePath === pathname || (routePath !== ROUTES.home && pathname.startsWith(`${routePath}/`))
}
