import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const fallbackDetails: Record<string, string[]> = {
  '/': ['Passenger interaction inside the existing cruise-line app', 'In-app crew photography with face-and-name-badge capture and operator-side roster matching', 'Aggregate-only Tisonik cloud reporting', 'Frequently asked questions covering privacy, IT, connectivity, security, safety, workload, revenue, brand and ownership'],
  '/passenger-experience/': ['Opt-in discovery through nearby, activity or interest context', 'Predefined positive first contact', 'Public-place progression only after acknowledgement'],
  '/crew-recognition/': ['Contextual recognition during the sailing', 'Recognition without public rankings', 'Signals grouped by sailing, team and experience area'],
  '/service-recovery/': ['A private route for guests to signal friction', 'Capture, route, acknowledge, resolve and follow up', 'Department-level Experience Pulse'],
  '/engagement/': ['Interest-led discovery', 'Cruise and activity context', 'Structured positive interaction'],
  '/ancillary-revenue/': ['Context before offer', 'Cruise-line-owned inventory and checkout', 'Pilot-defined attribution'],
  '/social-commerce/': ['Contextual recommendations', 'Cruise-line-owned commerce', 'Pilot-defined attribution'],
  '/cruise-dashboard/': ['Outcome-led pilot measurement', 'Pilot evidence from the operator’s agreed measures', 'Signals grouped by sailing and experience area'],
  '/hospitality/': ['One guest experience layer for cruise lines and hotels', 'No new app required: a UNIKMO card opens the guest page', 'Start with one ship or one property'],
  '/integration/': ['How a UNIKMO guest card opens the Tisonik guest layer for hotels, resorts and cruise lines', 'The guest journey, who sees what, and what stays with the operator', 'Where it applies today and how it extends to other venues', 'Cruise integration detail and frequently asked questions covering the guest page, privacy, security, operations and ownership'],
  '/security/': ['What Tisonik holds for hotels, resorts and cruise lines, and why', 'Card codes stored only as keyed hashes; access control, Host Europe EU hosting, retention and deletion', 'Controls in place and how operator security reviews are handled', 'Frequently asked questions for security, IT and legal review'],
  '/hotels/': ['Guest experience activation for premium hotels and resorts', 'No new app required: works inside your existing guest app or from a UNIKMO card in the room', 'Guests rate their day with one tap per area, from Poor to Superb; a low score reaches the hotel team at once', 'Staff recognition and relevant offers, while the property keeps pricing, checkout and payment', 'Start with one property, define success together, scale only when the numbers prove it', 'FAQ: no new app, what guests see, low scores, private ratings, PMS and payments, data retention, branding, and pilot pricing ($8 per stay for the first one-property pilot)'],
  '/resort-live-demo/': ['Interactive hotel guest journey with included and paid experiences', 'Demo of the daily rating: one tap per area, from Poor to Superb', 'Illustrative hotel-team view: a low score reaches the team at once and ratings stay private to the property'],
  '/resort-pilot/': ['One-property resort pilot', 'Defined guest journeys and integration boundaries', 'Pilot measurement before wider rollout'],
  '/resort-guest-engagement-software/': ['Resort guest discovery and participation', 'In-stay ratings and service recovery', 'Recognition and relevant ancillary-revenue discovery'],
  '/hotel-service-recovery-software/': ['Private in-stay issue capture', 'Route, acknowledge, resolve and follow up', 'Act before the guest leaves'],
  '/resort-upselling-software/': ['Contextual premium experience discovery', 'Resort-owned inventory, pricing and checkout', 'Pilot-defined attribution'],
  '/hotel-ancillary-revenue-software/': ['Spa, speciality dining, excursions, cabanas, transfers, celebrations, watersports and other paid experiences', 'Commercial context inside the stay', 'Resort-owned commerce'],
  '/resort-experience-discovery/': ['Included dining, activities, entertainment and wellness discovery', 'Time and context-aware participation', 'Clear included versus premium experience distinction'],
  '/hotel-guest-rating-software/': ['One-tap daily rating per area, from Poor to Superb', 'A low score reaches the hotel team at once so it can be put right during the stay', 'A short rating before departure: five questions and one optional comment, sent to the manager', 'Ratings are private to the hotel team and are not published by Tisonik'],
  '/product-app/': ['Private interactive walkthrough with illustrative data', 'Public product information is available on the main Tisonik pages'],
  '/pilot/': ['Deploy the complete connected product experience', 'Integrate inside the cruise line’s existing app', 'Measure passenger, crew, recovery, engagement and commercial outcomes end to end'],
  '/contact/': ['Secure first-party contact form', 'Product, partnership, privacy and enterprise enquiries', 'Direct response to the work email supplied in the form'],
  '/imprint/': ['PlanetHike OÜ operator information', 'Tisonik for cruise lines and premium hotels and resorts', 'Contact forms and registered address'],
  '/privacy/': ['Website and business enquiry privacy', 'Passenger and crew deployment roles', 'Contact and data-subject rights'],
  '/terms/': ['Website and demonstration terms', 'Positive-interaction rules', 'Pilot and deployment boundaries'],
  '/cookies/': ['Essential local storage', 'Offline application caching', 'No non-essential tracking in the current site'],
}

const decodeHtml = (value: string) => value.replace(/&(#(?:x[0-9a-fA-F]+|\d+)|[a-zA-Z][a-zA-Z0-9]+);/g, (match, entity: string) => {
  if (entity[0] === '#') {
    const hex = entity[1] === 'x' || entity[1] === 'X'
    const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10)
    return Number.isFinite(code) ? String.fromCodePoint(code) : match
  }
  switch (entity) {
    case 'amp': return '&'
    case 'lt': return '<'
    case 'gt': return '>'
    case 'quot': return '"'
    case 'apos': return "'"
    case 'nbsp': return '\u00a0'
    default: return match
  }
})

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)

