import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

type DemoStep = {
  phase: 'Overview' | 'Arrival' | 'Cruise app' | 'Passenger' | 'Departure' | 'Management' | 'Integration' | 'Pilot'
  title: string
  description: string
  benefit: string
}

const steps: DemoStep[] = [
  { phase: 'Overview', title: 'Cabin card to the full sailing.', description: 'Guests start with a UNIKMO card in the cabin. The rest runs in the cruise line’s existing app.', benefit: 'One physical start, one embedded experience, one voyage memory.' },
  { phase: 'Arrival', title: 'Arrival – The Welcome', description: 'The card waits in the cabin. A scan opens the Cruise Director welcome. No new app.', benefit: 'A personal welcome from the first minutes onboard.' },
  { phase: 'Cruise app', title: 'Tisonik lives inside the app guests already use.', description: 'After the welcome, guests stay in the cruise line’s app. No second login.', benefit: 'Cabin welcome to live sailing without a competing destination.' },
  { phase: 'Passenger', title: 'A calm home for the passenger experience.', description: 'Guests send a vibe, recognise crew, get private help, discover an experience or rate an event.', benefit: 'One entry point instead of scattered modules.' },
  { phase: 'Passenger', title: 'Send a vibe without revealing yourself.', description: 'Adults enrol once at boarding. The app returns recognised or unavailable, never a name.', benefit: 'Appreciation without a directory, sender disclosure or open chat.' },
  { phase: 'Passenger', title: 'Connect only when both passengers choose to.', description: 'One prepared VConnect request per sailing day. Only acceptance is disclosed.', benefit: 'Public-place meetings without free text or cabin invitations.' },
  { phase: 'Passenger', title: 'Match the crew member in the app.', description: 'The guest photographs face and name badge. The cruise line matches against its roster.', benefit: 'Image, template and score stay in the operator environment.' },
  { phase: 'Passenger', title: 'Private recovery before the guest disembarks.', description: 'The passenger picks an issue and sends it to the onboard team.', benefit: 'Recover service while the guest is still aboard.' },
  { phase: 'Passenger', title: 'Shared interest becomes relevant onboard participation.', description: 'Activities with remaining capacity hand off to the cruise line’s booking flow.', benefit: 'Participation and ancillary opportunity without becoming the merchant.' },
  { phase: 'Passenger', title: 'Live event feedback reaches leaders in time.', description: 'After an event, guests answer three to five structured questions. No free text.', benefit: 'Leaders see comparable feedback during the sailing.' },
  { phase: 'Departure', title: 'Departure – The Keepsake', description: 'The same QR becomes a digital keepsake with highlights and a farewell.', benefit: 'Arrival welcome and departure keepsake on one card.' },
  { phase: 'Management', title: 'Management sees experience, recovery and attributed revenue together.', description: 'Activation, recognition, feedback, recovery and booking value in one view.', benefit: 'A pilot can be run day by day against agreed outcomes.' },
  { phase: 'Integration', title: 'The privacy gateway aggregates before anything reaches us.', description: 'Identity and source events stay operator-side. One signed aggregate report is sent.', benefit: 'KPIs and service health without a passenger or biometric database.' },
  { phase: 'Pilot', title: 'Cabin card, live sailing, lasting keepsake.', description: 'One card. One experience layer. Measured in a single-ship pilot.', benefit: 'Prove the journey on selected sailings before fleet scale.' },
]

const readStep = () => Math.min(steps.length - 1, Math.max(0, Number(new URLSearchParams(window.location.search).get('step')) || 0))

const passengerFeatures = [
  { step: 4, icon: 'people', title: 'Anonymous Vibe', note: 'Adult passenger appreciation' },
  { step: 5, icon: 'people', title: 'VConnect', note: 'Mutual-consent public meetup' },
  { step: 6, icon: 'crew', title: 'Recognise crew', note: 'Contextual service recognition' },
  { step: 7, icon: 'help', title: 'Get private help', note: 'Closed-loop service recovery' },
  { step: 8, icon: 'cart', title: 'Discover together', note: 'Activities and cruise commerce' },
  { step: 9, icon: 'chart', title: 'Rate live event', note: 'Immediate structured feedback' },
]

