import { beforeEach, describe, expect, it } from 'vitest'
import { documentHasText, draftKey, listDrafts, readDraft, removeDraft, writeDraft } from '../utils/draftStore.js'

const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }] })

beforeEach(() => window.localStorage.clear())

describe('draftStore', () => {
  it('writes, reads, lists newest first, and removes working copies', () => {
    expect(draftKey({ localId: 'a1' })).toBe('local:a1')
    expect(draftKey({ postId: 9 })).toBe('post:9')

    writeDraft('local:a1', { title: 'Older', excerpt: '', content: doc('x'), tagIds: [] })
    const stamp = writeDraft('post:9', { title: 'Newer', excerpt: '', content: doc('y'), tagIds: [2], baseUpdatedAt: 't' })
    window.localStorage.setItem('rfm.blogAdmin.draft.local:a1', JSON.stringify({ ...readDraft('local:a1'), savedAt: '2000-01-01T00:00:00.000Z' }))
    window.localStorage.setItem('unrelated', '1')
    window.localStorage.setItem('rfm.blogAdmin.draft.local:broken', '{not json')

    expect(readDraft('post:9')).toMatchObject({ title: 'Newer', savedAt: stamp, baseUpdatedAt: 't' })
    expect(listDrafts().map((entry) => [entry.kind, entry.id])).toEqual([['post', '9'], ['local', 'a1']])

    removeDraft('post:9')
    expect(readDraft('post:9')).toBeNull()
  })

  it('detects whether a document has text', () => {
    expect(documentHasText(doc(''))).toBe(false)
    expect(documentHasText(doc('   '))).toBe(false)
    expect(documentHasText({ type: 'doc', content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [doc('hi').content[0]] }] }] })).toBe(true)
  })
})
