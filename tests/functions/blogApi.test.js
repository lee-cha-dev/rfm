// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { createSessionToken, SESSION_COOKIE } from '../../functions/_lib/auth.js'
import { purgeUnusedImages, readingMinutes, summarize, upsertAuthor } from '../../functions/_lib/blogRepository.js'
import { inspectImage } from '../../functions/_lib/images.js'
import { collectImageIds, documentToPlainText, parseStoredBody, sanitizeDocument } from '../../functions/_lib/richText.js'
import { buildPostPath, isPostPath, slugify } from '../../functions/_lib/validation.js'
import { onRequest as catchAllRoute } from '../../functions/api/[[catchall]].js'
import { onRequest as statusRoute } from '../../functions/api/auth/status.js'
import { onRequest as adminPostRoute } from '../../functions/api/admin/posts/[id].js'
import { onRequest as adminPostsRoute } from '../../functions/api/admin/posts/index.js'
import { onRequest as adminDeletedRoute } from '../../functions/api/admin/deleted.js'
import { onRequest as adminImagesRoute } from '../../functions/api/admin/images.js'
import { onRequest as imageRoute } from '../../functions/api/images/[id].js'
import { onRequest as adminSettingsRoute } from '../../functions/api/admin/settings.js'
import { onRequest as adminTagRoute } from '../../functions/api/admin/tags/[id].js'
import { onRequest as adminTagsRoute } from '../../functions/api/admin/tags/index.js'
import { onRequest as blogIndexRoute } from '../../functions/api/blog/index.js'
import { onRequest as blogPostRoute } from '../../functions/api/blog/posts/[category]/[slug].js'
import { ADMIN_EMAIL, call, createEnv } from './apiHarness.js'

let env
let cookie

beforeEach(async () => {
  env = createEnv()
  const author = await upsertAuthor(env.DB, { email: ADMIN_EMAIL, name: 'Dr. Ro' })
  cookie = `${SESSION_COOKIE}=${await createSessionToken({ authorId: author.id, email: author.email }, env)}`
})

const admin = (handler, options) => call(handler, env, { cookie, ...options })
const paragraph = (text, marks) => ({ type: 'paragraph', content: [{ type: 'text', text, ...(marks ? { marks } : {}) }] })
const doc = (...content) => ({ type: 'doc', content })
const count = (sql) => env.DB.raw.prepare(sql).get().c

async function createTag(name) {
  const response = await admin(adminTagsRoute, { method: 'POST', path: '/api/admin/tags', body: { name } })
  expect(response.status).toBe(201)
  return (await response.json()).tag
}

async function createPost(fields) {
  return admin(adminPostsRoute, {
    method: 'POST',
    path: '/api/admin/posts',
    body: { title: 'Untitled', content: doc(paragraph('Body text.')), status: 'draft', tagIds: [], ...fields },
  })
}

async function updatePost(id, fields) {
  return admin(adminPostRoute, {
    method: 'PUT',
    path: `/api/admin/posts/${id}`,
    params: { id: String(id) },
    body: { title: 'Untitled', content: doc(paragraph('Body text.')), status: 'draft', tagIds: [], ...fields },
  })
}

const getPublic = (path) => {
  const [category, slug] = path.split('/')
  return call(blogPostRoute, env, { path: `/api/blog/posts/${path}`, params: { category, slug } })
}

describe('document sanitizing', () => {
  it('keeps allowed formatting and drops everything else', () => {
    const dirty = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1, textAlign: 'center', onclick: 'x' }, content: [{ type: 'text', text: 'Title' }] },
        { type: 'paragraph', attrs: { textAlign: 'left' }, content: [
          { type: 'text', text: 'bold', marks: [{ type: 'bold' }, { type: 'bold' }, { type: 'textStyle', attrs: { color: 'red' } }] },
          { type: 'text', text: 'bad link', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] },
          { type: 'text', text: 'good link', marks: [{ type: 'link', attrs: { href: 'https://example.com', target: '_self' } }] },
          { type: 'image', attrs: { src: 'x' } },
          { type: 'hardBreak' },
        ] },
        { type: 'script', content: [{ type: 'text', text: 'alert(1)' }] },
        { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [paragraph('three')] }, paragraph('stray')] },
        { type: 'bulletList', content: [] },
        { type: 'horizontalRule', attrs: { style: 'x' } },
      ],
    }

    expect(sanitizeDocument(dirty)).toEqual({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2, textAlign: 'center' }, content: [{ type: 'text', text: 'Title' }] },
        { type: 'paragraph', content: [
          { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
          { type: 'text', text: 'bad link' },
          { type: 'text', text: 'good link', marks: [{ type: 'link', attrs: { href: 'https://example.com' } }] },
          { type: 'hardBreak' },
        ] },
        { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [paragraph('three')] }] },
        { type: 'horizontalRule' },
      ],
    })
    expect(sanitizeDocument('<p>html</p>')).toEqual({ type: 'doc', content: [] })
  })

  it('derives plain text, reading time, and summaries that skip headings', () => {
    const post = doc(
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Why it matters' }] },
      paragraph('Get your flu shot.'),
      { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('List item')] }] },
      paragraph('Walk-ins welcome.'),
    )
    expect(documentToPlainText(post)).toBe('Why it matters Get your flu shot. List item Walk-ins welcome.')
    expect(summarize('', post)).toBe('Get your flu shot. Walk-ins welcome.')
    expect(summarize('Custom.', post)).toBe('Custom.')
    expect(readingMinutes('word '.repeat(660))).toBe(3)
    expect(readingMinutes('')).toBe(1)
  })

  it('reads legacy plain-text bodies as paragraphs', () => {
    expect(parseStoredBody('First line\ncontinued.\n\nSecond.')).toEqual(doc(paragraph('First line continued.'), paragraph('Second.')))
  })
})

