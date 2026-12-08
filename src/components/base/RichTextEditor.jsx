import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Extension } from '@tiptap/core'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TextAlign from '@tiptap/extension-text-align'
import { CharacterCount, Placeholder } from '@tiptap/extensions'
import Button from './Button.jsx'
import Dialog from './Dialog.jsx'
import EditorIcon from './EditorIcon.jsx'
import EditorPicture from './EditorPicture.js'
import { PictureRibbon, TableRibbon } from './EditorRibbon.jsx'
import { TABLE_EXTENSIONS } from './EditorTable.js'
import EditorTablePicker from './EditorTablePicker.jsx'
import { PictureDetailsDialog, PictureEditDialog } from './PictureDialogs.jsx'
import { FormField } from './Form.jsx'
import Heading from './Heading.jsx'
import { Layout } from './Layout.jsx'
import Text from './Text.jsx'
import { Fragment, Slice } from '@tiptap/pm/model'
import { cleanPastedHtml, extractRtfImages } from '../../utils/wordPaste.js'
import { cleanBlocks, extractPostMetadata } from '../../utils/postMetadata.js'
import { IMAGE_ACCEPT, IMAGE_FORMAT_LIST, ImageError, isStoredImage, uploadPicture } from '../../utils/imageUpload.js'
import { IMAGE_WIDTH } from '../../../shared/richTextSchema.js'
import './RichTextEditor.css'

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '')
const MOD = IS_MAC ? '⌘' : 'Ctrl'
const SHIFT = IS_MAC ? '⇧' : 'Shift'
const ALT = IS_MAC ? '⌥' : 'Alt'
const WORDS_PER_MINUTE = 220

// Toolbar sizing (px) for fitting tools on one row; matches RichTextEditor.css.
const TOOL_WIDTH = 38
const SEPARATOR_WIDTH = 13

const STYLE_OPTIONS = Object.freeze([
  { value: 'paragraph', label: 'Normal text' },
  { value: 'heading-2', label: 'Heading' },
  { value: 'heading-3', label: 'Subheading' },
  { value: 'heading-4', label: 'Small heading' },
])

const CLOSED_LINK_DIALOG = Object.freeze({ open: false, href: '', text: '', originalText: '', error: '' })

// The text column is about this wide; a smaller picture starts at its own size instead of being stretched.
const TEXT_COLUMN_PX = 760
const PICTURE_NOTE_MS = 12000
const IMAGE_FILE_NAME = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i

function isImageFile(file) {
  return file.type.startsWith('image/') || IMAGE_FILE_NAME.test(file.name ?? '')
}

function startingWidth(pixelWidth) {
  return Math.min(IMAGE_WIDTH.max, Math.max(IMAGE_WIDTH.min, Math.round((pixelWidth / TEXT_COLUMN_PX) * 100)))
}

/**
 * Turns what an author typed into a link destination: addresses with a scheme
 * or site paths are kept, a bare email becomes mailto:, a bare phone number
 * becomes tel:, and anything else is treated as a web address.
 *
 * @param {string} value The trimmed address the author entered.
 * @returns {string} The link destination.
 * @author Lee Charles
 * @since 20261204
 * @company Lazy Software
 */
function toHref(value) {
  if (/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(value)) return value
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(value)) return `mailto:${value}`
  if (/^\+?[\d\s().-]+$/.test(value) && (value.match(/\d/g) ?? []).length >= 7) return `tel:${value.replace(/[^\d+]/g, '')}`
  return `https://${value}`
}

/**
 * Turns what an author typed into a link destination, or null when it is not
 * a web address, site path, email, or phone number.
 *
 * @param {string} value The trimmed text the author entered.
 * @returns {string|null} The link destination.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
function resolveHref(value) {
  const href = toHref(value)
  return /^(https?:\/\/[^\s]+\.[^\s]+|mailto:\S+@\S+|tel:[+\d\s()-]+|\/\S*|#\S*)$/i.test(href) ? href : null
}
/**
 * Word-style keyboard behavior: Tab indents (or nests list items, or moves to
 * the next table cell, adding a row after the last one) instead of
 * leaving the editor, Ctrl+K edits a link (Ctrl+S is handled by the page), Ctrl+Alt+1–3 apply
 * heading styles, Ctrl+Alt+0 returns to normal text, and Escape releases focus
 * so keyboard users can Tab onward.
 */
const WordKeys = Extension.create({
  name: 'wordKeys',
  priority: 1000,

  addOptions() {
    return { onLink: null, onFullscreen: null }
  },

  addKeyboardShortcuts() {
    const heading = (level) => () => this.editor.chain().focus().toggleHeading({ level }).run()

    return {
      Tab: () => {
        if (this.editor.isActive('listItem')) {
          this.editor.commands.sinkListItem('listItem')
          return true
        }
        if (this.editor.isActive('table')) {
          return this.editor.commands.goToNextCell() || this.editor.chain().addRowAfter().goToNextCell().run()
        }
        return this.editor.commands.insertContent('\t')
      },
      'Shift-Tab': () => {
        if (this.editor.isActive('listItem')) {
          this.editor.commands.liftListItem('listItem')
          return true
        }
        if (this.editor.isActive('table')) {
          this.editor.commands.goToPreviousCell()
          return true
        }
        return false
      },
      'Mod-k': () => {
        this.options.onLink?.()
        return true
      },
      'Mod-Alt-1': heading(2),
      'Mod-Alt-2': heading(3),
      'Mod-Alt-3': heading(4),
      'Mod-Alt-0': () => this.editor.chain().focus().setParagraph().run(),
      'Mod-Shift-f': () => {
        this.options.onFullscreen?.()
        return true
      },
      Escape: () => this.editor.commands.blur(),
    }
  },
})