const DemoPhone = ({ children, label = 'Oceanic Voyages app' }: { children: ReactNode; label?: string }) => <div className="exec-phone-shell"><div className="exec-phone-label">{label}</div><div className="exec-phone"><div className="exec-phone-status"><span>9:41</span><i/><span>5G ▰</span></div>{children}</div></div>

const HostAppScreen = ({ openFeature }: { openFeature: () => void }) => <DemoPhone><div className="host-app-head"><div><small>DAY 4 · MEDITERRANEAN ESCAPE</small><b>Good afternoon, Maria</b></div><span>MA</span></div><div className="host-app-hero"><small>TODAY ONBOARD</small><strong>Make the most of your day at sea.</strong><p>Your itinerary, bookings and onboard services in one place.</p></div><div className="host-app-grid"><button><Icon name="calendar"/><b>My day</b><small>Itinerary & bookings</small></button><button><Icon name="cart"/><b>Dining</b><small>Tables & tastings</small></button><button className="cruiseconnect-tile" onClick={openFeature}><span className="cc-mark"><Icon name="spark"/></span><b>Tisonik</b><small>People · crew · help · experiences</small><em>OPEN FEATURE →</em></button><button><Icon name="ship"/><b>Excursions</b><small>Explore ashore</small></button></div><p className="host-app-note">Feature name, icon, position and colours are configurable by the cruise line.</p></DemoPhone>

const FeatureHub = ({ go }: { go: (step: number) => void }) => <DemoPhone label="Tisonik · passenger view"><div className="cc-app-head"><button aria-label="Back to cruise app" onClick={()=>go(2)}>‹</button><div><small>OCEANIC VOYAGES</small><b>Tisonik</b></div><span>MA</span></div><div className="cc-welcome"><small>POWERED BY TISONIK</small><h3>What would make today better?</h3><p>Choose a feature to see the passenger journey.</p></div><div className="exec-passive-prompt"><Icon name="spark"/><span><small>QUIET CHECK-IN · SHOWN ONLY AFTER NO POSITIVE ACTION TODAY</small><b>Did someone make your day today?</b></span><button onClick={()=>go(6)}>Say thank you →</button></div><div className="cc-feature-grid">{passengerFeatures.map(feature=><button key={feature.step} onClick={()=>go(feature.step)}><span><Icon name={feature.icon}/></span><b>{feature.title}</b><small>{feature.note}</small><em>View →</em></button>)}</div><div className="cc-memory-strip"><Icon name="spark"/><span><b>12 positive moments</b><small>Your cruise memory is growing.</small></span></div></DemoPhone>

const ConnectionsScreen = () => <DemoPhone label="Tisonik · passenger view"><div className="cc-app-head"><span className="cc-small-mark"><Icon name="people"/></span><div><small>PASSENGER-TO-PASSENGER</small><b>Send an anonymous vibe</b></div><span>MA</span></div><div className="exec-badge-camera"><img src="/media/cruise-diverse-passengers.jpg" alt="Adult passengers in the Anonymous Vibe camera"/><div className="exec-badge-frame"><span>ONE ADULT PASSENGER</span></div><small><Icon name="camera"/> Capture discarded after operator-side match</small></div><div className="exec-badge"><span><Icon name="check"/></span><div><small>CRUISE-LINE CONFIRMATION</small><b>Adult passenger recognised</b><em>No name · no profile · no match score</em></div><Icon name="lock"/></div><p className="exec-prompt">Choose one prepared vibe</p><div className="exec-choice-list"><button className="selected">You made my day</button><button>Great energy</button><button>That was kind of you</button></div><button className="exec-primary">Send anonymously</button><div className="exec-safety"><Icon name="shield"/><span>Children excluded · different cabin/booking group · sender never shown · randomized delivery</span></div></DemoPhone>

