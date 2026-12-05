import { HttpError } from './http.js'

/**
 * Checks and encodes uploaded picture files. The browser converts every
 * picture to WebP before uploading (see src/utils/imageUpload.js), so the API
 * only stores WebP, plus JPEG and PNG for browsers that cannot write WebP and
 * for the JPEG link-preview copy. The file's own header decides its type and
 * size; nothing the browser claims is trusted.
 */

export const IMAGE_MAX_BYTES = 1_400_000
export const PREVIEW_MAX_BYTES = 500_000
const MAX_DIMENSION = 8192

const u16le = (bytes, at) => bytes[at] | (bytes[at + 1] << 8)
const u16be = (bytes, at) => (bytes[at] << 8) | bytes[at + 1]
const u24le = (bytes, at) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16)
const u32be = (bytes, at) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0
const ascii = (bytes, at, length) => String.fromCharCode(...bytes.subarray(at, at + length))

function readWebp(bytes) {
  if (bytes.length < 30 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') return null
  const chunk = ascii(bytes, 12, 4)
  // Lossy: a VP8 frame header with a start code, then 14-bit width and height.
  if (chunk === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
    return { width: u16le(bytes, 26) & 0x3fff, height: u16le(bytes, 28) & 0x3fff }
  }
  // Lossless: a signature byte, then width-1 and height-1 packed in 14 bits each.
  if (chunk === 'VP8L' && bytes[20] === 0x2f) {
    const bits = (bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24)) >>> 0
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
  }
  // Extended (alpha, color profile, animation): the canvas size, 24 bits each.
  if (chunk === 'VP8X') return { width: u24le(bytes, 24) + 1, height: u24le(bytes, 27) + 1 }
  return null
}

function readPng(bytes) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length < 33 || signature.some((byte, index) => bytes[index] !== byte) || ascii(bytes, 12, 4) !== 'IHDR') return null
  return { width: u32be(bytes, 16), height: u32be(bytes, 20) }
}

function readJpeg(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let at = 2
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1]
    if (marker === 0xff) {
      at += 1
      continue
    }
    // Start-of-frame markers carry the size; C4, C8, and CC are not frames.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: u16be(bytes, at + 7), height: u16be(bytes, at + 5) }
    }
    at += 2 + u16be(bytes, at + 2)
  }
  return null
}

const READERS = Object.freeze([
  ['image/webp', readWebp],
  ['image/png', readPng],
  ['image/jpeg', readJpeg],
])

/**
 * Identifies an uploaded picture from its bytes.
 *
 * @param {Uint8Array} bytes The uploaded file.
 * @returns {{contentType: 'image/webp'|'image/png'|'image/jpeg', width: number, height: number}} The picture's type and pixel size.
 * @throws {HttpError} 415 when the bytes are not a WebP, PNG, or JPEG picture; 422 when it is too large in pixels.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function inspectImage(bytes) {
  for (const [contentType, read] of READERS) {
    const size = read(bytes)
    if (!size) continue
    if (size.width < 1 || size.height < 1 || size.width > MAX_DIMENSION || size.height > MAX_DIMENSION) {
      throw new HttpError(422, 'image_too_large', `Pictures can be at most ${MAX_DIMENSION} pixels on a side.`)
    }
    return { contentType, ...size }
  }
  throw new HttpError(415, 'image_unsupported', 'This file is not a picture the blog can store.')
}

/**
 * Creates a new, unguessable picture id.
 *
 * @returns {string} 128 random bits as 32 hex characters.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function newImageId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Encodes bytes as base64 for storage.
 *
 * @param {Uint8Array} bytes The file.
 * @returns {string} The base64 text.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function bytesToBase64(bytes) {
  let binary = ''
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(binary)
}

/**
 * Decodes stored base64 back into the file's bytes.
 *
 * @param {string} text The base64 text.
 * @returns {Uint8Array} The file.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function base64ToBytes(text) {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}
