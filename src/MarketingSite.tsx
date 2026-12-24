import { useState, type FormEvent } from 'react'
import { SecurityPage } from './TrustPages'

const Arrow = () => <span aria-hidden="true">→</span>
const contactHref = '/contact/#contact'
const pilotContactHref = '/pilot/#contact'
const UNIKMO_HOTEL_URL = 'https://unikmo.com/hotels'

type PageKey = 'home' | 'crew' | 'recovery' | 'dashboard' | 'integration' | 'hospitality' | 'security' | 'pilot' | 'contact' | 'archived'
const pageFromPath = (path: string): PageKey => {
  const normalized = path.replace(/\/+$/, '') || '/'
  const pages: Record<string, PageKey> = {
    '/': 'home', '/crew-recognition': 'crew', '/service-recovery': 'recovery', '/cruise-dashboard': 'dashboard',
    '/integration': 'integration', '/hospitality': 'hospitality', '/security': 'security', '/pilot': 'pilot', '/contact': 'contact',
    '/passenger-experience': 'archived', '/engagement': 'archived', '/ancillary-revenue': 'archived', '/social-commerce': 'archived',
  }
  return pages[normalized] || 'home'
}

const Header = () => (
  <header className="site-header focus-header">
    <a className="brand" href="/" aria-label="Tisonik home"><img className="brand-mark" src="/tisonik-mark.svg" width="29" height="29" alt="" aria-hidden="true" /><span>TISONIK</span></a>
    <nav className="desktop-nav" aria-label="Primary navigation">
      <a href="/service-recovery/">Service recovery</a>
      <a href="/crew-recognition/">Crew recognition</a>
      <a href="/pilot/">One-ship pilot</a>
    </nav>
    <div className="header-actions"><a className="header-cta" href={pilotContactHref}>Request pilot <Arrow /></a><a className="menu-link" href="/integration/">How it works</a></div>
  </header>
)

const Footer = () => (
  <footer className="site-footer">
    <div><strong>TISONIK</strong></div>
    <p>Private in-voyage service recovery and crew recognition. A product of PlanetHike OÜ.</p>
    <nav className="footer-links" aria-label="Footer navigation"><a href="/">Cruise lines</a><a href="/hotels/">Hotels &amp; resorts</a><a href="/integration/">How it works</a><a href={contactHref}>Contact</a><a href="/imprint/">Imprint</a><a href="/security/">Security</a><a href="/privacy/">Privacy</a><a href="/terms/">Terms</a><a href="/cookies/">Cookies</a></nav>
  </footer>
)

const buyerFaqs = [
  ['Where does Tisonik run?', 'The focused pilot is designed for the guest’s mobile browser, reached through a cabin or dining QR code. There is no mandatory guest-app release or PMS connection. The operator must approve the access model, onboard connectivity and security before deployment.'],
  ['How are crew members matched?', 'The first pilot uses a property-approved roster and department selection, with the guest confirming their choice. No facial recognition, photographs or badge-image matching are required.'],
  ['How do passenger privacy and data residency work?', 'The operator controls source records, role access and retention. Private recovery submissions are routed only to authorized teams. Agree the data-processing and storage arrangements before go-live; aggregate reporting remains subject to the established privacy boundaries.'],
  ['What happens when ship connectivity is limited?', 'The browser flow must be tested over the ship’s actual Wi-Fi or approved local network. Offline and reconnect behavior, safe retry and delivery acknowledgements are checked before launch. Real-time delivery cannot be guaranteed without a connection.'],
  ['How quickly can a ship go live?', 'The target is 48 hours after the operator approves the configuration, roster, connectivity and QR placement. We confirm feasibility and the actual delivery date in the pilot agreement.'],
  ['What does the pilot cost?', 'Proposed flat fee: $3,500 for 30 days on one vessel, up to four sailings. Shipping, taxes, configuration, operator-approved scope and support terms are confirmed before a purchase commitment.'],
  ['Does the cruise line retain ownership and avoid lock-in?', 'Yes. The operator retains its brand and controls its source records and operational decisions. There is no mandatory app or commerce migration for the starting pilot.'],
  ['Can we guarantee a lift in NPS?', 'No. We agree a baseline, compare response and resolution measures, and review post-voyage survey trends where comparable data exists. The pilot measures the results; it does not promise them.'],
  ['Does this replace onboard emergency procedures?', 'No. Medical, safety, security and other urgent concerns must use the vessel’s designated emergency or assistance channels. Service recovery handles ordinary hospitality issues, not emergencies.'],
]

const faqStructuredData = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: buyerFaqs.map(([question, answer]) => ({ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } })),
})

