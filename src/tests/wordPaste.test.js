import { describe, expect, it } from 'vitest'
import { nearestCellBackground } from '../../shared/richTextSchema.js'
import { cleanPastedHtml, extractRtfImages } from '../utils/wordPaste.js'

// Trimmed from real Word for Windows clipboard HTML.
const WORD_HTML = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head><meta name=Generator content="Microsoft Word 15"><style>p.MsoNormal{margin:0}</style></head>
<body lang=EN-US>
<!--StartFragment-->
<p class=MsoTitle>Flu Season Guide<o:p></o:p></p>
<h1>Why it matters</h1>
<p class=MsoNormal align=center style='text-align:center'><b>Get vaccinated</b> before <i>November</i>.<o:p></o:p></p>
<p class=MsoListParagraphCxSpFirst style='text-indent:-.25in;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>Call the clinic<o:p></o:p></p>
<p class=MsoListParagraphCxSpMiddle style='margin-left:1.0in;mso-list:l0 level2 lfo1'><![if !supportLists]><span style='font-family:"Courier New"'><span style='mso-list:Ignore'>o<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><![endif]>Ask about walk-ins<o:p></o:p></p>
<p class=MsoListParagraphCxSpLast style='text-indent:-.25in;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>Bring your insurance card<o:p></o:p></p>
<p class=MsoNormal>Steps:<o:p></o:p></p>
<p class=MsoListParagraphCxSpFirst style='mso-list:l1 level1 lfo2'><![if !supportLists]><span><span style='mso-list:Ignore'>1.<span>&nbsp;&nbsp; </span></span></span><![endif]>Check in<o:p></o:p></p>
<p class=MsoListParagraphCxSpLast style='mso-list:l1 level1 lfo2'><![if !supportLists]><span><span style='mso-list:Ignore'>2.<span>&nbsp;&nbsp; </span></span></span><![endif]>See the provider<o:p></o:p></p>
<!--EndFragment-->
</body></html>`

function parse(html) {
  return new DOMParser().parseFromString(html, 'text/html').body
}

describe('cleanPastedHtml', () => {
  it('rebuilds Word bullet and numbered lists, with nesting, and removes the fake markers', () => {
    const body = parse(cleanPastedHtml(WORD_HTML))
    const lists = body.querySelectorAll(':scope > ul, :scope > ol')

    expect([...lists].map((list) => list.tagName)).toEqual(['UL', 'OL'])
    const [bullets, numbers] = lists
    expect([...bullets.querySelectorAll(':scope > li')].map((li) => li.querySelector('p').textContent.trim()))
      .toEqual(['Call the clinic', 'Bring your insurance card'])
    expect(bullets.querySelector(':scope > li > ul > li').textContent.trim()).toBe('Ask about walk-ins')
    expect([...numbers.querySelectorAll('li')].map((li) => li.textContent.trim())).toEqual(['Check in', 'See the provider'])
    expect(body.textContent).not.toMatch(/·|^o\s/m)
  })

  it('maps Word title and heading levels, keeps alignment and formatting, and drops Office markup', () => {
    const html = cleanPastedHtml(WORD_HTML)
    const body = parse(html)

    expect(body.querySelector('h2').textContent).toBe('Flu Season Guide')
    expect([...body.querySelectorAll('h2')].map((h) => h.textContent)).toContain('Why it matters')
    expect(body.querySelector('h1')).toBeNull()
    const centered = [...body.querySelectorAll('p')].find((p) => p.textContent.includes('Get vaccinated'))
    expect(centered.getAttribute('style')).toMatch(/text-align:\s*center/)
    expect(centered.querySelector('b').textContent).toBe('Get vaccinated')
    expect(html).not.toMatch(/<o:p|<style|<meta|mso-list:Ignore|<!--/i)
  })

  it('keeps a bulleted list and an immediately following numbered list separate', () => {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>
<p style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>·</span>Bullet</p>
<p style='mso-list:l1 level1 lfo2'><span style='mso-list:Ignore'>1.</span>First</p>
<p style='mso-list:l1 level1 lfo2'><span style='mso-list:Ignore'>2.</span>Second</p>
<p style='mso-list:l2 level1 lfo3'><span style='mso-list:Ignore'>a)</span>Lettered</p>
<p style='mso-list:l2 level1 lfo3'><span style='mso-list:Ignore'>·</span>Switched to bullets</p>
</body></html>`
    const body = parse(cleanPastedHtml(html))
    const lists = [...body.querySelectorAll(':scope > ul, :scope > ol')]

    expect(lists.map((list) => [list.tagName, [...list.children].map((li) => li.textContent.trim())])).toEqual([
      ['UL', ['Bullet']],
      ['OL', ['First', 'Second']],
      ['OL', ['Lettered']],
      ['UL', ['Switched to bullets']],
    ])
  })

  it('passes non-Word HTML through untouched', () => {
    const html = '<b style="font-weight:normal;" id="docs-internal-guid-1"><p>Google Docs</p></b>'
    expect(cleanPastedHtml(html)).toBe(html)
  })
})

