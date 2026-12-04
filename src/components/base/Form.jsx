import { useEffect, useLayoutEffect, useRef } from 'react'
import './Form.css'

/**
 * Renders a native form around base-owned fields and actions.
 * Submission behavior is supplied by the owning contact feature so this
 * primitive remains stateless and reusable on the later contact route.
 *
 * @param {object} props The form properties.
 * @param {import('react').ReactNode} props.children The form fields and actions.
 * @param {(event: import('react').FormEvent<HTMLFormElement>) => void} [props.onSubmit] The submit callback.
 * @param {string} [props.ariaLabel] An accessible name when no visible heading labels the form.
 * @param {boolean} [props.noValidate] Whether feature-owned validation replaces browser messages.
 * @param {string} [props.className] An optional composition class.
 * @param {import('react').Ref<HTMLFormElement>} [props.elementRef] An optional native-form ref.
 * @returns {import('react').JSX.Element} A native form.
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
export function Form({ children, onSubmit, ariaLabel, noValidate = false, elementRef, className = '' }) {
  const classes = ['form', className].filter(Boolean).join(' ')

  return <form ref={elementRef} className={classes} onSubmit={onSubmit} aria-label={ariaLabel} noValidate={noValidate}>{children}</form>
}

/**
 * Renders one labeled text, telephone, email, search, number, checkbox,
 * select, or textarea control. Pairing label and control in one primitive
 * guarantees an accessible name and prevents duplicated native form markup in
 * contact, blog-filter, and blog-admin features.
 *
 * @param {object} props The field properties.
 * @param {string} props.id The label/control association identifier.
 * @param {string} props.label The visible accessible label.
 * @param {string} [props.name] The submitted field name.
 * @param {'text'|'tel'|'email'|'search'|'number'|'date'|'time'|'checkbox'|'select'|'textarea'} [props.control] The control kind.
 * @param {readonly (string|{value: string, label: string})[]} [props.options] Select choices.
 * @param {string} [props.autoComplete] The browser autocomplete token.
 * @param {boolean} [props.required] Whether a value is required.
 * @param {string} [props.hint] Optional descriptive guidance.
 * @param {string} [props.value] A controlled field value.
 * @param {(event: import('react').ChangeEvent<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>) => void} [props.onChange] A controlled value callback.
 * @param {string} [props.error] A validation message.
 * @param {boolean} [props.checked] A controlled checkbox state.
 * @param {string} [props.placeholder] Example text for empty text-like controls.
 * @param {number} [props.maxLength] The maximum accepted length.
 * @param {number} [props.min] The minimum number value.
 * @param {number} [props.max] The maximum number value.
 * @param {boolean} [props.disabled] Whether the control is unavailable.
 * @param {(event: import('react').KeyboardEvent) => void} [props.onKeyDown] A keyboard handler for text-like controls.
 * @param {boolean} [props.hideLabel] Keep the label for assistive technology but hide it visually.
 * @param {boolean} [props.indeterminate] Show a checkbox as partly selected, as in a select-all box.
 * @param {boolean} [props.autoGrow] Grow a textarea to fit its text instead of scrolling.
 * @param {number} [props.rows] The textarea's starting row count.
 * @param {number|string} [props.step] The step for number and time controls (seconds for time).
 * @param {string} [props.className] An optional composition class.
 * @returns {import('react').JSX.Element} A labeled native form control.
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
export function FormField({
  id,
  label,
  name = id,
  control = 'text',
  options = [],
  autoComplete,
  required = false,
  hint,
  value,
  onChange,
  error,
  checked,
  placeholder,
  maxLength,
  min,
  max,
  disabled,
  onKeyDown,
  hideLabel = false,
  indeterminate = false,
  autoGrow = false,
  rows,
  step,
  className = '',
}) {
  const checkboxRef = useRef(null)
  const textareaRef = useRef(null)

  useLayoutEffect(() => {
    const textarea = textareaRef.current
    if (!autoGrow || !textarea) return
    textarea.style.height = 'auto'
    textarea.style.height = `${textarea.scrollHeight}px`
  }, [autoGrow, value])

  useEffect(() => {
    if (checkboxRef.current) checkboxRef.current.indeterminate = indeterminate
  }, [indeterminate])

  const supportedControls = ['text', 'tel', 'email', 'search', 'number', 'date', 'time', 'checkbox', 'select', 'textarea']
  const safeControl = supportedControls.includes(control) ? control : 'text'
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  const classes = [
    'form__field',
    safeControl === 'checkbox' ? 'form__field--checkbox' : '',
    className,
  ].filter(Boolean).join(' ')
  let controlElement

  if (safeControl === 'select') {
    controlElement = (
      <select
        id={id}
        name={name}
        required={required}
        autoComplete={autoComplete}
        value={value}
        onChange={onChange}
        aria-describedby={describedBy}
        aria-invalid={error ? 'true' : undefined}
      >
        {options.map((option) => {
          const value = typeof option === 'string' ? option : option.value
          const optionLabel = typeof option === 'string' ? option : option.label
          return <option key={value} value={value}>{optionLabel}</option>
        })}
      </select>
    )
  } else if (safeControl === 'textarea') {
    controlElement = (
      <textarea
        ref={textareaRef}
        rows={rows}
        id={id}
        name={name}
        required={required}
        autoComplete={autoComplete}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        maxLength={maxLength}
        disabled={disabled}
        onKeyDown={onKeyDown}
        aria-describedby={describedBy}
        aria-invalid={error ? 'true' : undefined}
      />
    )
  } else if (safeControl === 'checkbox') {
    return (
      <div className={classes}>
        <input
          ref={checkboxRef}
          id={id}
          name={name}
          type="checkbox"
          value={value}
          checked={checked}
          onChange={onChange}
          disabled={disabled}
          aria-describedby={describedBy}
        />
        <label htmlFor={id} className={hideLabel ? 'form__label--hidden' : undefined}>{label}</label>
        {hint ? <span className="form__hint" id={hintId}>{hint}</span> : null}
      </div>
    )
  } else {
    controlElement = (
      <input
        id={id}
        name={name}
        type={safeControl}
        inputMode={safeControl === 'tel' || safeControl === 'email' ? safeControl : undefined}
        autoComplete={autoComplete}
        required={required}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        maxLength={maxLength}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onKeyDown={onKeyDown}
        aria-describedby={describedBy}
        aria-invalid={error ? 'true' : undefined}
      />
    )
  }

  return (
    <div className={classes}>
      <label htmlFor={id} className={hideLabel ? 'form__label--hidden' : undefined}>{label}</label>
      {controlElement}
      {hint ? <span className="form__hint" id={hintId}>{hint}</span> : null}
      {error ? <span className="form__error" id={errorId} role="alert">{error}</span> : null}
    </div>
  )
}
