import { act, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import RichTextEditor from '../components/base/RichTextEditor.jsx'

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

  it('toggles full screen from the toolbar', async () => {
    setup()
    const button = screen.getByRole('button', { name: 'Full screen' })
    await act(async () => button.click())
    expect(document.querySelector('.rich-text-editor--fullscreen')).not.toBeNull()
    await act(async () => screen.getByRole('button', { name: 'Exit full screen' }).click())
    expect(document.querySelector('.rich-text-editor--fullscreen')).toBeNull()
  })
})