// Shaped like Word's clipboard HTML for a table: widths in points, shading in the style, a header row in <thead>.
const WORD_TABLE_HTML = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>
<p class=MsoNormal>Before the table.<o:p></o:p></p>
<table class=MsoTableGrid border=1 cellspacing=0 cellpadding=0 style='border-collapse:collapse;border:none;mso-border-alt:solid windowtext .5pt'>
 <thead><tr style='mso-yfti-irow:0;mso-yfti-firstrow:yes'>
  <td width=208 valign=top style='width:155.8pt;border:solid windowtext 1.0pt;background:#D9E2F3;mso-background-themecolor:accent1;padding:0in 5.4pt 0in 5.4pt'><p class=MsoNormal><b>Visit<o:p></o:p></b></p></td>
  <td width=416 colspan=2 style='width:311.6pt;background:yellow'><p class=MsoNormal>What happens<o:p></o:p></p></td>
 </tr></thead>
 <tr>
  <td width=208 rowspan=2 style='width:155.8pt;vertical-align:middle'><p class=MsoNormal>Yearly</p></td>
  <td width=208 valign=bottom bgcolor="#E2EFD9"><p class=MsoNormal>Blood <i>pressure</i></p></td>
  <td style='width:50%;background:white'><table><tr><td><p class=MsoNormal>Inner one</p></td><td><p class=MsoNormal>Inner two</p></td></tr></table></td>
 </tr>
 <tr>
  <td style='width:2000pt;background-color:rgb(248, 223, 225)'><p class=MsoNormal>Weight</p></td>
  <td><p class=MsoNormal>Plain</p></td>
 </tr>
