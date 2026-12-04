import { useState } from 'react'
import { Button, Fieldset, FormField, Layout, Section, Shell, Text } from './base/index.js'
import { readCategoriesOpen, writeCategoriesOpen } from '../utils/blogViewStore.js'
import './BlogFilters.css'

/**
 * Renders the blog's search box and category checkboxes at the top of the
 * index. State is owned by the blog interface (and mirrored in the URL) so
 * the directory below can react to the same filters. The category list is
 * collapsed by default to leave room for results; its heading toggles it and
 * the reader's choice is remembered on this browser.
 *
 * @param {object} props The filter properties.
 * @param {string} props.query The current search text.
 * @param {readonly string[]} props.selectedCategories The checked category slugs.
 * @param {readonly {slug: string, name: string, postCount: number}[]} props.categories Available categories.
 * @param {(query: string) => void} props.onQueryChange Search-text callback.
 * @param {(slug: string, checked: boolean) => void} props.onCategoryToggle Checkbox callback.
 * @param {(slugs: string[]) => void} props.onCategoriesChange Bulk category callback.
 * @param {() => void} props.onClear Clears every filter.
 * @param {string} props.resultSummary The live result-count message.
 * @returns {import('react').JSX.Element} The blog filter bar.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function BlogFilters({
  query,
  selectedCategories,
  categories,
  onQueryChange,
  onCategoryToggle,
  onCategoriesChange,
  onClear,
  resultSummary,
}) {
  const hasFilters = Boolean(query.trim()) || selectedCategories.length > 0
  const allSelected = categories.length > 0 && selectedCategories.length === categories.length
  const [categoriesOpen, setCategoriesOpen] = useState(readCategoriesOpen)

  const toggleCategories = () => {
    const next = !categoriesOpen
    setCategoriesOpen(next)
    writeCategoriesOpen(next)
  }

  return (
    <Section variant="flush" ariaLabel="Search and filter posts" className="blog-filters">
      <Shell>
        <Layout className="blog-filters__card">
          <FormField
            id="blog-search"
            label="Search posts"
            control="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Search by topic, title, or keyword"
            autoComplete="off"
            className="blog-filters__search"
          />
          {categories.length > 0 ? (
            <Fieldset
              legend={(
                <>
                  <Button
                    variant="text"
                    className="blog-filters__toggle"
                    ariaExpanded={categoriesOpen}
                    ariaControls={categoriesOpen ? 'blog-categories-panel' : undefined}
                    onClick={toggleCategories}
                  >
                    Categories
                  </Button>
                  {selectedCategories.length > 0 ? (
                    <Text as="span" variant="note" className="blog-filters__selected-count">
                      {selectedCategories.length} selected
                    </Text>
                  ) : null}
                </>
              )}
              describedBy={categoriesOpen ? 'blog-categories-hint' : undefined}
              className="blog-filters__categories"
            >
              {categoriesOpen ? (
                <Layout id="blog-categories-panel" className="blog-filters__panel">
                  <Text variant="note" id="blog-categories-hint" className="blog-filters__hint">
                    Leave every box unchecked to see all posts, or check one or more categories.
                  </Text>
                  <Layout className="blog-filters__options">
                    {categories.map((category) => (
                      <FormField
                        key={category.slug}
                        id={`blog-category-${category.slug}`}
                        name="category"
                        control="checkbox"
                        value={category.slug}
                        label={`${category.name} (${category.postCount})`}
                        checked={selectedCategories.includes(category.slug)}
                        onChange={(event) => onCategoryToggle(category.slug, event.target.checked)}
                        className="blog-filters__option"
                      />
                    ))}
                  </Layout>
                  <Layout variant="actions" className="blog-filters__bulk">
                    <Button
                      variant="text"
                      disabled={allSelected}
                      onClick={() => onCategoriesChange(categories.map((category) => category.slug))}
                    >
                      Select all
                    </Button>
                    <Button
                      variant="text"
                      disabled={selectedCategories.length === 0}
                      onClick={() => onCategoriesChange([])}
                    >
                      Clear categories
                    </Button>
                  </Layout>
                </Layout>
              ) : null}
            </Fieldset>
          ) : null}
          <Layout variant="row" className="blog-filters__status">
            <Text as="span" variant="note" role="status" ariaLive="polite" className="blog-filters__summary">
              {resultSummary}
            </Text>
            {hasFilters ? <Button variant="ghost" onClick={onClear}>Clear all filters</Button> : null}
          </Layout>
        </Layout>
      </Shell>
    </Section>
  )
}

export default BlogFilters
