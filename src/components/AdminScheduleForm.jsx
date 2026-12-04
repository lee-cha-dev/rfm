import { Button, Fieldset, FormField, Heading, Layout, List, RichText, RouteLink, Text, Time } from './base/index.js'
import { adminEditPostPath } from '../config/routes.js'
import { formatCentral } from '../../shared/centralTime.js'
import { formatPostDate } from '../utils/blogFilters.js'
import './AdminScheduleForm.css'

/**
 * The scheduling panel beside the calendar: search and choose an
 * unpublished draft, then set the Central Time date and time to publish it.
 * The date and time stay in sync with the calendar (the owning page shares
 * one selection between them). A scheduled draft can be rescheduled or have
 * its schedule cancelled here.
 *
 * @param {object} props The form properties.
 * @param {readonly object[]} props.drafts Draft posts matching the search, scheduled or not.
 * @param {string} props.query The draft search text.
 * @param {(query: string) => void} props.onQueryChange Search callback.
 * @param {{postId: number|null, dateKey: string, time: string}} props.selection The shared selection.
 * @param {(postId: number) => void} props.onSelectPost Chooses a draft.
 * @param {(dateKey: string) => void} props.onDateChange Date input callback.
 * @param {(time: string) => void} props.onTimeChange Time input callback.
 * @param {object|null} props.selectedPost The chosen draft.
 * @param {{status: 'loading'|'ready'|'error', post: object|null, error?: string, reload: () => void}} props.preview
 *   The chosen draft's saved content, previewed as readers will see it so the author can confirm the choice.
 * @param {string} props.summary The resolved publication time, or ''.
 * @param {string} props.error A date/time problem, or ''.
 * @param {boolean} props.hasBrowserChanges Whether the chosen draft has unsaved changes in this browser.
 * @param {{type: string, text: string}|null} props.message The last action's result.
 * @param {boolean} props.busy Whether an action is running.
 * @param {() => void} props.onSchedule Schedules or reschedules the draft.
 * @param {() => void} props.onCancelSchedule Cancels the draft's schedule.
 * @param {() => void} props.onClear Clears the chosen draft.
 * @returns {import('react').JSX.Element} The scheduling panel.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminScheduleForm({
  drafts, query, onQueryChange, selection, onSelectPost, onDateChange, onTimeChange, selectedPost, preview,
  summary, error, hasBrowserChanges, message, busy, onSchedule, onCancelSchedule, onClear,
}) {
  const isScheduled = Boolean(selectedPost?.scheduledAt)
  const unscheduled = drafts.filter((post) => !post.scheduledAt)
    .sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base', numeric: true }))
  const scheduled = drafts.filter((post) => post.scheduledAt)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))

  const draftButton = (post) => (
    <Button
      key={post.id}
      variant="ghost"
      ariaPressed={post.id === selection.postId}
      onClick={() => onSelectPost(post.id)}
      className={`admin-schedule-form__draft${post.id === selection.postId ? ' admin-schedule-form__draft--selected' : ''}`}
    >
      <Text as="span" className="admin-schedule-form__draft-title">{post.title}</Text>
      <Text as="span" variant="note" className="admin-schedule-form__draft-note">
        {post.scheduledAt ? `Scheduled · ${formatCentral(post.scheduledAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : 'Not scheduled'}
      </Text>
    </Button>
  )

  return (
    <Layout className="admin-schedule-form">
      <Layout className="admin-card admin-schedule-form__card">

        <Fieldset legend={isScheduled ? "1. Scheduled draft" : (selectedPost ? "1. Chosen draft" : "1. Choose a draft")} className="admin-schedule-form__step admin-schedule-form__step--drafts">
          {selectedPost ? (
            <>
              {/* Fills the space the draft list leaves: the saved draft, as readers will see it. */}
              <Layout className="admin-schedule-form__preview" ariaLabel={`Preview of ${selectedPost.title}`}>
                <Layout className="admin-schedule-form__preview-bar">
                  <Text as="span" className="admin-schedule-form__preview-label">
                    {hasBrowserChanges ? 'Preview · last saved version' : 'Preview · as readers will see it'}
                  </Text>
                  <Layout variant="actions" className="admin-schedule-form__preview-actions">
                    <RouteLink to={adminEditPostPath(selectedPost.id)} variant="text">Open in editor</RouteLink>
                    <Button variant="text" onClick={onClear}>Choose another</Button>
                  </Layout>
                </Layout>
                <Layout className="admin-schedule-form__preview-body">
                  {preview.status === 'loading' ? <Text variant="note" role="status">Loading preview…</Text> : null}
                  {preview.status === 'error' ? (
                    <Layout className="admin-schedule-form__preview-error">
                      <Text role="alert" className="admin-status admin-status--error">{preview.error ?? 'The preview could not be loaded.'}</Text>
                      <Button variant="text" onClick={preview.reload}>Try again</Button>
                    </Layout>
                  ) : null}
                  {preview.status === 'ready' && preview.post ? (
                    <>
                      <Heading level={3} className="admin-schedule-form__preview-title">{preview.post.title}</Heading>
                      <Text variant="note" className="admin-schedule-form__preview-meta">
                        {(selectedPost.tags?.length ? selectedPost.tags.map((tag) => tag.name).join(', ') : 'General')}
                        {` · ${selectedPost.readingMinutes} min read · Saved `}
                        <Time dateTime={selectedPost.updatedAt}>{formatPostDate(selectedPost.updatedAt)}</Time>
                      </Text>
                      {preview.post.excerpt ? <Text className="admin-schedule-form__preview-summary">{preview.post.excerpt}</Text> : null}
                      <RichText document={preview.post.content} className="admin-schedule-form__preview-text" />
                    </>
                  ) : null}
                </Layout>
              </Layout>
            </>
          ) : (
            <>
              <FormField
                id="schedule-draft-search"
                label="Search drafts"
                hideLabel
                control="search"
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
                placeholder="Search drafts by title or category"
                autoComplete="off"
              />
              {/* The only scrolling part of the panel; group headings stay pinned. */}
              <Layout className="admin-schedule-form__drafts" ariaLabel="Drafts you can schedule">
                {unscheduled.length ? (
                  <Layout className="admin-schedule-form__group">
                    <Text as="span" className="admin-schedule-form__group-heading">Not scheduled ({unscheduled.length}) · A–Z</Text>
                    <List ariaLabel="Unscheduled drafts" className="admin-schedule-form__list" items={unscheduled.map(draftButton)} />
                  </Layout>
                ) : null}
                {scheduled.length ? (
                  <Layout className="admin-schedule-form__group">
                    <Text as="span" className="admin-schedule-form__group-heading">Already scheduled ({scheduled.length}) · by date</Text>
                    <List ariaLabel="Scheduled drafts" className="admin-schedule-form__list" items={scheduled.map(draftButton)} />
                  </Layout>
                ) : null}
                {!drafts.length ? <Text variant="note" className="admin-schedule-form__empty">{query ? 'No drafts match your search.' : 'No drafts yet. Write one in New Blog, then schedule it here.'}</Text> : null}
              </Layout>
            </>
          )}
        </Fieldset>

        <Fieldset legend="2. Date and time (Central Time)" className="admin-schedule-form__step admin-schedule-form__step--when">
          <Text variant="note" className="admin-schedule-form__hint">Or click a day or time on the calendar.</Text>
          <Layout className="admin-schedule-form__when">
            <FormField id="schedule-date" label="Date" control="date" value={selection.dateKey} onChange={(event) => onDateChange(event.target.value)} />
            <FormField id="schedule-time" label="Time" control="time" step={300} value={selection.time} onChange={(event) => onTimeChange(event.target.value)} />
          </Layout>
          {error ? (
            <Text role="alert" className="admin-status admin-status--error">{error}</Text>
          ) : summary ? (
            <Text className="admin-schedule-form__summary">
              <Text as="span" className="admin-schedule-form__summary-label">Publishes</Text>{summary}
            </Text>
          ) : null}
        </Fieldset>

        {hasBrowserChanges ? (
          <Text className="admin-status admin-status--error">
            This draft has unsaved changes in this browser. Only the last saved version will be published. Open it in the editor and save first.
          </Text>
        ) : null}
        {message ? (
          <Text role={message.type === 'error' ? 'alert' : 'status'} className={`admin-status admin-status--${message.type}`}>{message.text}</Text>
        ) : null}

        <Layout className="admin-schedule-form__actions">
          <Button onClick={onSchedule} disabled={busy || !selectedPost || Boolean(error)}>
            {isScheduled ? 'Save new time' : 'Schedule'}
          </Button>
          {isScheduled ? (
            <Button variant="ghost" className="admin-danger" onClick={onCancelSchedule} disabled={busy}>Cancel schedule</Button>
          ) : null}
        </Layout>
      </Layout>
    </Layout>
  )
}

export default AdminScheduleForm
