import { describe, expect, it } from 'vitest'
import { cleanPastedHtml } from '../utils/wordPaste.js'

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
