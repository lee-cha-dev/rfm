import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockApi, postSummary, renderApp } from './testUtils.jsx'
import { resetExternalReferrer } from '../utils/referrer.js'

// The real editor is covered in RichTextEditor.test.jsx; page tests use a light stand-in.
vi.mock('../components/base/RichTextEditor.jsx', () => ({
  default: function EditorStub({ header, onChange, label, statusText, initialContent }) {
    return (
      <div>
        {header}
        <span>{statusText}</span>
        <output data-testid="initial-body">{initialContent?.content?.[0]?.content?.[0]?.text ?? ''}</output>
        <textarea
          aria-label={label}
          onChange={(event) => onChange({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: event.target.value }] }] })}
        />
      </div>
    )
  },
}))

const SETTINGS = { eyebrow: 'Clinic blog', heading: 'Notes on everyday health.', lede: 'From the care team.', postsPerPage: 3 }
const TAGS = [
  { id: 1, slug: 'seasonal', name: 'Seasonal Health', description: '', postCount: 2 },
  { id: 2, slug: 'nutrition', name: 'Nutrition', description: '', postCount: 1 },
]
const POSTS = [
  postSummary(1, { title: 'Flu shots are here', tags: [{ id: 1, slug: 'seasonal', name: 'Seasonal Health' }] }),
  postSummary(2, { title: 'Eating well this winter', tags: [{ id: 2, slug: 'nutrition', name: 'Nutrition' }] }),
  postSummary(3, { title: 'Allergy season tips', tags: [{ id: 1, slug: 'seasonal', name: 'Seasonal Health' }] }),
  postSummary(4, { title: 'New Saturday hours' }),
  postSummary(5, { title: 'Meet our new nurse' }),
]

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  resetExternalReferrer()
  mockApi({ 'GET /api/blog': () => [200, { settings: SETTINGS, tags: TAGS, posts: POSTS }] })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('navigation', () => {
  it('places Plans and Blog between About and FAQ in the primary navigation', () => {
    renderApp('/')
    const nav = screen.getByRole('navigation', { name: 'Primary navigation' })
    const labels = within(nav).getAllByRole('link').map((link) => link.textContent)
    expect(labels.slice(0, 5)).toEqual(['About', 'Plans', 'Blog', 'FAQ', 'Privacy'])
  })
})

