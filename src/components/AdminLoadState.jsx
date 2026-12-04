import { Button, Layout, Text } from './base/index.js'

/**
 * Shows the loading or failure state of an admin panel's data request with a
 * retry action, so every panel reports problems the same way.
 *
 * @param {object} props The state properties.
 * @param {'loading'|'error'} props.status The request state.
 * @param {string} [props.message] The failure message.
 * @param {() => void} [props.onRetry] Retries the request; omit when retrying cannot help.
 * @returns {import('react').JSX.Element} The panel state.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminLoadState({ status, message, onRetry }) {
  if (status === 'loading') return <Text role="status">Loading…</Text>

  return (
    <Layout className="admin-card">
      <Text role="alert" className="admin-status admin-status--error">{message}</Text>
      {onRetry ? <Layout variant="actions"><Button onClick={onRetry}>Try again</Button></Layout> : null}
    </Layout>
  )
}

export default AdminLoadState