const staticSeoFallback = () => ({
  name: 'tisonik-static-seo-fallback',
  transformIndexHtml(html: string) {
    const title = decodeHtml(html.match(/<title>(.*?)<\/title>/s)?.[1] || 'Tisonik')
    const description = decodeHtml(html.match(/<meta name="description" content="(.*?)"\s*\/?>(?:\s*)/s)?.[1] || 'Guest-experience interaction layer.')
    const canonical = html.match(/<link rel="canonical" href="(.*?)"/)?.[1] || 'https://tisonik.com/'
    const path = new URL(canonical, 'https://tisonik.com').pathname
    const details = fallbackDetails[path] || fallbackDetails['/']
    const isContactPage = path === '/pilot/' || path === '/resort-pilot/' || path === '/contact/'
    const contactHeading = path === '/resort-pilot/' ? 'Book a live resort demo or discuss a one-property pilot' : path === '/contact/' ? 'Contact Tisonik' : 'Request a complete one-ship Tisonik pilot'
    const contactBody = path === '/resort-pilot/' ? 'Tisonik is a guest-experience layer for premium hotels and resorts. Enable JavaScript to use our secure first-party enquiry form.' : path === '/contact/' ? 'Enable JavaScript to use the secure first-party Tisonik contact form.' : 'Tisonik is an add-on inside the cruise line’s existing app—not a separate guest app.'
    const contact = isContactPage ? `<section id="contact"><h2>${escapeHtml(contactHeading)}</h2><p>${escapeHtml(contactBody)}</p></section>` : ''
    const resortNav = '<a href="/hotels/">Hotels &amp; resorts</a> · <a href="/resort-live-demo/">Resort live demo</a> · <a href="/hotel-guest-rating-software/">In-stay ratings</a> · <a href="/hotel-ancillary-revenue-software/">Ancillary revenue</a> · <a href="/resort-pilot/#contact">Resort pilot</a> · <a href="/contact/">Contact</a>'
    const cruiseNav = '<a href="/">Tisonik</a> · <a href="/passenger-experience/">Passenger experience</a> · <a href="/crew-recognition/">Crew recognition</a> · <a href="/service-recovery/">Service recovery</a> · <a href="/engagement/">Engagement</a> · <a href="/ancillary-revenue/">Ancillary revenue</a> · <a href="/pilot/#contact">Pilot</a> · <a href="/contact/">Contact</a>'
    const navigation = path.includes('resort') || path.includes('hotel-') || path === '/hotels/' ? resortNav : cruiseNav
    const fallback = `<main class="seo-fallback" style="max-width:980px;margin:0 auto;padding:48px 24px 72px;font-family:Inter,Arial,sans-serif;color:#171715;background:#faf8f4"><nav aria-label="Primary">${navigation}</nav><article><p style="margin-top:64px;letter-spacing:.18em;font-size:12px;color:#3d7580">TISONIK</p><h1 style="max-width:850px;font-size:clamp(38px,6vw,72px);line-height:1.02;font-weight:400">${escapeHtml(title)}</h1><p style="max-width:760px;font-size:19px;line-height:1.65;color:#5f5a54">${escapeHtml(description)}</p><h2>What this page covers</h2><ul>${details.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>${contact}</article><footer style="margin-top:64px"><a href="/contact/">Contact</a> · <a href="/privacy/">Privacy</a> · <a href="/imprint/">Imprint</a></footer></main>`
    const socialTags = [
      html.includes('property="og:type"') ? '' : '<meta property="og:type" content="website"/>',
      html.includes('property="og:description"') ? '' : `<meta property="og:description" content="${escapeHtml(description)}"/>`,
      html.includes('name="twitter:card"') ? '' : '<meta name="twitter:card" content="summary_large_image"/>',
      html.includes('name="twitter:title"') ? '' : `<meta name="twitter:title" content="${escapeHtml(title)}"/>`,
      html.includes('name="twitter:description"') ? '' : `<meta name="twitter:description" content="${escapeHtml(description)}"/>`,
      html.includes('name="twitter:image"') ? '' : '<meta name="twitter:image" content="https://tisonik.com/og-card.png"/>',
    ].join('')
    return html.replace('</head>', `${socialTags}</head>`).replace('<div id="root"></div>', `<div id="root">${fallback}</div>`)
  },
})

export default defineConfig({
  plugins: [react(), staticSeoFallback()],
  build: {
    rollupOptions: {
      input: [
        'index.html',
        'passenger-experience/index.html',
        'crew-recognition/index.html',
        'service-recovery/index.html',
        'engagement/index.html',
        'ancillary-revenue/index.html',
        'social-commerce/index.html',
        'cruise-dashboard/index.html',
        'integration/index.html',
        'hospitality/index.html',
        'security/index.html',
        'hotels/index.html',
        'resort-live-demo/index.html',
        'resort-pilot/index.html',
        'resort-guest-engagement-software/index.html',
        'hotel-service-recovery-software/index.html',
        'resort-upselling-software/index.html',
        'hotel-ancillary-revenue-software/index.html',
        'resort-experience-discovery/index.html',
        'hotel-guest-rating-software/index.html',
        'product-app/index.html',
        'pilot/index.html',
        'contact/index.html',
        'portal/index.html',
        'stay/index.html',
        'sandbox/index.html',
        'imprint/index.html',
        'privacy/index.html',
        'terms/index.html',
        'cookies/index.html',
      ],
    },
  },
})