describe('blog index', () => {
  it('shows the latest post, recent posts, and a paged list of all posts', async () => {
    renderApp('/blog')

    expect(await screen.findByRole('heading', { level: 1, name: 'Notes on everyday health.' })).toBeInTheDocument()
    expect(await screen.findByText('Latest post')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Flu shots are here' })).toBeInTheDocument()

    const recent = screen.getByRole('list', { name: 'Recent posts' })
    expect(within(recent).getAllByRole('article')).toHaveLength(4)

    const all = screen.getByRole('list', { name: 'All posts' })
    expect(within(all).getAllByRole('article')).toHaveLength(3)

    fireEvent.click(screen.getByRole('button', { name: 'Show more posts' }))
    expect(within(screen.getByRole('list', { name: 'All posts' })).getAllByRole('article')).toHaveLength(5)
    expect(screen.queryByRole('button', { name: 'Show more posts' })).not.toBeInTheDocument()
  })

  it('places search and category filters above the posts', async () => {
    renderApp('/blog')
    const search = await screen.findByRole('searchbox', { name: 'Search posts' })
    const latest = screen.getByText('Latest post')
    expect(search.compareDocumentPosition(latest) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('filters by text search', async () => {
    renderApp('/blog')
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Search posts' }), { target: { value: 'saturday' } })

    const results = await screen.findByRole('list', { name: 'Matching posts' })
    expect(within(results).getAllByRole('article').map((article) => article.querySelector('h3').textContent)).toEqual(['New Saturday hours'])
    expect(screen.queryByText('Latest post')).not.toBeInTheDocument()
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent('1 of 5 posts match')
  })

  it('filters by one or more checked categories and clears back to all', async () => {
    renderApp('/blog')
    fireEvent.click(await screen.findByRole('button', { name: 'Categories' }))
    const categories = screen.getByRole('group', { name: /^Categories/ })

    fireEvent.click(within(categories).getByRole('checkbox', { name: 'Nutrition (1)' }))
    let titles = within(screen.getByRole('list', { name: 'Matching posts' })).getAllByRole('heading').map((h) => h.textContent)
    expect(titles).toEqual(['Eating well this winter'])

    fireEvent.click(within(categories).getByRole('checkbox', { name: 'Seasonal Health (2)' }))
    titles = within(screen.getByRole('list', { name: 'Matching posts' })).getAllByRole('heading').map((h) => h.textContent)
    expect(titles).toEqual(['Flu shots are here', 'Eating well this winter', 'Allergy season tips'])

    fireEvent.click(screen.getByRole('button', { name: 'Clear all filters' }))
    expect(await screen.findByText('Latest post')).toBeInTheDocument()
    expect(within(categories).getAllByRole('checkbox').every((box) => !box.checked)).toBe(true)
  })

  it('selects every category with Select all', async () => {
    renderApp('/blog')
    fireEvent.click(await screen.findByRole('button', { name: 'Categories' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }))
    const boxes = within(screen.getByRole('group', { name: /^Categories/ })).getAllByRole('checkbox')
    expect(boxes.every((box) => box.checked)).toBe(true)
  })

  it('keeps categories collapsed until the reader expands them, and remembers the choice', async () => {
    const first = renderApp('/blog')
    const toggle = await screen.findByRole('button', { name: 'Categories' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    first.unmount()

    const second = renderApp('/blog')
    expect(await screen.findByRole('button', { name: 'Categories' })).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Categories' }))
    second.unmount()

    renderApp('/blog')
    expect(await screen.findByRole('button', { name: 'Categories' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('brings back the search and categories after the reader leaves and returns', async () => {
    const first = renderApp('/blog')
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Search posts' }), { target: { value: 'season' } })
    fireEvent.click(screen.getByRole('button', { name: 'Categories' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Seasonal Health (2)' }))
    first.unmount()

    const second = renderApp('/blog')
    expect(await screen.findByRole('searchbox', { name: 'Search posts' })).toHaveValue('season')
    expect(screen.getByRole('checkbox', { name: 'Seasonal Health (2)' })).toBeChecked()
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Matching posts' })).getAllByRole('article')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Clear all filters' }))
    second.unmount()

    renderApp('/blog')
    expect(await screen.findByRole('searchbox', { name: 'Search posts' })).toHaveValue('')
    expect(screen.getByText('Latest post')).toBeInTheDocument()
  })

  it('restores filters from the URL', async () => {
    renderApp('/blog?category=nutrition')
    fireEvent.click(await screen.findByRole('button', { name: 'Categories' }))
    expect(screen.getByRole('checkbox', { name: 'Nutrition (1)' })).toBeChecked()
    expect(within(screen.getByRole('list', { name: 'Matching posts' })).getAllByRole('article')).toHaveLength(1)
  })

  it('shows an empty state when nothing is published', async () => {
    mockApi({ 'GET /api/blog': () => [200, { settings: SETTINGS, tags: [], posts: [] }] })
    renderApp('/blog')
    expect(await screen.findByRole('heading', { name: 'No posts yet.' })).toBeInTheDocument()
  })

  it('offers a retry when the blog cannot load', async () => {
    mockApi({ 'GET /api/blog': () => [500, { error: { code: 'internal_error', message: 'x' } }] })
    renderApp('/blog')
    expect(await screen.findByRole('alert')).toHaveTextContent(/temporarily unavailable/)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

describe('blog post page', () => {
  it('renders the formatted post body from its document', async () => {
    mockApi({
      'GET /api/blog/posts/seasonal-health/flu': () => [200, {
        post: {
          ...postSummary(1, { slug: 'seasonal-health/flu', title: 'Flu shots are here', tags: [{ id: 1, slug: 'seasonal-health', name: 'Seasonal Health' }] }),
          summary: 'Protect your family.',
          content: { type: 'doc', content: [
            { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Why now' }] },
            { type: 'paragraph', content: [{ type: 'text', text: '<img src=x onerror=alert(1)> ' }, { type: 'text', text: 'Book', marks: [{ type: 'bold' }] }] },
            { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Walk-ins welcome' }] }] }] },
          ] },
        },
      }],
    })
    renderApp('/blog/seasonal-health/flu')

    expect(await screen.findByRole('heading', { level: 1, name: 'Flu shots are here' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Why now' })).toBeInTheDocument()
    expect(screen.getByText('Book').tagName).toBe('STRONG')
    expect(screen.getByText('Walk-ins welcome').closest('li')).not.toBeNull()
    expect(document.querySelector('img[src="x"]')).toBeNull()
    expect(screen.getByRole('link', { name: 'Seasonal Health' })).toHaveAttribute('href', '/blog?category=seasonal-health')
    await waitFor(() => expect(document.title).toBe("Flu shots are here | Ro's Family Clinic"))
  })

  it('shows a not-found page for unknown posts', async () => {
    mockApi({})
    renderApp('/blog/general/missing')
    expect(await screen.findByRole('heading', { level: 1, name: 'Post not found' })).toBeInTheDocument()
  })
})

describe('admin sign-in', () => {
  it('states explicitly that sign-in is for blog administrators and authors only', async () => {
    renderApp('/blog')

    fireEvent.click(await screen.findByRole('button', { name: 'Admin sign-in' }))
    const dialog = await screen.findByRole('dialog', { name: /administrator & author sign-in/i })

    expect(dialog).toHaveTextContent(/only for Ro’s Family Clinic blog administrators and authors/)
    expect(dialog).toHaveTextContent(/Patients and visitors do not need an account/)
    expect(dialog).toHaveTextContent(/Every other account is denied/)
    expect(dialog).toHaveTextContent(/Use another account/)
    expect(within(dialog).getByRole('link', { name: 'Continue with Google' }))
      .toHaveAttribute('href', '/api/auth/google/start?returnTo=%2Fadmin')
  })

  it('returns to the requested admin page and explains a denied account', async () => {
    mockApi({ 'GET /api/auth/session': () => [401, { error: { code: 'not_signed_in' } }] })
    renderApp('/admin/settings?signin=not_authorized')

    expect(await screen.findByRole('heading', { level: 1, name: 'Administrators and authors only.' })).toBeInTheDocument()
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/not authorized to manage the blog/)
    expect(within(dialog).getByRole('link', { name: 'Continue with Google' }))
      .toHaveAttribute('href', '/api/auth/google/start?returnTo=%2Fadmin%2Fsettings')
    expect(screen.queryByRole('navigation', { name: 'Blog admin' })).not.toBeInTheDocument()
  })

  it('opens the admin panels for a signed-in administrator', async () => {
    mockApi({
      'GET /api/auth/session': () => [200, { author: { id: 1, email: 'ro@clinic.test', displayName: 'Ro Henry' } }],
      'GET /api/admin/posts': () => [200, { posts: [{ ...postSummary(9, { title: 'My draft' }), status: 'draft' }] }],
    })
    renderApp('/admin')

    const nav = await screen.findByRole('navigation', { name: 'Blog admin' })
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(['New Blog', 'Drafts', 'Schedule', 'Blogs', 'Stats', 'Recently deleted', 'Blog Settings'])
    expect(await screen.findByRole('heading', { level: 1, name: 'All posts' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'My draft' })).toHaveAttribute('href', '/admin/posts/9/edit')
    expect(screen.getByText('Draft')).toBeInTheDocument()
  })

  it('creates a post from the New Blog panel with a generated web address', async () => {
    let created
    const tags = [
      { id: 1, name: 'General', slug: 'general', isDefault: true, postCount: 0, publishedCount: 0 },
      { id: 4, name: 'Nutrition', slug: 'nutrition', postCount: 0, publishedCount: 0 },
      { id: 5, name: 'Family Care', slug: 'family-care', postCount: 0, publishedCount: 0 },
    ]
    mockApi({
      'GET /api/auth/session': () => [200, { author: { id: 1, email: 'ro@clinic.test', displayName: 'Ro Henry' } }],
      'GET /api/admin/tags': () => [200, { tags }],
      'POST /api/admin/posts': (init) => {
        created = JSON.parse(init.body)
        return [201, { post: { ...postSummary(12, { title: created.title, slug: 'family-care/winter-soups' }), status: 'draft', publishedAt: null, excerpt: '', content: created.content, tags: [tags[2], tags[1]] } }]
      },
      'GET /api/admin/posts/12': () => [200, { post: { ...postSummary(12, { title: 'Winter Soups!', slug: 'family-care/winter-soups' }), status: 'draft', publishedAt: null, excerpt: '', content: created.content, tags: [tags[2], tags[1]] } }],
    })
    renderApp('/admin/posts/new')

    expect(await screen.findByRole('heading', { level: 1, name: 'Write a new post' })).toBeInTheDocument()
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Winter Soups!' } })
    expect(screen.getByText(/\/blog\/general\/winter-soups$/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Nutrition' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Family Care' }))
    expect(screen.getByText(/\/blog\/family-care\/winter-soups$/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Post body'), { target: { value: 'Warm up.' } })
    // Drafts save quietly with Ctrl+S; there is no duplicate mobile save bar.
    expect(document.querySelector('.admin-editor__mobile-bar')).toBeNull()
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })

    expect(await screen.findByText('Draft saved.')).toHaveAttribute('role', 'status')
    expect(created).toEqual({
      title: 'Winter Soups!',
      excerpt: '',
      // The byline starts as the signed-in author's profile name.
      authorName: 'Ro Henry',
      // No blog image was chosen.
      coverImageId: null,
      coverImageAlt: '',
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Warm up.' }] }] },
      tagIds: [4, 5],
      status: 'draft',
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Edit post' })).toBeInTheDocument()
    expect(screen.queryByText(/markdown/i)).not.toBeInTheDocument()
  })

  it('protects the General category in Blog Settings', async () => {
    mockApi({
      'GET /api/auth/session': () => [200, { author: { id: 1, email: 'ro@clinic.test', displayName: 'Ro Henry' } }],
      'GET /api/admin/settings': () => [200, { settings: SETTINGS, profile: { displayName: 'Ro Henry' } }],
      'GET /api/admin/tags': () => [200, { tags: [
        { id: 1, name: 'General', slug: 'general', description: '', isDefault: true, postCount: 2, publishedCount: 1 },
        { id: 4, name: 'Nutrition', slug: 'nutrition', description: '', isDefault: false, postCount: 0, publishedCount: 0 },
      ] }],
    })
    renderApp('/admin/settings')

    expect(await screen.findByText('Default for posts without a category')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete General' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete Nutrition' })).toBeInTheDocument()
  })

  it('shows "Admin page" instead of sign-in on the blog when already signed in', async () => {
    mockApi({
      'GET /api/blog': () => [200, { settings: SETTINGS, tags: TAGS, posts: POSTS }],
      'GET /api/auth/status': () => [200, { signedIn: true, displayName: 'Ro Henry' }],
    })
    renderApp('/blog')

    expect(await screen.findByRole('link', { name: 'Admin page' })).toHaveAttribute('href', '/admin')
    expect(screen.queryByRole('button', { name: 'Admin sign-in' })).not.toBeInTheDocument()
    expect(screen.getByText('Signed in as Ro Henry.')).toBeInTheDocument()
  })
})

describe('autosave and drafts', () => {
  const author = { id: 1, email: 'ro@clinic.test', displayName: 'Ro Henry' }
  const tags = [{ id: 1, name: 'General', slug: 'general', isDefault: true, postCount: 0, publishedCount: 0 }]
  const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

  it('autosaves a new post to the browser and recovers it after a reload', async () => {
    mockApi({
      'GET /api/auth/session': () => [200, { author }],
      'GET /api/admin/tags': () => [200, { tags }],
    })
    const first = renderApp('/admin/posts/new')

    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Crash test' } })
    fireEvent.change(screen.getByLabelText('Post body'), { target: { value: 'Do not lose me.' } })
    await waitFor(() => expect(Object.keys(window.localStorage).some((key) => key.startsWith('rfm.blogAdmin.draft.local:'))).toBe(true), { timeout: 3000 })
    expect(await screen.findByText(/kept in this browser at/)).toBeInTheDocument()

    const key = Object.keys(window.localStorage).find((k) => k.startsWith('rfm.blogAdmin.draft.local:'))
    const localId = key.split('local:')[1]
    first.unmount()

    // Simulate the browser crashing and the author reopening the draft.
    renderApp(`/admin/posts/new?draft=${localId}`)
    expect(await screen.findByLabelText('Title')).toHaveValue('Crash test')
    expect(screen.getByTestId('initial-body')).toHaveTextContent('Do not lose me.')
    expect(screen.getByText(/Recovered your unsaved work from this browser/)).toBeInTheDocument()
  })

  it('lists server and browser drafts and deletes a selection in bulk', async () => {
    window.localStorage.setItem('rfm.blogAdmin.draft.local:abc', JSON.stringify({
      title: 'Browser-only idea', excerpt: '', content: doc('Unsaved thoughts'), tagIds: [], savedAt: '2026-12-03T10:00:00.000Z',
    }))
    window.localStorage.setItem('rfm.blogAdmin.draft.post:7', JSON.stringify({
      title: 'Live post (edited)', excerpt: '', content: doc('New wording'), tagIds: [], savedAt: '2026-12-03T11:00:00.000Z', baseUpdatedAt: 'x',
    }))
    let deletedIds
    mockApi({
      'GET /api/auth/session': () => [200, { author }],
      'GET /api/admin/posts': () => [200, { posts: [
        { ...postSummary(5, { title: 'Saved draft' }), status: 'draft' },
        { ...postSummary(6, { title: 'Published, untouched' }), status: 'published' },
        { ...postSummary(7, { title: 'Live post' }), status: 'published' },
      ] }],
      'DELETE /api/admin/posts': (init) => {
        deletedIds = JSON.parse(init.body).ids
        return [200, { deleted: deletedIds.length }]
      },
    })
    renderApp('/admin/drafts')

    const list = await screen.findByRole('list', { name: 'Drafts' })
    const titles = within(list).getAllByRole('heading').map((h) => h.textContent)
    expect(titles).toEqual(['Live post (edited)', 'Browser-only idea', 'Saved draft'])
    expect(screen.getByRole('link', { name: 'Browser-only idea' })).toHaveAttribute('href', '/admin/posts/new?draft=abc')
    expect(screen.getByText('This browser only')).toBeInTheDocument()

    const selectAll = screen.getByRole('checkbox', { name: 'Select all' })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Saved draft' }))
    expect(selectAll.indeterminate).toBe(true)
    expect(screen.getByText('1 selected')).toBeInTheDocument()

    fireEvent.click(selectAll)
    expect(screen.getByText('3 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete (3)' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('1 saved draft moves to Recently deleted')
    expect(dialog).toHaveTextContent('published posts stay live')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByRole('heading', { name: 'No drafts' })).toBeInTheDocument()
    expect(deletedIds).toEqual([5])
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith('rfm.blogAdmin.draft.'))).toEqual([])
  })
})

describe('confirmations, hide, Recently deleted, and download', () => {
  const author = { id: 1, email: 'ro@clinic.test', displayName: 'Ro Henry' }
  const tags = [{ id: 1, name: 'General', slug: 'general', isDefault: true, postCount: 1, publishedCount: 1 }]
  const body = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Body' }] }] }
  const fullPost = (id, overrides = {}) => ({ ...postSummary(id), status: 'published', hiddenAt: null, excerpt: '', content: body, tags: [tags[0]], ...overrides })

  it('asks before publishing, and Ctrl+S on a live post asks before updating it', async () => {
    let saves = 0
    mockApi({
      'GET /api/auth/session': () => [200, { author }],
      'GET /api/admin/posts/3': () => [200, { post: fullPost(3, { status: 'draft', publishedAt: null }) }],
      'GET /api/admin/tags': () => [200, { tags }],
      'PUT /api/admin/posts/3': (init) => {
        saves += 1
        return [200, { post: fullPost(3, { status: JSON.parse(init.body).status }) }]
      },
    })
    renderApp('/admin/posts/3/edit')

    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    let dialog = await screen.findByRole('dialog', { name: 'Publish to the internet?' })
    expect(dialog).toHaveTextContent('Anyone can read it')
    expect(saves).toBe(0)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }))
    expect(await screen.findByText(/Published. The post is now live/)).toBeInTheDocument()
    expect(saves).toBe(1)

    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    dialog = await screen.findByRole('dialog', { name: 'Update the live post?' })
    expect(saves).toBe(1)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(saves).toBe(1)
    expect(screen.getByRole('button', { name: 'Hide from blog' })).toBeInTheDocument()
  })

  it('hides and deletes from the Blogs list only after confirming', async () => {
    let hidden
    let deleted
    mockApi({
      'GET /api/auth/session': () => [200, { author }],
      'GET /api/admin/posts': () => [200, { posts: [fullPost(4, { title: 'Live one' }), fullPost(5, { title: 'Old one', status: 'draft' })] }],
      'PATCH /api/admin/posts/4': (init) => {
        hidden = JSON.parse(init.body).hidden
        return [200, { post: fullPost(4, { title: 'Live one', hiddenAt: '2026-12-03T00:00:00.000Z' }) }]
      },
      'DELETE /api/admin/posts/5': () => {
        deleted = 5
        return [204, null]
      },
    })
    renderApp('/admin/posts')

    fireEvent.click(await screen.findByRole('button', { name: 'Hide Live one from the blog' }))
    let dialog = await screen.findByRole('dialog', { name: 'Hide this post from the blog?' })
    expect(hidden).toBeUndefined()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hide post' }))
    expect(await screen.findByText('“Live one” is hidden from the blog.')).toBeInTheDocument()
    expect(hidden).toBe(true)
    expect(screen.getByRole('button', { name: 'Show Live one on the blog' })).toBeInTheDocument()
    expect(screen.getByText('Hidden')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Delete Old one' }))
    dialog = await screen.findByRole('dialog', { name: 'Delete this post?' })
    expect(dialog).toHaveTextContent('Recently deleted')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete post' }))
    expect(await screen.findByText('“Old one” moved to Recently deleted.')).toBeInTheDocument()
    expect(deleted).toBe(5)
    expect(screen.queryByRole('link', { name: 'Old one' })).not.toBeInTheDocument()
  })

  it('restores and permanently deletes from Recently deleted after confirming', async () => {
    const calls = []
    mockApi({
      'GET /api/auth/session': () => [200, { author }],
      'GET /api/admin/deleted': () => [200, { posts: [
        { ...fullPost(8, { title: 'Was live' }), deletedAt: '2026-12-01T00:00:00.000Z', purgeAt: '2099-01-01T00:00:00.000Z' },
        { ...fullPost(9, { title: 'Was draft', status: 'draft' }), deletedAt: '2026-12-02T00:00:00.000Z', purgeAt: '2099-01-01T00:00:00.000Z' },
      ] }],
      'POST /api/admin/deleted': (init) => {
        calls.push(JSON.parse(init.body))
        return [200, { restored: 1, deleted: 1 }]
      },
    })
    renderApp('/admin/deleted')

    expect(await screen.findByRole('list', { name: 'Recently deleted posts' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Was live' }))
    fireEvent.click(screen.getByRole('button', { name: 'Restore (1)' }))
    let dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('returns hidden')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(calls).toEqual([{ action: 'restore', ids: [8] }]))

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select Was draft' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete forever (1)' }))
    dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('permanently erased')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete forever' }))
    await waitFor(() => expect(calls[1]).toEqual({ action: 'purge', ids: [9] }))
    expect(await screen.findByRole('heading', { name: 'Nothing here' })).toBeInTheDocument()
  })
})

describe('Schedule', () => {
  const author = { id: 1, email: 'ro@clinic.test', displayName: 'Ro Henry' }
  const draftPost = (id, title, extra = {}) => ({ ...postSummary(id, { title }), status: 'draft', publishedAt: null, hiddenAt: null, scheduledAt: null, ...extra })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-03T18:00:00.000Z')) // Thu Dec 3, 12:00 PM CST
  })
  afterEach(() => vi.useRealTimers())

  function setup(posts, onPatch = () => [200, {}]) {
    const patches = []
    mockApi({
      'GET /api/auth/session': () => [200, { author }],
      'GET /api/admin/posts': () => [200, { posts }],
      'GET /api/admin/posts/21': () => [200, { post: { ...posts.find((p) => p.id === 21), excerpt: 'Short summary here.', content: { type: 'doc', content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Stay warm' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Layer up and ' }, { type: 'text', text: 'drink water', marks: [{ type: 'bold' }] }, { type: 'text', text: '.' }] },
      ] } } }],
      'PATCH /api/admin/posts/21': (init) => {
        const body = JSON.parse(init.body)
        patches.push(body)
        return onPatch(body)
      },
    })
    renderApp('/admin/schedule')
    return patches
  }

  it('keeps the date/time inputs and the calendar in sync both ways', async () => {
    setup([draftPost(21, 'Winter wellness')])

    const date = await screen.findByLabelText('Date')
    const time = screen.getByLabelText('Time')
    expect(date).toHaveValue('2026-12-04')
    expect(screen.getByRole('heading', { level: 2, name: /December 2026/ })).toBeInTheDocument()

    // Typing a date in another month moves the calendar there and highlights the day.
    fireEvent.change(date, { target: { value: '2027-02-14' } })
    expect(screen.getByRole('heading', { level: 2, name: /February 2027/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Sunday, February 14, 2027.*Choose this day/ })).toHaveAttribute('aria-pressed', 'true')

    // Clicking a calendar day fills the date input.
    fireEvent.click(screen.getByRole('button', { name: /^Monday, February 22, 2027.*Choose this day/ }))
    expect(date).toHaveValue('2027-02-22')

    // In week view, clicking a time slot fills both date and time.
    fireEvent.click(screen.getByRole('button', { name: 'Week' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tuesday, February 23, 2:30 PM. Choose this time.' }))
    expect(date).toHaveValue('2027-02-23')
    expect(time).toHaveValue('14:30')

    fireEvent.click(screen.getByRole('button', { name: 'Day' }))
    expect(screen.getByRole('heading', { level: 2, name: /Tuesday, February 23, 2027/ })).toBeInTheDocument()

    // Typing a date inside the visible range still focuses Week and Day on it.
    fireEvent.click(screen.getByRole('button', { name: 'Month' }))
    fireEvent.change(date, { target: { value: '2027-02-10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Week' }))
    expect(screen.getByRole('heading', { level: 2, name: /Feb 7 – 13, 2027/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Day' }))
    expect(screen.getByRole('heading', { level: 2, name: /Wednesday, February 10, 2027/ })).toBeInTheDocument()
  })

  it('searches drafts, previews, and schedules in Central Time after confirming', async () => {
    const patches = setup(
      [draftPost(21, 'Winter wellness'), draftPost(22, 'Allergy tips'), { ...postSummary(23, { title: 'Live one' }), status: 'published', hiddenAt: null, scheduledAt: null }],
      (body) => [200, { post: draftPost(21, 'Winter wellness', { scheduledAt: body.scheduledAt }) }],
    )

    fireEvent.change(await screen.findByRole('searchbox', { name: 'Search drafts' }), { target: { value: 'winter' } })
    const list = screen.getByRole('list', { name: 'Unscheduled drafts' })
    expect(within(list).getAllByRole('button').map((b) => b.querySelector('.admin-schedule-form__draft-title').textContent)).toEqual(['Winter wellness'])
    fireEvent.click(within(list).getByRole('button'))

    // The chosen draft's saved content is previewed where the list was.
    const preview = await screen.findByRole('group', { name: 'Preview of Winter wellness' })
    expect(await within(preview).findByRole('heading', { level: 3, name: 'Winter wellness' })).toBeInTheDocument()
    expect(within(preview).getByRole('heading', { level: 2, name: 'Stay warm' })).toBeInTheDocument()
    expect(within(preview).getByText('drink water').tagName).toBe('STRONG')
    expect(within(preview).getByText('Short summary here.')).toBeInTheDocument()
    expect(within(preview).getByText(/as readers will see it/i)).toBeInTheDocument()
    expect(screen.queryByRole('searchbox', { name: 'Search drafts' })).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-09' } })
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '09:00' } })
    expect(screen.getByText(/Wed, Dec 9, 2026 · 9:00\sAM\sCST/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Preview: Winter wellness would publish/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Schedule' }))
    const dialog = await screen.findByRole('dialog', { name: 'Schedule for publication?' })
    expect(patches).toEqual([])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Schedule' }))
    await waitFor(() => expect(patches).toEqual([{ scheduledAt: '2026-12-09T15:00:00.000Z' }]))
    expect(await screen.findByText(/will publish Wednesday, December 9, 2026/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Scheduled: Winter wellness/ })).toBeInTheDocument()
  })

  it('refuses past times and lets a scheduled draft be rescheduled or cancelled', async () => {
    const patches = setup(
      [draftPost(21, 'Winter wellness', { scheduledAt: '2026-12-20T16:30:00.000Z' })],
      (body) => [200, { post: draftPost(21, 'Winter wellness', { scheduledAt: body.scheduledAt }) }],
    )

    fireEvent.click(await screen.findByRole('button', { name: /^Scheduled: Winter wellness/ }))
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-20')
    expect(screen.getByLabelText('Time')).toHaveValue('10:30')
    expect(screen.getByRole('group', { name: '1. Scheduled draft' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save new time' })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-01' } })
    expect(screen.getByRole('alert')).toHaveTextContent('already passed')
    expect(screen.getByRole('button', { name: 'Save new time' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel schedule' }))
    const dialog = await screen.findByRole('dialog', { name: 'Cancel this scheduled publication?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel schedule' }))
    await waitFor(() => expect(patches).toEqual([{ scheduledAt: null }]))
  })
})

describe('admin filters are remembered', () => {
  const author = { id: 1, email: 'ro@clinic.test', displayName: 'Ro Henry' }
  const adminPost = (id, title, extra = {}) => ({ ...postSummary(id, { title }), status: 'published', hiddenAt: null, scheduledAt: null, ...extra })

  it('keeps the Blogs search and status filter after leaving and returning', async () => {
    mockApi({
      'GET /api/auth/session': () => [200, { author }],
      'GET /api/admin/posts': () => [200, { posts: [
        adminPost(4, 'Winter live'),
        adminPost(5, 'Winter draft', { status: 'draft', publishedAt: null }),
        adminPost(6, 'Summer draft', { status: 'draft', publishedAt: null }),
      ] }],
    })
    const first = renderApp('/admin/posts')
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Search posts' }), { target: { value: 'winter' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), { target: { value: 'draft' } })
    expect(screen.getByText('Showing 1 of 3')).toBeInTheDocument()
    first.unmount()

    renderApp('/admin/posts')
    expect(await screen.findByRole('searchbox', { name: 'Search posts' })).toHaveValue('winter')
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue('draft')
    expect(screen.getByText('Showing 1 of 3')).toBeInTheDocument()
  })

  it('keeps the Schedule draft search and calendar view after leaving and returning', async () => {
    mockApi({
      'GET /api/auth/session': () => [200, { author }],
      'GET /api/admin/posts': () => [200, { posts: [
        adminPost(21, 'Winter wellness', { status: 'draft', publishedAt: null }),
        adminPost(22, 'Allergy tips', { status: 'draft', publishedAt: null }),
      ] }],
    })
    const first = renderApp('/admin/schedule')
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Search drafts' }), { target: { value: 'winter' } })
    fireEvent.click(screen.getByRole('button', { name: 'Week' }))
    first.unmount()

    renderApp('/admin/schedule')
    expect(await screen.findByRole('searchbox', { name: 'Search drafts' })).toHaveValue('winter')
    expect(within(screen.getByRole('list', { name: 'Unscheduled drafts' })).getAllByRole('button')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('keeps the planned schedule draft, date, and time after leaving and returning', async () => {
    const draft = adminPost(21, 'Winter wellness', { status: 'draft', publishedAt: null })
    mockApi({
      'GET /api/auth/session': () => [200, { author }],
      'GET /api/admin/posts': () => [200, { posts: [draft] }],
      'GET /api/admin/posts/21': () => [200, { post: { ...draft, excerpt: '', content: { type: 'doc', content: [] } } }],
    })
    const first = renderApp('/admin/schedule')
    fireEvent.click(await screen.findByRole('button', { name: /Winter wellness/ }))
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-02-10' } })
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '14:30' } })
    first.unmount()

    renderApp('/admin/schedule')
    expect(await screen.findByLabelText('Date')).toHaveValue('2027-02-10')
    expect(screen.getByLabelText('Time')).toHaveValue('14:30')
    expect(screen.queryByRole('searchbox', { name: 'Search drafts' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: /February 2027/ })).toBeInTheDocument()
  })

  it('forgets remembered admin searches and plans on sign out, but not public blog state', async () => {
    mockApi({
      'GET /api/auth/session': () => [200, { author }],
      'GET /api/admin/posts': () => [200, { posts: [adminPost(4, 'Winter live')] }],
      'DELETE /api/auth/session': () => [204, null],
    })
    window.sessionStorage.setItem('rfm.blog.filters', JSON.stringify({ query: 'flu', categories: [] }))
    renderApp('/admin/posts')
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Search posts' }), { target: { value: 'winter' } })
    window.sessionStorage.setItem('rfm.blogAdmin.schedule.selection', JSON.stringify({ postId: 4, dateKey: '2027-02-10', time: '14:30' }))
    expect(Object.keys(window.sessionStorage).filter((key) => key.startsWith('rfm.blogAdmin.'))).not.toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign out?' })
    expect(Object.keys(window.sessionStorage).filter((key) => key.startsWith('rfm.blogAdmin.'))).not.toEqual([])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(Object.keys(window.sessionStorage).filter((key) => key.startsWith('rfm.blogAdmin.'))).toEqual([]))
    expect(window.sessionStorage.getItem('rfm.blog.filters')).not.toBeNull()
  })

  it('stays signed in when the sign-out confirmation is cancelled', async () => {
    let signedOut = false
    mockApi({
      'GET /api/auth/session': () => [200, { author }],
      'GET /api/admin/posts': () => [200, { posts: [adminPost(4, 'Winter live')] }],
      'DELETE /api/auth/session': () => {
        signedOut = true
        return [204, null]
      },
    })
    renderApp('/admin/posts')
    await screen.findByRole('searchbox', { name: 'Search posts' })

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign out?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Sign out?' })).not.toBeInTheDocument())
    expect(signedOut).toBe(false)
    expect(screen.getByRole('searchbox', { name: 'Search posts' })).toBeInTheDocument()
  })
})

describe('Blogs: move to drafts', () => {
  it('unpublishes a live post after confirming', async () => {
    let body
    mockApi({
      'GET /api/auth/session': () => [200, { author: { id: 1, email: 'ro@clinic.test', displayName: 'Ro' } }],
      'GET /api/admin/posts': () => [200, { posts: [{ ...postSummary(30, { title: 'Live post' }), status: 'published', hiddenAt: null, scheduledAt: null }] }],
      'PATCH /api/admin/posts/30': (init) => {
        body = JSON.parse(init.body)
        return [200, { post: { ...postSummary(30, { title: 'Live post' }), status: 'draft', hiddenAt: null, scheduledAt: null } }]
      },
    })
    renderApp('/admin/posts')

    fireEvent.click(await screen.findByRole('button', { name: 'Move Live post to drafts' }))
    const dialog = await screen.findByRole('dialog', { name: 'Take this post off the blog?' })
    expect(body).toBeUndefined()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move to drafts' }))
    expect(await screen.findByText('“Live post” is back in drafts and off the public blog.')).toBeInTheDocument()
    expect(body).toEqual({ unpublish: true })
    expect(screen.getByText('Draft')).toBeInTheDocument()
  })
})

describe('publication dates and blog statistics', () => {
  it('shows the publication date and view counts on published posts in the admin list', async () => {
    mockApi({
      'GET /api/auth/session': () => [200, { author: { id: 1, email: 'ro@clinic.test', displayName: 'Ro' } }],
      'GET /api/admin/posts': () => [200, {
        posts: [{
          ...postSummary(40, {
            title: 'Prewritten Flu Guide',
            publishedAt: '2026-12-08T15:00:00.000Z',
            updatedAt: '2026-12-01T15:00:00.000Z',
          }),
          status: 'published',
          hiddenAt: null,
          scheduledAt: null,
          totalViews: 42,
          uniqueViews: 31,
        }],
      }],
    })
    renderApp('/admin/posts')

    const article = await screen.findByRole('article', { name: 'Prewritten Flu Guide' })
    expect(within(article).getByText('December 8, 2026').parentElement).toHaveTextContent('Published December 8, 2026')
    expect(within(article).queryByText(/Updated/)).not.toBeInTheDocument()
    expect(within(article).getByText('42 views (31 unique)')).toBeInTheDocument()
  })

  it('does not show an Updated line on a public post when updatedAt is on or before publishedAt', async () => {
    mockApi({
      'GET /api/blog/posts/general/prewritten-guide': () => [200, {
        post: {
          ...postSummary(41, {
            slug: 'general/prewritten-guide',
            title: 'Prewritten Guide',
            publishedAt: '2026-12-08T15:00:00.000Z',
            updatedAt: '2026-12-01T15:00:00.000Z',
          }),
          summary: 'Summary.',
          content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Body copy.' }] }] },
        },
      }],
    })
    renderApp('/blog/general/prewritten-guide')

    expect(await screen.findByRole('heading', { level: 1, name: 'Prewritten Guide' })).toBeInTheDocument()
    expect(screen.getByText('December 8, 2026')).toBeInTheDocument()
    expect(screen.queryByText(/Updated/)).not.toBeInTheDocument()
  })

  it('sends only the external referrer hostname without using cookies or storage', async () => {
    const originalReferrer = Object.getOwnPropertyDescriptor(document, 'referrer')
    Object.defineProperty(document, 'referrer', {
      configurable: true,
      get: () => 'https://l.facebook.com/l.php?u=https%3A%2F%2Fclinic.test&fbclid=secret123',
    })

    let sentHeaders
    try {
      mockApi({
        'GET /api/blog/posts/general/flu-shots': (init) => {
          sentHeaders = init?.headers
          return [200, {
            post: {
              ...postSummary(42, { slug: 'general/flu-shots', title: 'Flu Shots' }),
              summary: 'Summary.',
              content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Body.' }] }] },
            },
          }]
        },
      })
      renderApp('/blog/general/flu-shots')
      expect(await screen.findByRole('heading', { level: 1, name: 'Flu Shots' })).toBeInTheDocument()
      expect(sentHeaders?.['x-blog-referrer']).toBe('l.facebook.com')
      expect(window.localStorage.length).toBe(0)
      expect(window.sessionStorage.length).toBe(0)
      expect(document.cookie).toBe('')
    } finally {
      if (originalReferrer) Object.defineProperty(document, 'referrer', originalReferrer)
      else delete document.referrer
    }
  })

  it('renders KPIs, top performer spotlight, charts, ranked referrers, and searchable post filtering on /admin/stats', async () => {
    const requests = []
    const timelineAll = [
      { date: '2026-12-06', totalViews: 10, uniqueViews: 7 },
      { date: '2026-12-07', totalViews: 14, uniqueViews: 10 },
      { date: '2026-12-08', totalViews: 18, uniqueViews: 12 },
    ]
    const timelineFlu = [
      { date: '2026-12-06', totalViews: 2, uniqueViews: 2 },
      { date: '2026-12-07', totalViews: 4, uniqueViews: 3 },
      { date: '2026-12-08', totalViews: 6, uniqueViews: 4 },
    ]
    mockApi({
      'GET /api/auth/session': () => [200, { author: { id: 1, email: 'ro@clinic.test', displayName: 'Ro' } }],
      'GET /api/admin/stats': (_init, url) => {
        requests.push(url.search)
        if (url.searchParams.get('postId') === '10') {
          return [200, {
            range: url.searchParams.get('range') || '30d',
            postId: 10,
            totals: { totalViews: 12, uniqueViews: 9 },
            previousTotals: { totalViews: 6, uniqueViews: 5 },
            timeline: timelineFlu,
            referrers: [{ referrer: 'Instagram', totalViews: 12, uniqueViews: 9 }],
            posts: [
              { id: 11, slug: 'general/sleep', title: 'Sleep Tips', status: 'published', publishedAt: '2026-12-01T15:00:00.000Z', hiddenAt: null, totalViews: 30, uniqueViews: 20, topReferrer: 'Google' },
              { id: 10, slug: 'general/flu', title: 'Flu Guide', status: 'published', publishedAt: '2026-12-08T15:00:00.000Z', hiddenAt: null, totalViews: 12, uniqueViews: 9, topReferrer: 'Instagram' },
            ],
          }]
        }
        return [200, {
          range: url.searchParams.get('range') || '30d',
          postId: null,
          totals: { totalViews: 42, uniqueViews: 29 },
          previousTotals: { totalViews: 30, uniqueViews: 20 },
          timeline: timelineAll,
          referrers: [
            { referrer: 'Google', totalViews: 25, uniqueViews: 17 },
            { referrer: 'Instagram', totalViews: 12, uniqueViews: 9 },
            { referrer: 'Facebook', totalViews: 5, uniqueViews: 3 },
          ],
          posts: [
            { id: 11, slug: 'general/sleep', title: 'Sleep Tips', status: 'published', publishedAt: '2026-12-01T15:00:00.000Z', hiddenAt: null, totalViews: 30, uniqueViews: 20, topReferrer: 'Google' },
            { id: 10, slug: 'general/flu', title: 'Flu Guide', status: 'published', publishedAt: '2026-12-08T15:00:00.000Z', hiddenAt: null, totalViews: 12, uniqueViews: 9, topReferrer: 'Instagram' },
          ],
        }]
      },
    })

    renderApp('/admin/stats')
    expect(await screen.findByRole('heading', { level: 1, name: 'Blog stats' })).toBeInTheDocument()
    const kpis = await screen.findByRole('group', { name: 'Key performance metrics' })
    expect(within(kpis).getByText('42')).toBeInTheDocument()
    expect(within(kpis).getByText('29')).toBeInTheDocument()
    expect(within(kpis).getByText('+40% vs prior 30d')).toBeInTheDocument()
    expect(screen.getByText('Top performing post')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Daily blog views over time' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Referrer distribution' })).toBeInTheDocument()

    const referrerList = screen.getByRole('list', { name: 'Referrers ranked by views' })
    expect(within(referrerList).getByText('Google')).toBeInTheDocument()
    expect(within(referrerList).getByText('Instagram')).toBeInTheDocument()
    expect(within(referrerList).getByText('Facebook')).toBeInTheDocument()

    // Search posts in the breakdown list
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search posts' }), { target: { value: 'flu' } })
    const postList = screen.getByRole('list', { name: 'Views by post' })
    expect(within(postList).getAllByRole('article')).toHaveLength(1)
    expect(within(postList).getByText('Flu Guide')).toBeInTheDocument()

    // Inspect Flu Guide in-place without unmounting the dashboard
    fireEvent.click(within(postList).getByRole('button', { name: 'Inspect' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Referrers — Flu Guide' })).toBeInTheDocument()
    expect(requests.some((search) => search.includes('postId=10'))).toBe(true)
    // Pagination toolbar is hidden when there are 25 or fewer posts
    expect(screen.queryByRole('group', { name: 'Pagination' })).not.toBeInTheDocument()
  })

  it('shows PaginationToolbar on /admin/stats only when there are more than 25 posts', async () => {
    const manyPosts = Array.from({ length: 28 }, (_, index) => ({
      id: index + 1,
      slug: `general/post-${index + 1}`,
      title: `Clinic Article ${index + 1}`,
      status: 'published',
      publishedAt: '2026-12-01T15:00:00.000Z',
      hiddenAt: null,
      totalViews: 100 - index,
      uniqueViews: 80 - index,
      topReferrer: 'Google',
    }))
    mockApi({
      'GET /api/auth/session': () => [200, { author: { id: 1, email: 'ro@clinic.test', displayName: 'Ro' } }],
      'GET /api/admin/stats': () => [200, {
        range: '30d',
        postId: null,
        totals: { totalViews: 2000, uniqueViews: 1500 },
        previousTotals: { totalViews: 1800, uniqueViews: 1400 },
        timeline: [{ date: '2026-12-07', totalViews: 1000, uniqueViews: 750 }, { date: '2026-12-08', totalViews: 1000, uniqueViews: 750 }],
        referrers: [{ referrer: 'Google', totalViews: 2000, uniqueViews: 1500 }],
        posts: manyPosts,
      }],
    })

    renderApp('/admin/stats')
    const pagination = await screen.findByRole('group', { name: 'Pagination' })
    expect(within(pagination).getByText('Showing 1–25 of 28 posts')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Views by post' })).getAllByRole('article')).toHaveLength(25)

    fireEvent.click(within(pagination).getByRole('button', { name: 'Next page' }))
    expect(within(pagination).getByText('Showing 26–28 of 28 posts')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Views by post' })).getAllByRole('article')).toHaveLength(3)
  })
})