function currentStyle(editor) {
  for (const level of [2, 3, 4]) {
    if (editor.isActive('heading', { level })) return `heading-${level}`
  }
  return 'paragraph'
}

function ToolButton({ label, shortcut, active, disabled, onClick, children, index, focusIndex, onFocusIndex }) {
  const title = shortcut ? `${label} (${shortcut})` : label

  return (
    <button
      type="button"
      className={`rich-text-editor__tool${active ? ' rich-text-editor__tool--active' : ''}`}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      aria-keyshortcuts={shortcut ? shortcut.replace(/⌘/g, 'Meta').replace(/⇧/g, 'Shift').replace(/⌥/g, 'Alt').replace(/ /g, '') : undefined}
      title={title}
      disabled={disabled}
      tabIndex={index === focusIndex ? 0 : -1}
      data-tool-index={index}
      onFocus={() => onFocusIndex(index)}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/**
 * A Word-like rich-text editor for blog posts. It supports normal text and
 * three heading styles, bold/italic/underline/strikethrough, bulleted and
 * numbered lists with Tab/Shift+Tab nesting, alignment, quotes, dividers,
 * links, pictures, tables, undo/redo, and pasting from Word or Google Docs
 * with formatting kept.
 *
 * Pictures are added from the toolbar, by dragging a file in, or by pasting
 * (a screenshot, a copied picture, or Word content that contains pictures).
 * Each one is converted and uploaded in the background (utils/imageUpload.js)
 * and shows as "Uploading…" until it is stored. A selected picture, and the
 * table the cursor is in, get their own row of tools under the toolbar, like
 * Word's Picture and Table tabs.
 *
 * Content is exchanged as an editor document (JSON); the server sanitizes it
 * and public pages render it through base/RichText.
 *
 * @param {object} props The editor properties.
 * @param {object} [props.initialContent] The starting document.
 * @param {(doc: object) => void} props.onChange Receives the document after every change.
 * @param {import('react').MutableRefObject<object|null>} [props.editorRef] Receives the editor instance, for focusing it from outside.
 * @param {string} props.label The accessible name of the writing area.
 * @param {string} [props.placeholder] Text shown while the document is empty.
 * @param {import('react').ReactNode} [props.header] Content shown on the page above the body, such as the title.
 * @param {string} [props.error] A validation message for the body.
 * @param {string} [props.statusText] A save-status message shown beside the word count.
 * @param {import('react').ReactNode} [props.actions] Controls shown at the end of the toolbar in full screen only, such as Save (the page provides them otherwise).
 * @param {(details: object) => void} [props.onPasteDetails] Receives the post details (title, author, categories, card summary…) found at the top of pasted content; only the body is pasted.
 * @param {() => void} [props.onSessionExpired] Called when a picture upload reports that the session ended.
 * @returns {import('react').JSX.Element} The editor.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function RichTextEditor({ initialContent, onChange, editorRef, label, placeholder = '', header, error, statusText, actions, onPasteDetails, onSessionExpired }) {
  const onChangeRef = useRef(onChange)
  const onPasteDetailsRef = useRef(onPasteDetails)
  onPasteDetailsRef.current = onPasteDetails
  const onSessionExpiredRef = useRef(onSessionExpired)
  onSessionExpiredRef.current = onSessionExpired
  // Pictures: uploads in progress (by temporary address), finished ones, and what to tell the author.
  const uploadsRef = useRef(new Map())
  const uploadedRef = useRef(new Map())
  const pastedRtfRef = useRef('')
  const insertFilesRef = useRef(() => {})
  const openPictureDetailsRef = useRef(() => {})
  const pictureInputRef = useRef(null)
  const replaceInputRef = useRef(null)
  const [uploading, setUploading] = useState(0)
  const [pictureNote, setPictureNote] = useState(null)
  const [pictureBusy, setPictureBusy] = useState(false)
  const [pictureDialog, setPictureDialog] = useState(null)
  const [tablePickerOpen, setTablePickerOpen] = useState(false)
  const [focusIndex, setFocusIndex] = useState(0)
  const [fullscreen, setFullscreen] = useState(false)
  const [toolsWidth, setToolsWidth] = useState(0)
  const [moreOpen, setMoreOpen] = useState(false)
  const toolsRef = useRef(null)
  const moreRef = useRef(null)
  const rootRef = useRef(null)
  const fullscreenRef = useRef(() => {})
  const [linkDialog, setLinkDialog] = useState(CLOSED_LINK_DIALOG)
  onChangeRef.current = onChange

  const openLinkDialogRef = useRef(() => {})

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        code: false,
        codeBlock: false,
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: 'https',
          HTMLAttributes: { rel: 'noopener noreferrer', target: null },
        },
      }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({ placeholder }),
      CharacterCount,
      EditorPicture.configure({ onOpen: () => openPictureDetailsRef.current() }),
      ...TABLE_EXTENSIONS,
      WordKeys.configure({
        onLink: () => openLinkDialogRef.current(),
        onFullscreen: () => fullscreenRef.current(),
      }),
    ],
    content: initialContent ?? '',
    editorProps: {
      attributes: {
        class: 'rich-text rich-text-editor__content',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        spellcheck: 'true',
        ...(error ? { 'aria-invalid': 'true', 'aria-describedby': 'rich-text-editor-error' } : {}),
      },
      // Word puts pictures on the clipboard as unreadable file:// references
      // in the HTML and as data in the RTF; the RTF is kept for transformPastedHTML.
      handlePaste: (view, event) => {
        const data = event.clipboardData
        if (!data) return false
        const html = data.getData('text/html')
        const files = [...data.files].filter(isImageFile)
        const hasText = html ? new DOMParser().parseFromString(html, 'text/html').body.textContent.trim() !== '' : Boolean(data.getData('text/plain').trim())
        // A screenshot or a copied picture: use the file itself.
        if (files.length && !hasText) {
          event.preventDefault()
          insertFilesRef.current(files)
          return true
        }
        pastedRtfRef.current = html && /file:\/\//i.test(html) ? data.getData('text/rtf') : ''
        return false
      },
      handleDrop: (view, event, slice, moved) => {
        const files = moved ? [] : [...(event.dataTransfer?.files ?? [])].filter(isImageFile)
        if (!files.length) return false
        event.preventDefault()
        const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
        insertFilesRef.current(files, position)
        return true
      },
      transformPastedHTML: (html) => {
        const rtf = pastedRtfRef.current
        pastedRtfRef.current = ''
        return cleanPastedHtml(html, rtf ? { rtfImages: extractRtfImages(rtf) } : undefined)
      },
      // A pasted Word export (or front matter) starts with the post's details:
      // hand those to the page's fields and paste only the body.
      transformPasted: (slice, view) => {
        if (!onPasteDetailsRef.current) return slice
        const blocks = slice.content.toJSON() ?? []
        const { found, metadata, blocks: body } = extractPostMetadata(blocks)
        if (!found) return slice
        onPasteDetailsRef.current(metadata)
        const rest = cleanBlocks(body)
        return rest.length ? new Slice(Fragment.fromJSON(view.state.schema, rest), 0, 0) : Slice.empty
      },
    },
    onUpdate: ({ editor: current }) => onChangeRef.current(current.getJSON()),
  })

  if (editorRef) editorRef.current = editor

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current) return null
      const words = current.storage.characterCount.words()
      const { selection } = current.state
      const pictureNode = selection.node?.type.name === 'image' ? selection.node : null
      let tableNode = selection.node?.type.name === 'table' ? selection.node : null
      for (let depth = selection.$from.depth; depth > 0 && !tableNode; depth -= 1) {
        if (selection.$from.node(depth).type.name === 'table') tableNode = selection.$from.node(depth)
      }
      let table = null
      if (tableNode && !pictureNode) {
        const rows = []
        tableNode.forEach((row) => rows.push(row))
        const cell = current.isActive('tableHeader') ? current.getAttributes('tableHeader') : current.getAttributes('tableCell')
        table = {
          borders: tableNode.attrs.borders,
          banded: tableNode.attrs.banded,
          width: tableNode.attrs.width,
          align: tableNode.attrs.align,
          headerRow: rows.length > 0 && rows[0].childCount > 0 && rows[0].firstChild.type.name === 'tableHeader'
            && rows[0].lastChild.type.name === 'tableHeader',
          headerColumn: rows.length > 0 && rows.every((row) => row.firstChild?.type.name === 'tableHeader'),
          background: cell.background ?? null,
          verticalAlign: cell.verticalAlign ?? 'top',
          canMerge: current.can().mergeCells(),
          canSplit: current.can().splitCell(),
        }
      }
      return {
        picture: pictureNode
          ? {
              src: pictureNode.attrs.src,
              alt: pictureNode.attrs.alt,
              caption: pictureNode.attrs.caption,
              href: pictureNode.attrs.href,
              width: pictureNode.attrs.width,
              align: pictureNode.attrs.align,
              wrap: pictureNode.attrs.wrap,
              frame: pictureNode.attrs.frame,
              pending: !isStoredImage(pictureNode.attrs.src),
            }
          : null,
        table,
        style: currentStyle(current),
        bold: current.isActive('bold'),
        italic: current.isActive('italic'),
        underline: current.isActive('underline'),
        strike: current.isActive('strike'),
        bulletList: current.isActive('bulletList'),
        orderedList: current.isActive('orderedList'),
        inList: current.isActive('listItem'),
        blockquote: current.isActive('blockquote'),
        link: current.isActive('link'),
        align: ['center', 'right', 'justify'].find((value) => current.isActive({ textAlign: value })) ?? 'left',
        canUndo: current.can().undo(),
        canRedo: current.can().redo(),
        canIndent: current.can().sinkListItem('listItem'),
        canOutdent: current.can().liftListItem('listItem'),
        words,
      }
    },
  })

  openLinkDialogRef.current = () => {
    if (!editor) return
    // Select the whole link (or keep the selection) so its text can be shown and replaced.
    if (editor.isActive('link')) editor.chain().extendMarkRange('link').run()
    const { from, to } = editor.state.selection
    const text = editor.state.doc.textBetween(from, to, ' ')
    setLinkDialog({ open: true, href: editor.getAttributes('link').href ?? '', text, originalText: text, error: '' })
  }

  // ---------- Pictures

  /** Rewrites (or, with no attributes, removes) every picture that has a given address. */
  const rewritePictures = useCallback((current, src, makeAttrs, { history = false } = {}) => {
    if (!current || current.isDestroyed) return
    const hits = []
    current.state.doc.descendants((node, position) => {
      if (node.type.name === 'image' && node.attrs.src === src) hits.push({ node, position })
    })
    if (!hits.length) return
    const tr = current.state.tr
    // Last to first, so earlier positions stay valid.
    for (const { node, position } of hits.reverse()) {
      if (makeAttrs) tr.setNodeMarkup(position, undefined, makeAttrs(node.attrs))
      else tr.delete(position, position + node.nodeSize)
    }
    // Swapping a temporary address for the stored one is not a step to undo.
    current.view.dispatch(history ? tr : tr.setMeta('addToHistory', false))
  }, [])

  const reportPictureError = useCallback((problem) => {
    if (problem?.status === 401 || problem?.status === 403) onSessionExpiredRef.current?.()
    setPictureNote({ type: 'error', text: problem?.message || 'The picture could not be added.' })
  }, [])

  /**
   * Uploads every picture in the document that is not stored yet (just
   * inserted, pasted, or dropped) and swaps in its stored address. A picture
   * that cannot be read or uploaded is removed and the reason shown.
   */
  const uploadPendingPictures = useCallback((current) => {
    const pending = new Set()
    current.state.doc.descendants((node) => {
      if (node.type.name === 'image' && !isStoredImage(node.attrs.src)) pending.add(node.attrs.src)
    })

    for (const src of pending) {
      const stored = (picture) => (attrs) => ({
        ...attrs,
        src: picture.src,
        naturalWidth: picture.width,
        naturalHeight: picture.height,
        width: attrs.width === IMAGE_WIDTH.default ? startingWidth(picture.width) : attrs.width,
      })
      // Brought back by Undo/Redo after it was uploaded: reuse the stored picture.
      if (uploadedRef.current.has(src)) {
        rewritePictures(current, src, stored(uploadedRef.current.get(src)))
        continue
      }
      if (uploadsRef.current.has(src)) continue
      uploadsRef.current.set(src, true)
      setUploading((count) => count + 1)
      setPictureNote({ type: 'busy', text: 'Uploading picture…' })

      ;(async () => {
        try {
          let file
          try {
            const response = await fetch(src)
            if (!response.ok) throw new Error(String(response.status))
            file = await response.blob()
          } catch {
            throw new ImageError(/^https?:/i.test(src)
              ? 'A picture from another website could not be copied. Save it to your computer, then add it with the Picture button.'
              : 'A picture that had not finished uploading was lost. Add it again.')
          }
          const picture = await uploadPicture(file)
          uploadedRef.current.set(src, picture)
          rewritePictures(current, src, stored(picture))
          setPictureNote({ type: 'done', text: `Picture added: ${picture.summary}.` })
        } catch (problem) {
          rewritePictures(current, src, null)
          reportPictureError(problem)
        } finally {
          uploadsRef.current.delete(src)
          setUploading((count) => count - 1)
        }
      })()
    }
  }, [reportPictureError, rewritePictures])

  useEffect(() => {
    if (!editor) return undefined
    const sync = () => uploadPendingPictures(editor)
    sync()
    editor.on('update', sync)
    return () => editor.off('update', sync)
  }, [editor, uploadPendingPictures])

  // Temporary picture addresses are released when the editor goes away.
  useEffect(() => {
    const uploaded = uploadedRef.current
    return () => {
      for (const src of uploaded.keys()) if (src.startsWith('blob:')) URL.revokeObjectURL(src)
    }
  }, [])

  useEffect(() => {
    if (pictureNote?.type !== 'done') return undefined
    const timer = window.setTimeout(() => setPictureNote(null), PICTURE_NOTE_MS)
    return () => window.clearTimeout(timer)
  }, [pictureNote])

  insertFilesRef.current = (files, position) => {
    if (!editor) return
    // Each insert at a fixed position lands before the previous one, so go backwards.
    const ordered = typeof position === 'number' ? [...files].reverse() : files
    for (const file of ordered) {
      editor.chain().focus().insertPicture({ src: URL.createObjectURL(file) }, position).run()
    }
  }

  openPictureDetailsRef.current = () => setPictureDialog('details')

  /** Replaces the selected picture's file, keeping its size, position, and details. */
  async function replacePicture(file) {
    const previous = state?.picture?.src
    if (!editor || !previous || !file) return
    setPictureBusy(true)
    setPictureNote({ type: 'busy', text: 'Uploading picture…' })
    try {
      const picture = await uploadPicture(file)
      rewritePictures(editor, previous, (attrs) => ({ ...attrs, src: picture.src, naturalWidth: picture.width, naturalHeight: picture.height }), { history: true })
      setPictureNote({ type: 'done', text: `Picture replaced: ${picture.summary}.` })
    } catch (problem) {
      reportPictureError(problem)
    } finally {
      setPictureBusy(false)
    }
  }

  // Full screen: the editor covers the window (toolbar on top, word count at
  // the bottom, page scrolling between) and, where allowed, the browser also
  // enters true full screen. Leaving browser full screen (Esc) exits both.
  useEffect(() => {
    if (!fullscreen) return undefined
    const root = rootRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (root?.requestFullscreen && !document.fullscreenElement) root.requestFullscreen().catch(() => {})

    function onFullscreenChange() {
      if (!document.fullscreenElement) setFullscreen(false)
    }
    function onKeyDown(event) {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]') && !root?.querySelector('.ProseMirror-focused')) {
        setFullscreen(false)
      }
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      document.removeEventListener('keydown', onKeyDown)
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {})
    }
  }, [fullscreen])

  fullscreenRef.current = () => setFullscreen((value) => !value)

  // Measure the room for tools so they stay on one row; the rest go in "More".
  const hasEditor = Boolean(editor && state)
  useLayoutEffect(() => {
    const element = toolsRef.current
    if (!element) return undefined
    const measure = () => setToolsWidth(element.clientWidth)
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [hasEditor, fullscreen])

  useEffect(() => {
    if (!moreOpen) return undefined
    function onPointerDown(event) {
      if (!moreRef.current?.contains(event.target)) setMoreOpen(false)
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setMoreOpen(false)
        moreRef.current?.querySelector('.rich-text-editor__more-button')?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    moreRef.current?.addEventListener('keydown', onKeyDown)
    const menu = moreRef.current
    menu?.querySelector('.rich-text-editor__more-item:not(:disabled)')?.focus()
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      menu?.removeEventListener('keydown', onKeyDown)
    }
  }, [moreOpen])

  if (!editor || !state) return <Text variant="note" role="status">Loading the editor…</Text>

  const chain = () => editor.chain().focus()
  const tools = [
    { group: 'history', priority: 9, label: 'Undo', shortcut: `${MOD}+Z`, icon: 'undo', disabled: !state.canUndo, run: () => chain().undo().run() },
    { group: 'history', priority: 8, label: 'Redo', shortcut: IS_MAC ? `${MOD}+${SHIFT}+Z` : `${MOD}+Y`, icon: 'redo', disabled: !state.canRedo, run: () => chain().redo().run() },
    { group: 'text', priority: 10, label: 'Bold', shortcut: `${MOD}+B`, text: 'B', className: 'bold', active: state.bold, run: () => chain().toggleBold().run() },
    { group: 'text', priority: 10, label: 'Italic', shortcut: `${MOD}+I`, text: 'I', className: 'italic', active: state.italic, run: () => chain().toggleItalic().run() },
    { group: 'text', priority: 10, label: 'Underline', shortcut: `${MOD}+U`, text: 'U', className: 'underline', active: state.underline, run: () => chain().toggleUnderline().run() },
    { group: 'text', priority: 3, label: 'Strikethrough', shortcut: `${MOD}+${SHIFT}+S`, text: 'S', className: 'strike', active: state.strike, run: () => chain().toggleStrike().run() },
    { group: 'lists', priority: 9, label: 'Bulleted list', shortcut: `${MOD}+${SHIFT}+8`, icon: 'bulletList', active: state.bulletList, run: () => chain().toggleBulletList().run() },
    { group: 'lists', priority: 9, label: 'Numbered list', shortcut: `${MOD}+${SHIFT}+7`, icon: 'orderedList', active: state.orderedList, run: () => chain().toggleOrderedList().run() },
    { group: 'lists', priority: 4, pair: 'indent', label: 'Decrease indent', shortcut: `${SHIFT}+Tab`, icon: 'outdent', disabled: !state.canOutdent, run: () => chain().liftListItem('listItem').run() },
    { group: 'lists', priority: 4, pair: 'indent', label: 'Increase indent', shortcut: 'Tab', icon: 'indent', disabled: !state.canIndent, run: () => chain().sinkListItem('listItem').run() },
    { group: 'align', priority: 6, label: 'Align left', shortcut: `${MOD}+${SHIFT}+L`, icon: 'alignLeft', active: state.align === 'left', run: () => chain().setTextAlign('left').run() },
    { group: 'align', priority: 6, label: 'Center', shortcut: `${MOD}+${SHIFT}+E`, icon: 'alignCenter', active: state.align === 'center', run: () => chain().setTextAlign('center').run() },
    { group: 'align', priority: 5, label: 'Align right', shortcut: `${MOD}+${SHIFT}+R`, icon: 'alignRight', active: state.align === 'right', run: () => chain().setTextAlign('right').run() },
    { group: 'align', priority: 2, label: 'Justify', shortcut: `${MOD}+${SHIFT}+J`, icon: 'alignJustify', active: state.align === 'justify', run: () => chain().setTextAlign('justify').run() },
    { group: 'insert', priority: 8, label: state.link ? 'Edit link' : 'Add link', shortcut: `${MOD}+K`, icon: 'link', active: state.link, run: () => openLinkDialogRef.current() },
    { group: 'insert', priority: 9, label: 'Picture', icon: 'picture', run: () => pictureInputRef.current?.click() },
    {
      group: 'insert',
      priority: 9,
      label: 'Table',
      icon: 'table',
      popup: 'table',
      active: tablePickerOpen || undefined,
      disabled: Boolean(state.table),
      // From the "More" menu there is no room for the grid: insert the usual 3 × 3.
      run: (fromMenu) => (fromMenu ? insertTable({ rows: 3, columns: 3 }) : setTablePickerOpen((open) => !open)),
    },
    { group: 'insert', priority: 3, label: 'Remove link', icon: 'unlink', disabled: !state.link, run: () => chain().extendMarkRange('link').unsetLink().run() },
    { group: 'insert', priority: 3, label: 'Quote', shortcut: `${MOD}+${SHIFT}+B`, icon: 'quote', active: state.blockquote, run: () => chain().toggleBlockquote().run() },
    { group: 'insert', priority: 2, label: 'Divider line', icon: 'divider', run: () => chain().setHorizontalRule().run() },
    { group: 'insert', priority: 4, label: 'Clear formatting', icon: 'clear', run: () => chain().unsetAllMarks().setParagraph().setTextAlign('left').run() },
    {
      group: 'view',
      priority: 100,
      label: fullscreen ? 'Exit full screen' : 'Full screen',
      shortcut: `${MOD}+${SHIFT}+F`,
      icon: fullscreen ? 'collapse' : 'expand',
      active: fullscreen,
      run: () => {
        setFullscreen((value) => !value)
        window.setTimeout(() => editor.commands.focus(), 0)
      },
    },
  ]

  // Fit by priority: the most-used tools stay on the row, in their usual order.
  const visibleSet = new Set(tools.map((_, index) => index))
  if (toolsWidth > 0) {
    const widthOf = (indexes) => {
      const groups = new Set([...indexes].map((index) => tools[index].group))
      const hiddenCount = tools.length - indexes.size
      return indexes.size * TOOL_WIDTH + Math.max(0, groups.size - 1) * SEPARATOR_WIDTH + (hiddenCount > 0 ? TOOL_WIDTH + SEPARATOR_WIDTH : 0)
    }
    const order = tools.map((tool, index) => ({ index, priority: tool.priority }))
      .sort((a, b) => a.priority - b.priority || b.index - a.index)
    for (const { index } of order) {
      if (widthOf(visibleSet) <= toolsWidth) break
      if (tools[index].priority >= 100) continue
      visibleSet.delete(index)
      // Paired tools (decrease/increase indent) show or hide together.
      tools.forEach((tool, other) => {
        if (tools[index].pair && tool.pair === tools[index].pair) visibleSet.delete(other)
      })
    }
  }
  const visibleTools = tools.filter((_, index) => visibleSet.has(index))
  const overflowTools = tools.filter((_, index) => !visibleSet.has(index))
  const buttonCount = visibleTools.length + (overflowTools.length ? 1 : 0)

  function handleToolbarKeyDown(event) {
    const keys = { ArrowRight: 1, ArrowLeft: -1 }
    let next
    if (event.target.closest('.rich-text-editor__more-menu')) return
    if (event.key in keys) next = (focusIndex + keys[event.key] + buttonCount) % buttonCount
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = buttonCount - 1
    else return

    event.preventDefault()
    setFocusIndex(next)
    event.currentTarget.querySelector(`[data-tool-index="${next}"]`)?.focus()
  }

  function insertTable({ rows, columns }) {
    setTablePickerOpen(false)
    chain().insertTable({ rows, cols: columns, withHeaderRow: true }).run()
  }

  function applyStyle(value) {
    if (value === 'paragraph') chain().setParagraph().run()
    else chain().setHeading({ level: Number(value.split('-')[1]) }).run()
  }

  // Not a <form>: this dialog renders inside the post editor, and a nested form
  // would submit natively and reload the page.
  function applyLink() {
    const href = linkDialog.href.trim()
    if (!href) {
      chain().extendMarkRange('link').unsetLink().run()
      setLinkDialog(CLOSED_LINK_DIALOG)
      return
    }

    const normalized = resolveHref(href)
    if (!normalized) {
      setLinkDialog({ ...linkDialog, error: 'Enter a web address such as https://example.com, an email, or a phone number.' })
      return
    }

    // Optional text to show: when given (and changed), it replaces the linked
    // words; when empty, the selected words or the address itself are shown.
    const text = linkDialog.text.trim()
    const link = { type: 'link', attrs: { href: normalized } }
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain().insertContent({ type: 'text', text: text || href, marks: [link] }).run()
    } else if (text && text !== linkDialog.originalText.trim()) {
      chain().extendMarkRange('link').insertContent({ type: 'text', text, marks: [link] }).run()
    } else {
      chain().extendMarkRange('link').setLink({ href: normalized }).run()
    }
    setLinkDialog(CLOSED_LINK_DIALOG)
  }

  let buttonIndex = -1
  const minutes = Math.max(1, Math.round(state.words / WORDS_PER_MINUTE))

  return (
    <Layout
      elementRef={rootRef}
      className={`rich-text-editor${fullscreen ? ' rich-text-editor--fullscreen' : ''}`}
    >
      <div className="rich-text-editor__toolbar">
        <div className="rich-text-editor__toolbar-row">
        <label className="rich-text-editor__style">
          <span className="rich-text-editor__visually-hidden">Text style</span>
          <select
            value={state.style}
            onChange={(event) => applyStyle(event.target.value)}
            title={`Text style (${MOD}+${ALT}+1–3 for headings, ${MOD}+${ALT}+0 for normal text)`}
          >
            {STYLE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <div
          ref={toolsRef}
          role="toolbar"
          aria-label="Formatting"
          className="rich-text-editor__tools"
          onKeyDown={handleToolbarKeyDown}
        >
          {visibleTools.map((tool, position) => {
            buttonIndex += 1
            const separator = position > 0 && visibleTools[position - 1].group !== tool.group
            return (
              <span key={tool.group + tool.icon + (tool.text ?? '')} className="rich-text-editor__tool-slot">
                {separator ? <span className="rich-text-editor__separator" aria-hidden="true" /> : null}
                <ToolButton
                  label={tool.label}
                  shortcut={tool.shortcut}
                  active={tool.active}
                  disabled={tool.disabled}
                  onClick={() => tool.run()}
                  index={buttonIndex}
                  focusIndex={focusIndex}
                  onFocusIndex={setFocusIndex}
                >
                  {tool.icon
                    ? <EditorIcon name={tool.icon} />
                    : <span className={`rich-text-editor__glyph rich-text-editor__glyph--${tool.className}`} aria-hidden="true">{tool.text}</span>}
                </ToolButton>
                {tool.popup === 'table' && tablePickerOpen ? (
                  <EditorTablePicker
                    onPick={insertTable}
                    onClose={() => {
                      setTablePickerOpen(false)
                      editor.commands.focus()
                    }}
                  />
                ) : null}
              </span>
            )
          })}
          {overflowTools.length ? (
            <span ref={moreRef} className="rich-text-editor__more">
              <span className="rich-text-editor__separator" aria-hidden="true" />
              <button
                type="button"
                className={`rich-text-editor__tool rich-text-editor__more-button${moreOpen ? ' rich-text-editor__tool--active' : ''}`}
                aria-label="More formatting"
                aria-haspopup="true"
                aria-expanded={moreOpen}
                title="More formatting"
                tabIndex={buttonIndex + 1 === focusIndex ? 0 : -1}
                data-tool-index={buttonIndex + 1}
                onFocus={() => setFocusIndex(buttonIndex + 1)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setMoreOpen((open) => !open)}
              >
                <EditorIcon name="more" />
              </button>
              {moreOpen ? (
                <span className="rich-text-editor__more-menu" role="group" aria-label="More formatting">
                  {overflowTools.map((tool) => (
                    <button
                      key={tool.label}
                      type="button"
                      className={`rich-text-editor__more-item${tool.active ? ' rich-text-editor__more-item--active' : ''}`}
                      aria-pressed={tool.active === undefined ? undefined : tool.active}
                      disabled={tool.disabled}
                      onMouseDown={(event) => event.preventDefault()}
                      onKeyDown={(event) => {
                        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
                        event.preventDefault()
                        const items = [...event.currentTarget.parentElement.querySelectorAll('button:not(:disabled)')]
                        const next = items.indexOf(event.currentTarget) + (event.key === 'ArrowDown' ? 1 : -1)
                        items[(next + items.length) % items.length]?.focus()
                      }}
                      onClick={() => {
                        setMoreOpen(false)
                        tool.run(true)
                      }}
                    >
                      <span className="rich-text-editor__more-icon" aria-hidden="true">
                        {tool.icon ? <EditorIcon name={tool.icon} /> : <span className={`rich-text-editor__glyph rich-text-editor__glyph--${tool.className}`}>{tool.text}</span>}
                      </span>
                      <span className="rich-text-editor__more-label">{tool.label}</span>
                      {tool.shortcut ? <span className="rich-text-editor__more-shortcut">{tool.shortcut}</span> : null}
                    </button>
                  ))}
                </span>
              ) : null}
            </span>
          ) : null}
        </div>
        {fullscreen && actions ? <div className="rich-text-editor__actions">{actions}</div> : null}
        </div>
        {state.picture ? (
          <PictureRibbon
            editor={editor}
            picture={state.picture}
            busy={pictureBusy}
            onDetails={() => setPictureDialog('details')}
            onReplace={() => replaceInputRef.current?.click()}
            onCrop={() => setPictureDialog('crop')}
          />
        ) : null}
        {state.table ? <TableRibbon editor={editor} table={state.table} /> : null}
        <input
          ref={pictureInputRef}
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          hidden
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            insertFilesRef.current([...event.target.files])
            event.target.value = ''
          }}
        />
        <input
          ref={replaceInputRef}
          type="file"
          accept={IMAGE_ACCEPT}
          hidden
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            replacePicture(event.target.files[0])
            event.target.value = ''
          }}
        />
      </div>

      <div className={`rich-text-editor__page${error ? ' rich-text-editor__page--invalid' : ''}`}>
        {header}
        <EditorContent editor={editor} className="rich-text-editor__surface" />
      </div>

      <div className="rich-text-editor__status">
        {error ? <span id="rich-text-editor-error" role="alert" className="rich-text-editor__error">{error}</span> : null}
        <span>{state.words.toLocaleString('en-US')} {state.words === 1 ? 'word' : 'words'} · about {minutes} min read</span>
        {statusText ? <span className="rich-text-editor__save-status" role="status">{statusText}</span> : null}
        <span className="rich-text-editor__hint">
          Paste from Word keeps formatting · Drop or paste pictures ({IMAGE_FORMAT_LIST}) · Tab indents · {fullscreen ? 'Esc exits full screen' : `${MOD}+${SHIFT}+F full screen`}
        </span>
        {pictureNote ? (
          <span
            className={`rich-text-editor__picture-note rich-text-editor__picture-note--${pictureNote.type}`}
            role={pictureNote.type === 'error' ? 'alert' : 'status'}
          >
            {pictureNote.type === 'busy' && uploading > 1 ? `Uploading ${uploading} pictures…` : pictureNote.text}
            {pictureNote.type !== 'busy' ? (
              <button type="button" className="rich-text-editor__picture-note-close" aria-label="Dismiss" onClick={() => setPictureNote(null)}>×</button>
            ) : null}
          </span>
        ) : null}
      </div>

      <PictureDetailsDialog
        open={pictureDialog === 'details' && Boolean(state.picture)}
        picture={state.picture}
        normalizeHref={resolveHref}
        onSave={(details) => {
          setPictureDialog(null)
          editor.chain().focus().updatePicture(details).run()
        }}
        onClose={() => {
          setPictureDialog(null)
          editor.commands.focus()
        }}
      />
      <PictureEditDialog
        open={pictureDialog === 'crop' && Boolean(state.picture)}
        src={state.picture?.src}
        title="Crop and rotate"
        onApply={(picture) => {
          const previous = state.picture?.src
          setPictureDialog(null)
          editor.commands.focus()
          // Nothing was cropped or turned.
          if (!picture) return
          rewritePictures(editor, previous, (attrs) => ({ ...attrs, src: picture.src, naturalWidth: picture.width, naturalHeight: picture.height }), { history: true })
          setPictureNote({ type: 'done', text: `Picture updated: ${picture.summary}.` })
          editor.commands.focus()
        }}
        onClose={() => {
          setPictureDialog(null)
          editor.commands.focus()
        }}
        onSessionExpired={() => onSessionExpiredRef.current?.()}
      />

      <Dialog
        open={linkDialog.open}
        onClose={() => {
          setLinkDialog(CLOSED_LINK_DIALOG)
          editor.commands.focus()
        }}
        labelledBy="rich-text-link-heading"
        className="rich-text-editor__link-dialog"
      >
        <Heading level={2} id="rich-text-link-heading" className="rich-text-editor__link-heading">Link</Heading>
        <Layout className="rich-text-editor__link-form">
          <FormField
            id="rich-text-link-href"
            label="Web address, email, or phone"
            value={linkDialog.href}
            onChange={(event) => setLinkDialog({ ...linkDialog, href: event.target.value, error: '' })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                applyLink()
              }
            }}
            placeholder="https://example.com"
            hint="Leave empty and choose Save link to remove the link."
            error={linkDialog.error}
          />
          <FormField
            id="rich-text-link-text"
            label="Text to show (optional)"
            value={linkDialog.text}
            onChange={(event) => setLinkDialog({ ...linkDialog, text: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                applyLink()
              }
            }}
            placeholder="Google"
            hint="Leave empty to show the address itself."
          />
          <Layout variant="actions" className="rich-text-editor__link-actions">
            <Button
              variant="ghost"
              onClick={() => {
                setLinkDialog(CLOSED_LINK_DIALOG)
                editor.commands.focus()
              }}
            >
              Cancel
            </Button>
            <Button onClick={applyLink}>Save link</Button>
          </Layout>
        </Layout>
      </Dialog>
    </Layout>
  )
}

export default RichTextEditor
