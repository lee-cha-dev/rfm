import { Node, mergeAttributes } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { IMAGE_ALIGNMENTS, IMAGE_FRAMES, IMAGE_LIMITS, IMAGE_WIDTH, pictureClasses } from '../../../shared/richTextSchema.js'
import { isStoredImage } from '../../utils/imageUpload.js'

/**
 * The editor's picture: a block that holds one uploaded image with a width
 * (percent of the text column), a position (left, center, right), optional
 * text wrapping, a frame style, alternative text, a caption, and a link.
 *
 * In the editor a selected picture shows four corner handles; dragging one
 * resizes it, keeping its proportions, as in Word. Double-clicking opens its
 * details. A picture whose file is still uploading is dimmed and labeled.
 *
 * It renders with the same classes as the public page (base/RichText.css), so
 * what the author sees is what readers get.
 */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

function numberFrom(value, min, max) {
  const number = Number.parseInt(value, 10)
  return Number.isFinite(number) ? clamp(number, min, max) : null
}

/** The <img> of a matched element: the element itself, or the one inside a <figure>. */
function imageOf(element) {
  return element.tagName === 'IMG' ? element : element.querySelector('img')
}

function widthFrom(element) {
  const own = numberFrom(element.getAttribute('data-width'), IMAGE_WIDTH.min, IMAGE_WIDTH.max)
  if (own) return own
  // Content from elsewhere: honor a percent width, ignore pixel sizes.
  const percent = /^(\d{1,3})(?:\.\d+)?%$/.exec(imageOf(element)?.style.width ?? '')
  return percent ? clamp(Number(percent[1]), IMAGE_WIDTH.min, IMAGE_WIDTH.max) : IMAGE_WIDTH.default
}

const HANDLES = Object.freeze(['nw', 'ne', 'sw', 'se'])

