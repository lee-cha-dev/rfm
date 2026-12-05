import EditorIcon from './EditorIcon.jsx'
import { CELL_BACKGROUNDS, IMAGE_WIDTH } from '../../../shared/richTextSchema.js'

const BORDER_OPTIONS = Object.freeze([
  { value: 'all', label: 'All borders' },
  { value: 'rows', label: 'Row lines only' },
  { value: 'outer', label: 'Outside border only' },
  { value: 'none', label: 'No borders' },
])

const WIDTH_OPTIONS = Object.freeze([
  { value: 'full', label: 'Full page width' },
  { value: 'fit', label: 'Fit to columns' },
])

const FRAME_OPTIONS = Object.freeze([
  { value: 'none', label: 'No frame' },
  { value: 'border', label: 'Thin border' },
  { value: 'rounded', label: 'Rounded corners' },
  { value: 'shadow', label: 'Soft shadow' },
])

const SIZE_PRESETS = Object.freeze([25, 50, 75, 100])

function RibbonButton({ label, icon, text, active, disabled, onClick, danger = false }) {
  const classes = [
    'rich-text-editor__tool',
    text ? 'rich-text-editor__tool--labeled' : '',
    active ? 'rich-text-editor__tool--active' : '',
    danger ? 'rich-text-editor__tool--danger' : '',
  ].filter(Boolean).join(' ')

  return (
    <button
      type="button"
      className={classes}
      aria-label={text ? undefined : label}
      aria-pressed={active === undefined ? undefined : active}
      title={label}
      disabled={disabled}
      // Keep the selection in the document while clicking a tool.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {icon ? <EditorIcon name={icon} /> : null}
      {text ? <span>{text}</span> : null}
    </button>
  )
}

function RibbonGroup({ label, children }) {
  return <span className="rich-text-editor__ribbon-group" role="group" aria-label={label}>{children}</span>
}

function RibbonSelect({ id, label, value, options, onChange }) {
  return (
    <label className="rich-text-editor__ribbon-select" htmlFor={id}>
      <span className="rich-text-editor__visually-hidden">{label}</span>
      <select id={id} value={value} title={label} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  )
}

/** Left and Right arrows move between a ribbon's controls, as in the main toolbar. */
function handleRibbonKeyDown(event) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  if (event.target.tagName === 'INPUT' || event.target.tagName === 'SELECT') return
  const controls = [...event.currentTarget.querySelectorAll('button:not(:disabled), select, input')]
  const index = controls.indexOf(event.target)
  if (index < 0) return
  event.preventDefault()
  controls[(index + (event.key === 'ArrowRight' ? 1 : -1) + controls.length) % controls.length].focus()
}