describe('web addresses', () => {
  it('builds category/title paths from the first category alphabetically, or General', () => {
    expect(slugify("  Flu Season: What's New in 2026? ")).toBe('flu-season-whats-new-in-2026')
    expect(buildPostPath('Flu Shots!', [{ name: 'Seasonal Health', slug: 'seasonal-health' }, { name: 'family care', slug: 'family-care' }])).toBe('family-care/flu-shots')
    expect(buildPostPath('Flu Shots!', [])).toBe('general/flu-shots')
    expect(buildPostPath('!!!', [])).toBe('general/post')
    expect(buildPostPath('x'.repeat(200), []).length).toBe(100)
    expect(isPostPath('general/flu-shots')).toBe(true)
    expect(isPostPath('flu-shots')).toBe(false)
    expect(isPostPath('../etc/passwd')).toBe(false)
  })
})

describe('posts', () => {
  it('creates a draft under General when no category is chosen, hidden until published', async () => {
    const created = await createPost({ title: 'Flu Shots Are Here', slug: 'ignored-client-slug' })
    expect(created.status).toBe(201)

    const { post } = await created.json()
    expect(post).toMatchObject({ slug: 'general/flu-shots-are-here', status: 'draft', publishedAt: null })
    expect(post.tags.map((tag) => tag.name)).toEqual(['General'])
    expect(post.content).toEqual(doc(paragraph('Body text.')))

    expect((await (await call(blogIndexRoute, env, { path: '/api/blog' })).json()).posts).toEqual([])
    expect((await getPublic('general/flu-shots-are-here')).status).toBe(404)
  })

  it('stores sanitized documents and serves them on the public page', async () => {
    const tag = await createTag('Seasonal Health')
    await createPost({
      title: 'Hello',
      status: 'published',
      tagIds: [tag.id],
      content: doc(paragraph('Be ', null), { type: 'paragraph', content: [{ type: 'text', text: 'safe', marks: [{ type: 'bold' }, { type: 'link', attrs: { href: 'javascript:x' } }] }] }),
    })

    const { post } = await (await getPublic('seasonal-health/hello')).json()
    expect(post.content.content[1].content[0]).toEqual({ type: 'text', text: 'safe', marks: [{ type: 'bold' }] })
    expect(post).toMatchObject({ summary: 'Be safe', readingMinutes: 1 })
    expect(post).not.toHaveProperty('status')
  })

  it('saves a per-post author name, shows it publicly, and falls back to the profile name when blank', async () => {
    const created = await createPost({ title: 'Byline', status: 'published', authorName: '  Roberta   Henry, APRN ' })
    expect(created.status).toBe(201)
    const { post } = await created.json()
    expect(post.author).toEqual({ displayName: 'Roberta Henry, APRN' })
    expect((await (await getPublic('general/byline')).json()).post.author).toEqual({ displayName: 'Roberta Henry, APRN' })

    const cleared = await (await updatePost(post.id, { title: 'Byline', status: 'published', authorName: '' })).json()
    expect(cleared.post.author).toEqual({ displayName: 'Dr. Ro' })

    const tooLong = await updatePost(post.id, { title: 'Byline', authorName: 'x'.repeat(81) })
    expect(tooLong.status).toBe(422)
    expect((await tooLong.json()).error.fields).toHaveProperty('authorName')
    const notText = await updatePost(post.id, { title: 'Byline', authorName: 42 })
    expect((await notText.json()).error.fields).toHaveProperty('authorName')
  })

  it('keeps addresses unique, follows the title until published, then stays fixed', async () => {
    const tag = await createTag('Clinic News')
    const first = (await (await createPost({ title: 'Hours update', tagIds: [tag.id] })).json()).post
    const second = (await (await createPost({ title: 'Hours update', tagIds: [tag.id] })).json()).post
    expect([first.slug, second.slug]).toEqual(['clinic-news/hours-update', 'clinic-news/hours-update-2'])

    const renamedDraft = (await (await updatePost(first.id, { title: 'Saturday hours', tagIds: [] })).json()).post
    expect(renamedDraft.slug).toBe('general/saturday-hours')

    const published = (await (await updatePost(first.id, { title: 'Saturday hours', status: 'published', tagIds: [tag.id] })).json()).post
    expect(published.slug).toBe('clinic-news/saturday-hours')

    const renamedLive = (await (await updatePost(first.id, { title: 'New weekend hours', status: 'published', tagIds: [] })).json()).post
    expect(renamedLive.slug).toBe('clinic-news/saturday-hours')
    expect(renamedLive.tags.map((t) => t.name)).toEqual(['General'])
  })

  it('keeps the first publish date when republished and orders newest first', async () => {
    const older = (await (await createPost({ title: 'Older', status: 'published' })).json()).post
    env.DB.raw.prepare("UPDATE posts SET published_at = '2026-01-01T00:00:00.000Z' WHERE id = ?").run(older.id)
    await createPost({ title: 'Newer', status: 'published' })

    const index = await (await call(blogIndexRoute, env, { path: '/api/blog' })).json()
    expect(index.posts.map((post) => post.title)).toEqual(['Newer', 'Older'])
    expect(index.posts[0]).not.toHaveProperty('content')
    expect(index.tags).toEqual([expect.objectContaining({ name: 'General', postCount: 2 })])

    await updatePost(older.id, { title: 'Older', status: 'draft' })
    const republished = (await (await updatePost(older.id, { title: 'Older', status: 'published' })).json()).post
    expect(republished.publishedAt).toBe('2026-01-01T00:00:00.000Z')
  })

  it('returns field errors for empty or invalid input', async () => {
    const invalid = await createPost({ title: '', content: doc({ type: 'paragraph' }), status: 'live', tagIds: ['x'] })
    expect(invalid.status).toBe(422)
    expect(Object.keys((await invalid.json()).error.fields).sort()).toEqual(['content', 'status', 'tagIds', 'title'])

    const unknownTag = await createPost({ title: 'Orphan check', tagIds: [999] })
    expect(unknownTag.status).toBe(422)
    expect(count('SELECT COUNT(*) AS c FROM posts')).toBe(0)
  })

  it('lists drafts for admins and moves deleted posts to Recently deleted', async () => {
    const { post } = await (await createPost({ title: 'Draft one' })).json()

    const list = await (await admin(adminPostsRoute, { path: '/api/admin/posts' })).json()
    expect(list.posts.map((p) => [p.title, p.status])).toEqual([['Draft one', 'draft']])

    const remove = () => admin(adminPostRoute, { method: 'DELETE', path: `/api/admin/posts/${post.id}`, params: { id: String(post.id) } })
    expect((await remove()).status).toBe(204)
    expect((await (await admin(adminPostsRoute, { path: '/api/admin/posts' })).json()).posts).toEqual([])
    expect((await remove()).status).toBe(404)
    expect(count('SELECT COUNT(*) AS c FROM posts WHERE deleted_at IS NOT NULL')).toBe(1)
  })
})

