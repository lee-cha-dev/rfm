import { createImage } from '../../_lib/blogRepository.js'
import { HttpError, json, methodRouter } from '../../_lib/http.js'
import { bytesToBase64, IMAGE_MAX_BYTES, inspectImage, newImageId, PREVIEW_MAX_BYTES } from '../../_lib/images.js'
import { IMAGE_ID, imageSrc } from '../../../shared/richTextSchema.js'

/**
 * POST /api/admin/images — stores one picture and returns its address.
 *
 * The request body is the picture file itself (not JSON, not a form), with an
 * image/* content type. The browser has already converted it to WebP; the
 * server confirms the type and pixel size from the file's own bytes.
 *
 * ?previewOf=<id> stores the body as the JPEG link-preview copy of an
 * existing picture instead (used for blog images).
 *
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export const onRequest = methodRouter({
  async POST({ request, env, data }) {
    const contentType = (request.headers.get('content-type') ?? '').toLowerCase()
    if (!contentType.startsWith('image/')) {
      throw new HttpError(415, 'unsupported_media_type', 'Send the picture file as the request body.')
    }

    const previewOf = new URL(request.url).searchParams.get('previewOf')
    if (previewOf !== null && !IMAGE_ID.test(previewOf)) throw new HttpError(404, 'not_found', 'The picture this preview belongs to no longer exists.')

    const limit = previewOf ? PREVIEW_MAX_BYTES : IMAGE_MAX_BYTES
    const tooLarge = () => new HttpError(413, 'image_too_large', `Pictures can be at most ${(limit / 1_000_000).toFixed(1)} MB after conversion.`)
    if (Number(request.headers.get('content-length') ?? 0) > limit) throw tooLarge()

    const bytes = new Uint8Array(await request.arrayBuffer())
    if (bytes.byteLength === 0) throw new HttpError(400, 'image_empty', 'The picture file is empty.')
    if (bytes.byteLength > limit) throw tooLarge()

    const image = inspectImage(bytes)
    if (previewOf && image.contentType !== 'image/jpeg') {
      throw new HttpError(415, 'image_unsupported', 'Link-preview copies must be JPEG pictures.')
    }

    const id = newImageId()
    await createImage(env.DB, { id, ...image, data: bytesToBase64(bytes), previewOf, uploadedBy: data.admin.id })

    return json({ image: { id, src: imageSrc(id), contentType: image.contentType, width: image.width, height: image.height, bytes: bytes.byteLength } }, 201)
  },
})
