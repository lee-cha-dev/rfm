import { useCallback, useEffect, useRef, useState } from 'react'
import AdminConfirmDialog from './AdminConfirmDialog.jsx'
import AdminCoverImage from './AdminCoverImage.jsx'
import { Button, Fieldset, Figure, FileDrop, FormField, Heading, Image, Layout, RouteLink, Text, Time } from './base/index.js'
import RichTextEditor from './base/RichTextEditor.jsx'
import { blogPostPath, ROUTES } from '../config/routes.js'
import { formatCentral } from '../../shared/centralTime.js'
import { blogApi } from '../utils/blogApi.js'
import { documentHasText, draftKey, readDraft, removeDraft, writeDraft } from '../utils/draftStore.js'
import { formatPostDate } from '../utils/blogFilters.js'
import { buildPostPath } from '../../shared/slug.js'
import { matchCategories } from '../utils/postMetadata.js'
import { IMPORT_ACCEPT, ImportError, importPostFile } from '../utils/wordImport.js'
import { countPendingPictures, isStoredImage, uploadPicture } from '../utils/imageUpload.js'
import './AdminPostEditor.css'

const LIMITS = Object.freeze({ title: 160, excerpt: 300, authorName: 80, coverImageAlt: 300 })
const EMPTY_DOCUMENT = Object.freeze({ type: 'doc', content: [{ type: 'paragraph' }] })
const AUTOSAVE_DELAY_MS = 600

function toForm(post, defaultAuthorName = '') {
  return {
    title: post?.title ?? '',
    excerpt: post?.excerpt ?? '',
    authorName: post?.author?.displayName ?? defaultAuthorName,
    coverImage: toCoverImage(post?.coverImage),
    coverImageAlt: post?.coverImage?.alt ?? '',
    content: post?.content ?? EMPTY_DOCUMENT,
    tagIds: (post?.tags ?? []).map((tag) => tag.id).sort((a, b) => a - b),
  }
}

/** Keeps just what the form needs of a blog image: where it is and its pixel size. */
function toCoverImage(image) {
  return image?.id ? { id: image.id, src: image.src, width: image.width, height: image.height } : null
}

function formHasContent(form) {
  return Boolean(form.title.trim() || form.excerpt.trim() || form.coverImage || documentHasText(form.content))
}

/**
 * Uploads the pictures an imported file carried and puts their stored
 * addresses into the document. A picture that cannot be stored is left out.
 *
 * @returns {Promise<{content: object, failed: number}>} The document with stored pictures, and how many were left out.
 */
async function storeImportedPictures(content, pictures) {
  const stored = new Map()
  let failed = 0
  for (const picture of pictures ?? []) {
    try {
      stored.set(picture.src, await uploadPicture(new Blob([picture.bytes], { type: picture.type })))
    } catch (error) {
      if (error.status === 401 || error.status === 403) throw error
      failed += 1
    }
  }

  const needsBlock = new Set(['tableCell', 'tableHeader', 'listItem', 'blockquote', 'doc'])
  const visit = (node) => {
    if (node.type === 'image') {
      const picture = stored.get(node.attrs?.src)
      // Web addresses and embedded data are uploaded by the editor itself.
      if (!picture) return String(node.attrs?.src ?? '').startsWith('import:') ? null : node
      return { ...node, attrs: { ...node.attrs, src: picture.src, naturalWidth: picture.width, naturalHeight: picture.height } }
    }
    if (!Array.isArray(node.content)) return node
    const children = node.content.map(visit).filter(Boolean)
    return { ...node, content: children.length || !needsBlock.has(node.type) ? children : [{ type: 'paragraph' }] }
  }
  return { content: visit(content), failed }
}

function fromDraft(draft, fallbackAuthorName) {
  return {
    title: draft.title ?? '',
    excerpt: draft.excerpt ?? '',
    authorName: draft.authorName ?? fallbackAuthorName,
    coverImage: toCoverImage(draft.coverImage),
    coverImageAlt: draft.coverImageAlt ?? '',
    content: draft.content,
    tagIds: [...(draft.tagIds ?? [])].sort((a, b) => a - b),
  }
}