const VConnectScreen = () => {
  const [state,setState]=useState<'compose'|'recipient'|'accepted'|'planned'|'closed'>('compose')
  return <DemoPhone label="Tisonik · passenger view"><div className="cc-app-head"><span className="cc-small-mark"><Icon name="people"/></span><div><small>VCONNECT · SEPARATE FROM VIBES</small><b>Connect by mutual choice</b></div><span>MA</span></div>{state==='compose'&&<><div className="exec-badge"><span>DA</span><div><small>LIMITED SAILING PROFILE</small><b>Daniel · adult · same sailing</b><em>Profile shown to recipient for their decision</em></div><Icon name="shield"/></div><p className="exec-prompt">Choose one prepared request</p><div className="exec-choice-list"><button className="selected">Coffee in the atrium?</button><button>Join me for trivia?</button><button>Meet before tonight’s show?</button></div><button className="exec-primary" onClick={()=>setState('recipient')}>Send today’s request</button></>}{state==='recipient'&&<><p className="exec-prompt">Recipient decision</p><div className="exec-badge"><span>DA</span><div><small>VCONNECT REQUEST</small><b>Daniel · Coffee in the atrium?</b><em>Accept, decline, block or report</em></div><Icon name="lock"/></div><div className="exec-choice-list"><button className="selected" onClick={()=>setState('accepted')}>Accept</button><button onClick={()=>setState('closed')}>Decline</button><button onClick={()=>setState('closed')}>Block / report</button></div></>}{state==='accepted'&&<><p className="exec-prompt">Connection accepted · choose a public option</p><div className="exec-choice-list"><button onClick={()=>setState('planned')}>Atrium café · tomorrow afternoon</button><button onClick={()=>setState('planned')}>Trivia lounge · 4:30 PM</button><button onClick={()=>setState('planned')}>Theatre entrance · before show</button></div></>}{state==='planned'&&<div className="exec-ack"><Icon name="check"/><span><b>Public meeting proposed</b><small>The other passenger can confirm or decline. No free text or cabin invitations.</small></span></div>}{state==='closed'&&<div className="exec-ack"><Icon name="lock"/><span><b>Closed privately</b><small>The requester receives no rejection, read receipt or status.</small></span></div>}<div className="exec-safety"><Icon name="shield"/><span>Adults only · one request per sailing day · accepted response only · prepared public-place and time options</span></div></DemoPhone>
}

const CrewScreen = () => <DemoPhone label="Tisonik · passenger view"><div className="cc-app-head"><span className="cc-small-mark"><Icon name="crew"/></span><div><small>CREW RECOGNITION</small><b>Say thank you now</b></div><span>MA</span></div><div className="exec-badge-camera"><img src="/media/cruise-candid-crew.jpg" alt="Crew member’s face and visible name badge in the in-app recognition camera"/><div className="exec-badge-frame"><span>FACE + NAME BADGE</span></div><small><Icon name="camera"/> Crew member’s face + visible name badge · photographed in the app</small></div><div className="exec-badge"><span>AN</span><div><small>OPERATOR-SIDE FACE + ROSTER MATCH</small><b>Ana Rodrigues · Crew ID ending 482</b><em>Dining · Meridian Restaurant</em></div><Icon name="check"/></div><p className="exec-prompt">Choose up to two reasons</p><div className="exec-reason-grid"><button className="selected">Made us feel welcome</button><button>Exceptional service</button><button>Went above and beyond</button><button>Solved a problem</button></div><button className="exec-primary">Send instant recognition</button><small className="exec-photo-rule">Photo + biometric template stay operator-side and are discarded per operator policy · only aggregates reach Tisonik</small></DemoPhone>

