import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowRight, Clipboard, FileText, Info, LoaderCircle, ScanLine, Sparkles, Trash2 } from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import { categories, MAX_INPUT, privacyNotice, type Analysis, type AnalysisMode, type Input, type LocalStage } from '../shared/contracts';
import { examples, Header, Landing } from './Shell';
import { HelpTourModal } from './HelpTour';
import { LocalSettingsPanel, readAnalysis } from './LocalInference';
import { ProjectsPanel } from './ProjectsPanel';
import type { ProjectRecord } from '../shared/project';
import { demoMessages } from '../shared/demo';
const Results=lazy(()=>import('./Results').then(module=>({default:module.Results})));

const providers = {
  gemini: { name: 'Gemini', notice: privacyNotice },
  groq: { name: 'Groq', notice: 'Your request will be sent to Groq for AI analysis. Remove credentials, personal information and confidential details before submitting. Provider-side processing depends on your Groq settings and terms.' },
  ollama: { name: 'Local Ollama', notice: 'Your request will be sent to the Ollama server on this machine. BriefReady keeps your current workspace in memory. Review all client details before sharing an export.' }
};

export function App() {
  const [route, setRoute] = useState(location.hash);
  const [request, setRequest] = useState('');
  const [category, setCategory] = useState<Input['category']>(null);
  const [result, setResult] = useState<{ analysis: Analysis; input: Input; version: number; sourceOnly:boolean }>();
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<AnalysisMode>('verified');
  const [project,setProject]=useState<ProjectRecord>();
  const [demo,setDemo]=useState(false);
  const [stage, setStage] = useState<LocalStage>();
  const [error, setError] = useState('');
  const [provider, setProvider] = useState<keyof typeof providers>();
  const [providerError, setProviderError] = useState('');
  const [storageMode, setStorageMode] = useState<'sqlite' | 'browser'>('sqlite');
  const [accessCodeRequired, setAccessCodeRequired] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [tourOpen, setTourOpen] = useState(false);
  const [jumpTab, setJumpTab] = useState<{ name: string; nonce: number }>();
  const active = useRef<AbortController | null>(null);
  const workspace = ['#workspace','#results'].includes(route);

  useEffect(() => {
    const change = () => {
      setRoute(location.hash);
      if (['#home','#workspace','#results',''].includes(location.hash)) window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);

  useEffect(() => {
    if (!workspace) return;
    const controller = new AbortController();
    void fetch('/api/health', { signal: controller.signal }).then(async response => {
      const info = await response.json();
      if (!response.ok || !Object.hasOwn(providers, info.provider)) throw new Error(info.error || 'Analysis service unavailable.');
      setProvider(info.provider);
      setStorageMode(info.storage === 'browser' ? 'browser' : 'sqlite');
      setAccessCodeRequired(Boolean(info.accessCodeRequired));
      setProviderError('');
    }).catch(() => {
      if (!controller.signal.aborted) {
        setProvider(undefined);
        setProviderError('Could not check the analysis provider. Check the server and refresh this page.');
      }
    });
    return () => controller.abort();
  }, [workspace]);

  async function submit(input: Input, reanalysis = false, sourceOnly = false, workspaceAnalysis?:Analysis) {
    if (active.current || !provider && !sourceOnly) return;
    if (!input.request.trim() || input.request.length > MAX_INPUT) {
      setError(input.request.trim() ? 'Shorten the request to 12,000 characters.' : 'Enter the original client request.');
      return;
    }
    const operation = new AbortController();
    active.current = operation;
    setBusy(true);
    setStage(undefined);
    setError('');
    try {
      const headers = { 'Content-Type': 'application/json', Accept: !sourceOnly && provider === 'ollama' ? 'application/x-ndjson' : 'application/json', ...(!sourceOnly && provider ? {'X-BriefReady-Provider':provider} : {}), ...(!sourceOnly && accessCode.trim() ? {'X-BriefReady-Access':accessCode.trim()} : {}) };
      const response = await fetch(sourceOnly ? '/api/compile-source' : reanalysis ? '/api/reanalyze' : '/api/analyze', {
        method:'POST',headers,body:JSON.stringify({...input,mode:!sourceOnly && provider === 'ollama' ? mode : undefined}),signal:operation.signal
      });
      const data = await readAnalysis(response,setStage);
      if(reanalysis && workspaceAnalysis) {
        data.scopePlan=workspaceAnalysis.scopePlan;
        data.planningCategory=workspaceAnalysis.planningCategory;
        data.acceptanceTests=workspaceAnalysis.acceptanceTests;
        data.readinessApproval=false;
        data.briefSections=workspaceAnalysis.briefSections;
      }
      setResult(previous => ({ analysis: data, input, sourceOnly, version: (previous?.version ?? 0) + 1 }));
      location.hash = 'results';
    } catch (failure) {
      if (!operation.signal.aborted) setError(failure instanceof TypeError ? 'Connection failed. Your original request is still available. Please retry.' : failure instanceof SyntaxError ? 'The server returned an unreadable response. Please retry.' : String((failure as Error).message));
    } finally {
      active.current = null;
      setBusy(false);
    }
  }

  function openProject(record:ProjectRecord) {
    setDemo(false);setProject(record);setRequest(record.snapshot.input.request);setCategory(record.snapshot.input.category);
    setResult(previous=>({...record.snapshot,sourceOnly:record.snapshot.analysis.compiler?.origin==='Source-only',version:(previous?.version ?? 0)+1}));
    location.hash='results';
  }
  function clearWorkspace() {setDemo(false);setResult(undefined);setProject(undefined);setRequest('');setCategory(null);location.hash='workspace';}
  function loadDemo() {
    if((request || result) && !window.confirm('Start a temporary synthetic demonstration workspace? Save current work first if you want to keep it.')) return;
    setDemo(true);setResult(undefined);setProject(undefined);setCategory(null);setRequest(demoMessages[0]);setError('');
  }

  async function paste() {
    try { setRequest(await navigator.clipboard.readText()); setError(''); }
    catch { setError('Clipboard access is unavailable. Paste directly into the request field.'); }
  }

  return <MotionConfig reducedMotion="user">
    <HelpTourModal
      open={tourOpen}
      onClose={() => setTourOpen(false)}
      canNavigateTabs={Boolean(result)}
      onNavigateTab={name => { location.hash = 'results'; setJumpTab({ name, nonce: Date.now() }); }}
    />
    {!workspace && <Landing onHelp={() => setTourOpen(true)} />}
    <div hidden={!workspace}>
      <Header workspace onHelp={() => setTourOpen(true)}/>
      <div className="wrap feedback">
        {error && <div className="error">
          <p role="alert">{error}</p>
          {!busy && request.trim() && <div className="actions">
            {provider && <button type="button" className="button secondary" onClick={()=>void submit({ request, category, clarifications: result?.input.clarifications ?? [] })}>Retry analysis</button>}
            <button type="button" className="button" onClick={()=>void submit({ request, category, clarifications: result?.input.clarifications ?? [] }, false, true)}>Continue without AI</button>
          </div>}
        </div>}
        {busy && <section className="processing panel" aria-live="polite">
          <LoaderCircle className="spin" size={24}/><div><strong>Analyzing your request</strong><p>{stage?.message ?? 'Waiting for the analysis service.'}</p><div className="skeleton" aria-hidden="true"/></div>
          <button className="button" onClick={() => { active.current?.abort(); setError('Analysis canceled. Your request is still available.'); }}>Cancel</button>
        </section>}
      </div>
      <main className="wrap intake" hidden={route === '#results' && Boolean(result)}>
        <p className="eyebrow"><span className="small-dot"/> ANALYSIS WORKSPACE</p>
        <h1>Analyze a client request.</h1>
        <p className="lede">Paste the message as you received it. BriefReady will link findings to the original wording and surface decisions that need a conversation.</p>
        <p className="notice"><span>New to BriefReady? Press <strong>Help &amp; Tour</strong> in the top bar—or</span> <button type="button" className="plain-link" onClick={() => setTourOpen(true)}>start the interactive walkthrough</button> <span>to see every step.</span></p>
        <div className="actions"><button className="button" onClick={loadDemo}>Load competition demo</button>
          {demo && <p className="quiet">Synthetic competition scenario · Choose local analysis or source-only compilation below.</p>}</div>
        <details className="panel padded"><summary>Open or import a saved project</summary><ProjectsPanel project={project} change={setProject} open={openProject} clear={clearWorkspace} storageMode={storageMode}/></details>
        {provider === 'ollama' && <LocalSettingsPanel mode={mode} onMode={setMode} busy={busy}/>}
        <form className="panel intake-form" onSubmit={event => { event.preventDefault(); void submit({ request, category, clarifications: [] }); }}>
          <div className="form-top"><label htmlFor="original"><FileText size={18}/> Original client request</label><div className="actions"><button type="button" className="button" disabled={busy} onClick={paste}><Clipboard size={15}/> Paste</button><button type="button" className="button" disabled={busy || !request} onClick={() => { setRequest(''); setError(''); }}><Trash2 size={15}/> Clear</button></div></div>
          <textarea id="original" value={request} onChange={event => { setRequest(event.target.value); setError(''); }} disabled={busy} placeholder="Paste an email, chat message or notes from your client…" aria-describedby="character-count" />
          <p className={request.length > MAX_INPUT ? 'count over' : 'count'} id="character-count">{request.length.toLocaleString()} / {MAX_INPUT.toLocaleString()} characters</p>
          <div className="form-fields">
            <label>Project category<select value={category ?? ''} onChange={event => setCategory((event.target.value || null) as Input['category'])} disabled={busy}><option value="">Auto Detect</option>{categories.map(value => <option key={value}>{value}</option>)}</select></label>
            <label>Example requests<select value="" onChange={event => { setRequest(examples[Number(event.target.value)][1]); setError(''); }} disabled={busy}><option value="" disabled>Load an illustrative example</option>{examples.map(([name], index) => <option value={index} key={name}>{name}</option>)}</select></label>
          </div>
          {accessCodeRequired && <label>Competition access code<input type="password" value={accessCode} onChange={event => setAccessCode(event.target.value)} disabled={busy} placeholder="Enter access code"/></label>}
          <p className="notice" role="status"><Info size={20}/><span>{provider ? providers[provider].notice : providerError || 'Checking the analysis provider…'}</span></p>
          <div className="actions"><button className="button primary large" disabled={busy || !provider}><Sparkles size={17}/> Analyze request <ArrowRight size={17}/></button>
            <button className="button" type="button" disabled={busy} onClick={()=>void submit({request,category,clarifications:[]},false,true)}>Compile without models</button>
            {result && <a href="#results" className="button">Return to current analysis</a>}
          </div>
        </form>
        <div className="workspace-foot"><ScanLine size={16}/> Evidence. Clarity. Control.</div>
      </main>
      {result && <motion.div key={result.version} hidden={route !== '#results'} initial={{ opacity: 0.7 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
        {demo && <section className="wrap panel padded"><h2>Competition demo · Synthetic source</h2>
          <p>Completed messages · {Math.min(3,result.input.clarifications.length+1)} of 3</p>
          {result.input.clarifications.length<2 && <button className="button primary" disabled={busy} onClick={()=>{
            const index=result.input.clarifications.length+1;
            void submit({...result.input,clarifications:[...result.input.clarifications,{question:`Synthetic client message ${index+1}`,answer:demoMessages[index]}]},true,result.sourceOnly);
          }}>Analyze demo message {result.input.clarifications.length+2}</button>}
        </section>}
        <Suspense fallback={<p className="wrap" role="status">Opening analysis workspace…</p>}>
          <Results analysis={result.analysis} input={result.input} busy={busy} project={project} changeProject={setProject} openProject={openProject} clearWorkspace={clearWorkspace}
            onRetry={()=>void submit(result.input,false,false,result.analysis)}
            onFallback={()=>void submit(result.input,false,true,result.analysis)}
            storageMode={storageMode}
            jumpTab={jumpTab}
            reanalyze={(clarifications,current)=>submit({ ...result.input, clarifications },true,result.sourceOnly,current)}/>
        </Suspense>
      </motion.div>}
    </div>
  </MotionConfig>;
}
