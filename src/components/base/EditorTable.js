import { Table, TableCell, TableHeader, TableRow, TableView } from '@tiptap/extension-table'
import {
  CELL_BACKGROUNDS, CELL_VERTICAL_ALIGNMENTS, TABLE_ALIGNMENTS, TABLE_BORDERS, TABLE_LIMITS, TABLE_WIDTHS, nearestCellBackground,
} from '../../../shared/richTextSchema.js'

/**
 * The editor's tables: TipTap's table nodes with the blog's table options
 * added. A table has a border style, optional banded rows, a width (full
 * page width or fit to its columns), and a position; a cell has shading and a
 * vertical alignment on top of the usual merge spans and column widths.
 *
 * The options are written to the same data attributes the public page uses
 * (base/RichText.jsx and RichText.css), so the editor and the blog match.
 */

const CELL_CONTENT = '(paragraph | heading | bulletList | orderedList | blockquote | horizontalRule | image)+'

/** Reads a CSS color written as #hex or rgb(…) into #rrggbb. */
function toHex(color) {
  const value = String(color ?? '').trim()
  if (/^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(value)) return value
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(value)
  return rgb ? `#${rgb.slice(1, 4).map((channel) => Number(channel).toString(16).padStart(2, '0')).join('')}` : null
}

function cellAttributes(parent) {
  const inherited = parent?.() ?? {}
  return {
    ...inherited,
    colwidth: {
      ...inherited.colwidth,
      // Cleaned Word clipboard tables carry their column widths in data-colwidth (utils/wordPaste.js).
      parseHTML: (element) => {
        const pasted = element.getAttribute('data-colwidth')
        if (!pasted) return inherited.colwidth?.parseHTML?.(element) ?? null
        const widths = pasted.split(',').map((width) => Number.parseInt(width, 10))
        const span = Number(element.getAttribute('colspan') ?? 1)
        const usable = widths.length === span
          && widths.every((width) => width >= TABLE_LIMITS.minColumnWidth && width <= TABLE_LIMITS.maxColumnWidth)
        return usable ? widths : null
      },
    },
    background: {
      default: null,
      parseHTML: (element) => {
        const key = element.getAttribute('data-background')
        if (key) return Object.hasOwn(CELL_BACKGROUNDS, key) ? key : null
        // Pasted from elsewhere: map the cell's color to the nearest shading choice.
        const color = toHex(element.style.backgroundColor) ?? toHex(element.getAttribute('bgcolor'))
        return color ? nearestCellBackground(color) : null
      },
      renderHTML: ({ background }) => (Object.hasOwn(CELL_BACKGROUNDS, background ?? '')
        ? { 'data-background': background, style: `background-color: ${CELL_BACKGROUNDS[background].color}` }
        : {}),
    },
    verticalAlign: {
      default: 'top',
      parseHTML: (element) => {
        const value = element.getAttribute('data-vertical-align') ?? element.style.verticalAlign ?? element.getAttribute('valign')
        return CELL_VERTICAL_ALIGNMENTS.includes(value) ? value : 'top'
      },
      renderHTML: ({ verticalAlign }) => (verticalAlign && verticalAlign !== 'top' ? { 'data-vertical-align': verticalAlign } : {}),
    },
  }
}

const choice = (name, allowed, fallback) => ({
  default: fallback,
  parseHTML: (element) => (allowed.includes(element.getAttribute(`data-${name}`)) ? element.getAttribute(`data-${name}`) : fallback),
  renderHTML: (attrs) => (attrs[name] !== fallback ? { [`data-${name}`]: attrs[name] } : {}),
})

/**
 * Shows a full-width table's columns as shares of the page width. Column
 * widths are stored in pixels (as dragged); a full-width table always fills
 * the text column, here and on the public page, with the columns keeping
 * their proportions.
 */
class BlogTableView extends TableView {
  constructor(node, cellMinWidth, view, HTMLAttributes) {
    super(node, cellMinWidth, view, HTMLAttributes)
    this.dom.classList.add('rich-text__table-wrap')
    this.fit()
  }

  update(node) {
    const updated = super.update(node)
    if (updated) this.fit()
    return updated
  }

  fit() {
    if (this.node.attrs.width !== 'full') return
    const columns = [...this.colgroup.children]
    const widths = columns.map((column) => Number.parseFloat(column.style.width))
    this.table.style.minWidth = ''
    this.table.style.width = '100%'
    if (widths.length === 0 || widths.some((width) => !Number.isFinite(width))) return
    const total = widths.reduce((sum, width) => sum + width, 0)
    columns.forEach((column, index) => {
      column.style.width = `${(widths[index] / total) * 100}%`
    })
  }
}

const BlogTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      borders: choice('borders', TABLE_BORDERS, 'all'),
      banded: {
        default: false,
        parseHTML: (element) => element.getAttribute('data-banded') === 'true',
        renderHTML: ({ banded }) => (banded ? { 'data-banded': 'true' } : {}),
      },
      width: choice('width', TABLE_WIDTHS, 'full'),
      align: choice('align', TABLE_ALIGNMENTS, 'left'),
    }
  },
})

/**
 * The table extensions for the blog editor: resizable columns (drag a column
 * edge), Tab/Shift+Tab between cells (Tab in the last cell adds a row), and
 * cell selection by dragging across cells.
 *
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export const TABLE_EXTENSIONS = Object.freeze([
  BlogTable.configure({ resizable: true, cellMinWidth: 48, handleWidth: 6, lastColumnResizable: true, allowTableNodeSelection: true, View: BlogTableView }),
  TableRow,
  TableCell.extend({ content: CELL_CONTENT, addAttributes() { return cellAttributes(this.parent) } }),
  TableHeader.extend({ content: CELL_CONTENT, addAttributes() { return cellAttributes(this.parent) } }),
])

/** The largest table the grid picker offers. */
export const TABLE_PICKER = Object.freeze({ rows: 8, columns: 8 })