const BuyerReadiness = () => <section className="buyer-readiness" aria-labelledby="buyer-readiness-title"><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqStructuredData }}/><p className="eyebrow">FAQ</p><h2 id="buyer-readiness-title">Frequently asked questions about Tisonik.</h2><div className="buyer-readiness-grid">{buyerFaqs.map(([question,answer],index)=><details key={question} open={index===0}><summary><span>{String(index+1).padStart(2,'0')}</span><h3>{question}</h3><i aria-hidden="true">+</i></summary><p>{answer}</p></details>)}</div></section>

const FlowPreview = () => {
  const [view, setView] = useState<'guest'|'crew'>('guest')
  const [selected, setSelected] = useState('')
  const [sent, setSent] = useState(false)
  const [acknowledged, setAcknowledged] = useState(false)
  const choose = (next: 'guest'|'crew') => {setView(next);setSelected('');setSent(false);setAcknowledged(false)}
  return <section id="guest-flow" className="focus-demo" aria-labelledby="guest-flow-title">
    <div className="focus-demo-copy"><p className="eyebrow">TRY THE GUEST EXPERIENCE</p><h2 id="guest-flow-title">A few taps can change the rest of a voyage.</h2><p>Try both pilot journeys using fictional examples. This illustration sends nothing to a real vessel or crew member.</p>
      <div className="focus-tabs" role="group" aria-label="Choose example"><button type="button" aria-pressed={view==='guest'} onClick={()=>choose('guest')}>Flag an issue</button><button type="button" aria-pressed={view==='crew'} onClick={()=>choose('crew')}>Thank crew</button></div>
    </div>
    <div className="focus-phone">
      <div className="focus-demo-top"><strong>YOUR VOYAGE</strong><small>EXAMPLE ONLY</small></div>
      <h3>{view==='guest'?'How can we make today better?':'Who made your voyage special?'}</h3>
      {!sent?<><div className="focus-choices" role="group" aria-label={view==='guest'?'Choose issue category':'Choose crew department'}>{(view==='guest'?['Cabin comfort','Dining','Housekeeping','Guest services']:['Stateroom team','Dining team','Bar team','Expedition team']).map(item=><button type="button" key={item} aria-pressed={selected===item} onClick={()=>setSelected(item)}>{item}</button>)}</div><button className="focus-submit" type="button" disabled={!selected} onClick={()=>setSent(true)}>{view==='guest'?'Send privately':'Send thanks'}</button></>:<p role="status" className="focus-status">{view==='guest'?'Example: your concern is in the guest-relations queue.':'Example: your appreciation has been recorded.'}</p>}
    </div>
    <div className="focus-operator"><div className="focus-demo-top"><strong>HOTEL OPERATIONS</strong><small>SIMULATED INBOX</small></div>
      <h3>{view==='guest'?'Service recovery queue':'Crew recognition'}</h3>
      {!sent?<p>Try sending an example from the guest panel.</p>:<div className="focus-record"><small>{view==='guest'?(acknowledged?'ACKNOWLEDGED':'NEW · PRIVATE ISSUE'):'POSITIVE RECOGNITION'}</small><strong>{selected}</strong><p>{view==='guest'?'Example issue routed to the responsible team.':'Example appreciation included in the crew briefing.'}</p>{view==='guest'&&!acknowledged&&<button className="focus-submit" type="button" onClick={()=>setAcknowledged(true)}>Acknowledge example</button>}</div>}
      <p className="focus-demo-note">No guest data or real enquiries are collected in this preview.</p>
    </div>
  </section>
}

const PilotOffer = ({ onPilotPage=false }: {onPilotPage?:boolean}) => (
  <section className="focus-pilot" id="pilot" aria-labelledby="pilot-offer-title">
    <div><p className="eyebrow">SINGLE-SHIP VALIDATION PILOT</p><h2 id="pilot-offer-title">One ship. Thirty days. Two measurable outcomes.</h2><p>Designed for Directors of Hotel Operations and Guest Experience at expedition, river and boutique cruise operators. Guest Relations owns recovery; onboard HR and the Hotel Director own recognition. Agree a baseline and measure actual outcomes.</p></div>
    <article className="focus-price"><p className="eyebrow">PROPOSED FLAT PILOT FEE</p><strong>$3,500</strong><p>30 days · one vessel · up to four sailings</p><ul><li>Branded cabin and dining QR materials (scope confirmed in proposal)</li><li>Private recovery alerts and authorized team inbox</li><li>Manual or simple crew roster and recognition reporting</li><li>Onboarding target: 48 hours after readiness approval</li><li>Measurement readout: response, resolution, guest confirmation and crew appreciation</li></ul>
    <p className="focus-demo-note">No promised NPS lift or guaranteed launch date. Confirm connectivity, printing, shipping, security, support and final agreement before payment.</p><a className="pilot-button pilot-button--primary" href={onPilotPage?'#contact':pilotContactHref}>Book a 15-minute pilot walkthrough <Arrow /></a></article>
  </section>
)

