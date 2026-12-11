import { CircleAlert, ClipboardList, FileCheck2, FileText, LayoutDashboard, Link2, MessageSquare, Radar, ShieldCheck, Network, Layers, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Analysis, BriefSection, Finding, Input } from '../shared/contracts';
import { EvidenceExplorer, Questions, Requirements, type Amendment, type Amendments, type QuestionEdit, type QuestionEdits } from './ReviewPanels';
import { BriefEditor, Checklist } from './BriefEditor';
import { LocalReportPanel } from './LocalInference';
import { CompilerPanel } from './CompilerPanel';
import { recordHumanDecision, type CompilationReport } from '../shared/compiler';
import { applyScenario, evaluateScope } from '../shared/knowledge/scope';
import type { ScopePlan } from '../shared/knowledge/types';
import { ScopeCoverage, ScopeGraph, ScopeIceberg, ScopeRadar, ScopeSimulator } from './ScopeIntelligence';
import { questionPlan, reconcileTests, templateTests, type CandidateQuestion, type CandidateTest, type QuestionMode } from '../shared/clarification';
import { ReadinessPanel } from './ReadinessPanel';
import { download } from './brief';
import type { ProjectRecord } from '../shared/project';
import { ProjectsPanel } from './ProjectsPanel';
import { ReliabilityPanel } from './ReliabilityPanel';

const tabs = [
  ['Overview',LayoutDashboard], ['Projects',FileText], ['Requirements',ClipboardList], ['Evidence Explorer',Link2], ['Compiler',ShieldCheck], ['Missing Scope Radar',Radar],
  ['Dependency Graph',Network], ['Scope Simulator',SlidersHorizontal], ['Hidden Scope',Layers],
  ['Clarification Questions',MessageSquare], ['Readiness',FileCheck2], ['Project Brief',FileText], ['Deliverables Checklist',FileCheck2], ['Reliability Lab',ShieldCheck]
] as const;
type Tab = typeof tabs[number][0];
const headings: Record<Tab,string> = {
  Overview: 'See what the client established and which decisions need follow-up.',
  Projects:'Manage local project history, client messages, and reviewed baselines.',
  Requirements: 'Review source-backed findings, personal notes and manual amendments.',
  'Evidence Explorer': 'Inspect supporting quotations in their original context.',
  Compiler: 'Review source coverage, individual checks, and human decisions.',
  'Missing Scope Radar': 'See how much of the applicable scope has been established.',
  'Dependency Graph':'Inspect source-backed relationships and rule-based planning dependencies.',
  'Scope Simulator':'Compare planning alternatives before applying a change.',
  'Hidden Scope':'Explore decisions below each source-backed feature.',
  'Clarification Questions': 'Prepare a client message and record answers as separate evidence.',
  Readiness:'Review interpretations, acceptance checks, traceability, and readiness conditions.',
  'Project Brief': 'Review and edit the working draft before you share it.',
  'Deliverables Checklist': 'Track the work associated with confirmed deliverables.',
  'Reliability Lab':'Inspect measured benchmarks and isolated compiler fault cases.'
};
const groups: {label:string;tabs:Tab[]}[]=[
  {label:'Workspace',tabs:['Overview','Projects']},
  {label:'Requirements',tabs:['Requirements','Evidence Explorer','Compiler','Missing Scope Radar']},
  {label:'Planning',tabs:['Dependency Graph','Scope Simulator','Hidden Scope','Clarification Questions','Readiness']},
  {label:'Documents',tabs:['Project Brief','Deliverables Checklist']},
  {label:'System',tabs:['Reliability Lab']}
];

