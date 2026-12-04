import { useCallback, useState } from 'react'
import { useOutletContext } from 'react-router'
import AdminBulkList from '../components/AdminBulkList.jsx'
import AdminLoadState from '../components/AdminLoadState.jsx'
import AdminPanel from '../components/AdminPanel.jsx'
import { Heading, Layout, RouteLink, Text, Time } from '../components/base/index.js'
import { adminEditPostPath, ROUTES } from '../config/routes.js'
import { useAdminResource } from '../hooks/useAdminResource.js'
import { blogApi } from '../utils/blogApi.js'
import { formatPostDate } from '../utils/blogFilters.js'
import { draftKey, listDrafts, removeDraft } from '../utils/draftStore.js'
import { formatCentral } from '../../shared/centralTime.js'

function previewText(doc) {
  const parts = []
  const visit = (node) => {
    if (parts.join(' ').length > 160) return
    if (node?.type === 'text') parts.push(node.text)
    ;(node?.content ?? []).forEach(visit)
  }
  visit(doc)
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 160)
}

function formatWhen(iso) {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
}

function buildRows(posts, browserDrafts) {
  const browserByPost = new Map(browserDrafts.filter((d) => d.kind === 'post').map((d) => [Number(d.id), d.draft]))
  const rows = []

  for (const post of posts) {
    const browser = browserByPost.get(post.id)
    if (post.status !== 'draft' && !browser) continue
    const isDraft = post.status === 'draft'
    rows.push({
      key: draftKey({ postId: post.id }),
      kind: 'server',
      id: post.id,
      status: post.status,
      title: browser?.title || post.title,
      preview: browser ? previewText(browser.content) : post.excerpt,
      badge: isDraft ? (post.scheduledAt ? 'Scheduled' : 'Draft') : 'Unsaved changes',
      badgeTone: isDraft ? (post.scheduledAt ? 'scheduled' : 'draft') : 'local',
      note: isDraft
        ? [
            post.scheduledAt ? `Publishes ${formatCentral(post.scheduledAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : 'Saved draft',
            browser ? 'newer changes kept in this browser' : '',
          ].filter(Boolean).join(' · ')
        : 'Edits to a published post, kept in this browser',
      when: browser ? `Autosaved ${formatWhen(browser.savedAt)}` : <>Updated <Time dateTime={post.updatedAt}>{formatPostDate(post.updatedAt)}</Time></>,
      sortAt: browser?.savedAt ?? post.updatedAt,
      href: adminEditPostPath(post.id),
    })
  }

  for (const entry of browserDrafts.filter((d) => d.kind === 'local')) {
    rows.push({
      key: entry.key,
      kind: 'local',
      id: entry.id,
      title: entry.draft.title,
      preview: previewText(entry.draft.content),
      badge: 'This browser only',
      badgeTone: 'local',
      note: 'Not saved to the server yet',
      when: `Autosaved ${formatWhen(entry.draft.savedAt)}`,
      sortAt: entry.draft.savedAt,
      href: `${ROUTES.adminNewPost}?draft=${encodeURIComponent(entry.id)}`,
    })
  }

  return rows.sort((a, b) => String(b.sortAt).localeCompare(String(a.sortAt)))
}

/**
 * The Drafts panel: every unpublished piece of work in one inbox-style list,
 * combining server drafts with work autosaved in this browser. Deleting saved
 * drafts moves them to Recently deleted; browser-only work is discarded.
 *
 * @returns {import('react').JSX.Element} The Drafts admin panel.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminDraftsPage() {
  const { expire, recent } = useOutletContext()
  const [browserDrafts, setBrowserDrafts] = useState(listDrafts)
  const loadPosts = useCallback((options) => blogApi.listAdminPosts(options), [])
  const { status, data, error, reload, setData } = useAdminResource(loadPosts, expire)

  const deleteAction = {
    id: 'delete',
    label: 'Delete',
    tone: 'danger',
    confirm(rows) {
      const saved = rows.filter((row) => row.kind === 'server' && row.status === 'draft').length
      const browserOnly = rows.length - saved
      return {
        title: `Delete ${rows.length} selected ${rows.length === 1 ? 'item' : 'items'}?`,
        message: [
          saved ? `${saved} saved ${saved === 1 ? 'draft moves' : 'drafts move'} to Recently deleted, where ${saved === 1 ? 'it' : 'they'} can be restored for 30 days.` : '',
          browserOnly ? `Unsaved work kept in this browser for ${browserOnly} ${browserOnly === 1 ? 'item' : 'items'} will be discarded and cannot be restored${rows.some((row) => row.status === 'published') ? '; published posts stay live' : ''}.` : '',
        ].filter(Boolean).join(' '),
        confirmLabel: 'Delete',
      }
    },
    async run(rows) {
      const ids = rows.filter((row) => row.kind === 'server' && row.status === 'draft').map((row) => row.id)
      if (ids.length) {
        try {
          await blogApi.deletePosts(ids)
        } catch (failure) {
          if (failure.status === 401 || failure.status === 403) expire()
          throw failure
        }
        setData((current) => ({ ...current, posts: current.posts.filter((post) => !ids.includes(post.id)) }))
        ids.forEach((id) => recent.forget(id))
      }
      rows.forEach((row) => removeDraft(row.key))
      setBrowserDrafts(listDrafts())
    },
  }

  const empty = (
    <Layout className="admin-card admin-bulk-list__empty">
      <Heading level={2} className="admin-card__heading">No drafts</Heading>
      <Text>Everything is published. Start something new and it is kept here, even before you save it.</Text>
      <RouteLink to={ROUTES.adminNewPost} variant="primary">Write a new post</RouteLink>
    </Layout>
  )

  return (
    <AdminPanel
      eyebrow="Drafts"
      heading="Drafts"
      description="Unpublished posts and work in progress, including anything autosaved in this browser."
      actions={<RouteLink to={ROUTES.adminNewPost} variant="primary">New blog post</RouteLink>}
    >
      {status === 'ready'
        ? <AdminBulkList ariaLabel="Drafts" noun="draft" rows={buildRows(data.posts, browserDrafts)} actions={[deleteAction]} empty={empty} />
        : <AdminLoadState status={status} message={error?.message} onRetry={reload} />}
    </AdminPanel>
  )
}

export default AdminDraftsPage
