import { act, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import RichTextEditor from '../components/base/RichTextEditor.jsx'

// jsdom has no layout; ProseMirror measures text when it scrolls an inserted link into view.
const emptyRects = () => Object.assign([], { item: () => null })
const emptyRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 })
Range.prototype.getClientRects ??= emptyRects
Range.prototype.getBoundingClientRect ??= emptyRect
Text.prototype.getClientRects ??= emptyRects

function Harness({ onChange, refHolder, initialContent, onPasteDetails }) {
  const editorRef = useRef(null)
  refHolder.current = editorRef
  return <RichTextEditor initialContent={initialContent} onChange={onChange} editorRef={editorRef} label="Post body" onPasteDetails={onPasteDetails} />
}

function setup(initialContent, onPasteDetails) {
  const onChange = vi.fn()
  const refHolder = {}
  render(<Harness onChange={onChange} refHolder={refHolder} initialContent={initialContent} onPasteDetails={onPasteDetails} />)
  return { onChange, editor: () => refHolder.current.current }
}

function stubClipboardEvent() {
  vi.stubGlobal('ClipboardEvent', class ClipboardEvent extends Event {
    constructor(type, init = {}) {
      super(type, init)
      this.clipboardData = init.clipboardData ?? null
    }
  })
}

describe('RichTextEditor', () => {
  it('renders an accessible writing area with a Word-style toolbar', () => {
    setup({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }] })

    expect(screen.getByRole('textbox', { name: 'Post body' })).toHaveTextContent('Hello')
    const toolbar = screen.getByRole('toolbar', { name: 'Formatting' })
    for (const name of ['Undo', 'Bold', 'Italic', 'Underline', 'Bulleted list', 'Numbered list', 'Increase indent', 'Center', 'Add link', 'Clear formatting']) {
      expect(toolbar.querySelector(`[aria-label="${name}"]`)).not.toBeNull()
    }
    expect(screen.getByRole('combobox', { name: 'Text style' })).toHaveValue('paragraph')
    expect(screen.getByText(/1 word · about 1 min read/)).toBeInTheDocument()
  })

  it('pastes Word HTML as real formatted content', async () => {
    // jsdom has no ClipboardEvent; ProseMirror only needs a paste event to dispatch.
    vi.stubGlobal('ClipboardEvent', class ClipboardEvent extends Event {
      constructor(type, init = {}) {
        super(type, init)
        this.clipboardData = init.clipboardData ?? null
      }
    })
    const { editor, onChange } = setup()
    const word = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>
      <h1>Visit guide</h1>
      <p class=MsoNormal><b>Bring</b> your <i>card</i>.<o:p></o:p></p>
      <p class=MsoListParagraphCxSpFirst style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>·&nbsp;</span>Arrive early<o:p></o:p></p>
      <p class=MsoListParagraphCxSpLast style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>·&nbsp;</span>Check in<o:p></o:p></p>
    </body></html>`

    await act(async () => editor().view.pasteHTML(word))

    const doc = editor().getJSON()
    expect(doc.content.map((node) => node.type)).toEqual(expect.arrayContaining(['heading', 'paragraph', 'bulletList']))
    expect(doc.content.find((node) => node.type === 'heading').attrs.level).toBe(2)
    const formatted = doc.content.find((node) => node.type === 'paragraph' && node.content?.some((t) => t.text === 'Bring'))
    expect(formatted.content.find((t) => t.text === 'Bring').marks).toEqual([{ type: 'bold' }])
    expect(formatted.content.find((t) => t.text === 'card').marks).toEqual([{ type: 'italic' }])
    const list = doc.content.find((node) => node.type === 'bulletList')
    expect(list.content.map((item) => item.content[0].content[0].text)).toEqual(['Arrive early', 'Check in'])
    expect(JSON.stringify(doc)).not.toMatch(/·/)
    expect(onChange).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('sends the details block of a pasted Word export to the page and pastes only the body', async () => {
    stubClipboardEvent()
    const onPasteDetails = vi.fn()
    const { editor } = setup(undefined, onPasteDetails)
    const word = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>
      <p class=MsoTitle>“Ticks in Arkansas”<o:p></o:p></p>
      <p class=MsoNormal><b>Author: </b>Roberta Henry, APRN<o:p></o:p></p>
      <p class=MsoNormal><b>Status: </b>Draft<o:p></o:p></p>
      <p class=MsoNormal><b>Categories: </b>General, Seasonal Health<o:p></o:p></p>
      <p class=MsoNormal><b>Card summary: </b>Which ticks live here.<o:p></o:p></p>
      <p class=MsoNormal style='border-bottom:solid #D0B366 1.0pt'><o:p>&nbsp;</o:p></p>
      <h2>Why Arkansas is tick country</h2>
      <p class=MsoNormal>Warm, humid weather.<o:p></o:p></p>
    </body></html>`

    await act(async () => editor().view.pasteHTML(word))

    expect(onPasteDetails).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Ticks in Arkansas',
      author: 'Roberta Henry, APRN',
      status: 'Draft',
      categories: ['General', 'Seasonal Health'],
      excerpt: 'Which ticks live here.',
    }))
    const text = editor().getText()
    expect(text).toContain('Why Arkansas is tick country')
    expect(text).toContain('Warm, humid weather.')
    expect(text).not.toMatch(/Author:|Card summary:|Ticks in Arkansas/)
    vi.unstubAllGlobals()
  })

  it('reads pasted plain-text front matter and leaves ordinary pastes alone', async () => {
    stubClipboardEvent()
    const onPasteDetails = vi.fn()
    const { editor } = setup(undefined, onPasteDetails)

    await act(async () => editor().view.pasteText('Note: bring your card.\nWe open at 8.'))
    expect(onPasteDetails).not.toHaveBeenCalled()
    expect(editor().getText()).toContain('Note: bring your card.')

    await act(async () => editor().commands.clearContent())
    await act(async () => editor().view.pasteText('---\ntitle: DOT Physicals\nexcerpt: What to bring.\n---\nBody text.'))
    expect(onPasteDetails).toHaveBeenCalledWith({ title: 'DOT Physicals', excerpt: 'What to bring.' })
    expect(editor().getText().trim()).toBe('Body text.')
    vi.unstubAllGlobals()
  })

  it('applies toolbar formatting to the selection', async () => {
    const { editor } = setup({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Make me bold' }] }] })
    await act(async () => editor().commands.selectAll())
    await act(async () => screen.getByRole('button', { name: 'Bold' }).click())

    expect(editor().getJSON().content[0].content[0].marks).toEqual([{ type: 'bold' }])
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('applies a link from the dialog without any form that could reload the page', async () => {
    const { editor } = setup({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Visit us' }] }] })
    await act(async () => editor().commands.selectAll())
    await act(async () => screen.getByRole('button', { name: 'Add link' }).click())

    const field = await screen.findByLabelText('Web address, email, or phone')
    expect(field.closest('form')).toBeNull()
    await act(async () => { field.focus() })
    const { fireEvent } = await import('@testing-library/react')
    fireEvent.change(field, { target: { value: 'example.com' } })
    fireEvent.keyDown(field, { key: 'Enter' })

    expect(editor().getJSON().content[0].content[0].marks).toEqual([{ type: 'link', attrs: expect.objectContaining({ href: 'https://example.com' }) }])
  })

  async function saveLink(fields) {
    const { fireEvent } = await import('@testing-library/react')
    const href = await screen.findByLabelText('Web address, email, or phone')
    if (fields.href !== undefined) fireEvent.change(href, { target: { value: fields.href } })
    if (fields.text !== undefined) fireEvent.change(screen.getByLabelText('Text to show (optional)'), { target: { value: fields.text } })
    await act(async () => screen.getByRole('button', { name: 'Save link' }).click())
  }

  it('inserts a link showing the optional text instead of the address', async () => {
    const { editor } = setup({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Search on ' }] }] })
    await act(async () => editor().commands.setTextSelection(editor().state.doc.content.size - 1))
    await act(async () => screen.getByRole('button', { name: 'Add link' }).click())
    await saveLink({ href: 'www.google.com', text: 'Google' })

    const linked = editor().getJSON().content[0].content[1]
    expect(linked.text).toBe('Google')
    expect(linked.marks).toEqual([{ type: 'link', attrs: expect.objectContaining({ href: 'https://www.google.com' }) }])
  })

  it('shows the address itself when the text is left empty', async () => {
    const { editor } = setup({ type: 'doc', content: [{ type: 'paragraph' }] })
    await act(async () => editor().commands.setTextSelection(editor().state.doc.content.size - 1))
    await act(async () => screen.getByRole('button', { name: 'Add link' }).click())
    await saveLink({ href: 'example.com' })

    expect(editor().getJSON().content[0].content[0].text).toBe('example.com')
  })

  it('prefills and replaces the text of an existing link', async () => {
    const link = { type: 'link', attrs: { href: 'https://example.com' } }
    const { editor } = setup({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Old words', marks: [link] }] }] })
    await act(async () => editor().commands.setTextSelection(3))
    await act(async () => screen.getByRole('button', { name: 'Edit link' }).click())

    expect(screen.getByLabelText('Text to show (optional)')).toHaveValue('Old words')
    await saveLink({ text: 'New words' })

    const [node] = editor().getJSON().content[0].content
    expect(node.text).toBe('New words')
    expect(node.marks).toEqual([{ type: 'link', attrs: expect.objectContaining({ href: 'https://example.com' }) }])
  })

  it('links a bare email or phone number with mailto: or tel:', async () => {
    const { editor } = setup({ type: 'doc', content: [{ type: 'paragraph' }] })
    await act(async () => editor().commands.setTextSelection(editor().state.doc.content.size - 1))
    await act(async () => screen.getByRole('button', { name: 'Add link' }).click())
    await saveLink({ href: 'front@clinic.test', text: 'Email us' })
    await act(async () => editor().commands.insertContent(' '))
    await act(async () => screen.getByRole('button', { name: 'Add link' }).click())
    await saveLink({ href: '(555) 123-4567' })

    const hrefs = editor().getJSON().content[0].content.filter((node) => node.marks).map((node) => node.marks[0].attrs.href)
    expect(hrefs).toEqual(['mailto:front@clinic.test', 'tel:5551234567'])
  })

  it('toggles full screen from the toolbar', async () => {
    setup()
    const button = screen.getByRole('button', { name: 'Full screen' })
    await act(async () => button.click())
    expect(document.querySelector('.rich-text-editor--fullscreen')).not.toBeNull()
    await act(async () => screen.getByRole('button', { name: 'Exit full screen' }).click())
    expect(document.querySelector('.rich-text-editor--fullscreen')).toBeNull()
  })
})

