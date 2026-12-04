import { Heading, Layout, List, Section, Shell, Text } from './base/index.js'
import './PlanCoverageSection.css'

/**
 * Summarizes what the signed membership agreement means for a patient: what
 * the monthly fee includes, what is charged separately, and the terms worth
 * knowing before committing to a plan.
 *
 * @param {object} props The plan-coverage properties.
 * @param {Readonly<object>} props.clinic The validated clinic configuration.
 * @returns {import('react').JSX.Element} The agreement summary section.
 * @author Lee Charles
 * @since 20261129
 * @company Lazy Software
 */
function PlanCoverageSection({ clinic }) {
  const content = clinic.membershipAgreement

  return (
    <Section ariaLabelledby="plan-coverage-heading" className="plan-coverage">
      <Shell>
        <Layout variant="grid" className="plan-coverage__grid">
          <Layout className="plan-coverage__copy">
            <Text variant="eyebrow">{content.eyebrow}</Text>
            <Heading level={2} id="plan-coverage-heading">{content.heading}</Heading>
            <Text variant="lede" className="plan-coverage__lede">{content.lede}</Text>
          </Layout>

          <Layout className="plan-coverage__lists">
            {content.lists.map((list) => (
              <Layout className={`plan-coverage__panel plan-coverage__panel--${list.id}`} key={list.id}>
                <Layout className="plan-coverage__panel-head">
                  <Heading level={3} className="plan-coverage__panel-label">{list.label}</Heading>
                  <Text as="span" className="plan-coverage__panel-note">{list.note}</Text>
                </Layout>
                <List items={list.items} ariaLabel={list.label} className="plan-coverage__items" />
              </Layout>
            ))}
          </Layout>
        </Layout>

        <Layout className="plan-coverage__know">
          <Heading level={3} className="plan-coverage__know-label">{content.notesLabel}</Heading>
          <List
            items={content.notes.map((note) => (
              <Layout className="plan-coverage__note" key={note.id}>
                <Heading level={4} className="plan-coverage__note-title">{note.title}</Heading>
                <List items={note.points} ariaLabel={note.title} className="plan-coverage__points" />
              </Layout>
            ))}
            ariaLabel={content.notesLabel}
            className="plan-coverage__notes"
          />
        </Layout>
      </Shell>
    </Section>
  )
}

export default PlanCoverageSection
