import { useCallback } from 'react'
import { useOutletContext } from 'react-router'
import AdminLoadState from '../components/AdminLoadState.jsx'
import AdminPanel from '../components/AdminPanel.jsx'
import AdminPostList from '../components/AdminPostList.jsx'
import { RouteLink } from '../components/base/index.js'
import { ROUTES } from '../config/routes.js'
import { useAdminResource } from '../hooks/useAdminResource.js'
import { blogApi } from '../utils/blogApi.js'

/**
 * The Blogs panel: every post, drafts included, with links to edit any post
 * or reopen a recently opened one.
 *
 * @returns {import('react').JSX.Element} The Blogs admin panel.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminPostsPage() {
  const { expire, recent } = useOutletContext()
  const loadPosts = useCallback((options) => blogApi.listAdminPosts(options), [])
  const { status, data, error, reload, setData } = useAdminResource(loadPosts, expire)

  return (
    <AdminPanel
      eyebrow="Blogs"
      heading="All posts"
      description="Every post, live, hidden, or draft. Edit, download a Word copy, hide, or delete."
      actions={<RouteLink to={ROUTES.adminNewPost} variant="primary">New blog post</RouteLink>}
    >
      {status === 'ready'
        ? (
            <AdminPostList
              posts={data.posts}
              recentPosts={recent.entries}
              onPostsChange={(update) => setData((current) => ({ ...current, posts: update(current.posts) }))}
              onForget={recent.forget}
              onSessionExpired={expire}
            />
          )
        : <AdminLoadState status={status} message={error?.message} onRetry={reload} />}
    </AdminPanel>
  )
}

export default AdminPostsPage
