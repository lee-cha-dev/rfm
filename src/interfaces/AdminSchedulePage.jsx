import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router'
import AdminConfirmDialog from '../components/AdminConfirmDialog.jsx'
import AdminLoadState from '../components/AdminLoadState.jsx'
import AdminPanel from '../components/AdminPanel.jsx'
import AdminScheduleForm from '../components/AdminScheduleForm.jsx'
import Calendar from '../components/base/Calendar.jsx'
import { Layout } from '../components/base/index.js'
import { adminEditPostPath } from '../config/routes.js'
import { useAdminResource } from '../hooks/useAdminResource.js'
import { useApiResource } from '../hooks/useApiResource.js'
import { useMediaQuery } from '../hooks/useMediaQuery.js'
import { useSessionState } from '../hooks/useSessionState.js'
import { blogApi } from '../utils/blogApi.js'
import { filterPosts } from '../utils/blogFilters.js'
import { readDraft } from '../utils/draftStore.js'
import {
  addDays, centralParts, centralToday, centralToUtc, formatCentral,
} from '../../shared/centralTime.js'
import './AdminSchedulePage.css'

const LONG_FORMAT = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }
const MAX_AHEAD_MS = 2 * 366 * 86_400_000
const DESKTOP = '(min-width: 1100px)'
const BOTTOM_GAP = 16
const MIN_DESKTOP_HEIGHT = 580
const CALENDAR_VIEWS = Object.freeze(['month', 'week', 'day'])
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/

// Accepts a remembered selection only in the shape the panel writes. The date
// and time may be mid-edit (empty or partial), exactly as the inputs allow.
function isStoredSelection(value) {
  return Boolean(value)
    && typeof value === 'object'
    && (value.postId === null || Number.isSafeInteger(value.postId))
    && typeof value.dateKey === 'string'
    && typeof value.time === 'string'
}

