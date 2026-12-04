import { useCallback, useState } from 'react'
import AdminSignInDialog from './AdminSignInDialog.jsx'
import { Button, Layout, RouteLink, Section, Shell, Text } from './base/index.js'
import { ROUTES } from '../config/routes.js'
import { useApiResource } from '../hooks/useApiResource.js'
import { blogApi } from '../utils/blogApi.js'
import './BlogAuthorAccess.css'

/**
 * Offers the low-emphasis entry point to blog administration at the foot of
 * the blog. Visitors see an administrators-only sign-in; an author who is
 * already signed in sees a direct "Admin page" link instead, so returning to
 * the admin never asks them to sign in again.
 *
 * @param {object} props The access properties.
 * @param {Readonly<import('../config/clinic.js').ClinicConfig>} props.clinic The clinic configuration.
 * @returns {import('react').JSX.Element} The author access strip.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function BlogAuthorAccess({ clinic }) {
  const [open, setOpen] = useState(false)
  const loadStatus = useCallback((options) => blogApi.getAuthStatus(options), [])
  const { data } = useApiResource(loadStatus)
  const signedIn = data?.signedIn === true

  return (
    <Section variant="flush" ariaLabel="Blog administration" className="blog-author-access">
      <Shell>
        <Layout variant="row" className="blog-author-access__bar">
          {signedIn ? (
            <>
              <Text as="span" variant="note">Signed in as {data.displayName}.</Text>
              <RouteLink to={ROUTES.admin} variant="text" className="blog-author-access__link">Admin page</RouteLink>
            </>
          ) : (
            <>
              <Text as="span" variant="note">Clinic blog administrators and authors only:</Text>
              <Button variant="text" onClick={() => setOpen(true)}>Admin sign-in</Button>
            </>
          )}
        </Layout>
      </Shell>
      {signedIn ? null : (
        <AdminSignInDialog open={open} clinic={clinic} returnTo={ROUTES.admin} onClose={() => setOpen(false)} />
      )}
    </Section>
  )
}

export default BlogAuthorAccess