const FeatureSection = ({kind}: {kind:'recovery'|'crew'}) => {
  const recovery = kind==='recovery'
  return <section className={'focus-feature'+(recovery?'':' focus-feature--reverse')} id={recovery?'service-recovery':'crew-recognition'}>
    <img src={recovery?'/media/cruise-family-recovery.jpg':'/media/cruise-candid-crew.jpg'} alt={recovery?'Cruise team member helping a family on board':'Cruise hospitality crew at the end of their shift'} loading="lazy" />
    <div><p className="eyebrow">{recovery?'01 / REAL-TIME SERVICE RECOVERY':'02 / CREW RECOGNITION'}</p><h2>{recovery?'Fix the problem before the guest leaves.':'Make outstanding service visible.'}</h2><p>{recovery?'Give guests a private way to report ordinary cabin, dining or service problems. Route the issue to the right team, acknowledge it, resolve it and ask whether the fix helped.':'Guests select the department and crew member from an operator-approved roster and leave a short thank-you. The crew and their managers can see the recognition without a public leaderboard or automated employment decisions.'}</p>
    <ul><li>{recovery?'Private issue category and approved location context':'Select from a simple roster, no facial recognition'}</li><li>{recovery?'Authorized guest-relations inbox and prioritization':'Prepared, positive recognition reasons'}</li><li>{recovery?'Track response, resolution and guest confirmation':'Team-level briefing and appreciation trends'}</li></ul>
    <a className="pilot-link" href={recovery?'/service-recovery/':'/crew-recognition/'}>Explore {recovery?'service recovery':'crew recognition'} <Arrow /></a></div>
  </section>
}

const IntegrationSummary = () => <section className="home-steps" id="how-it-works" aria-labelledby="steps-title"><p className="eyebrow">BROWSER-FIRST DEPLOYMENT</p><h2 id="steps-title">No mandatory app integration on day one.</h2><ol className="home-steps-list"><li><span>01 / Prepare</span><h3>Set the ship up.</h3><p>Agree crew roster, designated team, QR placement, guest access and connectivity.</p></li><li><span>02 / Scan</span><h3>Open in a browser.</h3><p>Cabin and dining QR entry is the proposed first deployment. No app-download requirement.</p></li><li><span>03 / Act</span><h3>Close the loop.</h3><p>Route private concerns and crew recognition to authorized teams. Check what changed before disembarkation.</p></li></ol><p className="focus-connectivity">48-hour setup is a pilot target, not a promise. We validate ship Wi-Fi, QR authorization and delivery before going live. Emergency procedures remain with the operator.</p></section>

const HotelConnection = () => <section className="focus-hotel-link"><div><p className="eyebrow">ALSO FOR LUXURY HOSPITALITY</p><h2>At sea or on shore, the guest comes first.</h2><p>Our existing hotel and resort guest experience is still available. UNIKMO provides the optional welcome and keepsake card; Tisonik connects guests to in-stay support and recognition.</p></div><div className="pilot-actions"><a className="pilot-button" href="/hotels/">Hotels &amp; resorts <Arrow /></a><a className="pilot-button pilot-button--secondary" href={UNIKMO_HOTEL_URL}>Explore UNIKMO <Arrow /></a></div></section>