/**
 * The Schedule panel: a month/week/day calendar of scheduled and published
 * posts beside a scheduling form. The calendar and the form share one
 * selection (draft, date, time), so typing a date or time moves and
 * highlights the calendar, and clicking a day or time slot fills the form.
 * A dashed preview shows where the publication will land. Scheduling,
 * rescheduling, and cancelling are confirmed first. All times are Central.
 *
 * @returns {import('react').JSX.Element} The Schedule admin panel.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminSchedulePage() {
  const { expire } = useOutletContext()
  const navigate = useNavigate()
  const loadPosts = useCallback((options) => blogApi.listAdminPosts(options), [])
  const { status, data, error, reload, setData } = useAdminResource(loadPosts, expire)

  const today = centralToday()
  // The calendar view, draft search, and planned schedule (draft, date, time)
  // are remembered for the tab's session, so leaving the panel by accident does
  // not lose the plan. Signing out forgets them.
  const [view, setView] = useSessionState(
    'rfm.blogAdmin.schedule.view',
    'month',
    (value) => CALENDAR_VIEWS.includes(value),
  )
  const [anchor, setAnchor] = useSessionState(
    'rfm.blogAdmin.schedule.anchor',
    today,
    (value) => typeof value === 'string' && DATE_KEY.test(value),
  )
  const [selection, setSelection] = useSessionState(
    'rfm.blogAdmin.schedule.selection',
    { postId: null, dateKey: addDays(today, 1), time: '09:00' },
    isStoredSelection,
  )
  const [query, setQuery] = useSessionState('rfm.blogAdmin.schedule.query', '')
  const [confirm, setConfirm] = useState(null)
  const [message, setMessage] = useState(null)
  const desktop = useMediaQuery(DESKTOP)
  const areaRef = useRef(null)

  // Desktop: the calendar and panel fill the window below the page title,
  // ending 16px above the window's bottom edge, so both fit on screen.
  useEffect(() => {
    const area = areaRef.current
    if (!area) return undefined
    if (!desktop) {
      area.style.removeProperty('height')
      return undefined
    }
    const size = () => {
      const top = area.getBoundingClientRect().top + window.scrollY
      area.style.height = `${Math.max(MIN_DESKTOP_HEIGHT, window.innerHeight - top - BOTTOM_GAP)}px`
    }
    size()
    window.addEventListener('resize', size)
    return () => window.removeEventListener('resize', size)
  }, [desktop, status])

  const posts = useMemo(() => data?.posts ?? [], [data])
  const selectedPost = posts.find((post) => post.id === selection.postId && post.status === 'draft') ?? null

  // The chosen draft's saved content, for the preview in the panel.
  const previewId = selectedPost?.id ?? null
  const loadPreview = useCallback(
    (options) => (previewId ? blogApi.getAdminPost(previewId, options) : Promise.resolve(null)),
    [previewId],
  )
  const preview = useApiResource(loadPreview)
  const instant = centralToUtc(selection.dateKey, selection.time)
  const now = Date.now()

  let timeError = ''
  if (!instant) timeError = 'Enter a valid date and time.'
  else if (instant.getTime() < now + 60_000) timeError = 'That time has already passed. Choose a future date and time.'
  else if (instant.getTime() > now + MAX_AHEAD_MS) timeError = 'Choose a time within the next two years.'
  const summary = instant && !timeError ? formatCentral(instant, LONG_FORMAT) : ''
  const shortSummary = instant && !timeError
    // Keep the time and zone together ("9:00 AM CST") when the line wraps.
    ? `${formatCentral(instant, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZoneName: undefined })} · ${formatCentral(instant, { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '\u00a0')}`
    : ''

  // The entered date is always the calendar's focus, in every view.
  function revealDate(dateKey) {
    if (DATE_KEY.test(dateKey)) setAnchor(dateKey)
  }

  function selectPost(postId) {
    const post = posts.find((item) => item.id === postId)
    setMessage(null)
    if (post?.scheduledAt) {
      const parts = centralParts(post.scheduledAt)
      setSelection({ postId, dateKey: parts.dateKey, time: parts.time })
      revealDate(parts.dateKey)
    } else {
      setSelection((current) => ({ ...current, postId }))
    }
  }

  const events = useMemo(() => {
    const list = []
    for (const post of posts) {
      if (post.status === 'draft' && post.scheduledAt) {
        const parts = centralParts(post.scheduledAt)
        list.push({
          id: `scheduled-${post.id}`, postId: post.id, dateKey: parts.dateKey, time: parts.time, title: post.title,
          tone: 'scheduled', selected: post.id === selection.postId,
          ariaLabel: `Scheduled: ${post.title}, ${formatCentral(post.scheduledAt)}. Choose to change.`,
        })
      } else if (post.status === 'published' && post.publishedAt) {
        const parts = centralParts(post.publishedAt)
        list.push({
          id: `published-${post.id}`, postId: post.id, dateKey: parts.dateKey, time: parts.time, title: post.title,
          tone: post.hiddenAt ? 'hidden' : 'published',
          ariaLabel: `${post.hiddenAt ? 'Published, hidden' : 'Published'}: ${post.title}, ${formatCentral(post.publishedAt)}. Opens the editor.`,
        })
      }
    }
    if (selectedPost && instant && !timeError && instant.toISOString() !== selectedPost.scheduledAt) {
      const parts = centralParts(instant)
      list.push({
        id: 'preview', postId: selectedPost.id, dateKey: parts.dateKey, time: parts.time,
        title: `${selectedPost.title} (${selectedPost.scheduledAt ? 'new time' : 'not yet scheduled'})`, tone: 'preview',
        ariaLabel: `Preview: ${selectedPost.title} would publish ${formatCentral(instant)}`,
      })
    }
    return list
  }, [posts, selection.postId, selectedPost, instant, timeError])

  const drafts = filterPosts(posts.filter((post) => post.status === 'draft'), { query })

  function onSelectEvent(event) {
    if (event.tone === 'scheduled') selectPost(event.postId)
    else if (event.tone !== 'preview') navigate(adminEditPostPath(event.postId))
  }

  async function runConfirmed() {
    const { kind } = confirm
    setConfirm((current) => ({ ...current, busy: true, error: '' }))
    try {
      const { post } = await blogApi.schedulePost(selectedPost.id, kind === 'cancel' ? null : instant.toISOString())
      setData((current) => ({ ...current, posts: current.posts.map((item) => (item.id === post.id ? { ...item, ...post } : item)) }))
      setMessage({
        type: 'success',
        text: kind === 'cancel'
          ? `Schedule cancelled. “${post.title}” stays a draft.`
          : `“${post.title}” will publish ${formatCentral(post.scheduledAt, LONG_FORMAT)}.`,
      })
      setConfirm(null)
    } catch (failure) {
      if (failure.status === 401 || failure.status === 403) return expire()
      setConfirm((current) => ({ ...current, busy: false, error: failure.message }))
    }
  }

  const dialog = confirm && selectedPost ? {
    schedule: {
      title: 'Schedule for publication?',
      message: `“${selectedPost.title}” will be published to the public blog on ${summary}. You can change or cancel this any time before then.`,
      confirmLabel: 'Schedule',
      tone: 'primary',
    },
    reschedule: {
      title: 'Change the publication time?',
      message: `“${selectedPost.title}” will now be published on ${summary}${selectedPost.scheduledAt ? ` instead of ${formatCentral(selectedPost.scheduledAt, LONG_FORMAT)}` : ''}.`,
      confirmLabel: 'Save new time',
      tone: 'primary',
    },
    cancel: {
      title: 'Cancel this scheduled publication?',
      message: `“${selectedPost.title}” stays a draft and will not be published automatically.`,
      confirmLabel: 'Cancel schedule',
      tone: 'danger',
    },
  }[confirm.kind] : null

  return (
    <AdminPanel compact eyebrow="Schedule" heading="Publishing schedule">
      {status === 'ready' ? (
        <Layout elementRef={areaRef} className="admin-schedule">
          <Layout className="admin-card admin-schedule__calendar">
            <Calendar
              fill={desktop}
              view={view}
              anchor={anchor}
              today={today}
              selected={{ dateKey: selection.dateKey, time: view === 'month' ? undefined : selection.time }}
              events={events}
              zoneLabel={`Central Time (${formatCentral(instant ?? now, { timeZoneName: 'short' }).split(' ').pop()})`}
              onNavigate={setAnchor}
              onViewChange={setView}
              onSelectEvent={onSelectEvent}
              onSelectSlot={({ dateKey, time }) => {
                setMessage(null)
                setSelection((current) => ({ ...current, dateKey, time: time ?? current.time }))
                // Focus the chosen day so Week and Day views open on it.
                setAnchor(dateKey)
              }}
            />
          </Layout>
          <Layout className="admin-schedule__panel">
            <AdminScheduleForm
              drafts={drafts}
              query={query}
              onQueryChange={setQuery}
              selection={selection}
              onSelectPost={selectPost}
              onDateChange={(dateKey) => {
                setMessage(null)
                setSelection((current) => ({ ...current, dateKey }))
                revealDate(dateKey)
              }}
              onTimeChange={(time) => {
                setMessage(null)
                setSelection((current) => ({ ...current, time }))
              }}
              selectedPost={selectedPost}
              preview={{
                status: preview.status,
                post: preview.data?.post?.id === previewId ? preview.data.post : null,
                error: preview.error?.message,
                reload: preview.reload,
              }}
              summary={shortSummary}
              error={selectedPost || selection.dateKey ? timeError : ''}
              hasBrowserChanges={Boolean(selectedPost && readDraft(`post:${selectedPost.id}`))}
              message={message}
              busy={Boolean(confirm?.busy)}
              onSchedule={() => setConfirm({ kind: selectedPost?.scheduledAt ? 'reschedule' : 'schedule', busy: false, error: '' })}
              onCancelSchedule={() => setConfirm({ kind: 'cancel', busy: false, error: '' })}
              onClear={() => {
                setMessage(null)
                setSelection((current) => ({ ...current, postId: null }))
              }}
            />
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
      ) : <AdminLoadState status={status} message={error?.message} onRetry={reload} />}
    </AdminPanel>
  )
}

export default AdminSchedulePage