const RecoveryScreen = () => <DemoPhone label="Tisonik · passenger view"><div className="cc-app-head"><span className="cc-small-mark warm"><Icon name="help"/></span><div><small>PRIVATE SERVICE RECOVERY</small><b>Let’s fix it onboard</b></div><span>MA</span></div><p className="exec-prompt">What do you need help with?</p><div className="exec-issue-list"><button>Cabin issue <span>›</span></button><button className="selected">Excursion issue <span>›</span></button><button>Dining problem <span>›</span></button><button>Accessibility need <span>›</span></button></div><button className="exec-primary warm">Send to service team</button><div className="exec-ack"><Icon name="check"/><span><b>Issue acknowledged</b><small>Assigned to Shore Experiences · 2 min ago</small></span></div></DemoPhone>

const CommerceScreen = () => <DemoPhone label="Tisonik · passenger view"><div className="cc-app-head"><span className="cc-small-mark gold"><Icon name="cart"/></span><div><small>SHARED INTEREST</small><b>Discover together</b></div><span>MA</span></div><div className="exec-commerce-photo"><img src="/media/cruise-family-experience.jpg" alt="Passengers choosing an onboard experience"/><span>17 joining</span></div><div className="exec-offer"><small>RELAXED WELCOME · 5–10 MINUTES</small><h3>Food + live music meetup</h3><p>The activity team introduces adults with shared interests. Your RSVP adds to the count; chosen name/image stay hidden unless you switch visibility on.</p><div><b>5:30 PM</b><b>Atrium</b><b>Count only</b></div><button>Reserve anonymously →</button></div><small className="exec-rule">Later offers remain optional. Inventory, price, checkout and payment stay with Oceanic Voyages.</small></DemoPhone>

const EventFeedbackScreen = () => <DemoPhone label="Tisonik · passenger view"><div className="cc-app-head"><span className="cc-small-mark"><Icon name="chart"/></span><div><small>LIVE EVENT FEEDBACK</small><b>Ocean Echoes</b></div><span>MA</span></div><div className="exec-event-meta"><span>JUST ENDED</span><b>Mediterranean Theatre · 9:30 PM</b><small>Three quick questions · no free text</small></div><div className="exec-feedback-question"><small>1 OF 3 · OVERALL</small><b>How was tonight’s show?</b><div className="exec-rating"><button>1</button><button>2</button><button>3</button><button>4</button><button className="selected">5</button></div></div><div className="exec-feedback-question"><small>2 OF 3 · WHAT STOOD OUT?</small><b>Choose up to two</b><div className="exec-feedback-blocks"><button className="selected">Performers</button><button>Energy</button><button className="selected">Music</button><button>Atmosphere</button></div></div><div className="exec-feedback-question compact"><small>3 OF 3 · WHAT COULD IMPROVE?</small><div className="exec-feedback-blocks"><button>Sound clarity</button><button>Queue flow</button><button>Visibility</button><button>Length</button></div></div><button className="exec-primary">Share feedback now</button><small className="exec-rule">Immediate to Entertainment leadership · Oceanic decides whether aggregated results are published.</small></DemoPhone>

