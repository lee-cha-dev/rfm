import { useCallback, useEffect } from 'react'
import { useLocation, useNavigate, useOutletContext, useParams } from 'react-router'
import AdminLoadState from '../components/AdminLoadState.jsx'
import AdminPanel from '../components/AdminPanel.jsx'
import AdminPostEditor from '../components/AdminPostEditor.jsx'
import { RouteLink } from '../components/base/index.js'
import { ROUTES } from '../config/routes.js'
import { useAdminResource } from '../hooks/useAdminResource.js'
import { blogApi } from '../utils/blogApi.js'

/**
 * Loads one post (any status) and the category list for editing, records it
 * as recently opened, and returns to the Blogs panel after deletion.
 *
 * @returns {import('react').JSX.Element} The edit-post admin panel.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminEditPostPage() {
  const { postId } = useParams()
  const { expire, recent, author } = useOutletContext()
  const navigate = useNavigate()
  const location = useLocation()
  const load = useCallback(async (options) => {
    const [{ post }, { tags }] = await Promise.all([
      blogApi.getAdminPost(postId, options),
      blogApi.listTags(options),
    ])
    return { post, tags }
  }, [postId])
  const { status, data, error, reload, setData } = useAdminResource(load, expire)
  const { remember, forget } = recent
  const post = data?.post

  useEffect(() => {
    if (post) remember({ id: post.id, title: post.title })
  }, [post, remember])

  useEffect(() => {
    if (error?.status === 404) forget(Number(postId))
  }, [error, forget, postId])

  return (
    <AdminPanel
      compact
      eyebrow="Blogs"
      heading="Edit post"
      actions={<RouteLink to={ROUTES.adminPosts} variant="text">Back to all posts</RouteLink>}
    >
      {status === 'ready' ? (
        <AdminPostEditor
          key={post.id}
          post={post}
          tags={data.tags}
          initialMessage={location.state?.flash}
          defaultAuthorName={author?.displayName}
          onSessionExpired={expire}
          onSaved={(saved) => {
            remember({ id: saved.id, title: saved.title })
            setData((current) => ({ ...current, post: saved }))
          }}
          onDeleted={() => {
            forget(post.id)
            navigate(ROUTES.adminPosts, { replace: true })
          }}
        />
      ) : (
        <AdminLoadState
          status={status}
          message={error?.status === 404 ? 'This post no longer exists.' : error?.message}
          onRetry={error?.status === 404 ? undefined : reload}
        />
      )}
    </AdminPanel>
  )
}

export default AdminEditPostPage
