import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useOutletContext, useSearchParams } from 'react-router'
import AdminLoadState from '../components/AdminLoadState.jsx'
import AdminPanel from '../components/AdminPanel.jsx'
import AdminPostEditor from '../components/AdminPostEditor.jsx'
import { adminEditPostPath } from '../config/routes.js'
import { useAdminResource } from '../hooks/useAdminResource.js'
import { blogApi } from '../utils/blogApi.js'
import { newLocalDraftId } from '../utils/draftStore.js'

/**
 * The New Blog panel. Each new post gets a browser draft id; once the author
 * types, it is added to the address (?draft=…) so a refresh, crash, or return
 * from the Drafts panel reopens the same autosaved work. After the first
 * server save the author continues in the post's edit route.
 *
 * @returns {import('react').JSX.Element} The New Blog admin panel.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminNewPostPage() {
  const { expire, recent, author } = useOutletContext()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const draftParam = searchParams.get('draft')
  const [freshId, setFreshId] = useState(newLocalDraftId)
  const localId = draftParam || freshId
  const previousParam = useRef(draftParam)
  const loadTags = useCallback((options) => blogApi.listTags(options), [])
  const { status, data, error, reload } = useAdminResource(loadTags, expire)

  // Recording the draft id in the address keeps the same id, so the editor is
  // not remounted while the author types.
  const handleLocalDraftStarted = useCallback((id) => {
    setSearchParams({ draft: id }, { replace: true })
  }, [setSearchParams])

  // Opening New Blog again (the ?draft parameter goes away) starts a new post.
  useEffect(() => {
    if (previousParam.current && !draftParam) setFreshId(newLocalDraftId())
    previousParam.current = draftParam
  }, [draftParam])

  return (
    <AdminPanel compact eyebrow="New Blog" heading="Write a new post">
      {status === 'ready' ? (
        <AdminPostEditor
          key={localId}
          post={null}
          localId={localId}
          tags={data.tags}
          defaultAuthorName={author?.displayName}
          onSessionExpired={expire}
          onLocalDraftStarted={handleLocalDraftStarted}
          onSaved={(post) => {
            recent.remember(post)
            navigate(adminEditPostPath(post.id), {
              replace: true,
              state: { flash: post.status === 'published' ? 'Post published. It is now live on the blog.' : 'Draft saved.' },
            })
          }}
        />
      ) : <AdminLoadState status={status} message={error?.message} onRetry={reload} />}
    </AdminPanel>
  )
}

export default AdminNewPostPage