function countStoredPictures(doc) {
  let count = 0
  const visit = (node) => {
    if (node?.type === 'image' && isStoredImage(node.attrs?.src)) count += 1
    for (const child of node?.content ?? []) visit(child)
  }
  visit(doc)
  return count
}

function formatSavedTime(iso) {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
}

/**
 * Decides the editor's starting content: the server version, or a working
 * copy this browser autosaved. A copy based on the current server version is
 * restored automatically; an older one is offered instead of overwriting.
 */
function initialState(post, key, defaultAuthorName) {
  const server = toForm(post, defaultAuthorName)
  const stored = readDraft(key)
  if (!stored) return { form: server, restore: null }

  const storedForm = fromDraft(stored, server.authorName)
  if (sameForm(storedForm, server)) return { form: server, restore: null }
  if (!post || stored.baseUpdatedAt === post.updatedAt) {
    return { form: storedForm, restore: { mode: 'restored', savedAt: stored.savedAt } }
  }
  return { form: server, restore: { mode: 'offer', savedAt: stored.savedAt, draft: storedForm } }
}

function sameForm(a, b) {
  return a.title === b.title && a.excerpt === b.excerpt && a.authorName === b.authorName
    && (a.coverImage?.id ?? null) === (b.coverImage?.id ?? null) && a.coverImageAlt === b.coverImageAlt
    && a.tagIds.join(',') === b.tagIds.join(',')
    && JSON.stringify(a.content) === JSON.stringify(b.content)
}

