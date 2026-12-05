/**
 * Prepares pictures in the browser and uploads them to the blog.
 *
 * Every picture is re-drawn and saved as WebP before it leaves the author's
 * computer. WebP is about a quarter to a third smaller than JPEG and far
 * smaller than PNG at the same visible quality, keeps transparency, and is
 * shown by every current browser. Re-drawing also removes hidden details a
 * camera or phone stores in the file, such as the GPS location.
 *
 * What is kept: the picture's pixel size (up to MAX_EDGE on its longer side)
 * and a quality setting of 90%, where WebP is hard to tell from the original.
 * A stored picture may not exceed MAX_BYTES (a database row limit), so a very
 * large or very detailed picture steps down in quality (never below 80%) and,
 * only if still too big, in pixel size; the result reports when that happened.
 * A picture that was already heavily compressed can come out larger at 90%
 * than it went in, so quality also steps down (again, not below 80%) until
 * the result is smaller than the original file.
 *
 * Where a browser cannot write WebP (Safari), the picture is saved as JPEG,
 * or PNG when it has transparency.
 */

import { blogApi } from './blogApi.js'
import { IMAGE_SRC } from '../../shared/richTextSchema.js'

/** The stored format, for messages. */
export const STORED_FORMAT = 'WebP'
export const MAX_SOURCE_BYTES = 40 * 1024 * 1024
export const MAX_BYTES = 1_400_000
export const MAX_EDGE = 4096
const QUALITY_STEPS = Object.freeze([0.9, 0.85, 0.8])
const SCALE_STEP = 0.85
const PREVIEW_WIDTH = 1200
const PREVIEW_MAX_BYTES = 300_000
const PREVIEW_QUALITY_STEPS = Object.freeze([0.86, 0.78, 0.7, 0.6])

/** Picture types an author may choose, in the order shown to them. */
export const IMAGE_FORMATS = Object.freeze([
  { type: 'image/jpeg', label: 'JPEG', extensions: ['.jpg', '.jpeg'] },
  { type: 'image/png', label: 'PNG', extensions: ['.png'] },
  { type: 'image/webp', label: 'WebP', extensions: ['.webp'] },
  { type: 'image/gif', label: 'GIF', extensions: ['.gif'] },
  { type: 'image/bmp', label: 'BMP', extensions: ['.bmp'] },
  { type: 'image/avif', label: 'AVIF', extensions: ['.avif'] },
])

/** The file picker's accept list. */
export const IMAGE_ACCEPT = IMAGE_FORMATS.flatMap((format) => [format.type, ...format.extensions]).join(',')

/** "JPEG, PNG, WebP, GIF, BMP, or AVIF", for hints and messages. */
export const IMAGE_FORMAT_LIST = `${IMAGE_FORMATS.slice(0, -1).map((format) => format.label).join(', ')}, or ${IMAGE_FORMATS.at(-1).label}`

