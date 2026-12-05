import { useState } from 'react'
import { Button, Figure, FileDrop, FormField, Heading, Image, Layout, Text } from './base/index.js'
import { PictureEditDialog } from './base/PictureDialogs.jsx'
import { IMAGE_ACCEPT, IMAGE_FORMAT_LIST, STORED_FORMAT, uploadPicture } from '../utils/imageUpload.js'
import './AdminCoverImage.css'

/**
 * The post's blog image, as a card in the editor's side panel so it never
 * takes room from the writing page. The blog image is the picture shown under
 * the title and byline on the post, and in the preview when the post's link
 * is shared on social media or in a text message.
 *
 * The author chooses or drops a picture; it is converted and uploaded right
 * away (with a small JPEG copy for link previews). "Edit image" opens the
 * picture editor, a popup with a tab for each kind of change (crop, rotate
 * and flip, description). "Preview image on the page" shows the picture on
 * the writing page where readers will see it; it is off until ticked.
 * Nothing changes on the post until it is saved.
 *
 * @param {object} props The card properties.
 * @param {{id: string, src: string, width: number, height: number}|null} props.image The current blog image.
 * @param {string} props.alt Its description for readers who cannot see it.
 * @param {(image: {id: string, src: string, width: number, height: number}|null) => void} props.onChange Receives a new image, or null when removed.
 * @param {(alt: string) => void} props.onAltChange Receives the edited description.
 * @param {boolean} props.previewing Whether the image is shown on the writing page.
 * @param {(previewing: boolean) => void} props.onPreviewChange Receives the preview choice.
 * @param {string} [props.error] A validation message for the image.
 * @param {string} [props.altError] A validation message for the description.
 * @param {boolean} [props.disabled] Whether changes are unavailable (for example, while saving).
 * @param {() => void} props.onSessionExpired Called when the server reports the session ended.
 * @returns {import('react').JSX.Element} The blog image card.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
function AdminCoverImage({ image, alt, onChange, onAltChange, previewing, onPreviewChange, error, altError, disabled = false, onSessionExpired }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const [editing, setEditing] = useState(false)

  function accept(picture, verb) {
    onChange({ id: picture.id, src: picture.src, width: picture.width, height: picture.height })
    setNote({ type: 'success', text: `${verb}: ${picture.summary}.` })
  }

  async function handleFile(file) {
    setBusy(true)
    setNote(null)
    try {
      accept(await uploadPicture(file, { preview: true }), image ? 'Replaced' : 'Added')
    } catch (problem) {
      if (problem.status === 401 || problem.status === 403) onSessionExpired()
      else setNote({ type: 'error', text: problem.message })
    } finally {
      setBusy(false)
    }
  }

  const locked = disabled || busy

  return (
    <Layout className="admin-card admin-cover">
      <Heading level={2} className="admin-card__heading">Blog image</Heading>

      {image ? (
        <Figure className="admin-cover__figure">
          <Image src={image.src} alt={alt} width={image.width} height={image.height} loading="eager" className="admin-cover__image" />
        </Figure>
      ) : null}

      <FileDrop
        id="post-cover-file"
        buttonLabel={busy ? 'Uploading…' : (image ? 'Replace picture' : 'Upload a picture')}
        accept={IMAGE_ACCEPT}
        onFile={handleFile}
        disabled={locked}
        describedBy="post-cover-hint"
      >
        or drop it here
      </FileDrop>

      {image ? (
        <>
          <Layout className="admin-cover__actions">
            <Button variant="ghost" onClick={() => setEditing(true)} disabled={locked}>Edit image</Button>
            <Button
              variant="text"
              className="admin-cover__remove"
              disabled={locked}
              onClick={() => {
                onChange(null)
                onPreviewChange(false)
                setNote(null)
              }}
            >
              Remove
            </Button>
          </Layout>
          <Text variant="note" className="admin-cover__alt">
            {alt ? `Description: “${alt}”` : 'No description yet. Add one under Edit image, on the Description tab.'}
          </Text>
          <FormField
            id="post-cover-preview"
            control="checkbox"
            label="Preview image on the page"
            checked={previewing}
            onChange={(event) => onPreviewChange(event.target.checked)}
            hint="Shows the picture under the title, as readers will see it."
          />
        </>
      ) : null}

      <Text variant="note" id="post-cover-hint" className="admin-cover__hint">
        Optional. Shown under the title and byline, and as the picture when this post’s link is shared.
        A wide picture (about 1200 × 630) previews best. Accepts {IMAGE_FORMAT_LIST}; saved as {STORED_FORMAT}.
      </Text>

      {note ? (
        <Text role={note.type === 'error' ? 'alert' : 'status'} className={`admin-status admin-status--${note.type}`}>{note.text}</Text>
      ) : null}
      {error ? <Text role="alert" className="admin-status admin-status--error">{error}</Text> : null}
      {altError ? <Text role="alert" className="admin-status admin-status--error">Description: {altError}</Text> : null}

      <PictureEditDialog
        open={editing}
        src={image?.src}
        title="Edit blog image"
        preview
        details={{ alt, hint: 'Say what the picture shows, for readers who cannot see it and for link previews.' }}
        onApply={(picture, details) => {
          setEditing(false)
          onAltChange(details.alt)
          if (picture) accept(picture, 'Updated')
        }}
        onClose={() => setEditing(false)}
        onSessionExpired={onSessionExpired}
      />
    </Layout>
  )
}

export default AdminCoverImage
