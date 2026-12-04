import './Article.css'

/**
 * Renders a native article for self-contained content such as a blog post
 * or a post preview card.
 *
 * @param {object} props The article properties.
 * @param {import('react').ReactNode} props.children The article content.
 * @param {string} [props.ariaLabelledby] The id of the article's heading.
 * @param {string} [props.className] An optional composition class.
 * @returns {import('react').JSX.Element} A native article.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function Article({ children, ariaLabelledby, className = '' }) {
  const classes = ['article', className].filter(Boolean).join(' ')

  return <article className={classes} aria-labelledby={ariaLabelledby}>{children}</article>
}

export default Article
