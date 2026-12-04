import {ASSETS} from './assets.js'

/**
 * @typedef {object} ClinicLink
 * @property {string} id Stable link identifier.
 * @property {string} label Visible link label.
 * @property {string} href Route, fragment, or external destination.
 * @property {boolean} [external] Whether the link opens in a new browsing context.
 */

/**
 * @typedef {object} ClinicHoursEntry
 * @property {number} dayIndex JavaScript weekday index, Sunday through Saturday.
 * @property {string} day Display weekday name.
 * @property {string} hours Display hours or "Closed".
 */

/**
 * @typedef {object} ClinicConfig
 * @property {{name: string, tagline: readonly string[]}} brand Clinic identity.
 * @property {{primary: readonly ClinicLink[], footer: readonly ClinicLink[], portal: ClinicLink}} navigation Shared links.
 * @property {{phone: {display: string, href: string}, address: {display: string, mapsQuery: string}}} contact Public contact details.
 * @property {{about: object, services: object, insurance: object, hours: object, faq: object, contact: object}} homeSections Home-page section copy and media choices.
 * @property {{about: object, plans: object, blog: object, faq: object, privacy: object}} pageContent Dedicated-route introduction, blog sign-in, and privacy-resource copy.
 * @property {readonly ClinicHoursEntry[]} weeklyHours Seven daily schedule entries.
 * @property {readonly {id: string, label: string, items: readonly string[]}[]} services Service groups.
 * @property {readonly {name: string, currentlyAccepting: boolean}[]} insuranceCarriers Carrier names with current acceptance status.
 * @property {{coverage: string, footnote: string, priceCadence: string, registrationFee: {summary: string, note: string}, terms: readonly {id: string, label: string, value: string}[], plans: readonly {id: string, name: string, audience: string, ages: string, price: string}[], groups: readonly {id: string, label: string, planIds: readonly string[]}[]}} membership Monthly membership plans and shared terms.
 * @property {{eyebrow: string, heading: string, lede: string, lists: readonly {id: string, label: string, note: string, items: readonly string[]}[], notesLabel: string, notes: readonly {id: string, title: string, points: readonly string[]}[]}} membershipAgreement Patient-facing summary of the signed membership agreement.
 * @property {readonly {id: string, question: string, answer: string}[]} faqs Patient questions.
 * @property {readonly {id: string, label: string, faqIds: readonly string[]}[]} faqCategories Patient-question groups.
 * @property {{reviewDate: string, fields: Record<string, 'confirmed'|'unresolved'>}} verification Owner-review state for release-sensitive content.
 * @property {typeof ASSETS} assets Runtime image metadata.
 */

export const VERIFICATION_FIELDS = [
    'phone',
    'address',
    'weeklyHours',
    'insuranceCarriers',
    'newPatientStatus',
    'portalUrl',
    'directionsBehavior',
    'clinicalClaims',
    'privacyLanguage',
    'destinationLinks',
]

const ABOUT_LINK = {id: 'about', label: 'About', href: '/about'}
const PLANS_LINK = {id: 'plans', label: 'Plans', href: '/plans'}
const BLOG_LINK = {id: 'blog', label: 'Blog', href: '/blog'}
const FAQ_LINK = {id: 'faq', label: 'FAQ', href: '/faq'}
const PRIVACY_LINK = {id: 'privacy', label: 'Privacy', href: '/privacy'}

const PRIMARY_NAVIGATION = [ABOUT_LINK, PLANS_LINK, BLOG_LINK, FAQ_LINK, PRIVACY_LINK]

const PORTAL_LINK = {
    id: 'portal',
    label: 'Schedule Appointment',
    href: 'https://d2oe0ra32qx05a.cloudfront.net/?practiceKey=k_1_116065',
    external: true,
}

