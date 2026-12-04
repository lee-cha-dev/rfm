import { useRef, useState } from 'react'
import Button from './Button.jsx'
import './FileDrop.css'

/**
 * A file picker that also accepts a file dragged onto it. The native file
 * input stays in the page (visually hidden) so keyboard and screen-reader
 * users reach it through the button, and the chosen file is handed over
 * immediately; the input is cleared so the same file can be chosen again.
 *
 * @param {object} props The picker properties.
 * @param {string} props.id The file input's id.
 * @param {string} props.buttonLabel The visible button text.
 * @param {string} [props.accept] The file types offered by the picker.
 * @param {(file: File) => void} props.onFile Called with the chosen or dropped file.
 * @param {boolean} [props.disabled] Whether choosing is unavailable (for example, while reading a file).
 * @param {string} [props.describedBy] The id of text that describes the picker.
 * @param {import('react').ReactNode} [props.children] Text shown beside the button (for example, "or drop a file here").
 * @param {string} [props.className] An optional composition class.
 * @returns {import('react').JSX.Element} The file picker.
 * @author Lee Charles
 * @since 20261204
 * @company Lazy Software
 */
function FileDrop({ id, buttonLabel, accept, onFile, disabled = false, describedBy, children, className = '' }) {
  const inputRef = useRef(null)
  const [over, setOver] = useState(false)
  const classes = ['file-drop', over ? 'file-drop--over' : '', disabled ? 'file-drop--disabled' : '', className].filter(Boolean).join(' ')

  function take(fileList) {
    const file = fileList?.[0]
    if (file && !disabled) onFile(file)
  }

  return (
    <div
      className={classes}
      onDragEnter={(event) => {
        event.preventDefault()
        if (!disabled) setOver(true)
      }}
      onDragOver={(event) => {
        event.preventDefault()
        event.dataTransfer.dropEffect = disabled ? 'none' : 'copy'
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOver(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        take(event.dataTransfer.files)
      }}
    >
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={accept}
        className="file-drop__input"
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        onChange={(event) => {
          take(event.target.files)
          event.target.value = ''
        }}
      />
      <Button variant="ghost" onClick={() => inputRef.current?.click()} disabled={disabled} ariaDescribedby={describedBy}>
        {buttonLabel}
      </Button>
      {children ? <span className="file-drop__text">{children}</span> : null}
    </div>
  )
}

export default FileDrop
