import { useMemo, useState } from 'react'
import AdminConfirmDialog from './AdminConfirmDialog.jsx'
import { Article, Button, FormField, Heading, Layout, List, RouteLink, Text, Time } from './base/index.js'
import { adminEditPostPath, blogPostPath, ROUTES } from '../config/routes.js'
import { useSessionState } from '../hooks/useSessionState.js'
import { blogApi } from '../utils/blogApi.js'
import { filterPosts, formatPostDate } from '../utils/blogFilters.js'
import { removeDraft } from '../utils/draftStore.js'
import { formatCentral } from '../../shared/centralTime.js'
import { downloadPostDocx } from '../utils/postDocx.js'
import './AdminPostList.css'

const STATUS_OPTIONS = Object.freeze([
  { value: 'all', label: 'All posts' },
  { value: 'live', label: 'Live on the blog' },
  { value: 'hidden', label: 'Hidden' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'draft', label: 'Drafts' },
])

/**
 * Lists every post for authors (live, hidden, and drafts) with search, a
 * status filter, and the posts this author recently opened. Each row can be
 * edited, viewed when live, downloaded as a Word document for backup, hidden
 * or shown, and deleted (to Recently deleted). Changes that affect the public
 * blog or remove a post are confirmed first. The search and status filter
 * are remembered for the browser tab's session.
 *
 * @param {object} props The list properties.
 * @param {readonly object[]} props.posts Post summaries from the admin API.
 * @param {readonly {id: number, title: string}[]} props.recentPosts Recently opened posts.
 * @param {(update: (posts: object[]) => object[]) => void} props.onPostsChange Updates the loaded posts.
 * @param {(id: number) => void} props.onForget Removes a post from the recently opened list.
 * @param {() => void} props.onSessionExpired Called when the server reports the session ended.
 * @returns {import('react').JSX.Element} The admin post list.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminPostList({ posts, recentPosts, onPostsChange, onForget, onSessionExpired }) {
  // Remembered for the tab's session so editing a post and returning keeps the same list.
  const [query, setQuery] = useSessionState('rfm.blogAdmin.posts.query', '')
  const [status, setStatus] = useSessionState(
    'rfm.blogAdmin.posts.status',
    'all',
    (value) => STATUS_OPTIONS.some((option) => option.value === value),
  )
  const [confirm, setConfirm] = useState(null)
  const [downloading, setDownloading] = useState(null)
  const [notice, setNotice] = useState(null)

  const stateOf = (post) => {
    if (post.status === 'draft') return post.scheduledAt ? 'scheduled' : 'draft'
    return post.hiddenAt ? 'hidden' : 'live'
  }
  const counts = useMemo(() => {
    const result = { all: posts.length, live: 0, hidden: 0, scheduled: 0, draft: 0 }
    posts.forEach((post) => { result[stateOf(post)] += 1 })
    return result
  }, [posts])

  const visible = useMemo(
    () => filterPosts(posts, { query }).filter((post) => status === 'all' || stateOf(post) === status),
    [posts, query, status],
  )

  async function download(post) {
    setDownloading(post.id)
    setNotice(null)
    try {
      const { post: full } = await blogApi.getAdminPost(post.id)
      await downloadPostDocx(full)
      setNotice({ type: 'success', text: `Downloaded “${post.title}” as a Word document.` })
    } catch (error) {
      if (error.status === 401 || error.status === 403) return onSessionExpired()
      setNotice({ type: 'error', text: error.message || 'The download could not be created. Please try again.' })
    } finally {
      setDownloading(null)
    }
  }

  async function runConfirmed() {
    const { kind, post } = confirm
    setConfirm((pending) => ({ ...pending, busy: true, error: '' }))
    try {
      if (kind === 'delete') {
        await blogApi.deletePost(post.id)
        removeDraft(`post:${post.id}`)
        onForget(post.id)
        onPostsChange((current) => current.filter((item) => item.id !== post.id))
        setNotice({ type: 'success', text: `“${post.title}” moved to Recently deleted.` })
      } else if (kind === 'unpublish') {
        const { post: updated } = await blogApi.unpublishPost(post.id)
        onPostsChange((current) => current.map((item) => (item.id === post.id ? { ...item, ...updated } : item)))
        setNotice({ type: 'success', text: `“${post.title}” is back in drafts and off the public blog.` })
      } else {
        const { post: updated } = await blogApi.setPostHidden(post.id, kind === 'hide')
        onPostsChange((current) => current.map((item) => (item.id === post.id ? { ...item, ...updated } : item)))
        setNotice({ type: 'success', text: kind === 'hide' ? `“${post.title}” is hidden from the blog.` : `“${post.title}” is back on the blog.` })
      }
      setConfirm(null)
    } catch (error) {
      if (error.status === 401 || error.status === 403) return onSessionExpired()
      setConfirm((pending) => ({ ...pending, busy: false, error: error.message }))
    }
  }

  const dialog = confirm ? {
    hide: {
      title: 'Hide this post from the blog?',
      message: `Readers will no longer see “${confirm.post.title}”. Its web address and publish date are kept, and you can show it again at any time.`,
      confirmLabel: 'Hide post',
      tone: 'danger',
    },
    show: {
      title: 'Show this post on the blog again?',
      message: `“${confirm.post.title}” will be public again at ${window.location.host}${blogPostPath(confirm.post.slug)}.`,
      confirmLabel: 'Show on blog',
      tone: 'primary',
    },
    unpublish: {
      title: 'Take this post off the blog?',
      message: `“${confirm.post.title}” moves back to drafts and disappears from the public blog. Its web address stays reserved, and you can publish or schedule it again later.`,
      confirmLabel: 'Move to drafts',
      tone: 'danger',
    },
    delete: {
      title: 'Delete this post?',
      message: `“${confirm.post.title}” moves to Recently deleted${stateOf(confirm.post) === 'live' ? ' and comes off the public blog' : ''}. You can restore it for 30 days; after that it is deleted permanently.`,
      confirmLabel: 'Delete post',
      tone: 'danger',
    },
  }[confirm.kind] : null

  const existingIds = new Set(posts.map((post) => post.id))
  const recent = recentPosts.filter((entry) => existingIds.has(entry.id))

  if (posts.length === 0) {
    return (
      <Layout className="admin-card admin-post-list__empty">
        <Heading level={2} className="admin-card__heading">No posts yet</Heading>
        <Text>Write the first article for the clinic blog. You can save it as a draft until it is ready.</Text>
        <RouteLink to={ROUTES.adminNewPost} variant="primary">Write a new post</RouteLink>
      </Layout>
    )
  }

  return (
    <Layout className="admin-post-list">
      {recent.length > 0 ? (
        <Layout className="admin-card admin-post-list__recent">
          <Heading level={2} className="admin-card__heading">Recently opened</Heading>
          <List
            ariaLabel="Recently opened posts"
            className="admin-post-list__recent-links"
            items={recent.map((entry) => (
              <RouteLink key={entry.id} to={adminEditPostPath(entry.id)} variant="text">{entry.title}</RouteLink>
            ))}
          />
        </Layout>
      ) : null}

      <Layout className="admin-card admin-post-list__all">
        <Layout className="admin-post-list__controls">
          <FormField
            id="admin-post-search"
            label="Search posts"
            control="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Title, summary, or category"
            autoComplete="off"
          />
          <FormField
            id="admin-post-status"
            label="Status"
            control="select"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            options={STATUS_OPTIONS.map((option) => ({ value: option.value, label: `${option.label} (${counts[option.value]})` }))}
          />
        </Layout>

        <Text as="span" variant="note" role="status" ariaLive="polite" className="admin-post-list__count">
          Showing {visible.length} of {posts.length}
        </Text>
        {notice ? (
          <Text role={notice.type === 'error' ? 'alert' : 'status'} className={`admin-status admin-status--${notice.type}`}>{notice.text}</Text>
        ) : null}

        {visible.length > 0 ? (
          <List
            ariaLabel="Blog posts"
            className="admin-post-list__rows"
            items={visible.map((post) => (
              <Article key={post.id} ariaLabelledby={`admin-post-${post.id}`} className="admin-post-list__row">
                <Layout className="admin-post-list__row-main">
                  <Heading level={2} id={`admin-post-${post.id}`} className="admin-post-list__title">
                    <RouteLink to={adminEditPostPath(post.id)}>{post.title}</RouteLink>
                  </Heading>
                  <Layout variant="row" className="admin-post-list__meta">
                    <Text as="span" className={`admin-pill admin-pill--${{ live: 'published', hidden: 'hidden', scheduled: 'scheduled', draft: 'draft' }[stateOf(post)]}`}>
                      {{ live: 'Published', hidden: 'Hidden', scheduled: 'Scheduled', draft: 'Draft' }[stateOf(post)]}
                    </Text>
                    {post.scheduledAt ? (
                      <Text as="span" variant="note">Publishes {formatCentral(post.scheduledAt, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</Text>
                    ) : null}
                    {post.status === 'published' && post.publishedAt ? (
                      <>
                        <Text as="span" variant="note">
                          Published <Time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt)}</Time>
                        </Text>
                        {post.updatedAt
                          && new Date(post.updatedAt).getTime() > new Date(post.publishedAt).getTime()
                          && formatPostDate(post.updatedAt) !== formatPostDate(post.publishedAt) ? (
                            <Text as="span" variant="note">
                              Updated <Time dateTime={post.updatedAt}>{formatPostDate(post.updatedAt)}</Time>
                            </Text>
                          ) : null}
                        {typeof post.totalViews === 'number' ? (
                          <Text as="span" variant="note">
                            {post.totalViews.toLocaleString()} {post.totalViews === 1 ? 'view' : 'views'}
                            {typeof post.uniqueViews === 'number' ? ` (${post.uniqueViews.toLocaleString()} unique)` : ''}
                          </Text>
                        ) : null}
                      </>
                    ) : (
                      <Text as="span" variant="note">
                        Updated <Time dateTime={post.updatedAt}>{formatPostDate(post.updatedAt)}</Time>
                      </Text>
                    )}
                    {post.tags.length > 0 ? (
                      <Text as="span" variant="note">{post.tags.map((tag) => tag.name).join(', ')}</Text>
                    ) : null}
                  </Layout>
                </Layout>
                <Layout variant="actions" className="admin-post-list__actions" ariaLabel={`Actions for ${post.title}`}>
                  <Layout variant="row" className="admin-post-list__action-group">
                    <RouteLink to={adminEditPostPath(post.id)} variant="ghost" className="admin-post-list__action" ariaLabel={`Edit ${post.title}`}>Edit</RouteLink>
                    {stateOf(post) === 'live' ? (
                      <RouteLink to={blogPostPath(post.slug)} variant="ghost" className="admin-post-list__action" ariaLabel={`View ${post.title} on the blog`}>View</RouteLink>
                    ) : null}
                    <Button
                      variant="ghost"
                      className="admin-post-list__action"
                      ariaLabel={`Download ${post.title} as a Word document`}
                      disabled={downloading === post.id}
                      onClick={() => download(post)}
                    >
                      {downloading === post.id ? 'Preparing…' : 'Download'}
                    </Button>
                  </Layout>
                  {post.status === 'published' ? (
                    <Layout variant="row" className="admin-post-list__action-group admin-post-list__action-group--visibility">
                      {stateOf(post) === 'live' ? (
                        <Button variant="ghost" className="admin-post-list__action" ariaLabel={`Hide ${post.title} from the blog`} onClick={() => setConfirm({ kind: 'hide', post })}>Hide</Button>
                      ) : (
                        <Button variant="ghost" className="admin-post-list__action" ariaLabel={`Show ${post.title} on the blog`} onClick={() => setConfirm({ kind: 'show', post })}>Show on blog</Button>
                      )}
                      <Button variant="ghost" className="admin-post-list__action" ariaLabel={`Move ${post.title} to drafts`} onClick={() => setConfirm({ kind: 'unpublish', post })}>Move to drafts</Button>
                    </Layout>
                  ) : null}
                  <Button variant="ghost" className="admin-post-list__action admin-post-list__action--delete admin-danger" ariaLabel={`Delete ${post.title}`} onClick={() => setConfirm({ kind: 'delete', post })}>Delete</Button>
                </Layout>
              </Article>
            ))}
          />
        ) : (
          <Text>No posts match these filters.</Text>
        )}
      </Layout>

      <AdminConfirmDialog
        open={Boolean(dialog)}
        title={dialog?.title ?? ''}
        message={dialog?.message ?? ''}
        confirmLabel={dialog?.confirmLabel ?? ''}
        tone={dialog?.tone}
        busy={confirm?.busy}
        error={confirm?.error}
        onConfirm={runConfirmed}
        onCancel={() => setConfirm(null)}
      />
    </Layout>
  )
}

export default AdminPostList
