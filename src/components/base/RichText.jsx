import { Fragment } from 'react'
import Link from './Link.jsx'
import RouteLink from './RouteLink.jsx'
import { CELL_BACKGROUNDS, IMAGE_SRC, IMAGE_WIDTH, pictureClasses } from '../../../shared/richTextSchema.js'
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

function renderPicture(node, key) {
  const attrs = node.attrs ?? {}
  // Only pictures stored on this site are shown; the API enforces the same rule.
  if (!IMAGE_SRC.test(attrs.src ?? '')) return null

  const image = (
    <img
      src={attrs.src}
      alt={attrs.alt ?? ''}
      width={attrs.naturalWidth}
      height={attrs.naturalHeight}
      loading="lazy"
      decoding="async"
    />
  )
  const href = attrs.href
  const linked = !href
    ? image
    : href.startsWith('/')
      ? <RouteLink to={href} className="rich-text__figure-link">{image}</RouteLink>
      : <a href={href} className="rich-text__figure-link" {...(/^https?:/i.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{image}</a>

  return (
    <figure key={key} className={pictureClasses(attrs)} style={{ '--figure-width': `${attrs.width ?? IMAGE_WIDTH.default}%` }}>
      <span className="rich-text__figure-frame">{linked}</span>
      {attrs.caption ? <figcaption>{attrs.caption}</figcaption> : null}
    </figure>
  )
}

/** Column widths in pixels from the first row, or null when any column has none. */
function columnWidths(table) {
  const widths = []
  for (const cell of table.content?.[0]?.content ?? []) {
    const span = cell.attrs?.colspan ?? 1
    const cellWidths = cell.attrs?.colwidth
    if (!Array.isArray(cellWidths) || cellWidths.length !== span) return null
    widths.push(...cellWidths)
  }
  return widths.length ? widths : null
}

function renderTable(node, key) {
  const attrs = node.attrs ?? {}
  const fit = attrs.width === 'fit'
  const widths = columnWidths(node)
  const total = widths?.reduce((sum, width) => sum + width, 0)

  return (
    // The wrapper scrolls sideways on narrow screens instead of squeezing the table.
    <div key={key} className="rich-text__table-wrap">
      <table
        data-borders={attrs.borders && attrs.borders !== 'all' ? attrs.borders : undefined}
        data-banded={attrs.banded ? 'true' : undefined}
        data-width={fit ? 'fit' : undefined}
        data-align={attrs.align && attrs.align !== 'left' ? attrs.align : undefined}
        style={fit && total ? { width: `${total}px` } : undefined}
      >
        {widths ? (
          <colgroup>
            {widths.map((width, index) => (
              // Columns have no identity beyond their position.
              <col key={index} style={{ width: fit ? `${width}px` : `${(width / total) * 100}%` }} />
            ))}
          </colgroup>
        ) : null}
        <tbody>
          {(node.content ?? []).map((row, rowIndex) => {
            const cells = row.content ?? []
            const headerRow = cells.length > 0 && cells.every((cell) => cell.type === 'tableHeader')
            return (
              <tr key={`${key}-r${rowIndex}`}>
                {cells.map((cell, cellIndex) => {
                  const cellKey = `${key}-r${rowIndex}-c${cellIndex}`
                  const Cell = cell.type === 'tableHeader' ? 'th' : 'td'
                  const background = CELL_BACKGROUNDS[cell.attrs?.background]?.color
                  return (
                    <Cell
                      key={cellKey}
                      colSpan={cell.attrs?.colspan > 1 ? cell.attrs.colspan : undefined}
                      rowSpan={cell.attrs?.rowspan > 1 ? cell.attrs.rowspan : undefined}
                      scope={Cell === 'th' ? (headerRow ? 'col' : 'row') : undefined}
                      data-vertical-align={cell.attrs?.verticalAlign && cell.attrs.verticalAlign !== 'top' ? cell.attrs.verticalAlign : undefined}
                      style={background ? { backgroundColor: background } : undefined}
                    >
                      {renderBlocks(cell.content, cellKey)}
                    </Cell>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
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
      case 'image':
        return renderPicture(node, key)
      case 'table':
        return renderTable(node, key)
      default:
        return null
    }
  })
}

/**
 * Renders a blog post document (the sanitized editor JSON the API returns)
 * as native headings, paragraphs, lists, quotes, rules, pictures, tables, and
 * formatted text. Content is rendered as React elements, never as HTML, so
 * author input cannot inject markup or scripts.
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