/**
 * A picture problem to show the author.
 *
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export class ImageError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ImageError'
  }
}

/**
 * Identifies a picture from the first bytes of its file, because pasted and
 * dragged files often carry no type or the wrong one.
 *
 * @param {Uint8Array} bytes At least the first 16 bytes of the file.
 * @returns {string|null} A MIME type ('image/heic' and 'image/svg+xml' included so callers can explain them), or null.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function sniffImageType(bytes) {
  const text = (start, length) => String.fromCharCode(...bytes.slice(start, start + length))
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes[0] === 0x89 && text(1, 3) === 'PNG') return 'image/png'
  if (text(0, 4) === 'GIF8') return 'image/gif'
  if (text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP') return 'image/webp'
  if (text(0, 2) === 'BM') return 'image/bmp'
  if (text(4, 4) === 'ftyp') {
    const brand = text(8, 4)
    if (brand === 'avif' || brand === 'avis') return 'image/avif'
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) return 'image/heic'
  }
  if (/^\s*(<\?xml|<svg)/i.test(text(0, 16))) return 'image/svg+xml'
  return null
}

/**
 * Formats a byte count for messages ("310 KB", "2.4 MB").
 *
 * @param {number} bytes The size.
 * @returns {string} The readable size.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function formatBytes(bytes) {
  if (bytes < 1000) return `${bytes} bytes`
  if (bytes < 999_500) return `${Math.round(bytes / 1000)} KB`
  return `${(bytes / 1_000_000).toFixed(1)} MB`
}

/**
 * Reports whether an address is a picture already stored on this site.
 *
 * @param {unknown} src The picture address.
 * @returns {boolean} Whether it is an uploaded picture.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function isStoredImage(src) {
  return typeof src === 'string' && IMAGE_SRC.test(src)
}

/**
 * Counts the pictures in a document that have not finished uploading.
 *
 * @param {{content?: object[]}} doc The editor document.
 * @returns {number} How many pictures are not stored yet.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function countPendingPictures(doc) {
  let count = 0
  const visit = (node) => {
    if (node?.type === 'image' && !isStoredImage(node.attrs?.src)) count += 1
    for (const child of node?.content ?? []) visit(child)
  }
  visit(doc)
  return count
}

async function decode(blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      // from-image applies the camera's rotation, as browsers do when showing the picture.
      return await createImageBitmap(blob, { imageOrientation: 'from-image' })
    } catch {
      // Fall through to the <img> decoder, which supports a few more cases.
    }
  }
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.decoding = 'async'
    image.src = url
    await image.decode()
    return image
  } catch {
    throw new ImageError('This picture could not be opened. It may be damaged. Try saving it again as JPEG or PNG.')
  } finally {
    URL.revokeObjectURL(url)
  }
}

function sizeOf(source) {
  return { width: source.naturalWidth ?? source.width, height: source.naturalHeight ?? source.height }
}

function draw(source, width, height, { background, crop } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new ImageError('This browser could not prepare the picture. Try a smaller one.')
  if (background) {
    context.fillStyle = background
    context.fillRect(0, 0, width, height)
  }
  context.imageSmoothingQuality = 'high'
  if (crop) context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height)
  else context.drawImage(source, 0, 0, width, height)
  return canvas
}

function encode(canvas, type, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob && blob.type === type ? blob : null), type, quality)
  })
}

let webpSupport = null

/** Whether this browser can save WebP (Chrome, Edge, and Firefox can; Safari cannot). */
async function canEncodeWebp() {
  if (webpSupport === null) {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    webpSupport = Boolean(await encode(canvas, 'image/webp', 0.9))
  }
  return webpSupport
}

/** Looks for see-through pixels in a small copy of the picture. */
function hasTransparency(source) {
  try {
    const canvas = draw(source, 64, 64)
    const { data } = canvas.getContext('2d').getImageData(0, 0, 64, 64)
    for (let index = 3; index < data.length; index += 4) if (data[index] < 250) return true
  } catch {
    // Reading pixels failed: assume a photo.
  }
  return false
}

/**
 * Converts a decoded picture (or part of one) to the stored format within the size limits.
 *
 * @param {CanvasImageSource} source The decoded picture or a canvas.
 * @param {{crop?: {x: number, y: number, width: number, height: number}, sourceBytes?: number}} [options] A region to keep, in source pixels; and the original file's size, which the result should beat.
 * @returns {Promise<{blob: Blob, width: number, height: number, quality: number|null, reduced: boolean}>} The converted picture.
 */
async function convert(source, { crop, sourceBytes } = {}) {
  const full = crop ?? { x: 0, y: 0, ...sizeOf(source) }
  const webp = await canEncodeWebp()
  const type = webp ? 'image/webp' : (hasTransparency(source) ? 'image/png' : 'image/jpeg')
  const qualities = type === 'image/png' ? [undefined] : QUALITY_STEPS
  let scale = Math.min(1, MAX_EDGE / Math.max(full.width, full.height))

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const width = Math.max(1, Math.round(full.width * scale))
    const height = Math.max(1, Math.round(full.height * scale))
    const canvas = draw(source, width, height, { crop: full, background: type === 'image/jpeg' ? '#ffffff' : undefined })
    for (const quality of qualities) {
      const blob = await encode(canvas, type, quality)
      if (!blob) throw new ImageError('This browser could not convert the picture. Try Chrome, Edge, or Firefox.')
      const beatsOriginal = !sourceBytes || blob.size < sourceBytes || quality === qualities.at(-1)
      if (blob.size <= MAX_BYTES && beatsOriginal) {
        return { blob, width, height, quality: quality ?? null, reduced: scale < 1 }
      }
    }
    scale *= SCALE_STEP
  }
  throw new ImageError('This picture is too large to store, even after shrinking. Crop it or use a smaller one.')
}

/** Makes the small JPEG copy used by link previews, which do not all read WebP. */
async function makePreview(source, crop) {
  const full = crop ?? { x: 0, y: 0, ...sizeOf(source) }
  let width = Math.min(PREVIEW_WIDTH, full.width)
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const height = Math.max(1, Math.round(full.height * (width / full.width)))
    const canvas = draw(source, width, height, { crop: full, background: '#ffffff' })
    for (const quality of PREVIEW_QUALITY_STEPS) {
      const blob = await encode(canvas, 'image/jpeg', quality)
      if (blob && blob.size <= PREVIEW_MAX_BYTES) return blob
    }
    width = Math.round(width * SCALE_STEP)
  }
  return null
}