describe('categories', () => {
  it('seeds a protected General category', async () => {
    const { tags } = await (await admin(adminTagsRoute, { path: '/api/admin/tags' })).json()
    const general = tags.find((tag) => tag.slug === 'general')
    expect(general).toMatchObject({ name: 'General', isDefault: true })

    const rename = await admin(adminTagRoute, { method: 'PUT', path: `/api/admin/tags/${general.id}`, params: { id: String(general.id) }, body: { name: 'Misc' } })
    const remove = await admin(adminTagRoute, { method: 'DELETE', path: `/api/admin/tags/${general.id}`, params: { id: String(general.id) } })
    expect([rename.status, remove.status]).toEqual([409, 409])
  })

  it('creates, rejects duplicates, renames, counts, and deletes', async () => {
    const tag = await createTag('Nutrition')
    expect((await admin(adminTagsRoute, { method: 'POST', path: '/api/admin/tags', body: { name: 'NUTRITION' } })).status).toBe(409)

    await createPost({ title: 'Eat well', status: 'published', tagIds: [tag.id] })
    await createPost({ title: 'Draft', tagIds: [tag.id] })
    const { tags } = await (await admin(adminTagsRoute, { path: '/api/admin/tags' })).json()
    expect(tags.find((t) => t.id === tag.id)).toMatchObject({ postCount: 2, publishedCount: 1, isDefault: false })

    const renamed = await admin(adminTagRoute, {
      method: 'PUT', path: `/api/admin/tags/${tag.id}`, params: { id: String(tag.id) }, body: { name: 'Food & Nutrition' },
    })
    expect((await renamed.json()).tag).toMatchObject({ name: 'Food & Nutrition', slug: 'food-nutrition' })

    expect((await admin(adminTagRoute, { method: 'DELETE', path: `/api/admin/tags/${tag.id}`, params: { id: String(tag.id) } })).status).toBe(204)
    expect(count('SELECT COUNT(*) AS c FROM posts')).toBe(2)
  })
})

