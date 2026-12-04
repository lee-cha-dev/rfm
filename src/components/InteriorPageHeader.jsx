import { Heading, Section, Shell, Text } from './base/index.js'
import './InteriorPageHeader.css'

/**
 * Opens dedicated routes with one branded heading treatment and a short,
 * page-specific introduction. Routed interfaces supply configuration-owned
 * copy while this component keeps the visual treatment consistent.
 *
 * @param {object} props The interior-page header properties.
 * @param {string} props.eyebrow The short page label.
 * @param {string} props.heading The route's unique level-one heading.
 * @param {string} [props.headingEmphasis] Optional heading text that receives the hero accent treatment.
 * @param {string} [props.lede] The concise page introduction.
 * @param {import('react').ReactNode} [props.children] Optional supporting content, such as a blog post's byline.
 * @returns {import('react').JSX.Element} The dedicated-page introduction.
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
function InteriorPageHeader({ eyebrow, heading, headingEmphasis, lede, children }) {
  const emphasisStart = headingEmphasis ? heading.indexOf(headingEmphasis) : -1
  const headingContent = emphasisStart >= 0
    ? (
        <>
          {heading.slice(0, emphasisStart)}
          <Text as="em" className="interior-page-header__emphasis">{headingEmphasis}</Text>
          {heading.slice(emphasisStart + headingEmphasis.length)}
        </>
      )
    : heading

  return (
    <Section ariaLabelledby="interior-page-heading" className="interior-page-header">
      <Shell className="interior-page-header__shell">
        <Text variant="eyebrow">{eyebrow}</Text>
        <Heading level={1} variant="display" id="interior-page-heading">
          {headingContent}
        </Heading>
        {lede ? <Text variant="lede" className="interior-page-header__lede">{lede}</Text> : null}
        {children}
      </Shell>
    </Section>
  )
}

export default InteriorPageHeader