export function Results({ analysis, input, busy, project,changeProject,openProject,clearWorkspace,reanalyze,onRetry,onFallback,storageMode='sqlite',jumpTab }: {
  analysis: Analysis; input: Input; busy: boolean; project?:ProjectRecord;changeProject:(project:ProjectRecord|undefined)=>void;
  openProject:(project:ProjectRecord)=>void;clearWorkspace:()=>void;reanalyze: (clarifications: Input['clarifications'],current:Analysis) => void;
  onRetry?: () => void; onFallback?: () => void; storageMode?: 'sqlite' | 'browser'; jumpTab?: { name: string; nonce: number };
}) {
  const [tab, setTab] = useState<Tab>('Overview');
  useEffect(() => {
    if (jumpTab && tabs.some(([name]) => name === jumpTab.name)) setTab(jumpTab.name as Tab);
  }, [jumpTab]);
  const [selected, setSelected] = useState('');
  const [selectedQuote, setSelectedQuote] = useState(0);
  const [question, setQuestion] = useState('');
  const [amendments, setAmendments] = useState<Amendments>({});
  const [removed, setRemoved] = useState<string[]>([]);
  const [questionEdits, setQuestionEdits] = useState<QuestionEdits>({});
  const [removedQuestions, setRemovedQuestions] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [compiler,setCompiler]=useState(analysis.compiler);
  const [manualCategory,setManualCategory]=useState(analysis.planningCategory ?? input.category ?? '');
  const [plan,setPlan]=useState<ScopePlan|undefined>(analysis.scopePlan);
  const scope=useMemo(()=>evaluateScope({analysis,manualCategory,plan,excludedIds:removed}),[analysis,manualCategory,plan,removed]);
  const [questionMode,setQuestionMode]=useState<QuestionMode>('balanced');
  const [questionLimit,setQuestionLimit]=useState(10);
  const [priorities,setPriorities]=useState<('High'|'Medium'|'Low')[]>(['High','Medium','Low']);
  const [suggestions,setSuggestions]=useState<CandidateQuestion[]>([]);
  const [authoredTests,setTests]=useState<CandidateTest[]|undefined>(analysis.acceptanceTests);
  const [scopeApproved,setScopeApproved]=useState(analysis.readinessApproval ?? false);
  const [technicalExport,setTechnicalExport]=useState(false);
  const [briefSections,setBriefSections]=useState<BriefSection[]|undefined>(analysis.briefSections);
  const tests=authoredTests ? reconcileTests(analysis,authoredTests) : templateTests(analysis,scope);
  const optimized=questionPlan(scope,questionMode,questionMode==='detailed'?Math.max(questionLimit,scope.questions.length):questionLimit,priorities,suggestions);
  const optimizedQuestions=optimized.selected.flatMap(item=>{
    const basis=scope.questions.find(question=>question.dimension===item.covers[0]);
    return basis?[{...basis,id:item.id,text:item.text,reason:`${basis.reason} Potential decisions · ${item.covers.join(', ')}.`}]:[];
  });
  const manual:Finding[]=(compiler?.requirements ?? []).filter(item=>item.id.startsWith('MANUAL-')).map(item=>{
    const status=item.validationState!=='Accepted'?'Needs Review':item.classification==='Confirmed' && item.humanReview==='Approved'?'Confirmed':'Unclear';
    return {id:item.id,claim:item.interpretation,status,dimension:item.scopeDimension,category:'Manual proposal',value:status==='Confirmed'?item.interpretation:null,
      priority:'Medium',evidence:item.evidence,explanation:'Manually entered and checked against the cited source.',conflict:false,sourceSegmentIds:item.sourceSegmentIds};
  });
  const original=analysis.requirements.filter(item=>!item.id.startsWith('MANUAL-'));
  const originalRejected=analysis.rejected.filter(item=>!item.id.startsWith('MANUAL-'));
  const findings = [...original,...originalRejected,...manual].filter(item => !removed.includes(item.id));
  const working = findings.filter(item => {
    const human=compiler?.requirements.find(requirement=>requirement.id===item.id)?.humanReview;
    return !amendments[item.id]?.claim?.trim() && (!human || human==='Pending' || human==='Approved');
  });
  const customQuestions = findings.filter(item => amendments[item.id]?.flagged && !scope.questions.some(question => question.requirementIds.includes(item.id))).map(item => ({
    id: `Q-${item.id}`, dimension: item.dimension, requirementIds: [item.id], priority: item.priority,
    text: `Could you clarify what you expect for ${item.category.toLowerCase()}?`, reason: 'Flagged for clarification in the workspace.'
  }));
  const current:Analysis = { ...analysis, compiler, scopePlan:plan, planningCategory:manualCategory || undefined,acceptanceTests:tests,readinessApproval:scopeApproved,
    requirements:[...original,...manual.filter(item=>item.status!=='Needs Review')],
    rejected:[...originalRejected,...manual.filter(item=>item.status==='Needs Review')],
    briefSections,baselineNames:project?.baselines.map(item=>item.name),
    dimensions:scope.dimensions.filter(item=>item.inclusion==='Included').map(item=>({id:item.id,name:item.title,status:item.status==='Resolved'?'Confirmed':item.status==='Unspecified'?'Missing':'Unclear',requirementIds:item.linkedIds,reason:item.reason,questionId:item.question?.id})),
    questions: [...optimizedQuestions,...customQuestions].filter(item => !removedQuestions.includes(item.id)) };
  const clashes = working.filter(item => item.conflict);
  function navigate(next: Tab) { setTab(next); setNotice(''); }
  function inspect(id: string, quote = 0) { setSelected(id); setSelectedQuote(quote); navigate('Evidence Explorer'); }
  function update(id: string, value: Amendment) { setAmendments(previous => ({ ...previous, [id]: { ...previous[id], ...value } })); }
  function updateQuestion(id: string, value: QuestionEdit) { setQuestionEdits(previous => ({ ...previous, [id]: { ...previous[id], ...value } })); }
  function openQuestion(id: string) { setQuestion(id); navigate('Clarification Questions'); }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setNotice('Copied to clipboard.'); }
    catch { setNotice('Clipboard access failed. Select and copy the text manually, or download the brief.'); }
  }
  return <main className="wrap dashboard">
    <aside className="sidebar"><p className="eyebrow">ANALYSIS WORKSPACE</p><nav aria-label="Analysis views">
      {groups.map(group=><details open key={group.label} className="navigation-group"><summary>{group.label}</summary>
        {tabs.filter(([name])=>group.tabs.includes(name) && (name!=='Compiler' || compiler)).map(([name,Icon])=><button key={name} aria-current={tab===name?'page':undefined} className={tab===name?'selected':''} onClick={()=>navigate(name)}><Icon size={17}/> {name}</button>)}
      </details>)}
    </nav><a className="button" href="#workspace">Edit original request</a></aside>
    <div className="dashboard-content">
      <div className="dashboard-heading"><p className="eyebrow">{scope.category.label} · {scope.category.basis}</p><h1>{tab}</h1><p className="lede">{headings[tab]}</p></div>
      <p className="copy-feedback" role="status">{notice}</p>
      {tab === 'Overview' && <div className="stack">
        {analysis.compiler?.origin==='Source-only' && <p className="notice">Rule-based mode is active. Complex language interpretation is limited until a local AI model becomes available.</p>}
        <section className="panel padded">
          <p className="eyebrow">WHAT TO DO NEXT</p>
          <p>
            {analysis.counts['Needs Review'] || analysis.counts.Missing || current.questions.length
              ? `You have ${analysis.counts['Needs Review'] ?? 0} item(s) needing review, ${analysis.counts.Missing ?? 0} missing decision(s), and ${current.questions.length} prioritized clarification question(s). Review the evidence, ask the client any open questions, and approve your scope before exporting.`
              : 'All tracked items are reviewed. Check Readiness and export your Project Brief.'}
          </p>
          <div className="actions">
            {compiler && <button type="button" className="button" onClick={()=>navigate('Compiler')}>Review Compiler</button>}
            <button type="button" className="button" onClick={()=>navigate('Evidence Explorer')}>Inspect Evidence</button>
            <button type="button" className="button primary" onClick={()=>navigate('Clarification Questions')}>Answer Clarification Questions</button>
            <button type="button" className="button" onClick={()=>navigate('Scope Simulator')}>Simulate Scope</button>
            <button type="button" className="button" onClick={()=>navigate('Project Brief')}>Open Project Brief</button>
          </div>
        </section>
        {analysis.local && <LocalReportPanel report={analysis.local} onRetry={onRetry} onFallback={onFallback} busy={busy}/>}
        <div className="panel padded"><h2>Project summary</h2><p>{analysis.project.summary}</p><div className="stat-grid">
          <button className="stat-link" onClick={()=>navigate('Requirements')}><strong>{analysis.requirements.length}</strong><span>Validated findings</span></button>
          {Object.entries(analysis.counts).map(([name,count]) => <button className="stat-link" key={name} onClick={()=>navigate(name==='Missing'?'Missing Scope Radar':name==='Needs Review'&&compiler?'Compiler':'Requirements')}><strong>{count}</strong><span>{name}</span></button>)}
          <button className="stat-link" onClick={()=>navigate('Clarification Questions')}><strong>{scope.questions.filter(item=>item.priority==='High').length}</strong><span>Critical questions</span></button>
          <button className="stat-link" onClick={()=>navigate(compiler?'Compiler':'Evidence Explorer')}><strong>{compiler?.segments.filter(item=>item.status==='Unprocessed').length ?? analysis.local?.unprocessed.length ?? 0}</strong><span>Unprocessed passages</span></button>
          <button className="stat-link" onClick={()=>navigate(compiler?'Compiler':'Requirements')}><strong>{compiler?.diagnostics.filter(item=>item.severity==='Error').length ?? analysis.rejected.length}</strong><span>Failed checks</span></button>
        </div></div>
        <ScopeCoverage report={scope}/>
        <div className="panel padded"><h2>Decisions to clarify</h2>{current.questions.length ? current.questions.slice(0,4).map(item => <p key={item.id}><button className="plain-link" onClick={() => openQuestion(item.id)}>{item.text}</button></p>) : <p>No questions are available.</p>}</div>
        {clashes.length > 0 && <div className="panel padded"><h2><CircleAlert size={22}/> Conflicting statements</h2>{clashes.map(item => <div key={item.id}><p>{item.explanation}</p>{item.evidence.map((quote,index) => <button className="quote-button" key={quote.quote} onClick={() => inspect(item.id,index)}>“{quote.quote}”</button>)}</div>)}</div>}
        <div className="panel padded"><h2><ShieldCheck size={22}/> Evidence and review</h2><p>{analysis.requirements.filter(item => item.evidence.length).length} findings have verified source quotations. {analysis.rejected.length} require review.</p>
          {analysis.warnings.length ? <ul>{analysis.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul> : <p>No validation warnings.</p>}
          {analysis.rejected.length > 0 && <button className="button" onClick={() => navigate('Requirements')}>Review findings</button>}
        </div>
      </div>}
      {tab==='Projects' && <ProjectsPanel snapshot={{input,analysis:current}} project={project} change={changeProject} open={openProject} clear={clearWorkspace} graph={scope.graph} storageMode={storageMode}
        addMessage={busy?undefined:(text,label)=>reanalyze([...input.clarifications,{question:label.trim() || `Client conversation message ${input.clarifications.length+2}`,answer:text}],current)}/>}
      <div hidden={tab !== 'Requirements'}><Requirements findings={findings} amendments={amendments} update={update} remove={id => setRemoved([...removed,id])} inspect={inspect}/></div>
      {tab === 'Evidence Explorer' && <EvidenceExplorer input={input} findings={findings} selected={selected} initialQuote={selectedQuote} choose={id => { setSelected(id); setSelectedQuote(0); }}/>}
      {tab === 'Compiler' && compiler && <CompilerPanel report={compiler} inspect={inspect} onDecision={(id,decision)=>setCompiler(recordHumanDecision(compiler,id,decision))}
        verifyManual={async(claim,quote,segmentId,dimension)=>{
          const response=await fetch('/api/verify-manual',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input,claim,quote,segmentId,dimension})});
          const added=await response.json() as CompilationReport & {error?:string};
          if(!response.ok) throw new Error(added.error);
          setCompiler(previous=>previous && ({
            ...previous,requirements:[...previous.requirements,...added.requirements.map(item=>({...item,projectId:previous.projectId}))],
            diagnostics:[...previous.diagnostics,...added.diagnostics.filter(item=>item.requirementId)],
            segments:previous.segments.map(segment=>({...segment,requirementIds:[...new Set([...segment.requirementIds,...(added.segments.find(item=>item.id===segment.id)?.requirementIds ?? [])])]})),
            accepted:[...previous.accepted,...added.accepted],exclusions:[...previous.exclusions,...added.exclusions],conditional:[...previous.conditional,...added.conditional],
            unresolved:[...previous.unresolved,...added.unresolved],rejected:[...previous.rejected,...added.rejected],reviewRequired:[...previous.reviewRequired,...added.reviewRequired]
          }));
        }}/>}
      {tab === 'Missing Scope Radar' && <ScopeRadar report={scope} category={manualCategory} changeCategory={value=>{setManualCategory(value);setScopeApproved(false);}} question={id=>{setQuestionMode('detailed');setPriorities(['High','Medium','Low']);openQuestion(id);}}/>}
      {tab === 'Dependency Graph' && <ScopeGraph graph={scope.graph}/>}
      {tab === 'Scope Simulator' && <ScopeSimulator baseline={scope} preview={changes=>evaluateScope({analysis,manualCategory,excludedIds:removed,plan:{...applyScenario(plan,changes),approved:false}})} apply={changes=>{setPlan(previous=>applyScenario(previous,changes));setScopeApproved(false);}}/>}
      {tab === 'Hidden Scope' && <ScopeIceberg report={scope}/>}
      {tab === 'Clarification Questions' && <div className="stack"><section className="panel padded">
        <p className="quiet">Copy the client message below to send these questions, type the client’s replies in the answer boxes, and click <strong>Reanalyze with answers</strong> to update your verified scope.</p>
        <div className="form-fields">
        <label>Question mode<select value={questionMode} onChange={event=>setQuestionMode(event.target.value as QuestionMode)}>
          <option value="essential">Essential questions</option><option value="balanced">Balanced questions</option><option value="detailed">Detailed review</option></select></label>
        <label>Question limit<input type="number" min="1" max="100" value={questionLimit} onChange={event=>setQuestionLimit(Math.max(1,Math.min(100,Number(event.target.value)||1)))}/></label></div>
        <div className="actions">{(['High','Medium','Low'] as const).map(priority=><label key={priority}><input type="checkbox" checked={priorities.includes(priority)} onChange={event=>setPriorities(previous=>event.target.checked?[...previous,priority]:previous.filter(item=>item!==priority))}/> {priority}</label>)}</div>
        <p>{optimized.covered.length} decisions potentially covered · {optimized.uncovered.length} remain in the review queue</p>
        {optimized.uncovered.length>0 && <details><summary>Uncovered decisions</summary><p>{optimized.uncovered.map(id=>scope.dimensions.find(item=>item.id===id)?.title ?? id).join(', ')}</p></details>}
        <label><input type="checkbox" checked={technicalExport} onChange={event=>setTechnicalExport(event.target.checked)}/> Include decision explanations in export</label>
        <button className="button" onClick={()=>download('briefready-clarification.txt','Hello,\n\nPlease clarify the decisions below.\n\n'+current.questions.filter(item=>questionEdits[item.id]?.selected!==false).map((item,index)=>`${index+1}. ${questionEdits[item.id]?.text ?? item.text}${technicalExport?'\n   '+item.reason:''}`).join('\n')+'\n\nThank you.','text/plain')}>Export clarification document</button>
      </section>{input.clarifications.length > 0 && <section className="panel padded"><h2>Client answers used in this analysis</h2>{input.clarifications.map((item,index) => <p key={index}><strong>{item.question}</strong><br/>{item.answer}</p>)}</section>}<Questions analysis={current} edits={questionEdits} update={updateQuestion} remove={id => setRemovedQuestions([...removedQuestions,id])} highlighted={question} copy={copy} busy={busy} reanalyze={answers => {
        if (answers.length + input.clarifications.length > 16) { setNotice('Reanalysis supports up to 16 answers in total. Start a fresh analysis to replace the previous context.'); return; }
        if (window.confirm('Run a new analysis with these client answers? Review the resulting scope revision before saving it.')) reanalyze([...input.clarifications,...answers],current);
      }}/></div>}
      {tab === 'Readiness' && <ReadinessPanel analysis={current} scope={scope} tests={tests} setTests={setTests} approved={scopeApproved} setApproved={setScopeApproved} extras={suggestions} setExtras={setSuggestions} inspect={inspect}/>}
      {tab === 'Reliability Lab' && <ReliabilityPanel/>}
      <div hidden={tab !== 'Project Brief'}><BriefEditor analysis={current} input={input} findings={working} amendments={amendments} copy={copy} onDraft={setBriefSections} previous={project?.snapshot.analysis.briefSections}/></div>
      <div hidden={tab !== 'Deliverables Checklist'}><Checklist findings={working} copy={copy}/></div>
    </div>
  </main>;
}

