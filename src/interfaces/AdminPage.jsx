import { Outlet, useLocation, useSearchParams } from 'react-router'
import AdminShell from '../components/AdminShell.jsx'
import AdminSignInGate from '../components/AdminSignInGate.jsx'
import { Button, Layout, Section, Shell, Text } from '../components/base/index.js'
import { CLINIC_CONFIG } from '../config/clinic.js'
import { useAdminSession } from '../hooks/useAdminSession.js'
import { useRecentlyOpenedPosts } from '../hooks/useRecentlyOpenedPosts.js'
import './AdminPage.css'

/**
 * Guards and frames every /admin route. It verifies the server session, shows
 * the administrators-only sign-in gate when there is none, and otherwise
 * renders the admin shell with the active panel. Session and recently opened
 * posts are shared with panels through the outlet context.
 *
 * @returns {import('react').JSX.Element} The admin area.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminPage() {
  const session = useAdminSession()
  const recent = useRecentlyOpenedPosts()
  const { pathname } = useLocation()
  const [searchParams] = useSearchParams()

  if (session.status === 'loading') {
    return (
      <Section className="admin-page__state" ariaLabel="Blog administration">
        <Shell><Text variant="lede" role="status">Checking your session…</Text></Shell>
      </Section>
    )
  }

  if (session.status === 'error') {
    return (
      <Section className="admin-page__state" ariaLabel="Blog administration">
        <Shell>
          <Layout className="admin-page__error">
            <Text variant="lede" role="alert">{session.error.message}</Text>
            <Button onClick={session.retry}>Try again</Button>
          </Layout>
        </Shell>
      </Section>
    )
  }

  if (session.status === 'signedOut') {
    return (
      <AdminSignInGate
        clinic={CLINIC_CONFIG}
        returnTo={pathname}
        errorCode={searchParams.get('signin') ?? undefined}
      />
    )
  }

  return (
    <AdminShell author={session.author} recentPosts={recent.entries} onSignOut={session.signOut}>
      <Outlet context={{ author: session.author, setAuthor: session.setAuthor, expire: session.expire, recent }} />
    </AdminShell>
  )
}

export default AdminPage
