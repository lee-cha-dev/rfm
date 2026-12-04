const PATHS = Object.freeze({
  undo: 'M9 7 4 12l5 5M4 12h11a5 5 0 0 1 0 10h-3',
  redo: 'm15 7 5 5-5 5m5-5H9a5 5 0 0 0 0 10h3',
  bulletList: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  orderedList: 'M10 6h10M10 12h10M10 18h10M4 4.5h1.5V9M4 9h3M4 14.5c.5-.7 2.5-.9 2.5.5 0 1.2-2.5 1.8-2.5 3.5h2.8',
  indent: 'M4 6h16M10 12h10M10 18h10M4 10l3 2.5L4 15',
  outdent: 'M4 6h16M10 12h10M10 18h10M7 10l-3 2.5L7 15',
  alignLeft: 'M4 6h16M4 10h10M4 14h16M4 18h10',
  alignCenter: 'M4 6h16M7 10h10M4 14h16M7 18h10',
  alignRight: 'M4 6h16M10 10h10M4 14h16M10 18h10',
  alignJustify: 'M4 6h16M4 10h16M4 14h16M4 18h16',
  quote: 'M7 7h4v5c0 2.5-1.5 4-4 5M14 7h4v5c0 2.5-1.5 4-4 5',
  divider: 'M4 12h16M8 7h8M8 17h8',
  link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  unlink: 'M15.5 8.5l3 3a4 4 0 0 1 0 5.66M8.5 15.5l-3-3a4 4 0 0 1 0-5.66M4 4l16 16',
  clear: 'M6 6h12M12 6l-3 13M15 15l5 5M20 15l-5 5',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  collapse: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
})

/**
 * Renders one decorative stroke icon for the rich-text editor toolbar. The
 * owning button supplies the accessible name, so the icon is hidden from
 * assistive technology.
 *
 * @param {object} props The icon properties.
 * @param {keyof typeof PATHS} props.name The icon name.
 * @returns {import('react').JSX.Element} An inline SVG icon.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function EditorIcon({ name }) {
  return (
    <svg
      className="editor-icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

export default EditorIcon