describe('settings and profile', () => {
  it('validates and saves settings and the author display name', async () => {
    const invalid = await admin(adminSettingsRoute, {
      method: 'PUT', path: '/api/admin/settings', body: { settings: { eyebrow: '', heading: 'x', lede: 'y', postsPerPage: 1000 } },
    })
    expect(Object.keys((await invalid.json()).error.fields).sort()).toEqual(['eyebrow', 'postsPerPage'])

    const saved = await admin(adminSettingsRoute, {
      method: 'PUT', path: '/api/admin/settings',
      body: { settings: { eyebrow: 'Blog', heading: 'Health notes.', lede: 'From our team.', postsPerPage: 6 }, profile: { displayName: 'Ro Henry, APRN' } },
    })
    expect(await saved.json()).toEqual({
      settings: { eyebrow: 'Blog', heading: 'Health notes.', lede: 'From our team.', postsPerPage: 6 },
      profile: { displayName: 'Ro Henry, APRN' },
    })

    await createPost({ title: 'Byline', status: 'published' })
    const index = await (await call(blogIndexRoute, env, { path: '/api/blog' })).json()
    expect(index.posts[0].author.displayName).toBe('Ro Henry, APRN')
  })
})

describe('routing safety nets', () => {
  it('answers unknown API paths, bad methods, and a missing database with JSON errors', async () => {
    const unknown = await call(catchAllRoute, env, { path: '/api/nope' })
    expect(unknown.status).toBe(404)
    expect(unknown.headers.get('content-type')).toMatch(/application\/json/)
    expect((await call(blogIndexRoute, env, { method: 'DELETE', path: '/api/blog' })).status).toBe(405)
    expect((await call(blogIndexRoute, { ...env, DB: undefined }, { path: '/api/blog' })).status).toBe(503)
  })
})

describe('bulk delete and session status', () => {
  it('deletes several posts at once and validates the id list', async () => {
    const ids = []
    for (const title of ['One', 'Two', 'Three']) ids.push((await (await createPost({ title })).json()).post.id)

    const removed = await admin(adminPostsRoute, { method: 'DELETE', path: '/api/admin/posts', body: { ids: [ids[0], ids[2], ids[0]] } })
    expect(await removed.json()).toEqual({ deleted: 2 })
    expect(count('SELECT COUNT(*) AS c FROM posts WHERE deleted_at IS NULL')).toBe(1)

    for (const bad of [[], ['x'], Array.from({ length: 101 }, (_, i) => i + 1)]) {
      expect((await admin(adminPostsRoute, { method: 'DELETE', path: '/api/admin/posts', body: { ids: bad } })).status).toBe(422)
    }
    expect((await call(adminPostsRoute, env, { method: 'DELETE', path: '/api/admin/posts', body: { ids: [ids[1]] } })).status).toBe(401)
  })

  it('reports signed-in status without ever erroring for visitors', async () => {
    const signedIn = await call(statusRoute, env, { path: '/api/auth/status', cookie })
    expect(await signedIn.json()).toEqual({ signedIn: true, displayName: 'Dr. Ro' })

    const visitor = await call(statusRoute, env, { path: '/api/auth/status' })
    expect(visitor.status).toBe(200)
    expect(await visitor.json()).toEqual({ signedIn: false })

    env.ALLOWED_EMAILS = 'someone-else@clinic.test'
    expect(await (await call(statusRoute, env, { path: '/api/auth/status', cookie })).json()).toEqual({ signedIn: false })
  })
})