/**
 * The table tools, shown while the cursor is in a table: add and delete rows
 * and columns, merge and split cells, header row and column, banded rows,
 * borders, cell shading, vertical alignment, column widths, table width and
 * position, and delete table. Text alignment inside cells uses the main
 * toolbar's alignment buttons.
 *
 * @param {object} props The ribbon properties.
 * @param {import('@tiptap/core').Editor} props.editor The editor.
 * @param {object} props.table The table state from the editor (attributes of the table and current cell, and what is possible).
 * @returns {import('react').JSX.Element} The table ribbon.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function TableRibbon({ editor, table }) {
  const chain = () => editor.chain().focus()
  const setTable = (attrs) => chain().updateAttributes('table', attrs).run()

  return (
    <div className="rich-text-editor__ribbon" role="toolbar" aria-label="Table tools" onKeyDown={handleRibbonKeyDown}>
      <span className="rich-text-editor__ribbon-title" aria-hidden="true">Table</span>

      <RibbonGroup label="Rows and columns">
        <RibbonButton label="Insert row above" icon="rowAbove" onClick={() => chain().addRowBefore().run()} />
        <RibbonButton label="Insert row below" icon="rowBelow" onClick={() => chain().addRowAfter().run()} />
        <RibbonButton label="Insert column to the left" icon="columnLeft" onClick={() => chain().addColumnBefore().run()} />
        <RibbonButton label="Insert column to the right" icon="columnRight" onClick={() => chain().addColumnAfter().run()} />
        <RibbonButton label="Delete row" icon="deleteRow" onClick={() => chain().deleteRow().run()} />
        <RibbonButton label="Delete column" icon="deleteColumn" onClick={() => chain().deleteColumn().run()} />
      </RibbonGroup>

      <RibbonGroup label="Merge">
        <RibbonButton
          label="Merge the selected cells (drag across cells to select them)"
          icon="mergeCells"
          text="Merge"
          disabled={!table.canMerge}
          onClick={() => chain().mergeCells().run()}
        />
        <RibbonButton label="Split a merged cell" icon="splitCell" text="Split" disabled={!table.canSplit} onClick={() => chain().splitCell().run()} />
      </RibbonGroup>

      <RibbonGroup label="Cell shading">
        <span className="rich-text-editor__ribbon-caption" aria-hidden="true">Shading</span>
        <button
          type="button"
          className={`rich-text-editor__swatch rich-text-editor__swatch--none${table.background ? '' : ' rich-text-editor__swatch--active'}`}
          aria-label="No shading"
          aria-pressed={!table.background}
          title="No shading"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => chain().setCellAttribute('background', null).run()}
        />
        {Object.entries(CELL_BACKGROUNDS).map(([key, { label, color }]) => (
          <button
            key={key}
            type="button"
            className={`rich-text-editor__swatch${table.background === key ? ' rich-text-editor__swatch--active' : ''}`}
            style={{ backgroundColor: color }}
            aria-label={`${label} shading`}
            aria-pressed={table.background === key}
            title={`${label} shading`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => chain().setCellAttribute('background', key).run()}
          />
        ))}
      </RibbonGroup>

      <RibbonGroup label="Cell alignment">
        <RibbonButton label="Align cell text to the top" icon="cellTop" active={table.verticalAlign === 'top'} onClick={() => chain().setCellAttribute('verticalAlign', 'top').run()} />
        <RibbonButton label="Center cell text vertically" icon="cellMiddle" active={table.verticalAlign === 'middle'} onClick={() => chain().setCellAttribute('verticalAlign', 'middle').run()} />
        <RibbonButton label="Align cell text to the bottom" icon="cellBottom" active={table.verticalAlign === 'bottom'} onClick={() => chain().setCellAttribute('verticalAlign', 'bottom').run()} />
      </RibbonGroup>

      <RibbonGroup label="Table style">
        <RibbonButton label="Style the first row as headings" icon="headerRow" text="Header row" active={table.headerRow} onClick={() => chain().toggleHeaderRow().run()} />
        <RibbonButton label="Style the first column as headings" icon="headerColumn" text="First column" active={table.headerColumn} onClick={() => chain().toggleHeaderColumn().run()} />
        <RibbonButton label="Shade every other row" icon="bandedRows" text="Banded rows" active={table.banded} onClick={() => setTable({ banded: !table.banded })} />
        <RibbonSelect id="rich-text-table-borders" label="Borders" value={table.borders} options={BORDER_OPTIONS} onChange={(borders) => setTable({ borders })} />
      </RibbonGroup>

      <RibbonGroup label="Table size">
        <RibbonButton
          label="Make all columns the same width"
          icon="distributeColumns"
          text="Even columns"
          onClick={() => chain().command(({ tr, state }) => {
            const { $from } = state.selection
            for (let depth = $from.depth; depth > 0; depth -= 1) {
              if ($from.node(depth).type.name !== 'table') continue
              const start = $from.before(depth)
              $from.node(depth).descendants((node, offset) => {
                if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') {
                  tr.setNodeMarkup(start + 1 + offset, undefined, { ...node.attrs, colwidth: null })
                  return false
                }
                return true
              })
              return true
            }
            return false
          }).run()}
        />
        <RibbonSelect id="rich-text-table-width" label="Table width" value={table.width} options={WIDTH_OPTIONS} onChange={(width) => setTable({ width })} />
        {table.width === 'fit' ? (
          <>
            <RibbonButton label="Table on the left" icon="pictureLeft" active={table.align === 'left'} onClick={() => setTable({ align: 'left' })} />
            <RibbonButton label="Table in the center" icon="pictureCenter" active={table.align === 'center'} onClick={() => setTable({ align: 'center' })} />
            <RibbonButton label="Table on the right" icon="pictureRight" active={table.align === 'right'} onClick={() => setTable({ align: 'right' })} />
          </>
        ) : null}
      </RibbonGroup>

      <RibbonGroup label="Delete">
        <RibbonButton label="Delete table" icon="trash" text="Delete" danger onClick={() => chain().deleteTable().run()} />
      </RibbonGroup>
    </div>
  )
}

/**
 * The picture tools, shown while a picture is selected: size, position, text
 * wrapping, frame, description and caption, link, replace, crop and rotate,
 * and delete. Dragging a corner handle on the picture also resizes it.
 *
 * @param {object} props The ribbon properties.
 * @param {import('@tiptap/core').Editor} props.editor The editor.
 * @param {object} props.picture The selected picture's attributes.
 * @param {boolean} props.busy Whether a picture is uploading (replace and crop wait).
 * @param {() => void} props.onDetails Opens the description, caption, and link dialog.
 * @param {() => void} props.onReplace Chooses a new file for this picture.
 * @param {() => void} props.onCrop Opens the crop and rotate dialog.
 * @returns {import('react').JSX.Element} The picture ribbon.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
export function PictureRibbon({ editor, picture, busy, onDetails, onReplace, onCrop }) {
  const update = (attrs) => editor.chain().focus().updatePicture(attrs).run()
  const setAlign = (align) => update({ align, ...(align === 'center' ? { wrap: false } : {}) })

  return (
    <div className="rich-text-editor__ribbon" role="toolbar" aria-label="Picture tools" onKeyDown={handleRibbonKeyDown}>
      <span className="rich-text-editor__ribbon-title" aria-hidden="true">Picture</span>

      <RibbonGroup label="Size">
        {SIZE_PRESETS.map((width) => (
          <RibbonButton
            key={width}
            label={width === 100 ? 'Full width of the text' : `${width}% of the text width`}
            text={width === 100 ? 'Full' : `${width}%`}
            active={picture.width === width}
            onClick={() => update({ width })}
          />
        ))}
        <label className="rich-text-editor__ribbon-number" htmlFor="rich-text-picture-width">
          <span className="rich-text-editor__visually-hidden">Width, percent of the text width</span>
          <input
            id="rich-text-picture-width"
            type="number"
            min={IMAGE_WIDTH.min}
            max={IMAGE_WIDTH.max}
            step={1}
            value={picture.width}
            title="Width, percent of the text width"
            onChange={(event) => {
              const width = Math.round(Number(event.target.value))
              if (width >= IMAGE_WIDTH.min && width <= IMAGE_WIDTH.max) editor.chain().updatePicture({ width }).run()
            }}
          />
          <span aria-hidden="true">%</span>
        </label>
      </RibbonGroup>

      <RibbonGroup label="Position">
        <RibbonButton label="Picture on the left" icon="pictureLeft" active={picture.align === 'left'} onClick={() => setAlign('left')} />
        <RibbonButton label="Picture in the center" icon="pictureCenter" active={picture.align === 'center'} onClick={() => setAlign('center')} />
        <RibbonButton label="Picture on the right" icon="pictureRight" active={picture.align === 'right'} onClick={() => setAlign('right')} />
        <RibbonButton
          label={picture.align === 'center' ? 'Wrap text around the picture (put the picture on the left or right first)' : 'Wrap text around the picture'}
          icon="wrapText"
          text="Wrap text"
          active={picture.wrap}
          disabled={picture.align === 'center'}
          onClick={() => update({ wrap: !picture.wrap })}
        />
      </RibbonGroup>

      <RibbonGroup label="Frame">
        <RibbonSelect id="rich-text-picture-frame" label="Frame" value={picture.frame} options={FRAME_OPTIONS} onChange={(frame) => update({ frame })} />
      </RibbonGroup>

      <RibbonGroup label="Details">
        <RibbonButton
          label="Description for screen readers (alt text), caption, and link"
          icon="caption"
          text={picture.alt ? 'Description & caption' : 'Add description'}
          disabled={picture.pending}
          onClick={onDetails}
        />
      </RibbonGroup>

      <RibbonGroup label="Change">
        <RibbonButton label="Crop or rotate the picture" icon="crop" text="Crop & rotate" disabled={busy || picture.pending} onClick={onCrop} />
        <RibbonButton label="Replace with a different picture" icon="replace" text="Replace" disabled={busy || picture.pending} onClick={onReplace} />
        <RibbonButton label="Delete picture" icon="trash" text="Delete" danger onClick={() => editor.chain().focus().deleteSelection().run()} />
      </RibbonGroup>
    </div>
  )
}