const Home = () => <>
  <section className="focus-hero">
    <div className="focus-hero-copy"><p className="eyebrow">IN-VOYAGE SERVICE RECOVERY &amp; CREW RECOGNITION</p><h1>Catch onboard friction before it becomes <span>a bad review.</span></h1><p>Give guests an easy, private way to flag a concern or thank exceptional crew while they are still on board. Built for boutique, river and expedition cruises.</p><div className="pilot-actions"><a className="pilot-button pilot-button--primary" href={pilotContactHref}>Launch a one-ship pilot <Arrow /></a><a className="pilot-button pilot-button--secondary" href="#guest-flow">Try the guest flow <Arrow /></a></div></div>
    <figure className="focus-hero-visual"><img src="/media/cruise-family-recovery.jpg" alt="Cruise hospitality team member helping a family during their voyage" width="1200" height="800" /></figure>
  </section>
  <section className="quiet-proof" aria-label="Pilot at a glance"><div className="proof-grid focus-proof"><article><strong>Browser-first</strong><span>Start with cabin and dining QR access; no mandatory app or PMS integration.</span></article><article><strong>One ship · 30 days</strong><span>Two outcomes, not a fleet-wide IT implementation.</span></article><article><strong>Private, actionable signals</strong><span>Guest concerns and crew appreciation reach designated teams.</span></article></div></section>
  <section className="focus-problem"><p className="eyebrow">PROTECT THE EXPERIENCE BEFORE DISEMBARKATION</p><h2>By the time the survey arrives, the voyage is over.</h2><p>A warm cabin, slow dinner service or missed request is easier to put right on day two than after checkout. Give guests a discreet route to let the team know, and give managers the opportunity to act.</p></section>
  <FeatureSection kind="recovery"/><FeatureSection kind="crew"/><FlowPreview/><IntegrationSummary/><PilotOffer/><BuyerReadiness/><HotelConnection/>
</>

const FeatureDetail = ({page}: {page:'crew'|'recovery'|'dashboard'}) => {
  const recovery=page==='recovery', crew=page==='crew'
  const title=recovery?'Resolve issues while there is still time.':crew?'Let your crew know their work matters.':'Measure the outcomes that matter.'
  const intro=recovery?'A cabin or dining concern reaches guest relations privately. The pilot measures acknowledgement, resolution and guest confirmation.':crew?'Give guests a browser-based roster to recognize exceptional service. Photos and facial matching are not required for the first pilot.':'Use the operator’s own baseline and pilot data to measure acknowledgement time, resolution, reopened issues and recognition. Post-voyage survey comparisons are exploratory, not a guaranteed NPS lift.'
  return <><section className="detail-hero"><p className="eyebrow">{recovery?'SERVICE RECOVERY':crew?'CREW RECOGNITION':'PILOT MEASUREMENT'}</p><h1>{title}</h1><p className="detail-intro">{intro}</p></section>{page==='dashboard'?<PilotOffer/>:<FeatureSection kind={recovery?'recovery':'crew'}/>}<FlowPreview/><section className="detail-next"><h2>Start with one vessel.</h2><a href={pilotContactHref} className="pilot-button">Request a pilot <Arrow /></a></section></>
}

const DetailPage = ({page}: {page:Exclude<PageKey,'home'>}) => {
  if(page==='pilot')return <><PilotOffer onPilotPage/><PilotContactForm mode="pilot"/></>
  if(page==='contact')return <PilotContactForm mode="contact"/>
  if(page==='security')return <><SecurityPage/><section className="detail-next"><h2>Review the focused pilot with us.</h2><a href={pilotContactHref} className="pilot-button">Request a pilot <Arrow/></a></section></>
  if(page==='integration')return <><section className="detail-hero"><p className="eyebrow">HOW IT WORKS</p><h1>One browser-based guest flow. One authorized team inbox.</h1><p className="detail-intro">The pilot is designed for cabin and dining QR codes without modifying the cruise app. Existing UNIKMO and hotel guest-card integrations remain available.</p></section><IntegrationSummary/><FlowPreview/><HotelConnection/><BuyerReadiness/></>
  if(page==='hospitality')return <><section className="detail-hero"><p className="eyebrow">TISONIK &amp; UNIKMO</p><h1>Exceptional hospitality, from welcome to farewell.</h1><p className="detail-intro">Tisonik focuses the cruise pilot on private service recovery and crew recognition. UNIKMO supports the optional welcome and keepsake experience for luxury hospitality.</p></section><HotelConnection/><PilotOffer/></>
  if(page==='archived')return <><section className="detail-hero"><p className="eyebrow">OUR FOCUSED CRUISE OFFER</p><h1>Start with service recovery and crew recognition.</h1><p className="detail-intro">This broader experience capability is not in our starting cruise pilot. Existing operator configurations are not affected.</p><div className="pilot-actions"><a href="/" className="pilot-button">Explore the focused offer <Arrow/></a><a href="/hotels/" className="pilot-button">Hotels &amp; resorts <Arrow/></a></div></section><PilotOffer/></>
  return <FeatureDetail page={page}/>
}