describe('hide and Recently deleted', () => {
  const patch = (id, hidden) => admin(adminPostRoute, { method: 'PATCH', path: `/api/admin/posts/${id}`, params: { id: String(id) }, body: { hidden } })
  const publicTitles = async () => (await (await call(blogIndexRoute, env, { path: '/api/blog' })).json()).posts.map((p) => p.title)
  const deletedAction = (body) => admin(adminDeletedRoute, { method: 'POST', path: '/api/admin/deleted', body })

  it('hides a published post from the blog and shows it again; drafts cannot be hidden', async () => {
    const tag = await createTag('News')
    const live = (await (await createPost({ title: 'Live', status: 'published', tagIds: [tag.id] })).json()).post
    const draft = (await (await createPost({ title: 'Draft' })).json()).post

    const hidden = await (await patch(live.id, true)).json()
    expect(hidden.post.hiddenAt).toBeTruthy()
    expect(await publicTitles()).toEqual([])
    expect((await getPublic(live.slug)).status).toBe(404)
    const { tags } = await (await admin(adminTagsRoute, { path: '/api/admin/tags' })).json()
    expect(tags.find((t) => t.id === tag.id)).toMatchObject({ postCount: 1, publishedCount: 0 })

    // Saving edits keeps it hidden; showing it again puts it back with the same address.
    await updatePost(live.id, { title: 'Live edited', status: 'published', tagIds: [tag.id] })
    expect(await publicTitles()).toEqual([])
    const shown = await (await patch(live.id, false)).json()
    expect(shown.post).toMatchObject({ hiddenAt: null, slug: live.slug })
    expect(await publicTitles()).toEqual(['Live edited'])

    expect((await patch(draft.id, true)).status).toBe(409)
    expect((await admin(adminPostRoute, { method: 'PATCH', path: `/api/admin/posts/${live.id}`, params: { id: String(live.id) }, body: { hidden: 'yes' } })).status).toBe(422)
  })

  it('moving a hidden post to drafts or publishing it clears the hidden flag', async () => {
    const live = (await (await createPost({ title: 'Toggle', status: 'published' })).json()).post
    await patch(live.id, true)
    const draft = (await (await updatePost(live.id, { title: 'Toggle', status: 'draft' })).json()).post
    expect(draft.hiddenAt).toBeNull()
    await updatePost(live.id, { title: 'Toggle', status: 'published' })
    expect(await publicTitles()).toEqual(['Toggle'])
  })

  it('lists, restores (published come back hidden), and permanently deletes', async () => {
    const live = (await (await createPost({ title: 'Was live', status: 'published' })).json()).post
    const draft = (await (await createPost({ title: 'Was draft' })).json()).post
    await admin(adminPostsRoute, { method: 'DELETE', path: '/api/admin/posts', body: { ids: [live.id, draft.id] } })

    expect(await publicTitles()).toEqual([])
    expect((await admin(adminPostRoute, { path: `/api/admin/posts/${live.id}`, params: { id: String(live.id) } })).status).toBe(404)
    expect((await updatePost(live.id, { title: 'Edit while deleted' })).status).toBe(404)

    const { posts } = await (await admin(adminDeletedRoute, { path: '/api/admin/deleted' })).json()
    expect(posts.map((p) => p.title).sort()).toEqual(['Was draft', 'Was live'])
    const purgeAt = new Date(posts[0].purgeAt).getTime() - new Date(posts[0].deletedAt).getTime()
    expect(Math.round(purgeAt / 86400000)).toBe(30)

    expect(await (await deletedAction({ action: 'restore', ids: [live.id] })).json()).toEqual({ restored: 1 })
    const restored = (await (await admin(adminPostRoute, { path: `/api/admin/posts/${live.id}`, params: { id: String(live.id) } })).json()).post
    expect(restored).toMatchObject({ status: 'published', hiddenAt: expect.any(String) })
    expect(await publicTitles()).toEqual([])

    expect(await (await deletedAction({ action: 'purge', ids: [draft.id, live.id] })).json()).toEqual({ deleted: 1 })
    expect(count('SELECT COUNT(*) AS c FROM posts')).toBe(1)

    await admin(adminPostRoute, { method: 'DELETE', path: `/api/admin/posts/${live.id}`, params: { id: String(live.id) } })
    expect(await (await deletedAction({ action: 'purgeAll' })).json()).toEqual({ deleted: 1 })
    expect(count('SELECT COUNT(*) AS c FROM posts')).toBe(0)

    expect((await deletedAction({ action: 'explode', ids: [1] })).status).toBe(422)
    expect((await deletedAction({ action: 'restore', ids: [] })).status).toBe(422)
  })

  it('removes posts that have been deleted for more than 30 days when lists load', async () => {
    const old = (await (await createPost({ title: 'Old' })).json()).post
    const recent = (await (await createPost({ title: 'Recent' })).json()).post
    env.DB.raw.prepare("UPDATE posts SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-31 days') WHERE id = ?").run(old.id)
    env.DB.raw.prepare("UPDATE posts SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-29 days') WHERE id = ?").run(recent.id)

    const { posts } = await (await admin(adminDeletedRoute, { path: '/api/admin/deleted' })).json()
    expect(posts.map((p) => p.title)).toEqual(['Recent'])
    expect(count('SELECT COUNT(*) AS c FROM posts')).toBe(1)
  })
})


