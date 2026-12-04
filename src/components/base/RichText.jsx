import { Fragment } from 'react'
import Link from './Link.jsx'
import RouteLink from './RouteLink.jsx'
import './RichText.css'

const MARK_TAGS = Object.freeze({ bold: 'strong', italic: 'em', underline: 'u', strike: 's' })
const ALIGNMENTS = new Set(['center', 'right', 'justify'])

function renderText(node, key) {
  let content = node.text
  // Apply marks inside-out so links wrap the formatted text.
  const marks = [...(node.marks ?? [])].sort((a, b) => (a.type === 'link') - (b.type === 'link'))

  for (const mark of marks) {
    if (mark.type === 'link') {
      const href = mark.attrs?.href ?? ''
      content = href.startsWith('/')
        ? <RouteLink key={key} to={href} variant="text">{content}</RouteLink>
        : <Link key={key} href={href} variant="text" external={/^https?:/i.test(href)}>{content}</Link>
    } else if (MARK_TAGS[mark.type]) {
      const Tag = MARK_TAGS[mark.type]
      content = <Tag key={key}>{content}</Tag>
    }
  }
  return content
}

function renderInline(nodes = [], keyPrefix) {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`
    if (node.type === 'hardBreak') return <br key={key} />
    if (node.type === 'text') return <Fragment key={key}>{renderText(node, `${key}-m`)}</Fragment>
    return null
  })
}

function alignClass(node) {
  const align = node.attrs?.textAlign
  return ALIGNMENTS.has(align) ? `rich-text__align--${align}` : undefined
}

function renderBlocks(nodes = [], keyPrefix = 'block') {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`

    switch (node.type) {
      case 'paragraph':
        return <p key={key} className={alignClass(node)}>{renderInline(node.content, key)}</p>
      case 'heading': {
        const HeadingTag = `h${[2, 3, 4].includes(node.attrs?.level) ? node.attrs.level : 2}`
        return <HeadingTag key={key} className={alignClass(node)}>{renderInline(node.content, key)}</HeadingTag>
      }
      case 'bulletList':
        return <ul key={key}>{renderBlocks(node.content, key)}</ul>
      case 'orderedList':
        return <ol key={key} start={node.attrs?.start}>{renderBlocks(node.content, key)}</ol>
      case 'listItem':
        return <li key={key}>{renderBlocks(node.content, key)}</li>
      case 'blockquote':
        return <blockquote key={key}>{renderBlocks(node.content, key)}</blockquote>
      case 'horizontalRule':
        return <hr key={key} />
      default:
        return null
    }
  })
}

/**
 * Renders a blog post document (the sanitized editor JSON the API returns)
 * as native headings, paragraphs, lists, quotes, rules, and formatted text.
 * Content is rendered as React elements, never as HTML, so author input
 * cannot inject markup or scripts.
 *
 * @param {object} props The rich-text properties.
 * @param {{type: 'doc', content?: object[]}} props.document The post document.
 * @param {string} [props.className] An optional composition class.
 * @returns {import('react').JSX.Element} Rendered long-form content.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function RichText({ document, className = '' }) {
  const classes = ['rich-text', className].filter(Boolean).join(' ')

  return <div className={classes}>{renderBlocks(document?.content)}</div>
}

export default RichText