async function checkSource(blob) {
  if (!blob || blob.size === 0) throw new ImageError('This file is empty.')
  if (blob.size > MAX_SOURCE_BYTES) {
    throw new ImageError(`This picture is larger than ${formatBytes(MAX_SOURCE_BYTES)}. Choose a smaller one.`)
  }
  const type = sniffImageType(new Uint8Array(await blob.slice(0, 16).arrayBuffer()))
  if (type === 'image/heic') {
    throw new ImageError(`iPhone HEIC photos cannot be read here. Save or export the photo as JPEG, then add that. (Accepted: ${IMAGE_FORMAT_LIST}.)`)
  }
  if (type === 'image/svg+xml') {
    throw new ImageError(`SVG drawings are not accepted. Save it as PNG, then add that. (Accepted: ${IMAGE_FORMAT_LIST}.)`)
  }
  if (!type || !IMAGE_FORMATS.some((format) => format.type === type)) {
    throw new ImageError(`This file is not a picture the blog accepts. Use ${IMAGE_FORMAT_LIST}.`)
  }
  return type
}

function toMessage(error) {
  if (error instanceof ImageError) return error
  if (error?.status === 401 || error?.status === 403) return error
  if (error?.status === 413) return new ImageError('This picture is too large to store. Crop it or use a smaller one.')
  return new ImageError(error?.message || 'The picture could not be uploaded. Check your connection and try again.')
}

/**
 * Converts a picture to the stored format and uploads it.
 *
 * @param {Blob} file The picture the author chose, pasted, or dropped.
 * @param {object} [options] Upload options.
 * @param {boolean} [options.preview] Also store a small JPEG copy for link previews (used for blog images).
 * @param {{x: number, y: number, width: number, height: number}} [options.crop] Keep only this region, in the picture's own pixels.
 * @param {(source: CanvasImageSource) => CanvasImageSource} [options.transform] Redraw the decoded picture first (for example, to rotate it).
 * @returns {Promise<{id: string, src: string, width: number, height: number, bytes: number, originalBytes: number, originalType: string, contentType: string, reduced: boolean, quality: number|null, summary: string}>} The stored picture. `summary` is a sentence describing the conversion.
 * @throws {ImageError} With a message for the author. Session errors (401/403) pass through with their status.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export async function uploadPicture(file, { preview = false, crop, transform } = {}) {
  try {
    const originalType = await checkSource(file)
    const decoded = await decode(file)
    const source = transform ? transform(decoded) : decoded
    // A cropped or redrawn picture is a different picture, so only a plain conversion is held to the original's size.
    const converted = await convert(source, { crop, sourceBytes: crop || transform ? undefined : file.size })
    const { image } = await blogApi.uploadImage(converted.blob)

    if (preview) {
      const copy = await makePreview(source, crop)
      // The preview is a convenience: the picture itself is the fallback.
      if (copy) await blogApi.uploadImage(copy, { previewOf: image.id }).catch(() => {})
    }
    decoded.close?.()

    const originalLabel = IMAGE_FORMATS.find((format) => format.type === originalType)?.label ?? 'picture'
    const storedLabel = { 'image/webp': 'WebP', 'image/jpeg': 'JPEG', 'image/png': 'PNG' }[image.contentType]
    return {
      id: image.id,
      src: image.src,
      width: image.width,
      height: image.height,
      bytes: image.bytes,
      originalBytes: file.size,
      originalType,
      contentType: image.contentType,
      reduced: converted.reduced,
      quality: converted.quality,
      summary: `${formatBytes(file.size)} ${originalLabel} → ${formatBytes(image.bytes)} ${storedLabel}, ${image.width} × ${image.height} px`
        + (converted.reduced ? ' (made smaller in pixels to fit the size limit)' : ''),
    }
  } catch (error) {
    throw toMessage(error)
  }
}

/**
 * Loads a stored picture's file, for editing it again (crop, rotate).
 *
 * @param {string} src The picture's site address.
 * @returns {Promise<Blob>} The file.
 * @throws {ImageError} When it cannot be loaded.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export async function fetchPicture(src) {
  try {
    const response = await fetch(src, { credentials: 'same-origin' })
    if (!response.ok) throw new Error(String(response.status))
    return await response.blob()
  } catch {
    throw new ImageError('The picture could not be loaded. Check your connection and try again.')
  }
}
