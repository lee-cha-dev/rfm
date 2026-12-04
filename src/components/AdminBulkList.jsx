import { useMemo, useState } from 'react'
import AdminConfirmDialog from './AdminConfirmDialog.jsx'
import { Article, Button, FormField, Heading, Layout, List, RouteLink, Text } from './base/index.js'
import './AdminBulkList.css'

/**
 * An inbox-style admin list: each row can be opened, or selected with a
 * checkbox (including select-all with a partly-selected state) for bulk
 * actions. Every bulk action asks for confirmation first, naming exactly what
 * will happen. Used by the Drafts and Recently deleted panels.
 *
 * @param {object} props The list properties.
 * @param {string} props.ariaLabel The list's accessible name.
 * @param {string} props.noun The singular item noun, such as "draft" or "post".
 * @param {readonly {key: string, title: string, href?: string, preview?: string, badge: string, badgeTone: string, note?: string, when?: import('react').ReactNode}[]} props.rows The rows.
 * @param {readonly {id: string, label: string, tone?: 'danger'|'primary', confirm: (rows: object[]) => {title: string, message: string, confirmLabel: string}, run: (rows: object[]) => Promise<void>}[]} props.actions Bulk actions.
 * @param {import('react').ReactNode} props.empty Shown when there are no rows.
 * @returns {import('react').JSX.Element} The list.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminBulkList({ ariaLabel, noun, rows, actions, empty }) {
  const [selected, setSelected] = useState(() => new Set())
  const [pending, setPending] = useState(null)

  const keys = useMemo(() => new Set(rows.map((row) => row.key)), [rows])
  const selectedRows = rows.filter((row) => selected.has(row.key))
  const allSelected = rows.length > 0 && selectedRows.length === rows.length
  const plural = (count) => `${count} ${count === 1 ? noun : `${noun}s`}`

  // Forget selections for rows that no longer exist.
  if ([...selected].some((key) => !keys.has(key))) {
    setSelected(new Set([...selected].filter((key) => keys.has(key))))
  }

  function toggle(key, checked) {
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }

  async function confirmPending() {
    setPending((current) => ({ ...current, busy: true, error: '' }))
    try {
      await pending.action.run(pending.rows)
      setSelected(new Set())
      setPending(null)
    } catch (error) {
      setPending((current) => ({ ...current, busy: false, error: error.message }))
    }
  }

  if (rows.length === 0) return empty

  const dialog = pending ? pending.action.confirm(pending.rows) : null

  return (
    <Layout className="admin-card admin-bulk-list">
      <Layout className="admin-bulk-list__toolbar">
        <FormField
          id={`${noun}-select-all`}
          control="checkbox"
          label={allSelected ? 'Deselect all' : 'Select all'}
          checked={allSelected}
          indeterminate={selectedRows.length > 0 && !allSelected}
          onChange={(event) => setSelected(event.target.checked ? new Set(keys) : new Set())}
          className="admin-bulk-list__select-all"
        />
        <Text as="span" variant="note" role="status" ariaLive="polite" className="admin-bulk-list__count">
          {selectedRows.length ? `${selectedRows.length} selected` : plural(rows.length)}
        </Text>
        <Layout variant="actions" className="admin-bulk-list__bulk">
          {selectedRows.length === 1 && selectedRows[0].href ? (
            <RouteLink to={selectedRows[0].href} variant="ghost">Open</RouteLink>
          ) : null}
          {actions.map((action) => (
            <Button
              key={action.id}
              variant="ghost"
              className={action.tone === 'danger' ? 'admin-danger' : ''}
              disabled={selectedRows.length === 0}
              onClick={() => setPending({ action, rows: selectedRows, busy: false, error: '' })}
            >
              {action.label}{selectedRows.length ? ` (${selectedRows.length})` : ''}
            </Button>
          ))}
        </Layout>
      </Layout>

      <List
        ariaLabel={ariaLabel}
        className="admin-bulk-list__rows"
        items={rows.map((row) => {
          const isSelected = selected.has(row.key)
          const title = row.title || `Untitled ${noun}`
          return (
            <Article
              key={row.key}
              ariaLabelledby={`bulk-${row.key}`}
              className={`admin-bulk-list__row${isSelected ? ' admin-bulk-list__row--selected' : ''}`}
            >
              <FormField
                id={`bulk-select-${row.key}`}
                control="checkbox"
                label={`Select ${title}`}
                hideLabel
                checked={isSelected}
                onChange={(event) => toggle(row.key, event.target.checked)}
                className="admin-bulk-list__check"
              />
              <Layout className="admin-bulk-list__main">
                <Heading level={2} id={`bulk-${row.key}`} className="admin-bulk-list__title">
                  {row.href ? <RouteLink to={row.href} className="admin-bulk-list__link">{title}</RouteLink> : title}
                </Heading>
                <Text variant="note" className="admin-bulk-list__excerpt">{row.preview || 'No text yet.'}</Text>
              </Layout>
              <Layout className="admin-bulk-list__meta">
                <Text as="span" className={`admin-pill admin-pill--${row.badgeTone}`}>{row.badge}</Text>
                {row.note ? <Text as="span" variant="note">{row.note}</Text> : null}
                {row.when ? <Text as="span" variant="note">{row.when}</Text> : null}
              </Layout>
            </Article>
          )
        })}
      />

      <AdminConfirmDialog
        open={Boolean(pending)}
        title={dialog?.title ?? ''}
        message={dialog?.message ?? ''}
        confirmLabel={dialog?.confirmLabel ?? ''}
        tone={pending?.action.tone === 'danger' ? 'danger' : 'primary'}
        busy={pending?.busy}
        error={pending?.error}
        onConfirm={confirmPending}
        onCancel={() => setPending(null)}
      />
    </Layout>
  )
}

export default AdminBulkList
