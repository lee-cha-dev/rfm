import { useCallback } from 'react'
import { useOutletContext } from 'react-router'
import AdminBlogSettingsForm from '../components/AdminBlogSettingsForm.jsx'
import AdminCategoryManager from '../components/AdminCategoryManager.jsx'
import AdminLoadState from '../components/AdminLoadState.jsx'
import AdminPanel from '../components/AdminPanel.jsx'
import { Layout } from '../components/base/index.js'
import { useAdminResource } from '../hooks/useAdminResource.js'
import { blogApi } from '../utils/blogApi.js'
import './AdminSettingsPage.css'

/**
 * The Blog Settings panel: category management, the public blog's
 * introduction and paging, and the author's byline.
 *
 * @returns {import('react').JSX.Element} The Blog Settings admin panel.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminSettingsPage() {
  const { author, setAuthor, expire } = useOutletContext()
  const load = useCallback(async (options) => {
    const [settingsResult, { tags }] = await Promise.all([
      blogApi.getSettings(options),
      blogApi.listTags(options),
    ])
    return { ...settingsResult, tags }
  }, [])
  const { status, data, error, reload, setData } = useAdminResource(load, expire)

  return (
    <AdminPanel
      eyebrow="Blog Settings"
      heading="Categories & settings"
      description="Organize posts into categories and adjust how the public blog introduces itself."
    >
      {status === 'ready' ? (
        <Layout className="admin-settings-page__grid">
          <AdminCategoryManager
            tags={data.tags}
            onChange={(tags) => setData((current) => ({ ...current, tags }))}
            onSessionExpired={expire}
          />
          <AdminBlogSettingsForm
            settings={data.settings}
            profile={data.profile}
            email={author.email}
            onSessionExpired={expire}
            onSaved={(result) => {
              setData((current) => ({ ...current, ...result }))
              setAuthor({ ...author, displayName: result.profile.displayName })
            }}
          />
        </Layout>
      ) : <AdminLoadState status={status} message={error?.message} onRetry={reload} />}
    </AdminPanel>
  )
}

export default AdminSettingsPage
