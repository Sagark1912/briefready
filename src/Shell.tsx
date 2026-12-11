import { ArrowRight, Braces, ChevronDown, ClipboardList, FileCheck2, Fingerprint, Layers3, Link2, ScanLine, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { HelpTourButton } from './HelpTour';

export const steps = ['Understand the request','Extract requirements','Detect ambiguity','Identify missing scope','Verify evidence','Prepare questions','Build the project brief'];
export const examples = [
  ['Vague website request', 'Build a modern website quickly.'],
  ['Portfolio website', 'Build a responsive portfolio website with Home, About, Projects and Contact pages. I will provide all images and written content. Deliver it by 15 February 2027.'],
  ['Conflicting login rules', 'The application should not require login, but users must log in before accessing any feature.'],
  ['Bakery branding', 'Design a logo for my bakery.'],
  ['Online store with exclusions', 'I need an e-commerce website, but do not include online payments.']
];

export function Brand() {
  return <a className="brand" href="#home"><img src="/favicon.svg" alt="" width="38" height="38"/><span>BriefReady</span></a>;
}

export function Header({ workspace, onHelp }: { workspace: boolean; onHelp?: () => void }) {
  return <header className="site-header"><div className="wrap header-inner">
    <Brand />
    <div className="actions">
      {onHelp && <HelpTourButton onOpen={onHelp} />}
      {workspace ? <a className="text-link" href="#home">Product home</a> : <>
        <nav className="marketing-nav" aria-label="Main navigation"><a href="#features">Features</a><a href="#how">How it works</a><a href="#privacy">Privacy</a></nav>
        <a className="button primary nav-cta" href="#workspace">Open workspace <ArrowRight size={16}/></a>
      </>}
    </div>
  </div></header>;
}

const demo = [
  { text: 'Hi! We need a modern website for our bakery with Home, Menu and Contact pages. Can you get it done quickly?', evidence: 'Home, Menu and Contact pages', claim: 'Home, Menu and Contact pages', ambiguous: '“Modern” design direction', missing: 'Delivery date' },
  { text: 'Can you make a logo for my coffee shop? Something clean and professional. We’ll send over the color palette.', evidence: 'We’ll send over the color palette', claim: 'Client will provide the color palette', ambiguous: '“Clean and professional” style', missing: 'Final file formats' }
];

export function Landing({ onHelp }: { onHelp?: () => void }) {
  const [choice, setChoice] = useState(0);
  const [highlight, setHighlight] = useState(false);
  const item = demo[choice];
  const [before, after] = item.text.split(item.evidence);
  return <>
    <Header workspace={false} onHelp={onHelp}/>
    <main>
      <section className="hero wrap">
        <div className="hero-copy">
          <p className="eyebrow"><span className="small-dot"/> EVIDENCE-FIRST PROJECT SCOPING</p>
          <h1>Compile requirements<br/><em>before you compile code.</em></h1>
          <p className="hero-lede">Turn informal client messages into verified requirements, uncover hidden scope and resolve uncertainties before development begins.</p>
          <div className="hero-actions"><a className="button primary large" href="#workspace">Analyze a request <ArrowRight size={18}/></a><a className="text-link" href="#how">See how it works <ChevronDown size={16}/></a></div>
          <p className="quiet chips"><ShieldCheck size={17}/> No account required <span>·</span> Your draft stays under your control</p>
        </div>
        <div className="demo" aria-label="Interactive example">
          <div className="demo-top"><span><ScanLine size={16}/> Illustrative preview</span><label><span className="sr-only">Preview example</span><select value={choice} onChange={event => { setChoice(Number(event.target.value)); setHighlight(false); }}><option value={0}>Website example</option><option value={1}>Branding example</option></select></label></div>
          <div className="demo-body">
            <div className="demo-source"><div className="eyebrow"><Braces size={15}/> ORIGINAL CLIENT REQUEST</div><p>“{before}<mark className={highlight ? 'lit' : ''}>{item.evidence}</mark>{after}”</p><i aria-hidden="true"/></div>
            <div className="demo-connector" aria-hidden="true"><span/><ScanLine size={16}/><span/></div>
            <button className="demo-card" aria-pressed={highlight} onClick={() => setHighlight(!highlight)}><span className="status Confirmed">Confirmed</span><strong>{item.claim}</strong><Link2 size={17}/></button>
            <div className="demo-card"><span className="status Unclear">Unclear</span><strong>{item.ambiguous}</strong></div>
            <div className="demo-card"><span className="status Missing">Missing</span><strong>{item.missing}</strong></div>
          </div>
        </div>
      </section>
      <section className="feature-section" id="features"><div className="wrap">
        <p className="eyebrow">BUILT FOR BETTER HANDOFFS</p><h2>Make uncertainty visible<br/>before it becomes rework.</h2>
        <div className="feature-grid">
          <article><Link2/><h3>Evidence Traceability</h3><p>Open the exact words behind a finding and read them in their original context.</p></article>
          <article><ShieldCheck/><h3>Assumption Firewall</h3><p>Review unsupported interpretations and conflicts before they enter a draft brief.</p></article>
          <article><Layers3/><h3>Missing Scope Radar</h3><p>See which project decisions are still open and what to ask your client next.</p></article>
        </div>
      </div></section>
      <section className="wrap how" id="how"><p className="eyebrow">HOW IT WORKS</p><h2>From first message to working brief.</h2>
        <ol className="workflow">{steps.map(step => <li key={step}>{step}</li>)}</ol>
        <p>For freelancers, designers, developers, consultants and small teams who scope client work.</p>
        <a className="button primary" href="#workspace"><ClipboardList size={17}/> Open the workspace</a>
      </section>
      <section className="privacy-strip" id="privacy"><div className="wrap privacy-content"><Fingerprint size={40}/><div><h2>Your project. Your decisions.</h2><p>BriefReady shows which analysis provider will receive your request before you submit it. You review the evidence, edit the draft and choose what to share. BriefReady keeps the active workspace in memory.</p></div></div></section>
    </main>
    <footer className="wrap site-footer"><Brand/><span><FileCheck2 size={16}/> Evidence. Clarity. Control.</span></footer>
  </>;
}
