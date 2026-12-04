import { Heading, Layout, Section, Text } from './base/index.js'
import './AdminPanel.css'

/**
 * Frames one blog-admin panel with the page's level-one heading, a short
 * description, optional header actions, and the panel body. Admin panels
 * share it so New Blog, Blogs, and Blog Settings read as one tool.
 *
 * @param {object} props The panel properties.
 * @param {string} props.eyebrow The short panel label.
 * @param {string} props.heading The panel's level-one heading.
 * @param {string} [props.description] A one-sentence panel description.
 * @param {import('react').ReactNode} [props.actions] Header actions.
 * @param {import('react').ReactNode} props.children The panel body.
 * @param {boolean} [props.compact] Use a slim header so the editor gets the space.
 * @returns {import('react').JSX.Element} An admin panel.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
function AdminPanel({ eyebrow, heading, description, actions, children, compact = false }) {
  return (
    <Section variant="flush" ariaLabelledby="admin-panel-heading" className={`admin-panel${compact ? ' admin-panel--compact' : ''}`}>
      <Layout className="admin-panel__header">
        <Layout className="admin-panel__titles">
          <Text variant="eyebrow">{eyebrow}</Text>
          <Heading level={1} id="admin-panel-heading" className="admin-panel__heading">{heading}</Heading>
          {description ? <Text className="admin-panel__description">{description}</Text> : null}
        </Layout>
        {actions ? <Layout variant="actions" className="admin-panel__actions">{actions}</Layout> : null}
      </Layout>
      {children}
    </Section>
  )
}

export default AdminPanel
