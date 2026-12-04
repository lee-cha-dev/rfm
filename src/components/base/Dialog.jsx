import { useEffect, useRef } from 'react'
import './Dialog.css'

/**
 * Renders a native modal dialog controlled by the owning feature's state.
 * The browser's dialog element supplies focus containment, Escape handling,
 * and the inert background; this primitive only synchronizes `open` with
 * showModal/close and reports every dismissal through `onClose`.
 *
 * @param {object} props The dialog properties.
 * @param {boolean} props.open Whether the dialog is shown.
 * @param {() => void} props.onClose Called when the user dismisses the dialog.
 * @param {string} props.labelledBy The id of the visible dialog heading.
 * @param {string} [props.describedBy] The id of the dialog's description.
 * @param {import('react').ReactNode} props.children The dialog content.
 * @param {string} [props.className] An optional composition class.
 * @returns {import('react').JSX.Element} A native modal dialog.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function Dialog({ open, onClose, labelledBy, describedBy, children, className = '' }) {
  const dialogRef = useRef(null)
  const classes = ['dialog', className].filter(Boolean).join(' ')

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
    }
  }, [open])

  function handleClick(event) {
    // A click on the backdrop targets the dialog element itself.
    if (event.target === dialogRef.current) onClose()
  }

  return (
    <dialog
      ref={dialogRef}
      className={classes}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={handleClick}
    >
      <div className="dialog__panel">{open ? children : null}</div>
    </dialog>
  )
}

export default Dialog
