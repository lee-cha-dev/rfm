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
  // Insert
  picture: 'M4 5h16v14H4zM4 16l4.5-4.5 3.5 3.5 3-3 5 5M8.5 9h.01',
  table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14M15 5v14',
  // Table tools
  rowAbove: 'M4 12h16v8H4zM12 12v8M12 3v6M9 6h6',
  rowBelow: 'M4 4h16v8H4zM12 4v8M12 15v6M9 18h6',
  columnLeft: 'M12 4h8v16h-8zM12 12h8M3 12h6M6 9v6',
  columnRight: 'M4 4h8v16H4zM4 12h8M15 12h6M18 9v6',
  deleteRow: 'M3 8h18v8H3zM10 10l4 4M14 10l-4 4',
  deleteColumn: 'M8 3h8v18H8zM10 10l4 4M14 10l-4 4',
  mergeCells: 'M4 6h16v12H4zM12 6v2.5M12 15.5V18M6.5 12H10M8.5 10.5 10 12l-1.5 1.5M17.5 12H14M15.5 10.5 14 12l1.5 1.5',
  splitCell: 'M4 6h16v12H4zM12 6v12M10 12H6.5M8 10.5 6.5 12 8 13.5M14 12h3.5M16 10.5l1.5 1.5-1.5 1.5',
  headerRow: 'M4 5h16v14H4zM4 10h16M10 10v9M15 10v9M6 7.5h12',
  headerColumn: 'M4 5h16v14H4zM9 5v14M9 10h11M9 14.5h11M6.5 7v10',
  bandedRows: 'M4 5h16v14H4zM4 9.7h16M4 14.3h16M6.5 12h11',
  cellTop: 'M4 4h16M12 20V9M8 12.5l4-4 4 4',
  cellMiddle: 'M4 12h16M12 3v5M10 6l2 2 2-2M12 21v-5M10 18l2-2 2 2',
  cellBottom: 'M4 20h16M12 4v11M8 11.5l4 4 4-4',
  distributeColumns: 'M4 5v14M20 5v14M12 5v14M6.5 12h3M14.5 12h3',
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10 10.5v5M14 10.5v5',
  // Picture tools
  pictureLeft: 'M4 5v14M8 8h8v8H8z',
  pictureCenter: 'M12 4v2M12 18v2M7 8h10v8H7z',
  pictureRight: 'M20 5v14M8 8h8v8H8z',
  wrapText: 'M4 5h7v7H4zM14 6h6M14 10h6M4 15h16M4 19h16',
  caption: 'M5 5h14v9H5zM7 18h10',
  replace: 'M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4',
  crop: 'M7 3v14h14M3 7h14v14',
  rotate: 'M19 12a7 7 0 1 1-2.5-5.4M19 6v4h-4',
  rotateLeft: 'M5 12a7 7 0 1 0 2.5-5.4M5 6v4h4',
  flip: 'M12 4v16M9 7l-5 5 5 5zM15 7l5 5-5 5',
  flipVertical: 'M4 12h16M7 9l5-5 5 5zM7 15l5 5 5-5',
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