describe('scheduled publishing and unpublish', () => {
  const patch = (id, body) => admin(adminPostRoute, { method: 'PATCH', path: `/api/admin/posts/${id}`, params: { id: String(id) }, body })
  const inMinutes = (minutes) => new Date(Date.now() + minutes * 60_000).toISOString()
  const publicTitles = async () => (await (await call(blogIndexRoute, env, { path: '/api/blog' })).json()).posts.map((p) => p.title)

  it('schedules drafts only, at valid future times, and can cancel', async () => {
    const draft = (await (await createPost({ title: 'Soon' })).json()).post
    const live = (await (await createPost({ title: 'Live', status: 'published' })).json()).post

    const scheduled = await (await patch(draft.id, { scheduledAt: inMinutes(90) })).json()
    expect(scheduled.post.scheduledAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(scheduled.post.status).toBe('draft')

    for (const bad of ['not a date', inMinutes(-5), inMinutes(0.5), inMinutes(60 * 24 * 800)]) {
      expect((await patch(draft.id, { scheduledAt: bad })).status).toBe(422)
    }
    expect((await patch(live.id, { scheduledAt: inMinutes(90) })).status).toBe(409)

    const cancelled = await (await patch(draft.id, { scheduledAt: null })).json()
    expect(cancelled.post.scheduledAt).toBeNull()
    expect((await patch(draft.id, {})).status).toBe(422)
  })

  it('publishes due drafts on the next request, dated at the scheduled time', async () => {
    const draft = (await (await createPost({ title: 'Scheduled post' })).json()).post
    await patch(draft.id, { scheduledAt: inMinutes(30) })
    expect(await publicTitles()).toEqual([])

    // Move the schedule into the past, as if the time had arrived.
    env.DB.raw.prepare("UPDATE posts SET scheduled_at = '2026-01-05T15:00:00.000Z' WHERE id = ?").run(draft.id)
    expect(await publicTitles()).toEqual(['Scheduled post'])

    const after = (await (await admin(adminPostRoute, { path: `/api/admin/posts/${draft.id}`, params: { id: String(draft.id) } })).json()).post
    expect(after).toMatchObject({ status: 'published', publishedAt: '2026-01-05T15:00:00.000Z', scheduledAt: null, hiddenAt: null })
  })

  it('manual publishing and deleting clear a schedule; deleted posts never auto-publish', async () => {
    const a = (await (await createPost({ title: 'Publish now' })).json()).post
    const b = (await (await createPost({ title: 'Deleted' })).json()).post
    await patch(a.id, { scheduledAt: inMinutes(60) })
    await patch(b.id, { scheduledAt: inMinutes(60) })

    const published = (await (await updatePost(a.id, { title: 'Publish now', status: 'published' })).json()).post
    expect(published.scheduledAt).toBeNull()

    await admin(adminPostRoute, { method: 'DELETE', path: `/api/admin/posts/${b.id}`, params: { id: String(b.id) } })
    env.DB.raw.prepare("UPDATE posts SET scheduled_at = '2026-01-05T15:00:00.000Z' WHERE id = ?").run(b.id)
    expect(await publicTitles()).toEqual(['Publish now'])
    expect(count(`SELECT COUNT(*) AS c FROM posts WHERE id = ${b.id} AND status = 'draft'`)).toBe(1)
  })

  it('moves a published post back to drafts, keeping its web address', async () => {
    const live = (await (await createPost({ title: 'Going away', status: 'published' })).json()).post
    const { post } = await (await patch(live.id, { unpublish: true })).json()
    expect(post).toMatchObject({ status: 'draft', slug: live.slug, hiddenAt: null })
    expect(await publicTitles()).toEqual([])
    expect((await patch(live.id, { unpublish: true })).status).toBe(409)
  })
})

// The smallest files that carry a real header for each stored type.
function webpBytes(width = 1200, height = 630) {
  const bytes = new Uint8Array(30)
  bytes.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0)
  bytes.set([...'WEBPVP8X'].map((c) => c.charCodeAt(0)), 8)
  const w = width - 1
  const h = height - 1
  bytes.set([w & 0xff, (w >> 8) & 0xff, (w >> 16) & 0xff, h & 0xff, (h >> 8) & 0xff, (h >> 16) & 0xff], 24)
  return bytes
}

function jpegBytes(width = 1200, height = 630) {
  // SOI, then a baseline start-of-frame segment carrying the size.
  return new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9])
}

function pngBytes(width = 10, height = 20) {
  const bytes = new Uint8Array(33)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 0)
  bytes.set([0, 0, width >> 8, width & 0xff, 0, 0, height >> 8, height & 0xff], 16)
  return bytes
}