</table>
</body></html>`

describe('cleanPastedHtml with Word tables', () => {
  it('keeps the table and writes shading, vertical alignment, and widths where the editor reads them', () => {
    const body = parse(cleanPastedHtml(WORD_TABLE_HTML))
    const cells = [...body.querySelectorAll('td, th')]
    const read = (cell) => ({
      tag: cell.tagName,
      text: cell.textContent.trim(),
      background: cell.getAttribute('data-background'),
      vertical: cell.getAttribute('data-vertical-align'),
      colwidth: cell.getAttribute('data-colwidth'),
    })

    expect(body.querySelectorAll('table')).toHaveLength(1)
    expect(body.querySelectorAll('tr')).toHaveLength(3)
    expect(cells.map(read)).toEqual([
      // 155.8pt is 208 pixels. Rows in <thead> are header cells.
      { tag: 'TH', text: 'Visit', background: 'blue', vertical: 'top', colwidth: '208' },
      // A cell across two columns gives each column half of its width.
      { tag: 'TH', text: 'What happens', background: nearestCellBackground('ffff00'), vertical: null, colwidth: '208,208' },
      { tag: 'TD', text: 'Yearly', background: null, vertical: 'middle', colwidth: '208' },
      { tag: 'TD', text: 'Blood pressure', background: 'green', vertical: 'bottom', colwidth: '208' },
      // A percentage is not a pixel width, white is no shading, and the table inside the cell becomes its paragraphs.
      { tag: 'TD', text: 'Inner oneInner two', background: null, vertical: null, colwidth: null },
      // Widths are kept within the editor's limits.
      { tag: 'TD', text: 'Weight', background: 'red', vertical: null, colwidth: '2000' },
      { tag: 'TD', text: 'Plain', background: null, vertical: null, colwidth: null },
    ])
    expect(cells[1].getAttribute('colspan')).toBe('2')
    expect(cells[2].getAttribute('rowspan')).toBe('2')
    expect([...cells[4].querySelectorAll('p')].map((paragraph) => paragraph.textContent)).toEqual(['Inner one', 'Inner two'])
    expect(cells[3].querySelector('i').textContent).toBe('pressure')
  })
})

const hexOf = (bytes) => bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')
const dataUrlOf = (type, bytes) => `data:${type};base64,${btoa(String.fromCharCode(...bytes))}`
const PNG_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]
const JPEG_BYTES = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]
const FLOATING_PNG_BYTES = [0x89, 0x50, 0x4e, 0x47, 0xff]

// Shaped like Word's clipboard RTF: each picture once for real (\shppict, or \shpinst when it floats) and once more
// as a metafile for old programs (\nonshppict, \shprslt); a picture bullet; and text that only looks like a picture.
const WORD_RTF = String.raw`{\rtf1\ansi\deff0{\fonttbl{\f0\fswiss Calibri;}}
{\*\listpicture{\pict\pngblip 89504e47aa}}
\pard\plain Text before {\*\shppict{\pict{\*\picprop\shplid1025{\sp{\sn shapeType}{\sv 75}}{\sp{\sn fFlipH}{\sv 0}}}\picscalex100\picscaley100\picw26\pich26\picwgoal15\pichgoal15\pngblip\bliptag-1234567{\*\blipuid 0a0b0c0d0e0f}
${hexOf(PNG_BYTES).slice(0, 10)}
${hexOf(PNG_BYTES).slice(10).toUpperCase()}}}{\nonshppict{\pict\picscalex100\wmetafile8\picw26\pich26 010009000003aabbccdd}}
\par A chart {\*\shppict{\pict\emfblip\picw100 0100000058000000}}{\nonshppict{\pict\wmetafile8 0100}}
\par A photo {\*\shppict{\pict\jpegblip\picw10\pich10 ${hexOf(JPEG_BYTES)}}}{\nonshppict{\pict\wmetafile8 0100}}
\par {\shp{\*\shpinst\shpleft0{\sp{\sn pib}{\sv {\pict\pngblip ${hexOf(FLOATING_PNG_BYTES)}}}}}{\shprslt{\pict\wmetafile8 0100}}}
\par Not a picture: \{\\pict\} caf\'e9 \u233?\par}`

describe('extractRtfImages', () => {
  it('finds each PNG and JPEG once, in order, and keeps a place for pictures it cannot use', () => {
    expect(extractRtfImages(WORD_RTF)).toEqual([
      { type: 'image/png', dataUrl: dataUrlOf('image/png', PNG_BYTES) },
      null,
      { type: 'image/jpeg', dataUrl: dataUrlOf('image/jpeg', JPEG_BYTES) },
      { type: 'image/png', dataUrl: dataUrlOf('image/png', FLOATING_PNG_BYTES) },
    ])
  })

  it('copes with nothing, with text that has no pictures, and with damaged pictures', () => {
    expect(extractRtfImages(undefined)).toEqual([])
    expect(extractRtfImages('')).toEqual([])
    expect(extractRtfImages(String.raw`{\rtf1 Just text\par}`)).toEqual([])
    // Says PNG but is not, an odd number of hex digits, raw bytes instead of hex, and a group that never closes.
    expect(extractRtfImages(String.raw`{\rtf1{\pict\pngblip 0011223344}{\pict\pngblip 89504e470}{\pict\pngblip\bin4 }}{{}{\pict\jpegblip ffd8`)).toEqual([null, null, null, null])
  })

  it('reads a very large picture without slowing to a crawl', () => {
    const big = new Uint8Array(1500000).fill(0x5a)
    big.set([0xff, 0xd8])
    let hex = ''
    for (let index = 0; index < big.length; index += 50000) hex += `${hexOf([...big.subarray(index, index + 50000)])}\r\n`
    const started = Date.now()

    const [picture] = extractRtfImages(String.raw`{\rtf1{\*\shppict{\pict\jpegblip ` + hex + String.raw`}}{\nonshppict{\pict\wmetafile8 ` + hex + '}}}')

    expect(picture.dataUrl.length).toBe('data:image/jpeg;base64,'.length + 2000000)
    expect(Date.now() - started).toBeLessThan(5000)
  })
})

describe('cleanPastedHtml with Word pictures', () => {
  // Word points at temporary files, once inside a comment for Office and once as an <img> for everything else.
  const WORD_PICTURE_HTML = `<html xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><body>
<p class=MsoNormal>Before <!--[if gte vml 1]><v:shape id="Picture_x0020_1" type="#_x0000_t75" style='width:100pt;height:50pt'><v:imagedata src="file:///C:/Users/ro/AppData/Local/Temp/msohtmlclip1/01/clip_image001.png" o:title=""/></v:shape><![endif]--><![if !vml]><img width=133 height=67 src="file:///C:/Users/ro/AppData/Local/Temp/msohtmlclip1/01/clip_image002.jpg" alt="A nurse" v:shapes="Picture_x0020_1"><![endif]> after.</p>
<p class=MsoNormal><img width=40 height=40 style="float:left" src="https://example.org/logo.png" alt="Logo"></p>
<p class=MsoNormal><img width=20 height=20 src="file:///C:/Users/ro/AppData/Local/Temp/msohtmlclip1/01/clip_image004.jpg"></p>
</body></html>`
  const picture = { type: 'image/png', dataUrl: dataUrlOf('image/png', PNG_BYTES) }
  const images = (html) => [...parse(html).querySelectorAll('img')].map((img) => [...img.attributes].map((attribute) => `${attribute.name}=${attribute.value}`))

  it('puts the clipboard pictures into the matching <img> elements and drops the ones with no data', () => {
    const html = cleanPastedHtml(WORD_PICTURE_HTML, { rtfImages: [picture, null] })

    expect(images(html)).toEqual([
      [`src=${picture.dataUrl}`, 'alt=A nurse'],
      ['src=https://example.org/logo.png', 'alt=Logo'],
    ])
    expect(html).not.toMatch(/file:|v:shape|imagedata/i)
    expect(parse(html).querySelector('p').textContent).toBe('Before  after.')
  })

  it('removes unreadable pictures when the clipboard pictures do not line up, or were not given', () => {
    const onlyLogo = [['src=https://example.org/logo.png', 'alt=Logo']]

    expect(images(cleanPastedHtml(WORD_PICTURE_HTML, { rtfImages: [picture] }))).toEqual(onlyLogo)
    expect(images(cleanPastedHtml(WORD_PICTURE_HTML, { rtfImages: [picture, picture, picture] }))).toEqual(onlyLogo)
    expect(images(cleanPastedHtml(WORD_PICTURE_HTML, { rtfImages: [] }))).toEqual(onlyLogo)
    expect(images(cleanPastedHtml(WORD_PICTURE_HTML))).toEqual(onlyLogo)
    expect(images(cleanPastedHtml(WORD_PICTURE_HTML, null))).toEqual(onlyLogo)
  })

  it('leaves pictures that already carry their data alone', () => {
    const html = `<p class=MsoNormal><img width=5 src="${picture.dataUrl}" alt="Inline"></p>`
    expect(images(cleanPastedHtml(html))).toEqual([[`src=${picture.dataUrl}`, 'alt=Inline']])
  })
})
