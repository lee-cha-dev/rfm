import { useCallback, useState } from 'react'
import { useOutletContext } from 'react-router'
import AdminBulkList from '../components/AdminBulkList.jsx'
import AdminConfirmDialog from '../components/AdminConfirmDialog.jsx'
import AdminLoadState from '../components/AdminLoadState.jsx'
import AdminPanel from '../components/AdminPanel.jsx'
import { Button, Heading, Layout, Text, Time } from '../components/base/index.js'
import { useAdminResource } from '../hooks/useAdminResource.js'
import { blogApi } from '../utils/blogApi.js'
import { formatPostDate } from '../utils/blogFilters.js'

function daysUntil(iso) {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000))
}

/**
 * The Recently deleted panel. Deleted posts stay here for 30 days and can be
 * restored (published posts come back hidden) or deleted forever, singly, in
 * bulk, or all at once. Every action is confirmed first.
 *
 * @returns {import('react').JSX.Element} The Recently deleted admin panel.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminDeletedPage() {
  const { expire } = useOutletContext()
  const load = useCallback((options) => blogApi.listDeletedPosts(options), [])
  const { status, data, error, reload, setData } = useAdminResource(load, expire)
  const [emptying, setEmptying] = useState(null)

  const guard = async (request) => {
    try {
      return await request()
    } catch (failure) {
      if (failure.status === 401 || failure.status === 403) expire()
      throw failure
    }
  }
  const removeRows = (rows) => {
    const ids = new Set(rows.map((row) => row.id))
    setData((current) => ({ ...current, posts: current.posts.filter((post) => !ids.has(post.id)) }))
  }

  const actions = [
    {
      id: 'restore',
      label: 'Restore',
      confirm(rows) {
        const published = rows.filter((row) => row.status === 'published').length
        return {
          title: `Restore ${rows.length} ${rows.length === 1 ? 'post' : 'posts'}?`,
          message: [
            'Restored drafts go back to Drafts.',
            published ? `${published} previously published ${published === 1 ? 'post returns' : 'posts return'} hidden, so nothing goes back on the public blog until you choose Show on blog.` : '',
          ].filter(Boolean).join(' '),
          confirmLabel: 'Restore',
        }
      },
      async run(rows) {
        await guard(() => blogApi.restorePosts(rows.map((row) => row.id)))
        removeRows(rows)
      },
    },
    {
      id: 'purge',
      label: 'Delete forever',
      tone: 'danger',
      confirm(rows) {
        return {
          title: `Delete ${rows.length} ${rows.length === 1 ? 'post' : 'posts'} forever?`,
          message: `${rows.length === 1 ? 'This post is' : 'These posts are'} permanently erased and cannot be restored. Download a copy from Blogs first if you might need it.`,
          confirmLabel: 'Delete forever',
        }
      },
      async run(rows) {
        await guard(() => blogApi.purgePosts(rows.map((row) => row.id)))
        removeRows(rows)
      },
    },
  ]

  const rows = (data?.posts ?? []).map((post) => {
    const days = daysUntil(post.purgeAt)
    return {
      key: `deleted:${post.id}`,
      id: post.id,
      status: post.status,
      title: post.title,
      preview: post.excerpt,
      badge: 'Deleted',
      badgeTone: 'deleted',
      note: post.status === 'published' ? 'Was published' : 'Was a draft',
      when: (
        <>
          Deleted <Time dateTime={post.deletedAt}>{formatPostDate(post.deletedAt)}</Time>
          {` · removed for good in ${days} ${days === 1 ? 'day' : 'days'}`}
        </>
      ),
    }
  })

  async function emptyAll() {
    setEmptying((current) => ({ ...current, busy: true, error: '' }))
    try {
      await guard(() => blogApi.emptyDeleted())
      setData((current) => ({ ...current, posts: [] }))
      setEmptying(null)
    } catch (failure) {
      setEmptying({ busy: false, error: failure.message })
    }
  }

  const empty = (
    <Layout className="admin-card admin-bulk-list__empty">
      <Heading level={2} className="admin-card__heading">Nothing here</Heading>
      <Text>Deleted posts stay here for 30 days, so you can restore them if you change your mind.</Text>
    </Layout>
  )

  return (
    <AdminPanel
      eyebrow="Recently deleted"
      heading="Recently deleted"
      description="Deleted posts are kept for 30 days. Restore them, or delete them forever."
      actions={rows.length ? (
        <Button variant="ghost" className="admin-danger" onClick={() => setEmptying({ busy: false, error: '' })}>
          Empty Recently deleted
        </Button>
      ) : null}
    >
      {status === 'ready'
        ? <AdminBulkList ariaLabel="Recently deleted posts" noun="post" rows={rows} actions={actions} empty={empty} />
        : <AdminLoadState status={status} message={error?.message} onRetry={reload} />}
      <AdminConfirmDialog
        open={Boolean(emptying)}
        title="Empty Recently deleted?"
        message={`All ${rows.length} ${rows.length === 1 ? 'post' : 'posts'} here will be permanently erased and cannot be restored.`}
        confirmLabel="Delete all forever"
        busy={emptying?.busy}
        error={emptying?.error}
        onConfirm={emptyAll}
        onCancel={() => setEmptying(null)}
      />
    </AdminPanel>
  )
}

export default AdminDeletedPage
