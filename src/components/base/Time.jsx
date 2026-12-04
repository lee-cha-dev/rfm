/**
 * Renders a machine-readable date inside a native time element.
 *
 * @param {object} props The time properties.
 * @param {string} props.dateTime The ISO 8601 timestamp.
 * @param {import('react').ReactNode} props.children The human-readable date.
 * @param {string} [props.className] An optional composition class.
 * @returns {import('react').JSX.Element} A native time element.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function Time({ dateTime, children, className = '' }) {
  return <time className={className || undefined} dateTime={dateTime}>{children}</time>
}

export default Time
