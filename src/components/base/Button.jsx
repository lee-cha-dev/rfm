import './Button.css'

/**
 * Renders a native button for form and locally controlled interface actions.
 * Its variants mirror the primary, ghost, and menu controls present in the POC,
 * plus a text treatment matching the text link for low-emphasis actions.
 *
 * @param {object} props The button properties.
 * @param {import('react').ReactNode} props.children The button content.
 * @param {'primary'|'ghost'|'menu'|'text'} [props.variant] The visual treatment.
 * @param {'button'|'submit'|'reset'} [props.type] The native button behavior.
 * @param {() => void} [props.onClick] The local action callback.
 * @param {boolean} [props.disabled] Whether interaction is unavailable.
 * @param {string} [props.ariaLabel] An accessible name for icon-only controls.
 * @param {boolean} [props.ariaExpanded] A controlled-region state.
 * @param {boolean} [props.ariaPressed] A toggle-button selection state.
 * @param {string} [props.ariaControls] The controlled region identifier.
 * @param {(event: import('react').KeyboardEvent<HTMLButtonElement>) => void} [props.onKeyDown] A keyboard handler.
 * @param {import('react').Ref<HTMLButtonElement>} [props.elementRef] An optional native-button ref.
 * @param {string} [props.ariaDescribedby] An optional description identifier.
 * @param {string} [props.className] An optional composition class.
 * @returns {import('react').JSX.Element} A native button.
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
function Button({
  children,
  variant = 'primary',
  type = 'button',
  onClick,
  disabled = false,
  ariaLabel,
  ariaExpanded,
  ariaPressed,
  ariaControls,
  onKeyDown,
  elementRef,
  ariaDescribedby,
  className = '',
}) {
  const supportedVariants = ['primary', 'ghost', 'menu', 'text']
  const safeVariant = supportedVariants.includes(variant) ? variant : 'primary'
  const classes = ['button', `button--${safeVariant}`, className].filter(Boolean).join(' ')

  return (
    <button
      ref={elementRef}
      className={classes}
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      aria-pressed={ariaPressed}
      aria-controls={ariaControls}
      aria-describedby={ariaDescribedby}
      onKeyDown={onKeyDown}
    >
      {children}
    </button>
  )
}

export default Button
