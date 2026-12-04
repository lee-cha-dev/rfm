import { Button, Dialog, Heading, Layout, Link, Text } from './base/index.js'
import { adminSignInUrl } from '../utils/blogApi.js'
import { BLOG_ERROR_MESSAGES } from '../utils/errorCodes.js'
import './AdminSignInDialog.css'

/**
 * Presents Google sign-in for blog administrators and authors only. The copy
 * states the restriction before the button so patients are never invited to
 * sign in. Continuing opens Google's account chooser, where the author can
 * pick any signed-in account or type another; the server then denies every
 * account outside ALLOWED_EMAILS and the reason returns here as `errorCode`.
 *
 * @param {object} props The dialog properties.
 * @param {boolean} props.open Whether the dialog is shown.
 * @param {() => void} props.onClose Dismisses the dialog.
 * @param {string} props.returnTo The admin path to open after sign-in.
 * @param {string} [props.errorCode] A sign-in failure code from the server.
 * @param {Readonly<import('../config/clinic.js').ClinicConfig>} props.clinic The clinic configuration.
 * @returns {import('react').JSX.Element} The admin sign-in dialog.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminSignInDialog({ open, onClose, returnTo, errorCode, clinic }) {
  const copy = clinic.pageContent.blog.adminSignIn
  const error = errorCode ? (BLOG_ERROR_MESSAGES[errorCode] ?? BLOG_ERROR_MESSAGES.invalid_credential) : ''

  return (
    <Dialog
      open={open}
      onClose={onClose}
      labelledBy="admin-sign-in-heading"
      describedBy="admin-sign-in-notice"
      className="admin-sign-in"
    >
      <Text variant="eyebrow" className="admin-sign-in__eyebrow">Administrators &amp; authors only</Text>
      <Heading level={2} id="admin-sign-in-heading" className="admin-sign-in__heading">{copy.heading}</Heading>
      <Layout id="admin-sign-in-notice" className="admin-sign-in__notice">
        <Text>{copy.notice}</Text>
        <Text as="strong" className="admin-sign-in__restriction">{copy.restriction}</Text>
      </Layout>

      <Layout className="admin-sign-in__google">
        {error ? <Text role="alert" className="admin-sign-in__error">{error}</Text> : null}
        <Link href={adminSignInUrl(returnTo)} variant="primary" className="admin-sign-in__continue">
          Continue with Google
        </Link>
        <Text variant="note">
          Google will ask which account to use. Choose your approved clinic account, or select “Use another account” to type it.
        </Text>
      </Layout>

      <Text variant="note" className="admin-sign-in__patient-note">
        {copy.patientNotice}{' '}
        <Link href={clinic.navigation.portal.href} external={clinic.navigation.portal.external} variant="text">
          {clinic.navigation.portal.label}
        </Link>
      </Text>

      <Layout variant="actions" className="admin-sign-in__actions">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
      </Layout>
    </Dialog>
  )
}

export default AdminSignInDialog
