import { useEffect, useRef, useState } from 'react'
import Button from './Button.jsx'
import Dialog from './Dialog.jsx'
import EditorIcon from './EditorIcon.jsx'
import { FormField } from './Form.jsx'
import Heading from './Heading.jsx'
import { Layout } from './Layout.jsx'
import Text from './Text.jsx'
import { IMAGE_LIMITS } from '../../../shared/richTextSchema.js'
import { fetchPicture, uploadPicture } from '../../utils/imageUpload.js'
import './PictureDialogs.css'

/**
 * Edits a picture's description (alt text), caption, and link.
 *
 * @param {object} props The dialog properties.
 * @param {boolean} props.open Whether the dialog is shown.
 * @param {{alt: string, caption: string, href: string|null}} props.picture The picture's current details.
 * @param {(value: string) => string|null} props.normalizeHref Turns what the author typed into a link, or null when it is not one.
 * @param {(details: {alt: string, caption: string, href: string|null}) => void} props.onSave Receives the new details.
 * @param {() => void} props.onClose Called when the dialog is dismissed.
 * @returns {import('react').JSX.Element} The dialog.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function PictureDetailsDialog({ open, picture, normalizeHref, onSave, onClose }) {
  const [form, setForm] = useState({ alt: '', caption: '', href: '', error: '' })

  useEffect(() => {
    if (open) setForm({ alt: picture?.alt ?? '', caption: picture?.caption ?? '', href: picture?.href ?? '', error: '' })
  }, [open, picture?.alt, picture?.caption, picture?.href])

  function save() {
    const typed = form.href.trim()
    const href = typed ? normalizeHref(typed) : null
    if (typed && !href) {
      setForm({ ...form, error: 'Enter a web address such as https://example.com, an email, or a phone number.' })
      return
    }
    onSave({ alt: form.alt.replace(/\s+/g, ' ').trim(), caption: form.caption.replace(/\s+/g, ' ').trim(), href })
  }

  return (
    <Dialog open={open} onClose={onClose} labelledBy="picture-details-heading" className="picture-dialog">
      <Heading level={2} id="picture-details-heading" className="picture-dialog__heading">Picture details</Heading>
      {/* Not a <form>: this renders inside the post editor, and a nested form would submit natively. */}
      <Layout className="picture-dialog__form">
        <FormField
          id="picture-details-alt"
          label="Description (alt text)"
          control="textarea"
          rows={2}
          value={form.alt}
          onChange={(event) => setForm({ ...form, alt: event.target.value })}
          maxLength={IMAGE_LIMITS.alt}
          hint="Say what the picture shows, for readers who cannot see it. Leave empty only if it is decoration."
        />
        <FormField
          id="picture-details-caption"
          label="Caption (optional)"
          value={form.caption}
          onChange={(event) => setForm({ ...form, caption: event.target.value })}
          maxLength={IMAGE_LIMITS.caption}
          hint="Shown under the picture."
        />
        <FormField
          id="picture-details-href"
          label="Link (optional)"
          value={form.href}
          onChange={(event) => setForm({ ...form, href: event.target.value, error: '' })}
          placeholder="https://example.com"
          hint="Opens when a reader clicks the picture."
          error={form.error}
        />
        <Layout variant="actions" className="picture-dialog__actions">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>Save details</Button>
        </Layout>
      </Layout>
    </Dialog>
  )
}

const ASPECTS = Object.freeze([
  { value: 'free', label: 'Any shape' },
  { value: 'original', label: 'Original shape' },
  { value: '1.91', label: 'Link preview (1.91 : 1)' },
  { value: '1.7778', label: 'Wide (16 : 9)' },
  { value: '1.5', label: 'Photo (3 : 2)' },
  { value: '1.3333', label: 'Standard (4 : 3)' },
  { value: '1', label: 'Square (1 : 1)' },
])