/** @type {ClinicConfig} */
const DEFAULTS = {
    brand: {
        name: "Ro's Family Clinic",
        tagline: ['Your Health.', 'Your Story.', 'Our Focus.'],
    },
    navigation: {
        primary: PRIMARY_NAVIGATION,
        footer: [
            ABOUT_LINK,
            PLANS_LINK,
            BLOG_LINK,
            FAQ_LINK,
            PRIVACY_LINK,
            PORTAL_LINK,
        ],
        portal: PORTAL_LINK,
    },
    contact: {
        phone: {display: '(501) 813-0879', href: '+15018130879'},
        address: {
            display: "1898 Hunter's Ridge, Fayetteville, AR 72701",
            mapsQuery: "1898 Hunter's Ridge, Fayetteville, AR 72701",
        },
    },
    homeSections: {
        about: {
            eyebrow: 'Your family clinic in Fayetteville',
            heading: 'Your story belongs in this room.',
            lede: 'The appointment begins with listening.'
                + ' Tell us what changed, what you have tried, what worries you,'
                + ' and what you need from the visit.',
            body: 'A family clinic works best when care builds over time.'
                + ' Seeing the same clinic for a wellness visit or a stubborn cough'
                + ' helps put today’s concern in context.'
                + ' So do the questions that come up between visits.',
            quote: '“Your Health. Your Story. Our Focus.” means we listen before we make a plan.',
            link: {id: 'meet-practice', label: 'Meet the practice →', href: '/about'},
            photos: [
                {
                    id: 'clinic-front',
                    assetKey: 'clinicFront',
                    alt: 'Exterior view of the clinic entrance',
                },
                {
                    id: 'waiting-room',
                    assetKey: 'waitingRoom',
                    alt: 'Warm seating area inside the clinic',
                },
            ],
        },
        services: {
            eyebrow: 'How we care for you',
            heading: 'Care through every stage of life.',
            lede: 'Come in for routine care or an illness that caught you off guard.'
                + ' We also help manage conditions that need attention over time,'
                + ' with a plan built for the life you are actually living.',
        },
        insurance: {
            eyebrow: 'Insurances Accepted',
            heading: 'We take most major insurance carriers.',
            lede: "Don't see yours? Call the office and we'll verify your coverage before you book.",
            matrixLabel: 'Accepted Insurances',
            matrixNote: 'Coverage varies by plan',
            membership: {
                kicker: 'No insurance? High deductible?',
                title: 'Become a member.',
                action: 'See plans',
                href: '/plans',
            },
        },
        hours: {
            eyebrow: 'Hours & location',
            heading: 'Plan your visit.',
            body: 'Check the schedule before you plan the drive to our Fayetteville clinic.'
                + ' Around holidays or bad-weather days, please call before heading over.',
            scheduleLabel: 'Clinic hours',
            scheduleNote: 'Hours are subject to change.',
            directionsLabel: 'Get directions',
            contactLabel: 'Contact clinic',
        },
        faq: {
            eyebrow: 'Before your visit',
            heading: 'A few things patients ask us.',
            lede: 'Appointments come with practical questions.'
                + ' Check these answers before you grab your keys,'
                + ' then visit the full FAQ page when you need more detail.',
            link: {id: 'all-questions', label: 'View all patient questions →', href: '/faq'},
        },
        contact: {
            eyebrow: 'Contact Us',
            heading: 'Need to reach the clinic?',
            body: 'For appointments, click the schedule appointment link. ' +
                'Use the secure Patient Portal for medical questions or private details.',
        },
    },
    pageContent: {
        about: {
            eyebrow: 'Our mission',
            heading: 'Your Health. Your Story. Our Focus.',
            lede: 'We give each patient time to be heard and explain their care in simple terms.',
            mission: {
                heading: 'Mission Statement',
                body: 'Ro’s Family Clinic provides fast, accessible, and affordable family clinic'
                    + ' care through a transparent, patient-first model.'
                    + ' We eliminate the barriers - financial, geographic, and administrative —'
                    + ' that prevent Arkansans from getting the care they need,'
                    + ' regardless of insurance status.',
            },
            vision: {
                heading: 'Vision Statement',
                body: 'To transform healthcare access across Arkansas by making quality medical care'
                    + ' simple, transparent, and available to everyone,'
                    + ' regardless of their insurance status, location, or economic circumstances.',
            },
            coreValues: {
                heading: 'Core Values',
                items: [
                    {
                        id: 'transparency',
                        name: 'Transparency',
                        description: 'Patients know what care costs before they receive it.'
                            + ' Upfront pricing eliminates surprise bills and hidden fees for self-pay'
                            + ' and membership patients, while insured patients receive clear'
                            + ' communication about their coverage and out-of-pocket responsibilities.',
                    },
                    {
                        id: 'accessibility',
                        name: 'Accessibility',
                        description: 'Healthcare should be available when and where patients need it.'
                            + ' By accepting both insured and uninsured patients, and by building a'
                            + ' membership model that makes primary care affordable for those without'
                            + ' coverage, we ensure that no Arkansan is turned away at the door.',
                    },
                    {
                        id: 'quality',
                        name: 'Quality',
                        description: 'Affordable care is never compromised care.'
                            + ' All clinical services are delivered by licensed, certified Nurse'
                            + ' Practitioners providing evidence-based care.',
                    },
                    {
                        id: 'patient-first',
                        name: 'Patient-First',
                        description: 'Every operational, staffing, and financial decision is evaluated'
                            + ' through the lens of the patient experience and outcome.',
                    },
                    {
                        id: 'simplicity',
                        name: 'Simplicity',
                        description: 'We design our processes to reduce friction: straightforward'
                            + ' scheduling, clear payment options, and efficient workflows'
                            + ' that respect patients’ time.',
                    },
                ],
            },
        },
        plans: {
            eyebrow: 'Membership plans',
            heading: 'Simple plans. Upfront pricing.',
            headingEmphasis: 'Upfront pricing.',
            lede: 'Choose the monthly membership that fits your household.'
                + ' Every plan has one flat monthly fee and a one time $10 per person registration fee.',
        },
        blog: {
            eyebrow: 'Clinic blog',
            heading: 'Notes on everyday health.',
            lede: 'Practical guidance, clinic updates, and seasonal reminders'
                + ' from the Ro’s Family Clinic care team.',
            adminSignIn: {
                heading: 'Blog administrator & author sign-in',
                notice: 'This sign-in is only for Ro’s Family Clinic blog administrators'
                    + ' and authors. Patients and visitors do not need an account to read'
                    + ' the blog.',
                restriction: 'Only pre-approved clinic Google accounts can sign in.'
                    + ' Every other account is denied.',
                patientNotice: 'Patients never need to sign in here. To book a visit, use',
            },
        },
        faq: {
            eyebrow: 'Patient questions',
            heading: 'Frequently asked questions.',
            lede: 'Start here for first-visit guidance, portal access,'
                + ' and the insurance information currently available in this preview.',
        },
        privacy: {
            eyebrow: 'Privacy',
            heading: 'Privacy, the portal, and your records.',
            lede: 'Tebra runs the patient portal.'
                + ' Its policies cover information handled inside that platform;'
                + ' the clinic’s own Notice of Privacy Practices covers how the practice may use'
                + ' and share protected health information.',
            websiteNotice: 'This website does not provide a public contact form.'
                + ' Call the clinic for appointments, and use the secure Patient Portal'
                + ' for medical questions or private details.',
            portalNotice: 'Use the Tebra Patient Portal for patient communication.'
                + ' Tebra says information provided through its platform may be protected health'
                + ' information and is handled under federal and state law plus its agreement'
                + ' with the healthcare provider.',
            clinicNotice: 'Ro’s Family Clinic has not supplied its approved Notice of Privacy'
                + ' Practices for this preview.'
                + ' HHS requires a HIPAA-covered provider with a website to post its current notice'
                + ' there, so this page cannot stand in for the clinic’s signed policy.',
            resources: [
                {
                    id: 'tebra-platform-privacy',
                    label: 'Tebra Platform Privacy Policy',
                    href: 'https://www.tebra.com/platform-privacy-policy',
                    description: 'Covers the EHR, Patient Portal, telehealth, billing,'
                        + ' and related Tebra platform services.',
                },
                {
                    id: 'tebra-portal-terms',
                    label: 'Tebra Patient Portal Terms of Service',
                    href: 'https://www.tebra.com/patient-portal-terms-service',
                    description: 'Explains portal use, account responsibilities, patient information,'
                        + ' and limits of the service.',
                },
                {
                    id: 'tebra-security',
                    label: 'Tebra Security Notice',
                    href: 'https://www.tebra.com/security-notice',
                    description: 'Describes sign-in controls, encryption, role-based access,'
                        + ' and other platform safeguards.',
                },
                {
                    id: 'tebra-baa',
                    label: 'Tebra Business Associate Agreement',
                    href: 'https://www.tebra.com/business-associate-agreement',
                    description: 'Sets the HIPAA terms between Tebra and a healthcare customer'
                        + ' when Tebra handles protected health information.',
                },
                {
                    id: 'hhs-privacy-notice',
                    label: 'HHS Notice of Privacy Practices guidance',
                    href: 'https://www.hhs.gov/hipaa/for-individuals/notice-privacy-practices/index.html',
                    description: 'Explains what a provider’s clinic-specific notice must tell patients'
                        + ' and where that notice must be available.',
                },
            ],
        },
    },
    weeklyHours: [
        {dayIndex: 0, day: 'Sunday', hours: 'Closed'},
        {dayIndex: 1, day: 'Monday', hours: '8:00 AM - 5:00 PM'},
        {dayIndex: 2, day: 'Tuesday', hours: '8:00 AM - 5:00 PM'},
        {dayIndex: 3, day: 'Wednesday', hours: '8:00 AM - 5:00 PM'},
        {dayIndex: 4, day: 'Thursday', hours: '8:00 AM - 5:00 PM'},
        {dayIndex: 5, day: 'Friday', hours: '8:00 AM - 5:00 PM'},
        {dayIndex: 6, day: 'Saturday', hours: 'Closed'},
    ],
    services: [
        {
            id: 'preventive-care',
            label: 'Preventive care',
            items: [
                'Annual physicals & wellness visits',
                'Immunizations & vaccines',
                'Preventive screenings & lab work',
            ],
        },
        {
            id: 'everyday-care',
            label: 'Everyday care',
            items: [
                'Sick visits & minor injuries',
                'Chronic condition management',
                'School, sports, work, and DOT physicals',
            ],
        },
        {
            id: 'family-care',
            label: 'Family care',
            items: ["Women’s health", "Men’s health", 'Pediatrics, ages 5 and older'],
        },
    ],
    insuranceCarriers: [
        {name: 'Aetna', currentlyAccepting: true},
        {name: 'Cigna', currentlyAccepting: true},
        {name: 'Humana', currentlyAccepting: false},
        {name: 'Medicare', currentlyAccepting: true},
        {name: 'Medicaid', currentlyAccepting: false},
        {name: 'Centene Plans', currentlyAccepting: true},
        {name: 'UnitedHealthcare', currentlyAccepting: true},
        {name: 'Blue Cross Blue Shield', currentlyAccepting: true},
    ],
    membership: {
        // Source: active plans in the clinic's Tebra payment-subscription screen.
        // Wording below follows the Direct Healthcare Membership Agreement, version 1.0.
        coverage: 'Your monthly fee covers primary care provided by Ro’s Family Medicine,'
            + ' with no copay and no per-visit charge.',
        footnote: '*Plan C covers parents up to age 64 and dependent children ages 5-25.'
            + ' Children under 5 are considered on a case by case basis.',
        priceCadence: '/ month',
        registrationFee: {
            summary: 'One time $10 per person registration fee',
            note: 'Each plan adds a one time $10 per person registration fee.',
        },
        terms: [
            {id: 'monthly-fee', label: 'Monthly fee', value: 'Billed every 1 month'},
            {id: 'registration-fee', label: 'Registration fee', value: 'One time $10 per person'},
            {id: 'membership', label: 'Membership', value: 'Ongoing'},
        ],
        plans: [
            {id: 'plan-a', name: 'Plan A', audience: 'Individual', ages: 'Age 18-64', price: '$80'},
            {id: 'plan-aa', name: 'Plan AA', audience: '2 Members', ages: 'Age 18-64', price: '$150'},
            {id: 'plan-b', name: 'Plan B', audience: 'Individual', ages: 'Age 65+', price: '$100'},
            {id: 'plan-bb', name: 'Plan BB', audience: 'Individual +1', ages: 'Age 65+', price: '$190'},
            {id: 'plan-c', name: 'Plan C', audience: 'Family', ages: '2 parents + dependents*', price: '$200'},
        ],
        groups: [
            {id: 'ages-18-64', label: 'Ages 18-64', planIds: ['plan-a', 'plan-aa']},
            {id: 'ages-65-plus', label: 'Ages 65+', planIds: ['plan-b', 'plan-bb']},
            {id: 'family', label: 'Family', planIds: ['plan-c']},
        ],
    },
    // Patient-facing summary of the Direct Healthcare Membership Agreement, version 1.0.
    // Bracketed draft values in the agreement (notice-day counts, contact channels,
    // and the in-office procedure list) are intentionally left out until confirmed.
    membershipAgreement: {
        eyebrow: 'Membership at a glance',
        heading: 'What Your Plan Covers',
        lede: 'This is the short version of the Membership Agreement you sign when you enroll.'
            + ' The agreement itself has the full terms.',
        lists: [
            {
                id: 'included',
                label: 'Included in the monthly fee',
                note: 'No copay, no per-visit charge',
                items: [
                    'Office or telehealth visits for acute illness, injury, and chronic condition management',
                    'Same-day or next-day appointments when available',
                    'Preventive visits and wellness exams',
                    'Direct communication with your care team',
                    'Common in-office testing: flu, COVID, strep, pregnancy, glucose, urinalysis, and HgbA1c',
                    'In-office procedures',
                    'Giving in-office medications when clinically appropriate (the medication itself is charged separately)',
                    'Care coordination and referrals',
                ],
            },
            {
                id: 'separate',
                label: 'Charged separately',
                note: 'Not part of the monthly fee',
                items: [
                    'Medications and injectable drugs given in the office. We tell you the price before giving any medication',
                    'Laboratory tests, imaging, and pathology, at prices we give you before the service',
                    'X-rays and readings, with the price given beforehand',
                    'Vaccines, charged at cost if available in the clinic',
                    'Prescriptions filled at outside pharmacies',
                    'Specialist care, hospital care, surgery, and therapy',
                    'Emergency and urgent care outside our clinic',
                ],
            },
        ],
        notesLabel: 'Need to know',
        notes: [
            {
                id: 'not-insurance',
                title: 'This is not health insurance',
                points: [
                    'A membership is not health insurance and does not meet any individual health insurance mandate that may be required by federal law.',
                    'We do not bill your insurance for anything covered by the monthly fee or charged to you under the agreement.',
                    'Keep health insurance or another plan for hospital, specialist, emergency, and other care the membership does not cover.',
                ],
            },
            {
                id: 'medicare-medicaid',
                title: 'Not available with Medicare or Medicaid',
                points: [
                    'Membership is currently not available to anyone enrolled in Medicare or Medicaid, including children’s Medicaid coverage such as ARKids First.',
                    'Tell us in writing if an enrolled person later joins Medicare or Medicaid. We may end that person’s membership.',
                    'The clinic continues to see Medicare and Medicaid patients under their coverage in the usual way.',
                ],
            },
            {
                id: 'billing-cancelling',
                title: 'Billing and cancelling',
                points: [
                    'Monthly fees are due on the 1st of each month by electronic withdrawal, and the membership continues month to month.',
                    'You or the clinic may end it in writing, at any time or after a notice period of up to 30 days, with no cancellation or early termination fee.',
                    'The $10 registration fee is not refunded. Fees paid for a period after the end date are refunded.',
                    'We may change the monthly fee only with advance written notice.',
                ],
            },
            {
                id: 'emergencies',
                title: 'Primary care only',
                points: [
                    'The membership is for primary care and is not intended to cover emergencies.',
                    'In an emergency, call 911 or go to the nearest emergency room.',
                ],
            },
        ],
    },
    faqs: [
        {
            id: 'new-patients',
            question: 'Are you accepting new patients?',
            answer: 'Yes. New-patient availability can change, so please call the clinic before'
                + ' choosing us as your primary care provider.'
                + ' The staff can advise you what appointments are open and what information is needed.',
        },
        {
            id: 'first-visit',
            question: 'What should I bring to my first visit?',
            answer: 'Bring a photo ID, your current insurance card, and a complete list of the'
                + ' prescription medicines, over-the-counter medicines, vitamins, and supplements'
                + ' you take. Add the dose when you know it, along with any records or forms the'
                + ' clinic asked you to complete.',
        },
        {
            id: 'patient-portal',
            question: 'How do I access the Patient Portal?',
            answer: 'Use the Patient Portal link sent by the clinic’s Tebra portal.'
                + ' Sign in there for secure patient communication, to review medical records,'
                + ' request a refill, or to share private medical details.',
        },
        {
            id: 'insurance-payment',
            question: 'Where can I find insurance and payment information?',
            answer: 'The insurance section on the home page lists the carriers currently shown'
                + ' for the clinic. Networks can vary by plan, so call the number on your insurance'
                + ' card and the clinic before your appointment to confirm coverage'
                + ' and ask about your expected cost.',
        },
        {
            id: 'prescription-refills',
            question: 'How do I request a prescription refill?',
            answer: 'Contact your pharmacy for a refill before you run out or send a refill request'
                + ' via the patient portal. Some medicines may require an appointment or monitoring'
                + ' before another refill; the clinic will let you know if anything else is needed.'
                + ' The clinic will provide a one time 2-4 week refill if a follow-up appointment'
                + ' is required.',
        },
        {
            id: 'test-results',
            question: 'How will I receive my test results?',
            answer: 'Ask how and when to expect your results when a test is ordered.'
                + ' If that time passes and you have not heard from the clinic,'
                + ' check the Patient Portal or call.'
                + ' A missing message does not mean the result was normal.',
        },
    ],
    faqCategories: [
        {id: 'getting-started', label: 'Getting started', faqIds: ['new-patients', 'first-visit']},
        {
            id: 'patient-resources',
            label: 'Patient resources',
            faqIds: ['patient-portal', 'insurance-payment', 'prescription-refills', 'test-results'],
        },
    ],
    verification: {
        reviewDate: '2026-09-02',
        fields: {
            phone: 'unresolved',
            address: 'unresolved',
            weeklyHours: 'unresolved',
            insuranceCarriers: 'unresolved',
            newPatientStatus: 'unresolved',
            portalUrl: 'unresolved',
            directionsBehavior: 'unresolved',
            clinicalClaims: 'unresolved',
            privacyLanguage: 'unresolved',
            destinationLinks: 'unresolved',
        },
    },
    assets: ASSETS,
}