function createPictureView({ node: initialNode, editor, getPos, onOpen }) {
  let node = initialNode
  const dom = document.createElement('figure')
  const frame = dom.appendChild(document.createElement('span'))
  const image = frame.appendChild(document.createElement('img'))
  const badge = frame.appendChild(document.createElement('span'))
  const size = frame.appendChild(document.createElement('span'))
  const caption = dom.appendChild(document.createElement('figcaption'))

  frame.className = 'rich-text__figure-frame'
  image.draggable = false
  badge.className = 'rich-text-editor__picture-badge'
  size.className = 'rich-text-editor__picture-size'
  dom.setAttribute('data-picture', '')

  for (const corner of HANDLES) {
    const handle = frame.appendChild(document.createElement('span'))
    handle.className = `rich-text-editor__picture-handle rich-text-editor__picture-handle--${corner}`
    handle.dataset.corner = corner
    handle.setAttribute('aria-hidden', 'true')
    handle.addEventListener('pointerdown', startResize)
  }

  function render() {
    const { attrs } = node
    const pending = !isStoredImage(attrs.src)
    dom.className = `${pictureClasses(attrs)} rich-text-editor__picture${pending ? ' rich-text-editor__picture--pending' : ''}`
    dom.style.setProperty('--figure-width', `${attrs.width}%`)
    if (image.getAttribute('src') !== attrs.src) image.setAttribute('src', attrs.src)
    image.alt = attrs.alt
    if (attrs.naturalWidth && attrs.naturalHeight) {
      image.width = attrs.naturalWidth
      image.height = attrs.naturalHeight
    } else {
      image.removeAttribute('width')
      image.removeAttribute('height')
    }
    badge.textContent = pending ? 'Uploading…' : (attrs.alt ? '' : 'No description')
    badge.hidden = !pending && Boolean(attrs.alt)
    badge.title = pending ? '' : 'Add a description (alt text) so screen-reader users know what this picture shows.'
    caption.textContent = attrs.caption
    caption.hidden = !attrs.caption
  }

  function startResize(event) {
    if (!editor.isEditable || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()

    const handle = event.currentTarget
    const fromLeft = handle.dataset.corner.endsWith('w')
    const available = dom.parentElement?.clientWidth || dom.offsetWidth
    const startWidth = dom.offsetWidth
    const startX = event.clientX
    // A centered picture grows on both sides, so it follows the pointer at double speed.
    const speed = node.attrs.align === 'center' ? 2 : 1
    let width = node.attrs.width

    handle.setPointerCapture?.(event.pointerId)
    dom.classList.add('rich-text-editor__picture--resizing')

    function move(moveEvent) {
      const delta = (moveEvent.clientX - startX) * (fromLeft ? -1 : 1) * speed
      width = clamp(Math.round(((startWidth + delta) / available) * 100), IMAGE_WIDTH.min, IMAGE_WIDTH.max)
      dom.style.setProperty('--figure-width', `${width}%`)
      size.textContent = `${width}%`
    }

    function end() {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
      dom.classList.remove('rich-text-editor__picture--resizing')
      size.textContent = ''
      const position = getPos()
      if (typeof position === 'number' && width !== node.attrs.width) {
        editor.chain().focus().command(({ tr }) => {
          tr.setNodeMarkup(position, undefined, { ...node.attrs, width })
          return true
        }).setNodeSelection(position).run()
      }
    }

    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }

  dom.addEventListener('dblclick', () => {
    if (editor.isEditable && isStoredImage(node.attrs.src)) onOpen?.()
  })

  render()

  return {
    dom,
    update(next) {
      if (next.type !== node.type) return false
      node = next
      render()
      return true
    },
    selectNode() {
      dom.classList.add('ProseMirror-selectednode')
    },
    deselectNode() {
      dom.classList.remove('ProseMirror-selectednode')
    },
    // Resize handles manage their own pointer events.
    stopEvent: (event) => event.target instanceof Element && event.target.classList.contains('rich-text-editor__picture-handle'),
    ignoreMutation: () => true,
  }
}

/**
 * The TipTap picture node.
 *
 * Options: onOpen() is called when a picture is double-clicked.
 * Commands: insertPicture(attrs, position?) and updatePicture(attrs) for the
 * selected picture.
 *
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
const EditorPicture = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addOptions() {
    return { onOpen: null }
  },

  addAttributes() {
    const text = (limit, read) => ({
      default: '',
      parseHTML: (element) => String(read(element) ?? '').replace(/\s+/g, ' ').trim().slice(0, limit),
      renderHTML: () => ({}),
    })
    const stored = (read, fallback) => ({ default: fallback, parseHTML: read, renderHTML: () => ({}) })

    return {
      src: stored((element) => imageOf(element)?.getAttribute('src') ?? '', ''),
      alt: text(IMAGE_LIMITS.alt, (element) => imageOf(element)?.getAttribute('alt')),
      caption: text(IMAGE_LIMITS.caption, (element) => element.querySelector?.('figcaption')?.textContent),
      width: stored(widthFrom, IMAGE_WIDTH.default),
      align: stored((element) => (IMAGE_ALIGNMENTS.includes(element.getAttribute('data-align')) ? element.getAttribute('data-align') : 'center'), 'center'),
      wrap: stored((element) => element.getAttribute('data-wrap') === 'true', false),
      frame: stored((element) => (IMAGE_FRAMES.includes(element.getAttribute('data-frame')) ? element.getAttribute('data-frame') : 'none'), 'none'),
      href: stored((element) => element.getAttribute('data-href') || element.closest?.('a[href]')?.getAttribute('href') || null, null),
      naturalWidth: stored((element) => numberFrom(element.getAttribute('data-natural-width'), 1, IMAGE_LIMITS.dimension), null),
      naturalHeight: stored((element) => numberFrom(element.getAttribute('data-natural-height'), 1, IMAGE_LIMITS.dimension), null),
    }
  },

  parseHTML() {
    // Pictures the browser can load (and so upload): embedded data, this page's
    // own blobs, this site's stored pictures, and web addresses. Word's
    // file:// references are unreadable and are dropped.
    const usable = (element) => (/^(data:image\/|blob:|https?:\/\/|\/api\/images\/)/i.test(imageOf(element)?.getAttribute('src') ?? '') ? null : false)
    return [
      { tag: 'figure[data-picture]', getAttrs: usable },
      { tag: 'img[src]', getAttrs: usable },
    ]
  },

  renderHTML({ node }) {
    const { attrs } = node
    return [
      'figure',
      mergeAttributes({
        'data-picture': '',
        class: pictureClasses(attrs),
        style: `--figure-width: ${attrs.width}%`,
        'data-width': attrs.width,
        'data-align': attrs.align,
        'data-wrap': attrs.wrap ? 'true' : null,
        'data-frame': attrs.frame,
        'data-href': attrs.href,
        'data-natural-width': attrs.naturalWidth,
        'data-natural-height': attrs.naturalHeight,
      }),
      ['img', { src: attrs.src, alt: attrs.alt }],
      ...(attrs.caption ? [['figcaption', {}, attrs.caption]] : []),
    ]
  },

  addNodeView() {
    return ({ node, editor, getPos }) => createPictureView({ node, editor, getPos, onOpen: this.options.onOpen })
  },

  addCommands() {
    return {
      insertPicture: (attrs, position) => ({ chain, state }) => {
        const content = { type: this.name, attrs }
        // As in Word, typing continues after the new picture: the cursor goes to
        // the paragraph below it, which is added when there is none.
        const cursorBelow = ({ tr }) => {
          let end = null
          tr.doc.descendants((node, at) => {
            if (node.type.name === this.name && node.attrs.src === attrs.src) end = at + node.nodeSize
          })
          if (end === null) return true
          const next = tr.doc.resolve(end).nodeAfter
          if (!next?.isTextblock) tr.insert(end, state.schema.nodes.paragraph.create())
          tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView()
          return true
        }
        if (typeof position === 'number') return chain().insertContentAt(position, content).command(cursorBelow).run()
        // Replace an empty paragraph instead of leaving a blank line above the picture.
        const { $from, empty } = state.selection
        const inEmptyParagraph = empty && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0
        if (inEmptyParagraph) return chain().insertContentAt({ from: $from.before(), to: $from.after() }, content).command(cursorBelow).run()
        return chain().insertContent(content).command(cursorBelow).run()
      },
      updatePicture: (attrs) => ({ commands }) => commands.updateAttributes(this.name, attrs),
    }
  },
})

export default EditorPicture