const FULL = Object.freeze({ x: 0, y: 0, w: 1, h: 1 })
const MIN_SIDE = 0.06
const HANDLES = Object.freeze(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'])
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

/** Redraws a decoded picture turned by quarter turns and optionally mirrored. */
function turn(source, turns, mirrored) {
  const width = source.naturalWidth ?? source.width
  const height = source.naturalHeight ?? source.height
  const sideways = turns % 2 === 1
  const canvas = document.createElement('canvas')
  canvas.width = sideways ? height : width
  canvas.height = sideways ? width : height
  const context = canvas.getContext('2d')
  context.translate(canvas.width / 2, canvas.height / 2)
  context.rotate((turns * Math.PI) / 2)
  if (mirrored) context.scale(-1, 1)
  context.drawImage(source, -width / 2, -height / 2)
  return canvas
}

/** The largest centered crop of a given shape (width ÷ height, in pixels). */
function centeredCrop(ratio, size) {
  const imageRatio = size.width / size.height
  if (imageRatio > ratio) {
    const w = ratio / imageRatio
    return { x: (1 - w) / 2, y: 0, w, h: 1 }
  }
  const h = imageRatio / ratio
  return { x: 0, y: (1 - h) / 2, w: 1, h }
}

const TABS = Object.freeze([
  { id: 'crop', label: 'Crop', icon: 'crop' },
  { id: 'rotate', label: 'Rotate & flip', icon: 'rotate' },
  { id: 'details', label: 'Description', icon: 'caption' },
])

/**
 * The picture editor: one popup with a tab for each kind of change, and the
 * picture always in view beside the tab's tools.
 *
 *   Crop           drag the crop box by its corners and edges (or move it by
 *                  its middle); a shape can be locked, including the
 *                  1.91 : 1 shape link previews use.
 *   Rotate & flip  quarter turns either way, and mirroring left-right or
 *                  top-bottom, as seen on screen.
 *   Description    the picture's alt text (only when `details` is given).
 *
 * Apply saves a cropped, rotated, or flipped picture as a new stored picture
 * and reports it together with the description.
 *
 * @param {object} props The dialog properties.
 * @param {boolean} props.open Whether the dialog is shown.
 * @param {string} props.src The stored picture's address.
 * @param {string} [props.title] The dialog heading.
 * @param {boolean} [props.preview] Also store a link-preview copy (for blog images).
 * @param {string} [props.defaultAspect] The shape selected when the dialog opens.
 * @param {{alt: string, hint?: string}} [props.details] The picture's description; adds the Description tab.
 * @param {(picture: object|null, details: {alt: string}) => void} props.onApply Receives the newly stored picture (see uploadPicture), or null when the picture itself was not changed, and the description.
 * @param {() => void} props.onClose Called when the dialog is dismissed.
 * @param {(error: Error) => void} [props.onSessionExpired] Called when the server reports the session ended.
 * @returns {import('react').JSX.Element} The dialog.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function PictureEditDialog({ open, src, title = 'Edit picture', preview = false, defaultAspect = 'free', details, onApply, onClose, onSessionExpired }) {
  const [tab, setTab] = useState('crop')
  const [alt, setAlt] = useState('')
  const tabs = details ? TABS : TABS.filter((item) => item.id !== 'details')
  const [source, setSource] = useState(null)
  const [turns, setTurns] = useState(0)
  const [mirrored, setMirrored] = useState(false)
  const [aspect, setAspect] = useState(defaultAspect)
  const [crop, setCrop] = useState(FULL)
  const [status, setStatus] = useState({ busy: false, error: '' })
  const canvasRef = useRef(null)
  const stageRef = useRef(null)
  const fileRef = useRef(null)

  const sideways = turns % 2 === 1
  const size = source
    ? { width: sideways ? source.height : source.width, height: sideways ? source.width : source.height }
    : null
  const originalRatio = size ? size.width / size.height : 1
  const lockedRatio = aspect === 'free' ? null : (aspect === 'original' ? originalRatio : Number(aspect))

  // Load the picture when the dialog opens.
  useEffect(() => {
    if (!open || !src) return undefined
    let cancelled = false
    setSource(null)
    setTurns(0)
    setMirrored(false)
    setAspect(defaultAspect)
    setCrop(FULL)
    setStatus({ busy: false, error: '' })
    setTab('crop')

    fetchPicture(src)
      .then(async (file) => {
        const bitmap = await createImageBitmap(file)
        if (cancelled) return
        fileRef.current = file
        setSource(bitmap)
        if (defaultAspect !== 'free' && defaultAspect !== 'original') {
          setCrop(centeredCrop(Number(defaultAspect), { width: bitmap.width, height: bitmap.height }))
        }
      })
      .catch((error) => {
        if (!cancelled) setStatus({ busy: false, error: error.message || 'The picture could not be loaded.' })
      })
    return () => { cancelled = true }
  }, [open, src, defaultAspect])

  // The description starts from the saved one each time the dialog opens.
  const savedAlt = details?.alt ?? ''
  useEffect(() => {
    if (open) setAlt(savedAlt)
  }, [open, savedAlt])

  // Draw the turned picture into the preview.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !source) return
    const turned = turn(source, turns, mirrored)
    const scale = Math.min(1, 900 / Math.max(turned.width, turned.height))
    canvas.width = Math.max(1, Math.round(turned.width * scale))
    canvas.height = Math.max(1, Math.round(turned.height * scale))
    canvas.getContext('2d').drawImage(turned, 0, 0, canvas.width, canvas.height)
  }, [source, turns, mirrored])

  function chooseAspect(value) {
    setAspect(value)
    if (!size) return
    if (value === 'free') return
    setCrop(centeredCrop(value === 'original' ? originalRatio : Number(value), size))
  }

  /** Turns the picture a quarter turn: 1 is clockwise, -1 counterclockwise. */
  function rotate(direction) {
    setTurns((value) => (value + direction + 4) % 4)
    // The picture's shape changes with a quarter turn, so start the crop over.
    const next = { width: size.height, height: size.width }
    setCrop(lockedRatio && aspect !== 'original' ? centeredCrop(lockedRatio, next) : FULL)
  }

  /**
   * Mirrors the picture as it appears now. The mirror is stored on the
   * unturned picture, so a sideways picture also needs a half turn to flip
   * left-right, and an upright one needs it to flip top-bottom.
   */
  function flip(axis) {
    const halfTurn = axis === 'horizontal' ? sideways : !sideways
    setMirrored((value) => !value)
    if (halfTurn) setTurns((value) => (value + 2) % 4)
    setCrop((current) => (axis === 'horizontal'
      ? { ...current, x: 1 - current.x - current.w }
      : { ...current, y: 1 - current.y - current.h }))
  }

  function startDrag(event, handle) {
    if (event.button !== 0 || !size) return
    event.preventDefault()
    event.stopPropagation()
    const stage = stageRef.current.getBoundingClientRect()
    const start = { x: event.clientX, y: event.clientY, crop }
    const target = event.currentTarget
    target.setPointerCapture?.(event.pointerId)

    function move(moveEvent) {
      const dx = (moveEvent.clientX - start.x) / stage.width
      const dy = (moveEvent.clientY - start.y) / stage.height
      const from = start.crop
      if (handle === 'move') {
        setCrop({ ...from, x: clamp(from.x + dx, 0, 1 - from.w), y: clamp(from.y + dy, 0, 1 - from.h) })
        return
      }

      let left = from.x
      let top = from.y
      let right = from.x + from.w
      let bottom = from.y + from.h
      if (handle.includes('w')) left = clamp(left + dx, 0, right - MIN_SIDE)
      if (handle.includes('e')) right = clamp(right + dx, left + MIN_SIDE, 1)
      if (handle.includes('n')) top = clamp(top + dy, 0, bottom - MIN_SIDE)
      if (handle.includes('s')) bottom = clamp(bottom + dy, top + MIN_SIDE, 1)

      if (lockedRatio) {
        // Keep the shape: the width leads and the height follows, anchored at the opposite corner.
        const fractionRatio = lockedRatio / (size.width / size.height)
        let w = right - left
        let h = w / fractionRatio
        const room = handle.includes('n') ? bottom : 1 - top
        if (h > room) {
          h = room
          w = h * fractionRatio
        }
        if (handle.includes('w')) left = right - w
        else right = left + w
        if (handle.includes('n')) top = bottom - h
        else bottom = top + h
      }
      setCrop({ x: left, y: top, w: right - left, h: bottom - top })
    }

    function end() {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', end)
      target.removeEventListener('pointercancel', end)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', end)
    target.addEventListener('pointercancel', end)
  }

  /** Arrow keys nudge the crop box so it can be placed without a mouse. */
  function nudge(event) {
    const step = event.shiftKey ? 0.05 : 0.01
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    if (!moves[event.key]) return
    event.preventDefault()
    const [dx, dy] = moves[event.key]
    setCrop((current) => ({ ...current, x: clamp(current.x + dx, 0, 1 - current.w), y: clamp(current.y + dy, 0, 1 - current.h) }))
  }

  const unchanged = turns === 0 && !mirrored && crop.w > 0.999 && crop.h > 0.999
  const pixels = size
    ? { width: Math.max(1, Math.round(crop.w * size.width)), height: Math.max(1, Math.round(crop.h * size.height)) }
    : null

  async function apply() {
    if (!source || !size || status.busy) return
    const description = { alt: alt.replace(/\s+/g, ' ').trim() }
    if (unchanged) {
      onApply(null, description)
      return
    }
    setStatus({ busy: true, error: '' })
    try {
      const region = {
        x: Math.round(crop.x * size.width),
        y: Math.round(crop.y * size.height),
        width: pixels.width,
        height: pixels.height,
      }
      const picture = await uploadPicture(fileRef.current, { preview, crop: region, transform: (decoded) => turn(decoded, turns, mirrored) })
      setStatus({ busy: false, error: '' })
      onApply(picture, description)
    } catch (error) {
      if (error.status === 401 || error.status === 403) onSessionExpired?.(error)
      setStatus({ busy: false, error: error.message })
    }
  }

  // The crop box stays visible on every tab, but can only be changed on the Crop tab.
  const corners = tab !== 'crop' ? [] : (lockedRatio ? HANDLES.filter((handle) => handle.length === 2) : HANDLES)

  return (
    <Dialog open={open} onClose={status.busy ? () => {} : onClose} labelledBy="picture-crop-heading" className="picture-dialog picture-dialog--crop">
      <Heading level={2} id="picture-crop-heading" className="picture-dialog__heading">{title}</Heading>
      <Layout className="picture-dialog__form">
        <div className="picture-tabs" role="tablist" aria-label="Kind of change">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`picture-tab-${item.id}`}
              aria-selected={tab === item.id}
              aria-controls="picture-tab-panel"
              tabIndex={tab === item.id ? 0 : -1}
              className={`picture-tabs__tab${tab === item.id ? ' picture-tabs__tab--active' : ''}`}
              onClick={() => setTab(item.id)}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
                event.preventDefault()
                const index = tabs.findIndex((candidate) => candidate.id === tab)
                const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]
                setTab(next.id)
                event.currentTarget.parentElement.querySelector(`#picture-tab-${next.id}`)?.focus()
              }}
            >
              <EditorIcon name={item.icon} /> {item.label}
            </button>
          ))}
        </div>

        <div className="picture-crop__tools" role="tabpanel" id="picture-tab-panel" aria-labelledby={`picture-tab-${tab}`}>
          {tab === 'crop' ? (
            <>
              <label className="picture-crop__shape" htmlFor="picture-crop-shape">
                <span>Shape</span>
                <select id="picture-crop-shape" value={aspect} onChange={(event) => chooseAspect(event.target.value)} disabled={!source || status.busy}>
                  {ASPECTS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <Text as="span" variant="note" className="picture-crop__tip">Drag the box or its handles.</Text>
              <Button
                variant="text"
                onClick={() => {
                  setAspect('free')
                  setCrop(FULL)
                }}
                disabled={!source || status.busy || (aspect === 'free' && crop.w > 0.999 && crop.h > 0.999)}
              >
                Reset crop
              </Button>
            </>
          ) : null}
          {tab === 'rotate' ? (
            <>
              <Button variant="ghost" onClick={() => rotate(-1)} disabled={!source || status.busy} className="picture-crop__tool">
                <EditorIcon name="rotateLeft" /> Rotate left
              </Button>
              <Button variant="ghost" onClick={() => rotate(1)} disabled={!source || status.busy} className="picture-crop__tool">
                <EditorIcon name="rotate" /> Rotate right
              </Button>
              <Button variant="ghost" onClick={() => flip('horizontal')} disabled={!source || status.busy} className="picture-crop__tool">
                <EditorIcon name="flip" /> Flip left–right
              </Button>
              <Button variant="ghost" onClick={() => flip('vertical')} disabled={!source || status.busy} className="picture-crop__tool">
                <EditorIcon name="flipVertical" /> Flip top–bottom
              </Button>
              <Button
                variant="text"
                onClick={() => {
                  setTurns(0)
                  setMirrored(false)
                  setCrop(FULL)
                }}
                disabled={!source || status.busy || (turns === 0 && !mirrored)}
              >
                Reset
              </Button>
            </>
          ) : null}
          {tab === 'details' ? (
            <FormField
              id="picture-edit-alt"
              label="Description (alt text)"
              value={alt}
              onChange={(event) => setAlt(event.target.value)}
              maxLength={IMAGE_LIMITS.alt}
              disabled={status.busy}
              hint={details?.hint ?? 'Say what the picture shows, for readers who cannot see it.'}
              className="picture-crop__alt"
            />
          ) : null}
        </div>

        <div className="picture-crop__canvas">
          {source ? (
            <div ref={stageRef} className="picture-crop__stage">
              <canvas ref={canvasRef} className="picture-crop__image" />
              {/* Dims everything outside the crop box; clipped to the picture. */}
              <div className="picture-crop__shade" aria-hidden="true">
                <div style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }} />
              </div>
              <div
                className={`picture-crop__box${tab === 'crop' ? '' : ' picture-crop__box--resting'}`}
                role="group"
                aria-label="Crop area. Arrow keys move it."
                tabIndex={0}
                style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }}
                onPointerDown={(event) => { if (tab === 'crop') startDrag(event, 'move') }}
                onKeyDown={(event) => { if (tab === 'crop') nudge(event) }}
              >
                {corners.map((handle) => (
                  <span
                    key={handle}
                    className={`picture-crop__handle picture-crop__handle--${handle}`}
                    aria-hidden="true"
                    onPointerDown={(event) => startDrag(event, handle)}
                  />
                ))}
              </div>
            </div>
          ) : (
            <Text variant="note" role="status" className="picture-crop__loading">{status.error ? '' : 'Loading the picture…'}</Text>
          )}
        </div>

        <Text variant="note" className="picture-crop__size" role="status">
          {pixels ? `Result: ${pixels.width} × ${pixels.height} pixels` : ''}
        </Text>
        {status.error ? <Text role="alert" className="picture-dialog__error">{status.error}</Text> : null}

        <Layout variant="actions" className="picture-dialog__actions">
          <Button variant="ghost" onClick={onClose} disabled={status.busy}>Cancel</Button>
          <Button onClick={apply} disabled={!source || status.busy}>{status.busy ? 'Saving…' : 'Apply'}</Button>
        </Layout>
      </Layout>
    </Dialog>
  )
}
