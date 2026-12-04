import { useState } from 'react'
import AdminSignInDialog from './AdminSignInDialog.jsx'
import InteriorPageHeader from './InteriorPageHeader.jsx'
import { Button, Layout, RouteLink, Section, Shell, Text } from './base/index.js'
import { ROUTES } from '../config/routes.js'
import './AdminSignInGate.css'

/**
 * Stands in front of every admin route when no administrator is signed in.
 * It repeats that the area is for blog administrators and authors only and
 * opens the restricted sign-in dialog, showing why a previous attempt failed.
 *
 * @param {object} props The gate properties.
 * @param {Readonly<import('../config/clinic.js').ClinicConfig>} props.clinic The clinic configuration.
 * @param {string} props.returnTo The admin path to reopen after sign-in.
 * @param {string} [props.errorCode] A sign-in failure code from the server.
 * @returns {import('react').JSX.Element} The admin sign-in gate.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminSignInGate({ clinic, returnTo, errorCode }) {
  const [open, setOpen] = useState(true)
  const copy = clinic.pageContent.blog.adminSignIn

  return (
    <Layout className="admin-sign-in-gate">
      <InteriorPageHeader
        eyebrow="Blog administration"
        heading="Administrators and authors only."
        lede={copy.notice}
      />
      <Section className="admin-sign-in-gate__body" ariaLabel="Sign in">
        <Shell className="admin-sign-in-gate__shell">
          <Text as="strong" className="admin-sign-in-gate__restriction">{copy.restriction}</Text>
          <Layout variant="actions">
            <Button onClick={() => setOpen(true)}>Admin sign-in</Button>
            <RouteLink to={ROUTES.blog} variant="ghost">Back to the blog</RouteLink>
          </Layout>
        </Shell>
      </Section>
      <AdminSignInDialog
        open={open}
        clinic={clinic}
        returnTo={returnTo}
        errorCode={errorCode}
        onClose={() => setOpen(false)}
      />
    </Layout>
  )
}

export default AdminSignInGate