const ManagementScreen = () => {
  const [tab, setTab] = useState<'Today'|'Crew'|'Events'|'Recovery'|'Revenue'>('Today')
  const panels = {
    Today: { value: '48%', label: 'Passenger activation', detail: '164 anonymous vibes · 812 crew recognitions · 93% resolved onboard' },
    Crew: { value: '812', label: 'Crew recognitions', detail: '536 unique guests · 6 of 7 sailing days' },
    Events: { value: '4.6', label: 'Live event rating', detail: 'Ocean Echoes · 428 structured responses · updated now' },
    Recovery: { value: '93%', label: 'Resolved onboard', detail: '2m median acknowledgement · 14m resolution' },
    Revenue: { value: '$18.4K', label: 'Confirmed attributed revenue', detail: 'Opaque handoff reference matched to completed checkout · no passenger identity received' },
  }
  const panel = panels[tab]
  return <div className="exec-dashboard"><div className="exec-dash-bar"><div><span className="cc-mark"><Icon name="spark"/></span><b>Tisonik</b><small>Management</small></div><span>Mediterranean Escape · Day 4</span></div><div className="exec-dash-tabs">{(Object.keys(panels) as Array<keyof typeof panels>).map(item=><button key={item} className={tab===item?'active':''} onClick={()=>setTab(item)}>{item}</button>)}</div><div className="exec-dash-main"><section><small>{tab.toUpperCase()} · ILLUSTRATIVE PILOT DATA</small><strong>{panel.value}</strong><h3>{panel.label}</h3><p>{panel.detail}</p></section><div className="exec-mini-kpis"><article><span>ACTIVE GUESTS</span><b>4,286</b><em>+7.4 pts</em></article><article><span>LIVE EVENT SCORE</span><b>4.6</b><em>Updated now</em></article><article><span>OPEN ISSUES</span><b>7</b><em>Prioritised</em></article></div><div className="exec-chart"><span style={{height:'38%'}}/><span style={{height:'49%'}}/><span style={{height:'57%'}}/><span style={{height:'68%'}}/><span style={{height:'76%'}}/><span style={{height:'85%'}}/><span style={{height:'94%'}}/></div><div className="exec-action-list"><article><i className="urgent">LIVE SIGNAL</i><span>Ocean Echoes · sound clarity below baseline</span><b>Review →</b></article><article><i>IN PROGRESS</i><span>Excursion meeting-point clarification</span><b>Review →</b></article></div></div><p className="exec-manager-help"><Icon name="chart"/> Leaders review immediate structured feedback and choose which aggregated ratings, if any, to publish.</p></div>
}

const IntegrationScreen = () => <div className="exec-integration"><div className="exec-integration-head"><small>AGGREGATE-ONLY MEASUREMENT</small><h3>Only a predefined aggregate report reaches Tisonik.</h3></div><div className="exec-system-flow"><article className="host"><Icon name="ship"/><b>Cruise-line environment</b><span>Identity · badge photos · source events · payment</span></article><div className="exec-flow-arrow">→<small>aggregate locally</small></div><article className="core"><span className="cc-mark"><Icon name="lock"/></span><b>Privacy gateway</b><span>Validate · suppress small cells · sign report</span></article><div className="exec-flow-arrow">→<small>aggregate report only</small></div><article className="systems"><Icon name="chart"/><b>Tisonik analytics</b><span>Ratings · outcomes · revenue totals</span></article></div><div className="exec-connector-grid"><article><Icon name="lock"/><b>No people-level analytics</b><p>Names, crew IDs, photos, emails, cabins, booking references and passenger-scoped identifiers cannot enter the report.</p></article><article><Icon name="chart"/><b>Immediate aggregate feedback</b><p>Three to five prepared answers update threshold-protected distributions without free text.</p></article><article><Icon name="help"/><b>Defined reporting threshold</b><p>Daily or sailing cells below 20 are suppressed or rolled up before the cruise line transmits the report.</p></article><article><Icon name="cart"/><b>Net revenue evidence</b><p>The operator resolves individual outcomes locally and sends only confirmed, cancelled, refunded and net-value totals.</p></article></div><div className="exec-config-note"><Icon name="check"/><div><b>Exact aggregate contract</b><span>Activation · recognition by prepared reason and department · structured ratings · recovery time · conversion · net attributed revenue. No raw event endpoint.</span></div></div></div>

const CardOnBed = () => <figure className="exec-card-photo"><img src="/media/unikmo-card-on-bed.webp" alt="Physical UNIKMO welcome card resting on a cruise cabin bed" /><figcaption>UNIKMO · One card for arrival and departure</figcaption></figure>

