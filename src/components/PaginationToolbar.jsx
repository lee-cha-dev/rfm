import { Button, Layout, Text } from './base/index.js'
import './PaginationToolbar.css'

/**
 * Reusable bottom pagination toolbar for data lists. Renders nothing when all
 * items fit on a single page (i.e. totalItems <= pageSize).
 *
 * @param {object} props Toolbar properties.
 * @param {number} props.page Current 1-based page number.
 * @param {number} props.pageSize Maximum items per page.
 * @param {number} props.totalItems Total number of items in the list.
 * @param {string} [props.itemLabel] Plural noun for the items (e.g. "posts").
 * @param {(nextPage: number) => void} props.onPageChange Called with the next page number.
 * @returns {import('react').JSX.Element|null} The pagination toolbar, or null when not needed.
 * @author Lee Charles
 * @since 20261208
 * @company Lazy Software
 */
function PaginationToolbar({ page, pageSize, totalItems, itemLabel = 'items', onPageChange }) {
  if (totalItems <= pageSize) return null

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize))
  const safePage = Math.min(Math.max(1, page), totalPages)
  const start = (safePage - 1) * pageSize + 1
  const end = Math.min(safePage * pageSize, totalItems)

  return (
    <Layout variant="row" className="pagination-toolbar" ariaLabel="Pagination">
      <Text as="span" variant="note" className="pagination-toolbar__summary">
        Showing {start.toLocaleString()}–{end.toLocaleString()} of {totalItems.toLocaleString()} {itemLabel}
      </Text>
      <Layout variant="row" className="pagination-toolbar__controls">
        <Button
          variant="ghost"
          className="pagination-toolbar__btn"
          disabled={safePage <= 1}
          onClick={() => onPageChange(1)}
          ariaLabel="First page"
        >
          First
        </Button>
        <Button
          variant="ghost"
          className="pagination-toolbar__btn"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          ariaLabel="Previous page"
        >
          Previous
        </Button>
        <Text as="span" variant="note" className="pagination-toolbar__page">
          Page {safePage} of {totalPages}
        </Text>
        <Button
          variant="ghost"
          className="pagination-toolbar__btn"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          ariaLabel="Next page"
        >
          Next
        </Button>
        <Button
          variant="ghost"
          className="pagination-toolbar__btn"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(totalPages)}
          ariaLabel="Last page"
        >
          Last
        </Button>
      </Layout>
    </Layout>
  )
}

export default PaginationToolbar