/**
 * The Word-style post editor. The title and body share one writing page that
 * fills the center of the screen (the blog image appears on it only while
 * "Preview image on the page" is ticked); publishing, the blog image, the web address, categories,
 * the optional card summary, and deletion sit in a sticky panel on the right
 * (or below, with a sticky save bar, on tablets and phones). Ctrl+S / Cmd+S
 * saves from anywhere on the page. Every change is also autosaved to this
 * browser (see utils/draftStore.js), so a crash, refresh, or navigation never
 * loses work; the browser copy is restored when the post is reopened and
 * cleared once the server save succeeds.
 *
 * @param {object} props The editor properties.
 * @param {object|null} props.post The post being edited, or null for a new post.
 * @param {string} [props.localId] The browser draft id of a new, not yet saved post.
 * @param {(localId: string) => void} [props.onLocalDraftStarted] Called when a new post is first autosaved.
 * @param {readonly {id: number, name: string, slug: string, isDefault?: boolean}[]} props.tags The available categories.
 * @param {(post: object, details: {created: boolean}) => void} props.onSaved Called after a successful save.
 * @param {() => void} [props.onDeleted] Called after the post is deleted.
 * @param {() => void} props.onSessionExpired Called when the server reports the session ended.
 * @param {string} [props.initialMessage] A confirmation carried over from creating the post.
 * @param {string} [props.defaultAuthorName] The signed-in author's profile name, the starting byline for new posts.
 * @returns {import('react').JSX.Element} The post editor.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminPostEditor({ post, localId, tags, onSaved, onDeleted, onSessionExpired, onLocalDraftStarted, initialMessage, defaultAuthorName = '' }) {
  const [start] = useState(() => initialState(post, draftKey({ localId, postId: post?.id }), defaultAuthorName))
  const [saved, setSaved] = useState(() => toForm(post, defaultAuthorName))
  const [form, setForm] = useState(start.form)
  const [restore, setRestore] = useState(start.restore)
  const [browserSavedAt, setBrowserSavedAt] = useState(start.restore?.mode === 'restored' ? start.restore.savedAt : null)
  const [current, setCurrent] = useState(post)
  const [saving, setSaving] = useState(null)
  const [fieldErrors, setFieldErrors] = useState({})
  const [message, setMessage] = useState(() => (initialMessage ? { type: 'success', text: initialMessage } : null))
  // Pending confirmation: publish, update, unpublish, hide, show, delete, or import.
  const [confirm, setConfirm] = useState(null)
  const [importing, setImporting] = useState(false)
  // Whether the blog image is shown on the writing page. Off by default so the page stays for writing.
  const [previewCover, setPreviewCover] = useState(false)
  // What an upload or a pasted details block filled in: {type, text, filled, notes}.
  const [importNotice, setImportNotice] = useState(null)
  const editorRef = useRef(null)
  const importResultRef = useRef(null)
  const savingRef = useRef(false)
  const localStartedRef = useRef(Boolean(start.restore))

  const isNew = !current
  const isPublished = current?.status === 'published'
  const isHidden = isPublished && Boolean(current?.hiddenAt)
  const isLive = isPublished && !isHidden
  const addressIsFixed = Boolean(current?.publishedAt)
  const dirty = !sameForm(form, saved)
  const key = draftKey({ localId, postId: current?.id })
  const latestRef = useRef({ form, key, dirty, baseUpdatedAt: current?.updatedAt ?? null })
  latestRef.current = { form, key, dirty, baseUpdatedAt: current?.updatedAt ?? null }
  const selectedTags = tags.filter((tag) => form.tagIds.includes(tag.id))
  const previewPath = addressIsFixed ? current.slug : buildPostPath(form.title || 'your post title', selectedTags)
  const address = `${window.location.host}${blogPostPath(previewPath)}`

  const save = useCallback(async (status) => {
    if (savingRef.current) return
    // A picture that is still uploading has only a temporary address, which cannot be saved.
    if (countPendingPictures(form.content) > 0) {
      setMessage({ type: 'error', text: 'A picture is still uploading. Wait a moment, then save again.' })
      return
    }
    savingRef.current = true
    setSaving(status)
    setMessage(null)
    setFieldErrors({})

    try {
      const payload = {
        title: form.title,
        excerpt: form.excerpt,
        authorName: form.authorName,
        coverImageId: form.coverImage?.id ?? null,
        coverImageAlt: form.coverImageAlt,
        content: form.content,
        tagIds: form.tagIds,
        status,
      }
      const { post: savedPost } = isNew
        ? await blogApi.createPost(payload)
        : await blogApi.updatePost(current.id, payload)
      const nextSaved = { ...toForm(savedPost, defaultAuthorName), content: form.content }

      removeDraft(key)
      removeDraft(draftKey({ postId: savedPost.id }))
      setBrowserSavedAt(null)
      setRestore(null)
      setCurrent(savedPost)
      setSaved(nextSaved)
      setForm((latest) => ({ ...latest, tagIds: nextSaved.tagIds }))
      setMessage({
        type: 'success',
        text: status === 'published'
          ? (isPublished ? 'Changes published.' : 'Published. The post is now live on the blog.')
          : (isPublished ? 'Moved back to drafts. The post is no longer public.' : 'Draft saved.'),
      })
      onSaved(savedPost, { created: isNew })
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        onSessionExpired()
        return
      }
      setFieldErrors(error.fields ?? {})
      setMessage({ type: 'error', text: error.message })
    } finally {
      savingRef.current = false
      setSaving(null)
    }
  }, [current, defaultAuthorName, form, isNew, isPublished, key, onSaved, onSessionExpired])

  // Ctrl+S / Cmd+S saves (keeping the post's current status), as in Word.
  useEffect(() => {
    function handleKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault()
        // Saving a live post changes the public page, so it asks first.
        if (isLive) setConfirm({ kind: 'update', busy: false, error: '' })
        else save(isPublished ? 'published' : 'draft')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isLive, isPublished, save])

  // The sidebar scrolls on its own, so bring an import's result into view.
  useEffect(() => {
    if (importNotice) importResultRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [importNotice])

  // Autosave the working copy to this browser shortly after each change.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const isEmptyNewPost = !current && !formHasContent(form)
      if (!dirty || isEmptyNewPost) {
        if (!restore) removeDraft(key)
        return
      }
      const stamp = writeDraft(key, { ...form, baseUpdatedAt: current?.updatedAt ?? null })
      setBrowserSavedAt(stamp)
      if (stamp && !current && localId && !localStartedRef.current) {
        localStartedRef.current = true
        onLocalDraftStarted?.(localId)
      }
    }, AUTOSAVE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [current, dirty, form, key, localId, onLocalDraftStarted, restore])

  // Write immediately when the tab is hidden or closed, and warn only if this
  // browser could not keep a copy (for example, storage is full or disabled).
  useEffect(() => {
    function flush() {
      const latest = latestRef.current
      if (latest.dirty && formHasContent(latest.form)) writeDraft(latest.key, { ...latest.form, baseUpdatedAt: latest.baseUpdatedAt })
    }
    function warnIfUnprotected(event) {
      flush()
      const latest = latestRef.current
      if (latest.dirty && !readDraft(latest.key)) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush() }
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', warnIfUnprotected)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      flush()
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', warnIfUnprotected)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  function replaceForm(next) {
    setForm(next)
    editorRef.current?.commands.setContent(next.content, { emitUpdate: false })
  }

  function discardBrowserCopy() {
    removeDraft(key)
    setRestore(null)
    setBrowserSavedAt(null)
    replaceForm(saved)
  }

  function restoreBrowserCopy() {
    setRestore({ mode: 'restored', savedAt: restore.savedAt })
    replaceForm(restore.draft)
  }

  const handleContentChange = useCallback((content) => {
    setForm((latest) => ({ ...latest, content }))
    setFieldErrors((errors) => ({ ...errors, content: undefined }))
  }, [])

  function update(field, value) {
    setForm((latest) => ({ ...latest, [field]: value }))
    setFieldErrors((errors) => ({ ...errors, [field]: undefined }))
  }

  /**
   * Turns details read from a file or a paste into form changes: values the
   * source has replace the field; fields it lacks keep what they hold.
   */
  function readDetails(metadata, report = {}) {
    const filled = []
    const notes = []
    const changes = {}
    if (metadata.title) {
      changes.title = metadata.title.replace(/\s+/g, ' ').trim().slice(0, LIMITS.title)
      filled.push('title')
    }
    if (metadata.author) {
      changes.authorName = metadata.author.replace(/\s+/g, ' ').trim().slice(0, LIMITS.authorName)
      filled.push(`author (${changes.authorName})`)
    }
    const categories = matchCategories(metadata, tags)
    // "General" is where posts without a category go, so it needs no match.
    const unknown = categories.unknown.filter((name) => name.trim().toLowerCase() !== 'general')
    if (categories.tagIds.length) {
      changes.tagIds = categories.tagIds
      filled.push(`${categories.matched.length === 1 ? 'category' : 'categories'} (${categories.matched.join(', ')})`)
    } else if (metadata.categories?.length && unknown.length === 0) {
      changes.tagIds = []
      filled.push('category (General)')
    }
    if (unknown.length) {
      notes.push(`No category named ${unknown.map((name) => `“${name}”`).join(', ')} exists yet. Add it under Manage categories, then tick it here.`)
    }
    if (metadata.excerpt) {
      changes.excerpt = metadata.excerpt.replace(/\s+/g, ' ').trim().slice(0, LIMITS.excerpt)
      filled.push('card summary')
      if (metadata.excerpt.length > LIMITS.excerpt) notes.push(`The card summary was longer than ${LIMITS.excerpt} characters and was shortened.`)
    }
    if (/^published/i.test(metadata.status ?? '') && !isPublished) {
      notes.push('The file was marked Published. Here it stays a draft until you publish it.')
    }
    if (report.images) {
      notes.push(`${report.images} picture${report.images === 1 ? ' was' : 's were'} left out (Word drawings, charts, or a picture type the blog cannot store). Add ${report.images === 1 ? 'it' : 'them'} with the Picture button.`)
    }
    if (report.tables) notes.push(`${report.tables === 1 ? 'A table was' : `${report.tables} tables were`} too large or too complex to keep and became separate paragraphs.`)
    if (report.notes) notes.push('Footnote and endnote markers were left out.')
    if (report.comments) notes.push('Word comments were left out.')
    return { changes, filled, notes }
  }

  function handlePasteDetails(metadata) {
    const { changes, filled, notes } = readDetails(metadata)
    setForm((latest) => ({ ...latest, ...changes }))
    setFieldErrors({})
    setImportNotice({ type: 'success', text: 'Filled in the post details from what you pasted.', filled, notes })
  }

  function applyImport({ result, fileName }) {
    const { changes, filled, notes } = readDetails(result.metadata, result.report)
    replaceForm({ ...form, ...changes, content: result.content })
    setFieldErrors({})
    setImportNotice({
      type: 'success',
      text: 'File imported. Review the post, then save the draft.',
      source: fileName,
      filled: [...filled, 'post body'],
      notes: [
        ...(countStoredPictures(result.content) ? [`${countStoredPictures(result.content)} picture${countStoredPictures(result.content) === 1 ? ' was' : 's were'} brought in and saved as WebP.`] : []),
        ...notes,
      ],
    })
  }

  async function handleImportFile(file) {
    setImporting(true)
    setImportNotice(null)
    try {
      const imported = await importPostFile(file, { schema: editorRef.current?.schema })
      const { content, failed } = await storeImportedPictures(imported.content, imported.pictures)
      const result = { ...imported, content, report: { ...imported.report, images: (imported.report.images ?? 0) + failed } }
      const pendingImport = { result, fileName: file.name }
      if (formHasContent(form)) setConfirm({ kind: 'import', busy: false, error: '', pendingImport })
      else applyImport(pendingImport)
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        onSessionExpired()
        return
      }
      setImportNotice({
        type: 'error',
        text: error instanceof ImportError ? error.message : 'This file could not be read. Save it again in Word as .docx, then upload that.',
      })
    } finally {
      setImporting(false)
    }
  }

  function toggleTag(tagId, checked) {
    setForm((latest) => ({
      ...latest,
      tagIds: checked ? [...latest.tagIds, tagId].sort((a, b) => a - b) : latest.tagIds.filter((id) => id !== tagId),
    }))
  }

  async function runConfirmed() {
    const kind = confirm.kind
    if (kind === 'import') {
      applyImport(confirm.pendingImport)
      setConfirm(null)
      return
    }
    setConfirm((pending) => ({ ...pending, busy: true, error: '' }))

    if (kind === 'publish' || kind === 'update') {
      await save('published')
      setConfirm(null)
      return
    }
    if (kind === 'unpublish') {
      await save('draft')
      setConfirm(null)
      return
    }

    try {
      if (kind === 'delete') {
        await blogApi.deletePost(current.id)
        removeDraft(key)
        setSaved(form)
        setConfirm(null)
        onDeleted?.()
        return
      }
      const { post: updated } = await blogApi.setPostHidden(current.id, kind === 'hide')
      setCurrent(updated)
      setMessage({
        type: 'success',
        text: kind === 'hide' ? 'Hidden. Readers can no longer see this post.' : 'Back on the blog. Readers can see this post again.',
      })
      setConfirm(null)
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        onSessionExpired()
        return
      }
      setConfirm((pending) => ({ ...pending, busy: false, error: error.message }))
    }
  }

  const busy = saving !== null
  const saveStatus = saving
    ? 'Saving…'
    : dirty
      ? (browserSavedAt ? `Unsaved changes · kept in this browser at ${formatSavedTime(browserSavedAt)}` : 'Unsaved changes')
      : (current ? 'All changes saved' : 'Start typing; your work is kept in this browser as you go')
  const restoreNotice = restore ? (
    <Layout className="admin-editor__restore" ariaLabel="Recovered work">
      <Text className="admin-editor__restore-text">
        {restore.mode === 'restored'
          ? `Recovered your unsaved work from this browser (${formatSavedTime(restore.savedAt)}).`
          : `This browser has unsaved work from ${formatSavedTime(restore.savedAt)}, made before the post was last saved.`}
      </Text>
      <Layout variant="actions">
        {restore.mode === 'offer' ? <Button variant="ghost" onClick={restoreBrowserCopy}>Restore it</Button> : null}
        <Button variant="text" onClick={discardBrowserCopy}>
          {restore.mode === 'offer' ? 'Discard it' : 'Discard recovered changes'}
        </Button>
      </Layout>
    </Layout>
  ) : null
  const ask = (kind) => setConfirm({ kind, busy: false, error: '' })
  const postTitle = `“${form.title || saved.title || 'Untitled post'}”`
  const CONFIRMATIONS = {
    publish: {
      title: 'Publish to the internet?',
      message: `${postTitle} will be public on the clinic blog at ${address}. Anyone can read it.${current?.scheduledAt ? ' Publishing now replaces its scheduled time.' : ''}`,
      confirmLabel: 'Publish',
      tone: 'primary',
    },
    update: {
      title: 'Update the live post?',
      message: `Your changes to ${postTitle} will appear on the public blog right away.`,
      confirmLabel: 'Update live post',
      tone: 'primary',
    },
    unpublish: {
      title: 'Take this post off the blog?',
      message: `${postTitle} moves back to drafts and disappears from the public blog. Its web address stays reserved.`,
      confirmLabel: 'Move to drafts',
      tone: 'danger',
    },
    hide: {
      title: 'Hide this post from the blog?',
      message: `Readers will no longer see ${postTitle}. Its web address and publish date are kept, and you can show it again at any time.`,
      confirmLabel: 'Hide post',
      tone: 'danger',
    },
    show: {
      title: 'Show this post on the blog again?',
      message: `${postTitle} will be public again at ${address}.`,
      confirmLabel: 'Show on blog',
      tone: 'primary',
    },
    import: {
      title: 'Replace this post with the file?',
      message: `The body of ${postTitle} is replaced with “${confirm?.pendingImport?.fileName ?? 'the file'}”. The title, author, categories, and card summary change only where the file has them. Nothing is saved until you save.`,
      confirmLabel: 'Replace with file',
      tone: 'primary',
    },
    delete: {
      title: 'Delete this post?',
      message: `${postTitle} moves to Recently deleted${isLive ? ' and comes off the public blog' : ''}. You can restore it for 30 days; after that it is deleted permanently.`,
      confirmLabel: 'Delete post',
      tone: 'danger',
    },
  }
  const pending = confirm ? CONFIRMATIONS[confirm.kind] : null
  const saveFromToolbar = () => (isLive ? ask('update') : save(isPublished ? 'published' : 'draft'))
  const statusMessage = message ? (
    <Text role={message.type === 'error' ? 'alert' : 'status'} className={`admin-status admin-status--${message.type}`}>
      {message.text}
    </Text>
  ) : null

  const title = (
    <Layout className="admin-editor__heading">
      <FormField
        id="post-title"
        label="Title"
        hideLabel
        control="textarea"
        rows={1}
        autoGrow
        value={form.title}
        onChange={(event) => update('title', event.target.value.replace(/\s*\n\s*/g, ' '))}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            editorRef.current?.commands.focus('start')
          }
        }}
        placeholder="Post title"
        maxLength={LIMITS.title}
        required
        error={fieldErrors.title}
        className="admin-editor__title"
      />
      <Text variant="note" className="admin-editor__address">
        <Text as="span" className="admin-editor__address-label">Web address</Text>{' '}
        <Text as="span" className="admin-editor__address-value">{address}</Text>
        {addressIsFixed
          ? ' · fixed since first publish, so shared links keep working'
          : ' · set from the title and first category; General if none'}
      </Text>
      {previewCover && form.coverImage ? (
        <Figure className="admin-editor__cover-preview">
          <Image
            src={form.coverImage.src}
            alt={form.coverImageAlt}
            width={form.coverImage.width}
            height={form.coverImage.height}
            loading="eager"
          />
        </Figure>
      ) : null}
    </Layout>
  )

  return (
    // Deliberately not a <form>: nothing here may submit natively and reload the page.
    <Layout ariaLabel={isNew ? 'New blog post' : `Edit ${saved.title || 'post'}`} className="admin-editor">
      <Layout className="admin-editor__layout">
        <Layout className="admin-editor__main">
          {restoreNotice}
          <RichTextEditor
            initialContent={start.form.content}
            statusText={saveStatus}
            actions={(
              <Button onClick={saveFromToolbar} disabled={busy}>
                {saving ? 'Saving…' : 'Save'}
              </Button>
            )}
            onChange={handleContentChange}
            editorRef={editorRef}
            label="Post body"
            placeholder="Start writing, or paste from Word…"
            header={title}
            error={fieldErrors.content}
            onPasteDetails={handlePasteDetails}
            onSessionExpired={onSessionExpired}
          />
        </Layout>

        <Layout className="admin-editor__aside">
          <Layout className="admin-card admin-editor__publish">
            <Heading level={2} className="admin-card__heading">Publishing</Heading>
            <Layout className="admin-editor__state">
              <Text as="span" className={`admin-pill admin-pill--${isHidden ? 'hidden' : (isPublished ? 'published' : (current?.scheduledAt ? 'scheduled' : 'draft'))}`}>
                {isHidden ? 'Hidden' : (isPublished ? 'Published' : (current?.scheduledAt ? 'Scheduled' : 'Draft'))}
              </Text>
              {isHidden ? (
                <Text as="span" variant="note">Not shown on the blog. Web address kept.</Text>
              ) : current?.publishedAt && isPublished ? (
                <Text as="span" variant="note">
                  Live since <Time dateTime={current.publishedAt}>{formatPostDate(current.publishedAt)}</Time>
                </Text>
              ) : current?.scheduledAt ? (
                <Text as="span" variant="note">
                  Publishes {formatCentral(current.scheduledAt)}.{' '}
                  <RouteLink to={ROUTES.adminSchedule} variant="text">Change</RouteLink>
                </Text>
              ) : (
                <Text as="span" variant="note">
                  Not visible to readers yet.{' '}
                  {current ? <RouteLink to={ROUTES.adminSchedule} variant="text">Schedule it</RouteLink> : null}
                </Text>
              )}
              {dirty ? <Text as="span" variant="note" className="admin-editor__dirty">Unsaved changes</Text> : null}
            </Layout>
            {statusMessage}
            <Layout className="admin-editor__actions">
              {!isPublished ? (
                <>
                  <Button onClick={() => ask('publish')} disabled={busy}>{saving === 'published' ? 'Publishing…' : 'Publish'}</Button>
                  <Button variant="ghost" onClick={() => save('draft')} disabled={busy}>{saving === 'draft' ? 'Saving…' : 'Save draft'}</Button>
                </>
              ) : isHidden ? (
                <>
                  <Button onClick={() => save('published')} disabled={busy}>{saving ? 'Saving…' : 'Save changes'}</Button>
                  <Button variant="ghost" onClick={() => ask('show')} disabled={busy}>Show on blog</Button>
                  <Button variant="ghost" onClick={() => ask('unpublish')} disabled={busy}>Move to drafts</Button>
                </>
              ) : (
                <>
                  <Button onClick={() => ask('update')} disabled={busy}>{saving ? 'Updating…' : 'Update live post'}</Button>
                  <Button variant="ghost" onClick={() => ask('hide')} disabled={busy}>Hide from blog</Button>
                  <Button variant="ghost" onClick={() => ask('unpublish')} disabled={busy}>Move to drafts</Button>
                </>
              )}
              <Text variant="note" className="admin-editor__shortcut">
                {isLive ? 'Ctrl+S (⌘S on Mac) asks before updating the live post.' : 'Tip: Ctrl+S (⌘S on Mac) saves.'}
              </Text>
              {isLive ? <RouteLink to={blogPostPath(current.slug)} variant="text">View live post</RouteLink> : null}
            </Layout>
          </Layout>

          <AdminCoverImage
            image={form.coverImage}
            alt={form.coverImageAlt}
            previewing={previewCover}
            onPreviewChange={setPreviewCover}
            onChange={(image) => {
              setForm((latest) => ({ ...latest, coverImage: image, coverImageAlt: image ? latest.coverImageAlt : '' }))
              setFieldErrors((errors) => ({ ...errors, coverImageId: undefined }))
            }}
            onAltChange={(value) => update('coverImageAlt', value.slice(0, LIMITS.coverImageAlt))}
            error={fieldErrors.coverImageId}
            altError={fieldErrors.coverImageAlt}
            disabled={busy}
            onSessionExpired={onSessionExpired}
          />

          <Layout className="admin-card admin-editor__import">
            <Heading level={2} className="admin-card__heading">Import from Word</Heading>
            <Text variant="note" id="post-import-hint" className="admin-editor__import-hint">
              Fill this post from a Word file. The title, author, categories, and card summary at the top of the
              file go into their fields; the rest becomes the body, with its tables and pictures.
            </Text>
            <FileDrop
              id="post-import-file"
              buttonLabel={importing ? 'Reading file…' : 'Upload a file'}
              accept={IMPORT_ACCEPT}
              onFile={handleImportFile}
              disabled={importing || busy}
              describedBy="post-import-hint post-import-types"
            >
              or drop it here
            </FileDrop>
            <Text variant="note" id="post-import-types" className="admin-editor__import-types">
              Word (.docx, .doc), web page (.htm), or text (.md, .txt).
            </Text>
            {importNotice ? (
              <Layout elementRef={importResultRef} className={`admin-editor__import-result admin-editor__import-result--${importNotice.type}`}>
                <Text role={importNotice.type === 'error' ? 'alert' : 'status'} className={`admin-status admin-status--${importNotice.type}`}>
                  {importNotice.text}
                </Text>
                {importNotice.source ? (
                  <Text variant="note" className="admin-editor__import-source">From {importNotice.source}</Text>
                ) : null}
                {importNotice.filled?.length ? (
                  <Text variant="note" className="admin-editor__import-filled">
                    Filled in: {importNotice.filled.join(', ')}.
                  </Text>
                ) : null}
                {importNotice.notes?.map((note) => (
                  <Text key={note} variant="note" className="admin-editor__import-note">{note}</Text>
                ))}
              </Layout>
            ) : null}
          </Layout>

          <Layout className="admin-card admin-editor__categories">
            <Fieldset legend="Categories" describedBy="post-categories-hint" className="admin-editor__category-fieldset">
              <Text variant="note" id="post-categories-hint" className="admin-editor__category-hint">
                Posts without a category are filed under General.
              </Text>
              <Layout className="admin-editor__category-options">
                {tags.map((tag) => (
                  <FormField
                    key={tag.id}
                    id={`post-tag-${tag.id}`}
                    control="checkbox"
                    name="tagIds"
                    value={String(tag.id)}
                    label={tag.name}
                    checked={form.tagIds.includes(tag.id)}
                    onChange={(event) => toggleTag(tag.id, event.target.checked)}
                  />
                ))}
              </Layout>
              {fieldErrors.tagIds ? <Text role="alert" className="admin-status admin-status--error">{fieldErrors.tagIds}</Text> : null}
            </Fieldset>
            <RouteLink to={ROUTES.adminSettings} variant="text" className="admin-editor__manage">Manage categories</RouteLink>
          </Layout>

          <Layout className="admin-card admin-editor__author">
            <FormField
              id="post-author"
              label="Author"
              value={form.authorName}
              onChange={(event) => update('authorName', event.target.value)}
              maxLength={LIMITS.authorName}
              autoComplete="name"
              hint={defaultAuthorName
                ? `Shown as the byline on the post. Starts as your profile name, ${defaultAuthorName}.`
                : 'Shown as the byline on the post.'}
              error={fieldErrors.authorName}
            />
            {defaultAuthorName && form.authorName.trim() !== defaultAuthorName ? (
              <Button variant="text" className="admin-editor__author-reset" onClick={() => update('authorName', defaultAuthorName)}>
                Use my name
              </Button>
            ) : null}
          </Layout>

          <Layout className="admin-card admin-editor__summary">
            <FormField
              id="post-excerpt"
              label="Card summary (optional)"
              control="textarea"
              value={form.excerpt}
              onChange={(event) => update('excerpt', event.target.value)}
              maxLength={LIMITS.excerpt}
              hint={`Shown on the blog's post cards. Leave blank to use the opening paragraph. ${form.excerpt.length}/${LIMITS.excerpt}`}
              error={fieldErrors.excerpt}
            />
          </Layout>

          {!isNew ? (
            <Layout className="admin-card admin-editor__danger">
              <Heading level={2} className="admin-card__heading">Delete post</Heading>
              <Text variant="note">Deleted posts go to Recently deleted and can be restored for 30 days.</Text>
              <Button
                variant="ghost"
                className="admin-danger"
                disabled={busy}
                onClick={() => ask('delete')}
              >
                Delete post
              </Button>
            </Layout>
          ) : null}
        </Layout>
      </Layout>

      <AdminConfirmDialog
        open={Boolean(pending)}
        title={pending?.title ?? ''}
        message={pending?.message ?? ''}
        confirmLabel={pending?.confirmLabel ?? ''}
        tone={pending?.tone}
        busy={confirm?.busy}
        error={confirm?.error}
        onConfirm={runConfirmed}
        onCancel={() => setConfirm(null)}
      />
    </Layout>
  )
}

export default AdminPostEditor