/**
 * Recursively freezes clinic data so sections cannot accidentally mutate the
 * shared source of truth during rendering.
 *
 * @template T
 * @param {T} value The object or primitive to protect.
 * @returns {Readonly<T>} The deeply frozen value.
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
function deepFreeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.values(value).forEach(deepFreeze)
        Object.freeze(value)
    }

    return value
}

/**
 * Checks a value for non-empty display/configuration text.
 * It supports concise validators without coercing malformed clinic data.
 *
 * @param {unknown} value The candidate value.
 * @returns {value is string} Whether usable text was supplied.
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
function isText(value) {
    return typeof value === 'string' && value.trim().length > 0
}

/**
 * Validates the clinic configuration contract before hooks or sections use it.
 * The returned messages are deterministic for tests and can be surfaced as
 * development warnings without breaking production rendering.
 *
 * @param {unknown} candidate The configuration to inspect.
 * @returns {string[]} Contract violations using stable property paths.
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
export function validateClinicConfig(candidate) {
    const issues = []
    const config = candidate && typeof candidate === 'object' ? candidate : {}

    if (!isText(config.brand?.name)) issues.push('brand.name must be non-empty text')
    if (!Array.isArray(config.brand?.tagline) || config.brand.tagline.length !== 3 || !config.brand.tagline.every(isText)) {
        issues.push('brand.tagline must contain three non-empty lines')
    }

    for (const group of ['primary', 'footer']) {
        const links = config.navigation?.[group]
        if (!Array.isArray(links) || links.length === 0 || !links.every((link) => isText(link?.id) && isText(link?.label) && isText(link?.href))) {
            issues.push(`navigation.${group} must contain valid links`)
        }
    }

    if (!isText(config.navigation?.portal?.href)) issues.push('navigation.portal.href must be non-empty text')
    if (!isText(config.contact?.phone?.display)) issues.push('contact.phone.display must be non-empty text')
    if (!/^\+\d{7,15}$/.test(config.contact?.phone?.href ?? '')) issues.push('contact.phone.href must use international digits')
    if (!isText(config.contact?.address?.display)) issues.push('contact.address.display must be non-empty text')
    if (!isText(config.contact?.address?.mapsQuery)) issues.push('contact.address.mapsQuery must be non-empty text')

    const about = config.homeSections?.about
    const validAboutCopy = ['eyebrow', 'heading', 'lede', 'body', 'quote'].every((field) => isText(about?.[field]))
    const validAboutLink = isText(about?.link?.id) && isText(about?.link?.label) && isText(about?.link?.href)
    const validAboutPhotos = Array.isArray(about?.photos)
        && about.photos.length === 2
        && about.photos.every((photo) => (
            isText(photo?.id)
            && isText(photo?.assetKey)
            && isText(photo?.alt)
            && Boolean(config.assets?.photos?.[photo.assetKey])
        ))
    if (!validAboutCopy || !validAboutLink || !validAboutPhotos) {
        issues.push('homeSections.about must contain complete copy, link, and two valid photos')
    }

    for (const sectionName of ['services', 'insurance', 'faq']) {
        const section = config.homeSections?.[sectionName]
        if (!['eyebrow', 'heading', 'lede'].every((field) => isText(section?.[field]))) {
            issues.push(`homeSections.${sectionName} must contain complete heading copy`)
        }
    }

    if (!isText(config.homeSections?.insurance?.matrixLabel) || !isText(config.homeSections?.insurance?.matrixNote)) {
        issues.push('homeSections.insurance must contain matrix labels')
    }
    if (!['kicker', 'title', 'action', 'href'].every((field) => isText(config.homeSections?.insurance?.membership?.[field]))) {
        issues.push('homeSections.insurance.membership must contain complete call-to-action copy')
    }

    const hoursSection = config.homeSections?.hours
    if (!['eyebrow', 'heading', 'body', 'scheduleLabel', 'scheduleNote', 'directionsLabel', 'contactLabel'].every((field) => isText(hoursSection?.[field]))) {
        issues.push('homeSections.hours must contain complete copy and action labels')
    }

    const faqLink = config.homeSections?.faq?.link
    if (!isText(faqLink?.id) || !isText(faqLink?.label) || !isText(faqLink?.href)) {
        issues.push('homeSections.faq must contain a valid link')
    }

    const contactSection = config.homeSections?.contact
    if (!['eyebrow', 'heading', 'body'].every((field) => isText(contactSection?.[field]))) {
        issues.push('homeSections.contact must contain complete contact copy')
    }

    for (const pageName of ['about', 'plans', 'blog', 'faq']) {
        const page = config.pageContent?.[pageName]
        if (!['eyebrow', 'heading', 'lede'].every((field) => isText(page?.[field]))) {
            issues.push(`pageContent.${pageName} must contain complete introduction copy`)
        }
    }

    const blogSignIn = config.pageContent?.blog?.adminSignIn
    if (!['heading', 'notice', 'restriction', 'patientNotice'].every((field) => isText(blogSignIn?.[field]))) {
        issues.push('pageContent.blog.adminSignIn must contain complete sign-in copy')
    }

    const aboutPage = config.pageContent?.about
    const validMission = ['heading', 'body'].every((field) => isText(aboutPage?.mission?.[field]))
    const validVision = ['heading', 'body'].every((field) => isText(aboutPage?.vision?.[field]))
    const validCoreValues = isText(aboutPage?.coreValues?.heading)
        && Array.isArray(aboutPage?.coreValues?.items)
        && aboutPage.coreValues.items.length > 0
        && aboutPage.coreValues.items.every((value) => (
            isText(value?.id) && isText(value?.name) && isText(value?.description)
        ))
    if (!validMission || !validVision || !validCoreValues) {
        issues.push('pageContent.about must contain complete mission, vision, and core values')
    }

    const privacyPage = config.pageContent?.privacy
    const validPrivacyResources = Array.isArray(privacyPage?.resources)
        && privacyPage.resources.length > 0
        && privacyPage.resources.every((resource) => (
            isText(resource?.id)
            && isText(resource?.label)
            && /^https:\/\//.test(resource?.href ?? '')
            && isText(resource?.description)
        ))
    if (!['eyebrow', 'heading', 'lede', 'websiteNotice', 'portalNotice', 'clinicNotice'].every((field) => isText(privacyPage?.[field])) || !validPrivacyResources) {
        issues.push('pageContent.privacy must contain complete notices and external resources')
    }

    const hours = config.weeklyHours
    const validHours = Array.isArray(hours)
        && hours.length === 7
        && hours.every((entry, index) => entry?.dayIndex === index && isText(entry.day) && isText(entry.hours))
    if (!validHours) issues.push('weeklyHours must contain ordered entries for day indexes 0 through 6')

    const validServices = Array.isArray(config.services)
        && config.services.length > 0
        && config.services.every((group) => isText(group?.id) && isText(group?.label) && Array.isArray(group?.items) && group.items.length > 0 && group.items.every(isText))
    if (!validServices) issues.push('services must contain valid labeled groups')

    const validCarriers = Array.isArray(config.insuranceCarriers)
        && config.insuranceCarriers.length > 0
        && config.insuranceCarriers.every((c) => isText(c?.name) && typeof c?.currentlyAccepting === 'boolean')
    if (!validCarriers) issues.push('insuranceCarriers must contain entries with name and currentlyAccepting')

    const membership = config.membership
    const planIds = new Set(Array.isArray(membership?.plans) ? membership.plans.map((plan) => plan?.id) : [])
    const groupedPlanIds = Array.isArray(membership?.groups)
        ? membership.groups.flatMap((group) => group?.planIds ?? [])
        : []
    const validMembership = isText(membership?.coverage)
        && isText(membership?.priceCadence)
        && isText(membership?.registrationFee?.summary)
        && isText(membership?.registrationFee?.note)
        && Array.isArray(membership?.terms)
        && membership.terms.length > 0
        && membership.terms.every((term) => isText(term?.id) && isText(term?.label) && isText(term?.value))
        && planIds.size > 0
        && membership.plans.every((plan) => (
            ['id', 'name', 'audience', 'ages', 'price'].every((field) => isText(plan?.[field]))
        ))
        && Array.isArray(membership?.groups)
        && membership.groups.every((group) => (
            isText(group?.id) && isText(group?.label) && Array.isArray(group?.planIds) && group.planIds.length > 0
        ))
        && groupedPlanIds.length === planIds.size
        && groupedPlanIds.every((planId) => planIds.has(planId))
    if (!validMembership) issues.push('membership must contain valid plans grouped exactly once')

    const agreement = config.membershipAgreement
    const validAgreement = ['eyebrow', 'heading', 'lede', 'notesLabel'].every((field) => isText(agreement?.[field]))
        && Array.isArray(agreement?.lists)
        && agreement.lists.length > 0
        && agreement.lists.every((list) => (
            ['id', 'label', 'note'].every((field) => isText(list?.[field]))
            && Array.isArray(list?.items) && list.items.length > 0 && list.items.every(isText)
        ))
        && Array.isArray(agreement?.notes)
        && agreement.notes.length > 0
        && agreement.notes.every((note) => (
            isText(note?.id) && isText(note?.title)
            && Array.isArray(note?.points) && note.points.length > 0 && note.points.every(isText)
        ))
    if (!validAgreement) issues.push('membershipAgreement must contain complete coverage lists and notes')

    const validFaqs = Array.isArray(config.faqs)
        && config.faqs.length > 0
        && config.faqs.every((faq) => isText(faq?.id) && isText(faq?.question) && isText(faq?.answer))
    if (!validFaqs) issues.push('faqs must contain valid questions and answers')

    const faqIds = new Set(Array.isArray(config.faqs) ? config.faqs.map((faq) => faq?.id) : [])
    const categorizedFaqIds = Array.isArray(config.faqCategories)
        ? config.faqCategories.flatMap((category) => category?.faqIds ?? [])
        : []
    const validFaqCategories = Array.isArray(config.faqCategories)
        && config.faqCategories.length > 0
        && config.faqCategories.every((category) => (
            isText(category?.id)
            && isText(category?.label)
            && Array.isArray(category?.faqIds)
            && category.faqIds.length > 0
            && category.faqIds.every((faqId) => faqIds.has(faqId))
        ))
        && categorizedFaqIds.length === faqIds.size
        && new Set(categorizedFaqIds).size === faqIds.size
    if (!validFaqCategories) issues.push('faqCategories must categorize every FAQ exactly once')

    const verification = config.verification
    const validVerification = isText(verification?.reviewDate)
        && VERIFICATION_FIELDS.every((field) => ['confirmed', 'unresolved'].includes(verification?.fields?.[field]))
    if (!validVerification) issues.push('verification must record every release-sensitive field')

    if (!config.assets?.logos || !config.assets?.photos) issues.push('assets must contain logo and photo manifests')

    return issues
}

/**
 * Creates an immutable clinic configuration and falls back atomically when an
 * override violates the public contract. It is used at module startup and by
 * tests that protect future CMS or environment-backed configuration work.
 *
 * @param {unknown} [candidate] A complete candidate configuration.
 * @param {object} [options] Development diagnostics.
 * @param {boolean} [options.warn] Whether validation failures should warn.
 * @returns {Readonly<ClinicConfig>} Valid configuration safe for consumers.
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
export function createClinicConfig(candidate = DEFAULTS, {warn = false} = {}) {
    const issues = validateClinicConfig(candidate)

    if (issues.length > 0) {
        if (warn) console.warn(`Invalid clinic configuration; using defaults. ${issues.join('; ')}`)
        return deepFreeze(structuredClone(DEFAULTS))
    }

    return deepFreeze(structuredClone(candidate))
}

/**
 * Supplies the single validated content source consumed by clinic hooks and
 * rendered sections throughout the application.
 *
 * @type {Readonly<ClinicConfig>}
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
export const CLINIC_CONFIG = createClinicConfig(DEFAULTS, {warn: import.meta.env.DEV})

/**
 * Reports whether the clinic owner has confirmed one release-sensitive field.
 * Sprint 12 can use this gate while replacing prototype values after SME sign-off.
 *
 * @param {Readonly<ClinicConfig>} clinic The validated clinic configuration.
 * @param {string} field A key from VERIFICATION_FIELDS.
 * @returns {boolean} Whether the field is confirmed for public presentation.
 * @author Lee Charles
 * @since 20260902
 * @company Lazy Software
 */
export function isClinicContentConfirmed(clinic, field) {
    return clinic.verification.fields[field] === 'confirmed'
}
