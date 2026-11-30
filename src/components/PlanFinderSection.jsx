import { useState } from 'react'
import { Button, Heading, Layout, List, Section, Shell, Text } from './base/index.js'
import './PlanFinderSection.css'

/**
 * Lets a visitor pick who the plan is for and shows the matching plans at
 * full size, then lists every plan side by side for comparison.
 *
 * @param {object} props The plan-finder properties.
 * @param {Readonly<object>} props.clinic The validated clinic configuration.
 * @returns {import('react').JSX.Element} The plan finder and comparison matrix.
 * @author Lee Charles
 * @since 20261129
 * @company Lazy Software
 */
function PlanFinderSection({ clinic }) {
  const { membership } = clinic
  const [activeGroupId, setActiveGroupId] = useState(membership.groups[0].id)
  const planById = new Map(membership.plans.map((plan) => [plan.id, plan]))
  const activeGroup = membership.groups.find((group) => group.id === activeGroupId) ?? membership.groups[0]

  return (
    <Section variant="flush" ariaLabel="Find a membership plan" className="plan-finder">
      <Shell>
        <Layout className="plan-finder__card">
          <Layout className="plan-finder__head">
            <Layout>
              <Text as="span" variant="kicker" className="plan-finder__kicker">Find your plan</Text>
              <Heading level={2} className="plan-finder__prompt">Who is the plan for?</Heading>
            </Layout>
            <Layout variant="actions" ariaLabel="Who the plan is for" className="plan-finder__choices">
              {membership.groups.map((group) => (
                <Button
                  variant="ghost"
                  ariaPressed={group.id === activeGroup.id}
                  onClick={() => setActiveGroupId(group.id)}
                  className="plan-finder__choice"
                  key={group.id}
                >
                  {group.label}
                </Button>
              ))}
            </Layout>
          </Layout>

          <List
            items={activeGroup.planIds.map((planId) => {
              const plan = planById.get(planId)

              return (
                <Layout className="plan-finder__result" key={plan.id}>
                  <Text as="span" variant="kicker" className="plan-finder__kicker">{plan.name}</Text>
                  <Heading level={3} className="plan-finder__audience">{plan.audience}</Heading>
                  <Text as="span" className="plan-finder__ages">{plan.ages}</Text>
                  <Text className="plan-finder__price">
                    <Text as="strong" className="plan-finder__amount">{plan.price}</Text>
                    <Text as="span" className="plan-finder__cadence">{membership.priceCadence}</Text>
                  </Text>
                </Layout>
              )
            })}
            ariaLabel={`${activeGroup.label} plans`}
            className="plan-finder__results"
          />

          <List
            items={membership.terms.map((term) => (
              <Layout className="plan-finder__term" key={term.id}>
                <Text as="span" variant="kicker" className="plan-finder__kicker">{term.label}</Text>
                <Text as="span" className="plan-finder__term-value">{term.value}</Text>
              </Layout>
            ))}
            ariaLabel="Terms shared by every plan"
            className="plan-finder__terms"
          />
        </Layout>

        <Layout className="plan-finder__copy">
          <Text variant="eyebrow">Compare</Text>
          <Heading level={2}>Every plan, side by side.</Heading>
          <Text variant="lede" className="plan-finder__coverage">{membership.coverage}</Text>
        </Layout>

        <Layout className="plan-finder__matrix">
          <Layout className="plan-finder__matrix-head">
            <Text as="span">All plans</Text>
            <Text as="span">Monthly fee</Text>
          </Layout>
          <List
            items={membership.plans.map((plan) => (
              <Layout variant="row" className="plan-finder__cell" key={plan.id}>
                <Layout>
                  <Text as="strong" className="plan-finder__cell-name">{plan.name}</Text>
                  <Text as="span" className="plan-finder__cell-audience">
                    {plan.audience} · {plan.ages}
                  </Text>
                </Layout>
                <Text as="span" className="plan-finder__cell-price">{plan.price}</Text>
              </Layout>
            ))}
            ariaLabel="All membership plans"
            className="plan-finder__matrix-list"
          />
          <Text className="plan-finder__matrix-legend">
            <Text as="span" className="plan-finder__legend-mark">+</Text>
            {membership.registrationFee.summary}
          </Text>
        </Layout>
        {membership.footnote
          ? <Text variant="note" className="plan-finder__footnote">{membership.footnote}</Text>
          : null}
      </Shell>
    </Section>
  )
}

export default PlanFinderSection
