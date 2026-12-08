import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { Button, Heading, Layout, List, Navigation, RouteLink, Section, Text } from './base/index.js'
import AdminConfirmDialog from './AdminConfirmDialog.jsx'
import { adminEditPostPath, ROUTES } from '../config/routes.js'
import './AdminShell.css'

const ADMIN_LINKS = Object.freeze([
  Object.freeze({ id: 'new', label: 'New Blog', href: ROUTES.adminNewPost }),
  Object.freeze({ id: 'drafts', label: 'Drafts', href: ROUTES.adminDrafts }),
  Object.freeze({ id: 'schedule', label: 'Schedule', href: ROUTES.adminSchedule }),
  Object.freeze({ id: 'posts', label: 'Blogs', href: ROUTES.adminPosts }),
  Object.freeze({ id: 'stats', label: 'Stats', href: ROUTES.adminStats }),
  Object.freeze({ id: 'deleted', label: 'Recently deleted', href: ROUTES.adminDeleted }),
  Object.freeze({ id: 'settings', label: 'Blog Settings', href: ROUTES.adminSettings }),
])

function isActive(href, pathname) {
  if (href === ROUTES.adminPosts) {
    return pathname === href || (pathname.startsWith(`${href}/`) && pathname !== ROUTES.adminNewPost)
  }
  return pathname === href
}

/**
 * Lays out the signed-in blog admin across the full screen width: a sticky
 * left-hand navigation panel (New Blog, Drafts, Schedule, Blogs, Recently deleted, Blog Settings, recently opened
 * posts, sign-out) at the far left, and the active panel filling the rest.
 * Signing out is confirmed first so a stray click does not end the session.
 * Below 1280px the navigation becomes a compact bar above the panel.
 *
 * @param {object} props The shell properties.
 * @param {{displayName: string, email: string}} props.author The signed-in author.
 * @param {readonly {id: number, title: string}[]} props.recentPosts Recently opened posts on this browser.
 * @param {() => (void|Promise<void>)} props.onSignOut Signs out, once confirmed.
 * @param {import('react').ReactNode} props.children The active panel.
 * @returns {import('react').JSX.Element} The admin layout.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminShell({ author, recentPosts, onSignOut, children }) {
  const { pathname } = useLocation()
  const [confirmingSignOut, setConfirmingSignOut] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  async function confirmSignOut() {
    setSigningOut(true)
    try {
      await onSignOut()
    } finally {
      // Signing out normally unmounts this shell; reset in case it does not.
      setSigningOut(false)
      setConfirmingSignOut(false)
    }
  }

  // The pinned side panels may use the space from the header down to 16px
  // above whichever comes first, the window bottom or the footer. Publishing
  // that limit as --admin-visible-bottom keeps them from sliding under the
  // header when the footer scrolls into view.
  useEffect(() => {
    const root = document.documentElement
    let frame = 0
    function update() {
      frame = 0
      const footerTop = document.querySelector('.site-footer')?.getBoundingClientRect().top ?? window.innerHeight
      root.style.setProperty('--admin-visible-bottom', `${Math.min(window.innerHeight, footerTop) - 16}px`)
    }
    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    observer?.observe(document.body)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      observer?.disconnect()
      root.style.removeProperty('--admin-visible-bottom')
    }
  }, [])

  return (
    <Section className="admin-shell" ariaLabel="Blog administration">
      <Layout className="admin-shell__layout">
        <Layout className="admin-shell__sidebar">
          <Layout className="admin-shell__identity">
            <Text variant="kicker" className="admin-shell__label">Blog admin</Text>
            <Text as="strong" className="admin-shell__name">{author.displayName}</Text>
            <Text as="span" variant="note" className="admin-shell__email">{author.email}</Text>
          </Layout>

          <Navigation ariaLabel="Blog admin" variant="panel" className="admin-shell__navigation">
            {ADMIN_LINKS.map((link) => (
              <RouteLink
                key={link.id}
                to={link.href}
                ariaCurrent={isActive(link.href, pathname) ? 'page' : undefined}
                className="admin-shell__link"
              >
                {link.label}
              </RouteLink>
            ))}
          </Navigation>

          {recentPosts.length > 0 ? (
            <Layout className="admin-shell__recent">
              <Heading level={2} className="admin-shell__recent-heading">Recently opened</Heading>
              <List
                ariaLabel="Recently opened posts"
                className="admin-shell__recent-list"
                items={recentPosts.map((post) => (
                  <RouteLink
                    key={post.id}
                    to={adminEditPostPath(post.id)}
                    ariaCurrent={pathname === adminEditPostPath(post.id) ? 'page' : undefined}
                    className="admin-shell__recent-link"
                  >
                    {post.title}
                  </RouteLink>
                ))}
              />
            </Layout>
          ) : null}

          <Layout className="admin-shell__footer">
            <RouteLink to={ROUTES.blog} variant="text">View the blog</RouteLink>
            <Button variant="ghost" onClick={() => setConfirmingSignOut(true)}>Sign out</Button>
          </Layout>
        </Layout>

        <Layout className="admin-shell__content">{children}</Layout>
      </Layout>

      <AdminConfirmDialog
        open={confirmingSignOut}
        title="Sign out?"
        message="You will need to sign in with Google again to manage the blog. Unsaved changes stay in this browser."
        confirmLabel="Sign out"
        tone="primary"
        busy={signingOut}
        onConfirm={confirmSignOut}
        onCancel={() => setConfirmingSignOut(false)}
      />
    </Section>
  )
}

export default AdminShell