describe('pictures', () => {
  const upload = (bytes, { contentType = 'image/webp', previewOf, ...options } = {}) => admin(adminImagesRoute, {
    method: 'POST',
    path: `/api/admin/images${previewOf ? `?previewOf=${previewOf}` : ''}`,
    body: bytes,
    contentType,
    ...options,
  })
  const getImage = (id) => call(imageRoute, env, { path: `/api/images/${id}`, params: { id } })
  const picture = (id, attrs = {}) => ({ type: 'image', attrs: { src: `/api/images/${id}`, ...attrs } })

  it('reads the type and pixel size from the file itself', () => {
    expect(inspectImage(webpBytes(1200, 630))).toEqual({ contentType: 'image/webp', width: 1200, height: 630 })
    expect(inspectImage(jpegBytes(800, 600))).toEqual({ contentType: 'image/jpeg', width: 800, height: 600 })
    expect(inspectImage(pngBytes(10, 20))).toEqual({ contentType: 'image/png', width: 10, height: 20 })
    expect(() => inspectImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toThrow(/not a picture/)
    expect(() => inspectImage(webpBytes(9000, 10))).toThrow(/8192/)
  })

  it('stores an uploaded picture and serves it to anyone, cacheable forever', async () => {
    const response = await upload(webpBytes())
    expect(response.status).toBe(201)
    const { image } = await response.json()
    expect(image).toMatchObject({ src: `/api/images/${image.id}`, contentType: 'image/webp', width: 1200, height: 630, bytes: 30 })
    expect(image.id).toMatch(/^[0-9a-f]{32}$/)

    const served = await getImage(image.id)
    expect(served.status).toBe(200)
    expect(served.headers.get('content-type')).toBe('image/webp')
    expect(served.headers.get('cache-control')).toContain('immutable')
    expect(served.headers.get('x-content-type-options')).toBe('nosniff')
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(webpBytes())

    expect((await getImage('0'.repeat(32))).status).toBe(404)
    expect((await getImage('../secrets')).status).toBe(404)
  })

  it('refuses uploads from visitors, files that are not pictures, and files that are too large', async () => {
    expect((await call(adminImagesRoute, env, { method: 'POST', path: '/api/admin/images', body: webpBytes(), contentType: 'image/webp' })).status).toBe(401)
    expect((await upload(new TextEncoder().encode('<svg onload="alert(1)"/>'), { contentType: 'image/svg+xml' })).status).toBe(415)
    expect((await upload(new TextEncoder().encode('{"a":1}'), { contentType: 'application/json' })).status).toBe(415)
    // The claimed type is ignored: the bytes decide.
    expect((await (await upload(jpegBytes(), { contentType: 'image/webp' })).json()).image.contentType).toBe('image/jpeg')

    const large = new Uint8Array(1_400_001)
    large.set(webpBytes())
    expect((await upload(large)).status).toBe(413)
    expect(count('SELECT COUNT(*) AS c FROM images')).toBe(1)
  })

  it('keeps one JPEG link-preview copy per picture', async () => {
    const { image } = await (await upload(webpBytes(2400, 1260))).json()
    expect((await upload(webpBytes(), { previewOf: image.id })).status).toBe(415)
    expect((await upload(jpegBytes(), { contentType: 'image/jpeg', previewOf: '0'.repeat(32) })).status).toBe(404)

    const first = (await (await upload(jpegBytes(1200, 630), { contentType: 'image/jpeg', previewOf: image.id })).json()).image
    const second = (await (await upload(jpegBytes(1000, 525), { contentType: 'image/jpeg', previewOf: image.id })).json()).image
    expect(count('SELECT COUNT(*) AS c FROM images WHERE preview_of IS NOT NULL')).toBe(1)
    expect((await getImage(first.id)).status).toBe(404)
    expect((await getImage(second.id)).status).toBe(200)
    // A preview copy cannot itself be a blog image.
    expect((await createPost({ title: 'Wrong cover', coverImageId: second.id })).status).toBe(422)
  })

  it('saves a blog image with its description and returns it with the post', async () => {
    const { image } = await (await upload(webpBytes(2400, 1260))).json()
    const preview = (await (await upload(jpegBytes(1200, 630), { contentType: 'image/jpeg', previewOf: image.id })).json()).image

    const created = (await (await createPost({ title: 'Flu season', status: 'published', coverImageId: image.id, coverImageAlt: '  The clinic   entrance ' })).json()).post
    expect(created.coverImage).toEqual({
      id: image.id,
      src: `/api/images/${image.id}`,
      width: 2400,
      height: 1260,
      alt: 'The clinic entrance',
      preview: { src: `/api/images/${preview.id}`, width: 1200, height: 630, type: 'image/jpeg' },
    })
    expect((await (await getPublic(created.slug)).json()).post.coverImage.alt).toBe('The clinic entrance')

    const removed = (await (await updatePost(created.id, { title: 'Flu season', status: 'published' })).json()).post
    expect(removed.coverImage).toBeNull()
    expect(count(`SELECT COUNT(*) AS c FROM posts WHERE id = ${created.id} AND cover_image_alt = ''`)).toBe(1)

    const invalid = await createPost({ title: 'Bad cover', coverImageId: '0'.repeat(32) })
    expect(invalid.status).toBe(422)
    expect((await invalid.json()).error.fields.coverImageId).toBeTruthy()
    expect((await (await createPost({ title: 'Bad cover', coverImageId: 'nope' })).json()).error.fields.coverImageId).toBeTruthy()
  })

  it('falls back to the picture itself for link previews when there is no preview copy', async () => {
    const { image } = await (await upload(webpBytes(800, 400))).json()
    const post = (await (await createPost({ title: 'No preview', coverImageId: image.id })).json()).post
    expect(post.coverImage.preview).toEqual({ src: `/api/images/${image.id}`, width: 800, height: 400, type: 'image/webp' })
  })

  it('keeps only pictures stored on this site, with allowed settings', () => {
    const id = 'a'.repeat(32)
    const clean = sanitizeDocument(doc(
      picture(id, { alt: '  A   desk ', caption: 'Front desk', width: 50, align: 'right', wrap: true, frame: 'shadow', href: 'https://example.com', naturalWidth: 1600, naturalHeight: 900, onload: 'x' }),
      picture(id, { width: 500, align: 'middle', wrap: true, frame: 'neon', href: 'javascript:alert(1)', naturalWidth: -1 }),
      { type: 'image', attrs: { src: 'https://tracker.example/pixel.gif' } },
      { type: 'image', attrs: { src: 'data:image/png;base64,AAAA' } },
      { type: 'image', attrs: { src: `/api/images/${id}/../../admin` } },
    ))
    expect(clean.content).toEqual([
      { type: 'image', attrs: { src: `/api/images/${id}`, alt: 'A desk', caption: 'Front desk', width: 50, align: 'right', wrap: true, frame: 'shadow', href: 'https://example.com', naturalWidth: 1600, naturalHeight: 900 } },
      // Out-of-range values fall back to the defaults, which are not stored; centered pictures cannot wrap.
      { type: 'image', attrs: { src: `/api/images/${id}` } },
    ])
    expect(collectImageIds(clean)).toEqual([id])
  })

  it('records the pictures a post uses and removes unused ones after 30 days', async () => {
    const used = (await (await upload(webpBytes())).json()).image
    const cover = (await (await upload(webpBytes())).json()).image
    const coverPreview = (await (await upload(jpegBytes(), { contentType: 'image/jpeg', previewOf: cover.id })).json()).image
    const unused = (await (await upload(webpBytes())).json()).image
    const recent = (await (await upload(webpBytes())).json()).image

    const post = (await (await createPost({
      title: 'With pictures',
      coverImageId: cover.id,
      content: doc(paragraph('Text.'), picture(used.id), picture('f'.repeat(32))),
    })).json()).post
    expect(count(`SELECT COUNT(*) AS c FROM post_images WHERE post_id = ${post.id}`)).toBe(1)

    env.DB.raw.prepare("UPDATE images SET created_at = '2020-01-01T00:00:00.000Z' WHERE id <> ?").run(recent.id)
    expect(await purgeUnusedImages(env.DB)).toBe(1)
    const left = env.DB.raw.prepare('SELECT id FROM images ORDER BY id').all().map((row) => row.id)
    expect(left).toEqual([used.id, cover.id, coverPreview.id, recent.id].sort())
    expect(left).not.toContain(unused.id)

    // Taking the picture out of the body and dropping the blog image frees both (and the preview copy).
    await updatePost(post.id, { title: 'With pictures' })
    expect(count(`SELECT COUNT(*) AS c FROM post_images WHERE post_id = ${post.id}`)).toBe(0)
    await admin(adminPostsRoute, { path: '/api/admin/posts' })
    expect(env.DB.raw.prepare('SELECT id FROM images').all().map((row) => row.id)).toEqual([recent.id])
  })
})

describe('tables', () => {
  const cell = (type, attrs, ...content) => ({ type, ...(attrs ? { attrs } : {}), content })
  const row = (...cells) => ({ type: 'tableRow', content: cells })

  it('keeps table structure and allowed options, and drops the rest', () => {
    const clean = sanitizeDocument(doc({
      type: 'table',
      attrs: { borders: 'rows', banded: true, width: 'fit', align: 'center', style: 'position:fixed' },
      content: [
        row(
          cell('tableHeader', { colspan: 2, rowspan: 1, colwidth: [120, 240], background: 'gold', verticalAlign: 'middle' }, paragraph('Head')),
          { type: 'paragraph', content: [{ type: 'text', text: 'stray' }] },
        ),
        row(
          cell('tableCell', { colspan: 99, colwidth: [5], background: 'url(x)', verticalAlign: 'sideways' }, paragraph('A')),
          cell('tableCell', null, { type: 'table', content: [row(cell('tableCell', null, paragraph('nested')))] }),
        ),
        { type: 'tableRow', content: [] },
      ],
    }, { type: 'tableRow', content: [cell('tableCell', null, paragraph('loose'))] }))

    expect(clean.content).toEqual([{
      type: 'table',
      attrs: { borders: 'rows', banded: true, width: 'fit', align: 'center' },
      content: [
        row(cell('tableHeader', { colspan: 2, colwidth: [120, 240], background: 'gold', verticalAlign: 'middle' }, paragraph('Head'))),
        // Invalid options fall back to defaults; a nested table is removed, leaving an empty paragraph.
        row(cell('tableCell', null, paragraph('A')), cell('tableCell', null, { type: 'paragraph' })),
      ],
    }])
  })

  it('limits tables to 20 columns and 100 rows, and leaves table text out of summaries', () => {
    const wide = row(...Array.from({ length: 30 }, (_, index) => cell('tableCell', null, paragraph(`c${index}`))))
    const tall = sanitizeDocument(doc({ type: 'table', content: Array.from({ length: 130 }, () => wide) }))
    expect(tall.content[0].content).toHaveLength(100)
    expect(tall.content[0].content[0].content).toHaveLength(20)

    const withTable = sanitizeDocument(doc(
      { type: 'table', content: [row(cell('tableCell', null, paragraph('In a cell.')))] },
      paragraph('The opening paragraph.'),
    ))
    expect(summarize('', withTable)).toBe('The opening paragraph.')
    expect(documentToPlainText(withTable)).toBe('In a cell. The opening paragraph.')
  })
})