const WelcomePhone = () => <DemoPhone label="UNIKMO · scan welcome"><div className="cc-app-head"><span className="cc-small-mark"><Icon name="ship"/></span><div><small>MEDITERRANEAN ESCAPE</small><b>Welcome aboard</b></div><span>MA</span></div><img className="exec-voyage-photo" src="/media/tisonik-hero-card.webp" alt="Tisonik homepage image showing a guest experience with the UNIKMO card" /><div className="exec-voyage-message"><small>A MESSAGE FROM YOUR CRUISE DIRECTOR</small><h3>Welcome to your voyage, Maria.</h3><p>We're delighted you're here. Discover your first-day orientation and settle into your sailing.</p><span>Day 1 · Welcome and orientation</span></div><div className="exec-voyage-foot"><Icon name="check"/> No new app required</div></DemoPhone>

const KeepsakePhone = () => <DemoPhone label="UNIKMO · same QR at departure"><div className="cc-app-head"><span className="cc-small-mark gold"><Icon name="spark"/></span><div><small>YOUR VOYAGE TO KEEP</small><b>Mediterranean Escape</b></div><span>MA</span></div><img className="exec-voyage-photo" src="/media/hero-deck.jpg" alt="Sunset on the ship deck" /><div className="exec-voyage-message"><small>CURATED VOYAGE HIGHLIGHTS</small><h3>The memories sail home with you.</h3><p>Favourite moments, curated sailing highlights and a farewell from your Cruise Director.</p><div className="exec-voyage-gallery" aria-label="Sample voyage highlights"><img src="/media/cruise-inclusive-activity.jpg" alt="Onboard deck activity"/><img src="/media/cruise-family-experience.jpg" alt="Guests enjoying a cruise experience"/><img src="/media/tisonik-hero-card.webp" alt="UNIKMO card, the voyage memento"/></div><span>Day 7 · Farewell keepsake</span></div><div className="exec-voyage-foot"><Icon name="check"/> Open again after disembarkation</div></DemoPhone>

const CardJourneyScreen = ({ kind }: { kind: 'arrival' | 'departure' }) => <div className="exec-card-journey"><CardOnBed/>{kind === 'arrival' ? <WelcomePhone/> : <KeepsakePhone/>}</div>

const OverviewScreen = ({ start }: { start: () => void }) => <div className="exec-overview-screen"><div className="exec-overview-brand"><span className="cc-mark"><Icon name="spark"/></span><div><small>TISONIK + UNIKMO</small><b>One connected sailing</b></div></div><CardOnBed/><div className="exec-overview-journey"><span>Arrival welcome</span><span>Live onboard experience</span><span>Departure keepsake</span></div><button onClick={start}>Follow the guest journey <Icon name="arrow"/></button></div>

const PilotScreen = () => <div className="exec-pilot-screen"><small>COMPLETE ONE-SHIP PILOT</small><h3>From the cabin card to a lasting keepsake.</h3><p>One physical card. One experience layer. Measured in a single-ship pilot.</p><div className="exec-pilot-steps"><article><span>01</span><b>Welcome</b><p>UNIKMO card on bed · scan · Cruise Director welcome.</p></article><article><span>02</span><b>Connect</b><p>Integrate Tisonik into the existing cruise app and onboard systems.</p></article><article><span>03</span><b>Engage</b><p>Activate passenger, crew, recovery, event and commerce workflows.</p></article><article><span>04</span><b>Keep & measure</b><p>Same QR, farewell highlights and agreed operational KPIs.</p></article></div><a href="/pilot/#contact">Request a pilot conversation <Icon name="arrow"/></a><p>The complete arrival → onboard → departure journey is evaluated together.</p></div>

const StepVisual = ({ step, go }: { step: number; go: (step: number) => void }) => {
  if (step === 0) return <OverviewScreen start={()=>go(1)}/>
  if (step === 1) return <CardJourneyScreen kind="arrival"/>
  if (step === 2) return <HostAppScreen openFeature={()=>go(3)}/>
  if (step === 3) return <FeatureHub go={go}/>
  if (step === 4) return <ConnectionsScreen/>
  if (step === 5) return <VConnectScreen/>
  if (step === 6) return <CrewScreen/>
  if (step === 7) return <RecoveryScreen/>
  if (step === 8) return <CommerceScreen/>
  if (step === 9) return <EventFeedbackScreen/>
  if (step === 10) return <CardJourneyScreen kind="departure"/>
  if (step === 11) return <ManagementScreen/>
  if (step === 12) return <IntegrationScreen/>
  return <PilotScreen/>
}

