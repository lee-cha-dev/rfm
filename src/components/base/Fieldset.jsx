import './Fieldset.css'

/**
 * Renders a native fieldset whose legend names a group of related controls,
 * such as the blog's category checkboxes, so assistive technology announces
 * the group name with each control.
 *
 * @param {object} props The fieldset properties.
 * @param {import('react').ReactNode} props.legend The visible group name.
 * @param {import('react').ReactNode} props.children The grouped controls.
 * @param {string} [props.describedBy] An optional description identifier.
 * @param {string} [props.className] An optional composition class.
 * @returns {import('react').JSX.Element} A native fieldset.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function Fieldset({ legend, children, describedBy, className = '' }) {
  const classes = ['fieldset', className].filter(Boolean).join(' ')

  return (
    <fieldset className={classes} aria-describedby={describedBy}>
      <legend className="fieldset__legend">{legend}</legend>
      {children}
    </fieldset>
  )
}

export default Fieldset