const PilotContactForm = ({ mode = 'pilot' }: { mode?: 'pilot' | 'contact' }) => {
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>(new URLSearchParams(window.location.search).get('sent') === '1' ? 'sent' : 'idle')
  const [errorMessage, setErrorMessage] = useState('')
  const submitEnquiry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formElement = event.currentTarget
    if (!formElement) return
    setStatus('sending')
    setErrorMessage('')
    const form = new FormData(formElement)
    try {
      const response = await fetch('/api/pilot-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workEmail: form.get('email'),
          name: form.get('name'),
          roleTitle: form.get('role') || '',
          company: form.get('company'),
          message: form.get('message'),
          privacyConsent: form.get('privacy_consent') === 'yes',
          website: '',
          sourcePath: mode === 'contact' ? '/contact/' : '/pilot/',
        }),
      })
      if (response.status !== 201) {
        const problem = await response.json().catch(() => ({})) as { error?: string, invalidFields?: string[] }
        if (response.status === 400 && problem.error === 'invalid_enquiry') {
          const labels: Record<string,string> = { workEmail:'work email', name:'name', company:'company', roleTitle:'role', message:'message (please enter some text)', privacyConsent:'privacy consent' }
          const fields = (problem.invalidFields || []).map(field => labels[field] || field).join(', ')
          setErrorMessage(fields ? `Please check: ${fields}.` : 'Please check the form details and try again.')
        } else setErrorMessage('The secure form is temporarily unavailable. Please try again later.')
        setStatus('error')
        return
      }
      setStatus('sent')
      formElement.reset()
    } catch {
      setErrorMessage('The secure form is temporarily unavailable. Please try again later.')
      setStatus('error')
    }
  }
  const isGeneral = mode === 'contact'
  return <section id="contact" className="contact-form-section" aria-labelledby="pilot-contact-title">
    <div className="contact-form-copy"><p className="eyebrow">{isGeneral ? 'CONTACT TISONIK' : 'REQUEST A PILOT'}</p><h1 id="pilot-contact-title">{isGeneral ? 'Tell us what you need.' : 'Plan a one-ship, 30-day pilot.'}</h1><p>{isGeneral ? 'Use the secure form for product, partnership, privacy or enterprise enquiries. We’ll respond directly to the work email you provide. PlanetHike OÜ, Järvevana tee 9, 11314 Tallinn, Estonia.' : 'Tell us about your vessel, guest-relations team, ship connectivity and preferred sailings. We will confirm the scope, fit and onboarding before any commitment.'}</p><div className="contact-confidence"><span>Secure contact form</span><span>Direct personal response</span><span>No mailing list</span></div>{isGeneral && <p>Cruise pilots: <a href="/pilot/#contact">request a one-ship pilot</a>. Hotel and resort pilots: <a href="/resort-pilot/#contact">book a live demo or discuss one property</a>.</p>}</div>
    {status === 'sent'
      ? <div className="pilot-contact-form" role="status" aria-live="polite"><p className="form-success">Thank you. Your Tisonik enquiry is safely recorded. We’ll reply personally.</p></div>
      : <form className="pilot-contact-form" onSubmit={submitEnquiry}>
      {status === 'error' && <p className="form-error" role="alert">{errorMessage || 'The secure form is temporarily unavailable.'} Please try again later.</p>}
      <label>Work email<input required name="email" type="email" autoComplete="email" placeholder="name@cruiseline.com" /></label>
      <div className="contact-form-row"><label>Name<input required name="name" autoComplete="name" placeholder="Your name" /></label><label>Role<input name="role" autoComplete="organization-title" placeholder="Hotel Operations, Guest Experience…" /></label></div>
      <label>{isGeneral ? 'Company or organisation' : 'Cruise line or company'}<input required name="company" autoComplete="organization" placeholder="Organisation" /></label>
      <label>{isGeneral ? 'How can we help?' : 'Which ship, sailings and service issues should we focus on?'}<textarea required name="message" rows={3} maxLength={4000} placeholder={isGeneral ? 'Product, partnership, privacy or enterprise enquiry…' : 'Vessel, planned sailings, guest-relations routing, onboard connection…'} /></label>
      <label className="form-consent"><input required type="checkbox" name="privacy_consent" value="yes" /><span>I agree that PlanetHike OÜ may use these details to respond to my enquiry, as described in the <a href="/privacy/">privacy policy</a>.</span></label>
      <button className="pilot-button contact-submit" type="submit" disabled={status === 'sending'}>{status === 'sending' ? 'Sending securely…' : isGeneral ? <>Send enquiry <Arrow /></> : <>Request a pilot conversation <Arrow /></>}</button>
    </form>}
  </section>
}


export default function MarketingSite() {
  const page = pageFromPath(window.location.pathname)
  return <div className="tisonik-site" data-page={page}><Header/><main>{page === 'home' ? <Home/> : <DetailPage page={page}/>}</main><Footer/></div>
}
