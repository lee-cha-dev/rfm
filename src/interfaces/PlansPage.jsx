import ClinicContactSection from '../components/ClinicContactSection.jsx'
import InteriorPageHeader from '../components/InteriorPageHeader.jsx'
import PlanCoverageSection from '../components/PlanCoverageSection.jsx'
import PlanFinderSection from '../components/PlanFinderSection.jsx'
import { Layout } from '../components/base/index.js'
import { CLINIC_CONFIG } from '../config/clinic.js'

/**
 * Composes the dedicated membership-plans route from the shared interior
 * header, the plan finder, the agreement summary, and the existing clinic
 * contact panel.
 *
 * @returns {import('react').JSX.Element} The plans-page interface.
 * @author Lee Charles
 * @since 20261129
 * @company Lazy Software
 */
function PlansPage() {
  return (
    <Layout className="plans-page">
      <InteriorPageHeader {...CLINIC_CONFIG.pageContent.plans} />
      <PlanFinderSection clinic={CLINIC_CONFIG} />
      <PlanCoverageSection clinic={CLINIC_CONFIG} />
      <ClinicContactSection clinic={CLINIC_CONFIG} />
    </Layout>
  )
}

export default PlansPage
