import { useEffect, useRef, useState } from 'react'
import { TABLE_PICKER } from './EditorTable.js'

/**
 * The "insert table" grid, as in Word: move over the squares (or use the arrow
 * keys) to choose how many rows and columns, then click (or press Enter).
 * Escape or a click elsewhere closes it.
 *
 * @param {object} props The picker properties.
 * @param {(size: {rows: number, columns: number}) => void} props.onPick Receives the chosen size.
 * @param {() => void} props.onClose Called when the picker is dismissed without a choice.
 * @returns {import('react').JSX.Element} The picker.
 * @author Lee Charles
 * @since 20261205
 * @company Lazy Software
 */
function EditorTablePicker({ onPick, onClose }) {
  const [size, setSize] = useState({ rows: 3, columns: 3 })
  const rootRef = useRef(null)

  useEffect(() => {
    rootRef.current?.querySelector('[tabindex="0"]')?.focus()
    function onPointerDown(event) {
      if (!rootRef.current?.contains(event.target)) onClose()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [onClose])

  function handleKeyDown(event) {
    const moves = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onClose()
    } else if (moves[event.key]) {
      event.preventDefault()
      const [rowStep, columnStep] = moves[event.key]
      const next = {
        rows: Math.min(TABLE_PICKER.rows, Math.max(1, size.rows + rowStep)),
        columns: Math.min(TABLE_PICKER.columns, Math.max(1, size.columns + columnStep)),
      }
      setSize(next)
      rootRef.current?.querySelector(`[data-cell="${next.rows}-${next.columns}"]`)?.focus()
    }
  }

  const cells = []
  for (let row = 1; row <= TABLE_PICKER.rows; row += 1) {
    for (let column = 1; column <= TABLE_PICKER.columns; column += 1) {
      const chosen = row <= size.rows && column <= size.columns
      const current = row === size.rows && column === size.columns
      cells.push(
        <button
          key={`${row}-${column}`}
          type="button"
          className={`rich-text-editor__table-cell${chosen ? ' rich-text-editor__table-cell--chosen' : ''}`}
          aria-label={`${row} ${row === 1 ? 'row' : 'rows'} by ${column} ${column === 1 ? 'column' : 'columns'}`}
          tabIndex={current ? 0 : -1}
          data-cell={`${row}-${column}`}
          onMouseEnter={() => setSize({ rows: row, columns: column })}
          onFocus={() => setSize({ rows: row, columns: column })}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick({ rows: row, columns: column })}
        />,
      )
    }
  }

  return (
    <span ref={rootRef} className="rich-text-editor__table-picker" role="dialog" aria-label="Insert table" onKeyDown={handleKeyDown}>
      <span className="rich-text-editor__table-grid" style={{ gridTemplateColumns: `repeat(${TABLE_PICKER.columns}, 1fr)` }}>
        {cells}
      </span>
      <span className="rich-text-editor__table-size" aria-live="polite">
        {size.rows} × {size.columns} table
      </span>
    </span>
  )
}

export default EditorTablePicker
