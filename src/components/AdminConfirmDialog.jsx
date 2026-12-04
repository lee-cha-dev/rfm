import { Button, Dialog, Heading, Layout, Text } from './base/index.js'
import './AdminConfirmDialog.css'

/**
 * Asks an author to confirm a consequential admin action: publishing to the
 * public blog, hiding, deleting, or restoring. It names exactly what will
 * happen. Destructive actions use the danger treatment.
 *
 * @param {object} props The confirmation properties.
 * @param {boolean} props.open Whether the dialog is shown.
 * @param {string} props.title The question heading.
 * @param {string} props.message The consequence description.
 * @param {string} props.confirmLabel The action label.
 * @param {'danger'|'primary'} [props.tone] The confirm button treatment.
 * @param {boolean} [props.busy] Whether the action is in progress.
 * @param {string} [props.error] A failure message.
 * @param {() => void} props.onConfirm Performs the action.
 * @param {() => void} props.onCancel Dismisses the dialog.
 * @returns {import('react').JSX.Element} A confirmation dialog.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminConfirmDialog({ open, title, message, confirmLabel, tone = 'danger', busy = false, error, onConfirm, onCancel }) {
  return (
    <Dialog
      open={open}
      onClose={busy ? () => {} : onCancel}
      labelledBy="admin-confirm-heading"
      describedBy="admin-confirm-message"
      className="admin-confirm"
    >
      <Heading level={2} id="admin-confirm-heading" className="admin-confirm__heading">{title}</Heading>
      <Text id="admin-confirm-message">{message}</Text>
      {error ? <Text role="alert" className="admin-status admin-status--error">{error}</Text> : null}
      <Layout variant="actions" className="admin-confirm__actions">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button
          variant={tone === 'danger' ? 'ghost' : 'primary'}
          onClick={onConfirm}
          disabled={busy}
          className={tone === 'danger' ? 'admin-danger' : ''}
        >
          {busy ? 'Working…' : confirmLabel}
        </Button>
      </Layout>
    </Dialog>
  )
}

export default AdminConfirmDialog
