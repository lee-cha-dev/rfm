import { useState } from 'react'
import { Button, Form, FormField, Heading, Layout, Text } from './base/index.js'
import { blogApi } from '../utils/blogApi.js'
import './AdminBlogSettingsForm.css'

/**
 * Edits the public blog's introduction (eyebrow, heading, and lede), how
 * many posts each browse page reveals, and the signed-in author's byline.
 *
 * @param {object} props The settings properties.
 * @param {{eyebrow: string, heading: string, lede: string, postsPerPage: number}} props.settings The saved settings.
 * @param {{displayName: string}} props.profile The author's saved profile.
 * @param {string} props.email The signed-in author's email.
 * @param {(result: {settings: object, profile: object}) => void} props.onSaved Receives saved values.
 * @param {() => void} props.onSessionExpired Called when the server reports the session ended.
 * @returns {import('react').JSX.Element} The blog settings forms.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminBlogSettingsForm({ settings, profile, email, onSaved, onSessionExpired }) {
  const [blogForm, setBlogForm] = useState({ ...settings, postsPerPage: String(settings.postsPerPage) })
  const [profileForm, setProfileForm] = useState(profile)
  const [blogState, setBlogState] = useState({ busy: false, errors: {}, message: null })
  const [profileState, setProfileState] = useState({ busy: false, errors: {}, message: null })

  async function submit(event, body, setState, successText) {
    event.preventDefault()
    setState({ busy: true, errors: {}, message: null })
    try {
      const result = await blogApi.saveSettings(body)
      onSaved(result)
      setState({ busy: false, errors: {}, message: { type: 'success', text: successText } })
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        onSessionExpired()
        return
      }
      setState({ busy: false, errors: error.fields ?? {}, message: { type: 'error', text: error.message } })
    }
  }

  const statusMessage = (state) => (state.message ? (
    <Text
      role={state.message.type === 'error' ? 'alert' : 'status'}
      className={`admin-status admin-status--${state.message.type}`}
    >
      {state.message.text}
    </Text>
  ) : null)

  return (
    <Layout className="admin-blog-settings">
      <Layout className="admin-card">
        <Heading level={2} className="admin-card__heading">Blog page introduction</Heading>
        <Text className="admin-card__intro">The eyebrow, heading, and introduction at the top of the public blog.</Text>
        <Form
          ariaLabel="Blog page introduction"
          noValidate
          onSubmit={(event) => submit(
            event,
            { settings: { ...blogForm, postsPerPage: Number(blogForm.postsPerPage) } },
            setBlogState,
            'Blog settings saved.',
          )}
          className="admin-blog-settings__form"
        >
          <FormField
            id="settings-eyebrow"
            label="Eyebrow"
            value={blogForm.eyebrow}
            onChange={(event) => setBlogForm({ ...blogForm, eyebrow: event.target.value })}
            maxLength={60}
            error={blogState.errors.eyebrow}
          />
          <FormField
            id="settings-heading"
            label="Heading"
            value={blogForm.heading}
            onChange={(event) => setBlogForm({ ...blogForm, heading: event.target.value })}
            maxLength={120}
            error={blogState.errors.heading}
          />
          <FormField
            id="settings-lede"
            label="Introduction"
            control="textarea"
            value={blogForm.lede}
            onChange={(event) => setBlogForm({ ...blogForm, lede: event.target.value })}
            maxLength={400}
            error={blogState.errors.lede}
          />
          <FormField
            id="settings-page-size"
            label="Posts per page"
            control="number"
            min={3}
            max={48}
            value={blogForm.postsPerPage}
            onChange={(event) => setBlogForm({ ...blogForm, postsPerPage: event.target.value })}
            hint="How many posts “All posts” shows before the Show more button (3–48)."
            error={blogState.errors.postsPerPage}
            className="admin-blog-settings__number"
          />
          <Button type="submit" disabled={blogState.busy}>{blogState.busy ? 'Saving…' : 'Save blog settings'}</Button>
        </Form>
        {statusMessage(blogState)}
      </Layout>

      <Layout className="admin-card">
        <Heading level={2} className="admin-card__heading">Your author profile</Heading>
        <Text className="admin-card__intro">Signed in as {email}. Your name appears as the byline on your posts.</Text>
        <Form
          ariaLabel="Author profile"
          noValidate
          onSubmit={(event) => submit(event, { profile: profileForm }, setProfileState, 'Author profile saved.')}
          className="admin-blog-settings__form"
        >
          <FormField
            id="settings-display-name"
            label="Byline name"
            value={profileForm.displayName}
            onChange={(event) => setProfileForm({ displayName: event.target.value })}
            maxLength={80}
            hint="For example: Ro Henry, APRN"
            error={profileState.errors.displayName}
          />
          <Button type="submit" disabled={profileState.busy}>{profileState.busy ? 'Saving…' : 'Save profile'}</Button>
        </Form>
        {statusMessage(profileState)}
      </Layout>
    </Layout>
  )
}

export default AdminBlogSettingsForm