export default function ExecutiveWalkthrough() {
  const [step, setStep] = useState(readStep)
  const current = steps[step]
  const go = (next: number) => {
    const safe = Math.min(steps.length - 1, Math.max(0, next))
    const url = new URL(window.location.href)
    url.searchParams.delete('view')
    if (safe === 0) url.searchParams.delete('step')
    else url.searchParams.set('step', String(safe))
    window.history.pushState({}, '', `${url.pathname}${url.search}`)
    setStep(safe)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  // Fit the whole step (story + visual) inside the viewport on desktop so nothing needs scrolling.
  useLayoutEffect(() => {
    const fit = () => {
      const stage = document.querySelector<HTMLElement>('.exec-stage')
      const header = document.querySelector<HTMLElement>('.exec-header')
      const controls = document.querySelector<HTMLElement>('.exec-controls')
      if (!stage || !header || !controls) return
      stage.style.zoom = ''
      if (window.innerWidth <= 1050) return
      const avail = window.innerHeight - header.offsetHeight - controls.offsetHeight - 4
      const natural = stage.scrollHeight
      if (natural > avail) stage.style.zoom = String(Math.max(0.55, avail / natural))
    }
    fit()
    const t = window.setTimeout(fit, 250)
    window.addEventListener('resize', fit)
    return () => { window.clearTimeout(t); window.removeEventListener('resize', fit) }
  }, [step])
  useEffect(() => {
    const onPop = () => setStep(readStep())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const phaseTargets = [{label:'Overview',step:0},{label:'Arrival',step:1},{label:'Cruise app',step:2},{label:'Passenger',step:3},{label:'Departure',step:10},{label:'Management',step:11},{label:'Integration',step:12},{label:'Pilot',step:13}]
  return <div className="exec-demo"><header className="exec-header"><a href="/" className="exec-brand"><img className="exec-brand-mark" src="/tisonik-mark.svg" width="36" height="36" alt="" aria-hidden="true"/><span><b>Tisonik</b><small>Executive product tour</small></span></a><nav aria-label="Tour phases">{phaseTargets.map(item=><button key={item.label} className={current.phase===item.label?'active':''} onClick={()=>go(item.step)}>{item.label}</button>)}</nav><a href="/pilot/#contact" className="exec-header-cta">Request a pilot <Icon name="arrow"/></a></header><main className="exec-stage"><aside className="exec-story"><div><span className="exec-step-count">{String(step+1).padStart(2,'0')} / {String(steps.length).padStart(2,'0')}</span><small>{current.phase}</small></div><h1>{current.title}</h1><p>{current.description}</p><div className="exec-benefit"><Icon name="check"/><span><b>Benefit</b>{current.benefit}</span></div>{step>=3&&step<=9&&<div className="exec-feature-shortcuts" aria-label="Passenger features">{passengerFeatures.map(feature=><button key={feature.step} className={step===feature.step?'active':''} onClick={()=>go(feature.step)}><Icon name={feature.icon}/><span>{feature.title}</span></button>)}</div>}</aside><section className="exec-visual" aria-live="polite"><StepVisual step={step} go={go}/></section></main><footer className="exec-controls"><button onClick={()=>go(step-1)} disabled={step===0}>← Back</button><div role="tablist" aria-label="Product tour steps">{steps.map((item,index)=><button key={`${item.phase}-${index}`} role="tab" aria-selected={step===index} aria-label={`Go to step ${index+1}: ${item.title}`} className={step===index?'active':''} onClick={()=>go(index)}><span/></button>)}</div>{step<steps.length-1?<button className="next" onClick={()=>go(step+1)}>Next <Icon name="arrow"/></button>:<a className="next" href="/pilot/#contact">Request a pilot <Icon name="arrow"/></a>}</footer></div>
}
