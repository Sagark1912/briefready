import { useEffect, useRef, useState } from 'react';
import type { CompilationReport, CompilerSegment, Diagnostic, HumanReview, RequirementIR } from '../shared/compiler';

function highlighted(segment:CompilerSegment, requirement?:RequirementIR) {
  const spans=(requirement?.evidence.flatMap(item=>item.matches) ?? [])
    .filter(span=>span.source===segment.source && span.start<segment.end && span.end>segment.start)
    .map(span=>({start:Math.max(span.start,segment.start)-segment.start,end:Math.min(span.end,segment.end)-segment.start}))
    .sort((a,b)=>a.start-b.start);
  let cursor=0;
  const content=[];
  for(const span of spans) {
    if(span.end<=cursor) continue;
    const start=Math.max(cursor,span.start);
    content.push(segment.text.slice(cursor,start),<mark key={start}>{segment.text.slice(start,span.end)}</mark>);
    cursor=span.end;
  }
  content.push(segment.text.slice(cursor));
  return content;
}

function DiagnosticList({records}: {records:Diagnostic[]}) {
  if (!records.length) return <p className="quiet">No diagnostics triggered.</p>;
  return <ul className="compiler-diagnostics">{records.map((item,index)=><li key={`${item.code}-${item.requirementId}-${index}`}>
    <strong>{item.code} · {item.rule}</strong><span className="quiet"> · {item.severity} · {item.kind} · {item.status}</span>
    <p>{item.explanation}</p><p>{item.resolution}</p>
    {item.sourceSegmentIds.length>0 && <p className="quiet">{item.sourceSegmentIds.join(', ')}</p>}
  </li>)}</ul>;
}

const outputGroups=[
  ['Accepted scope','accepted'],['Explicit exclusions','exclusions'],['Conditional requirements','conditional'],
  ['Unresolved decisions','unresolved'],['Rejected findings','rejected'],['Human review required','reviewRequired']
] as const;

export function CompilerPanel({report,onDecision,inspect,verifyManual}: {
  report:CompilationReport; onDecision:(id:string,decision:Exclude<HumanReview,'Pending'>)=>void;
  inspect:(id:string)=>void; verifyManual:(claim:string,quote:string,segmentId:string,dimension:string)=>Promise<void>
}) {
  const [requirementId,setRequirementId]=useState('');
  const [sourceId,setSourceId]=useState('');
  const [queueOnly,setQueueOnly]=useState(false);
  const [manualClaim,setManualClaim]=useState('');
  const [manualQuote,setManualQuote]=useState('');
  const [manualDimension,setManualDimension]=useState('deliverables');
  const [manualNotice,setManualNotice]=useState('');
  const [manualBusy,setManualBusy]=useState(false);
  const [disposition,setDisposition]=useState<Exclude<HumanReview,'Pending'>>('Deferred');
  const activeSource=useRef<HTMLButtonElement>(null);
  const requirement=report.requirements.find(item=>item.id===requirementId);
  const selectedSource=report.segments.find(segment=>segment.id===sourceId);
  const linkedIds=selectedSource?.requirementIds ?? [];
  useEffect(()=>{activeSource.current?.scrollIntoView({block:'nearest'});},[sourceId]);
  function select(item:RequirementIR) {
    setRequirementId(item.id);
    const source=item.sourceSegmentIds[0];
    if (source) { setQueueOnly(false); setSourceId(source); }
  }
  const displayedSegments=queueOnly?report.segments.filter(item=>report.coverageQueue.includes(item.id)):report.segments;
  const related=report.diagnostics.filter(item=>requirement?item.requirementId===requirement.id:item.sourceSegmentIds.includes(sourceId));
  return <div className="stack">
    <section className="panel padded">
      <h2>Compiled specification</h2>
      <p>{report.origin} · {report.requirements.length} records · {report.coverageQueue.length} passages need review</p>
      <div className="scope-grid">{outputGroups.map(([title,key])=><details className="panel padded" key={key} open={key==='accepted' || undefined}>
        <summary>{title} · {report[key].length}</summary>
        <ul>{report[key].map(id=>{
          const item=report.requirements.find(entry=>entry.id===id);
          return item && <li key={id}><button type="button" className="plain-link" onClick={()=>select(item)}>{id} · {item.interpretation || 'Malformed proposal'}</button></li>;
        })}</ul>
      </details>)}</div>
    </section>
    <div className="evidence-grid">
      <section className="panel padded">
        <h2>Source coverage</h2>
        <label className="quiet"><input type="checkbox" checked={queueOnly} onChange={event=>setQueueOnly(event.target.checked)}/> Review queue only</label>
        {displayedSegments.length===0 && <p>No passages in this view.</p>}
        <div className="compiler-sources">{displayedSegments.map(segment=><button key={segment.id} type="button"
          ref={sourceId===segment.id?activeSource:undefined}
          className="compiler-source" aria-pressed={sourceId===segment.id} onClick={()=>{setSourceId(segment.id);setRequirementId('');setManualQuote(segment.text.trim());}}>
          <span className="quiet">{segment.id} · {segment.status}</span><span>{highlighted(segment,requirement)}</span>
        </button>)}</div>
        {selectedSource && <div><h3>Linked requirements for {selectedSource.id}</h3>
          {linkedIds.length ? linkedIds.map(id=>{
            const item=report.requirements.find(entry=>entry.id===id);
            return item && <p key={id}><button className="plain-link" onClick={()=>select(item)}>{id} · {item.interpretation}</button></p>;
          }) : <p>No validated links yet.</p>}
        </div>}
      </section>
      <section className="panel padded">
        <h2>Verification report</h2>
        {requirement ? <>
          <h3>{requirement.id} · {requirement.interpretation || 'Malformed proposal'}</h3>
          <p>{requirement.classification} · {requirement.validationState} · Human review {requirement.humanReview}</p>
          <p className="quiet">{requirement.polarity} polarity · {requirement.obligation} · {requirement.sourceSegmentIds.join(', ') || 'No verified source'}</p>
          <ul className="compiler-checks">{requirement.checks.map(item=><li key={item.rule}><strong>{item.rule} · {item.status}</strong><p>{item.reason}</p></li>)}</ul>
          {requirement.dependencies.length>0 && <p>Advisory dependencies · {requirement.dependencies.map(item=>item.text).join(', ')}</p>}
          <div className="actions">
            {requirement.evidence.length>0 && <button className="button" onClick={()=>inspect(requirement.id)}>Open exact evidence</button>}
            <button className="button" onClick={()=>onDecision(requirement.id,'Approved')}>Record approval</button>
            <button className="button" onClick={()=>onDecision(requirement.id,'Changes requested')}>Request changes</button>
          </div>
          <div className="actions"><label>Other workspace decision<select value={disposition} onChange={event=>setDisposition(event.target.value as Exclude<HumanReview,'Pending'>)}>
            {['Deferred','Rejected','Needs clarification','Not applicable'].map(value=><option key={value}>{value}</option>)}</select></label>
            <button className="button" onClick={()=>onDecision(requirement.id,disposition)}>Record selected decision</button>
          </div>
          <details><summary>Revision history</summary><ul>{requirement.history.map((entry,index)=><li key={index}>{entry.actor} · {entry.action}</li>)}</ul></details>
        </> : <p>{selectedSource ? `Inspect a requirement linked to ${selectedSource.id}, or review its diagnostics below.` : 'Choose a requirement or click a source passage.'}</p>}
        {(requirement || selectedSource) && <DiagnosticList records={related}/>}
      </section>
    </div>
    {selectedSource && <details className="panel padded"><summary>Verify a manual requirement</summary><form className="stack" onSubmit={event=>{
      event.preventDefault();setManualBusy(true);setManualNotice('');
      void verifyManual(manualClaim,manualQuote,selectedSource.id,manualDimension).then(()=>{setManualClaim('');setManualNotice('Manual proposal checked and added to this compiler report.');})
        .catch(error=>setManualNotice(String(error.message ?? error))).finally(()=>setManualBusy(false));
    }}>
      <label>Manual requirement<input required maxLength={1000} value={manualClaim} onChange={event=>setManualClaim(event.target.value)}/></label>
      <label>Supporting quotation<textarea required maxLength={3000} value={manualQuote} onChange={event=>setManualQuote(event.target.value)}/></label>
      <label>Scope dimension<select value={manualDimension} onChange={event=>setManualDimension(event.target.value)}>
        {['deliverables','functionality','constraints','responsibilities','acceptance_criteria','exclusions'].map(item=><option key={item} value={item}>{item.replaceAll('_',' ')}</option>)}</select></label>
      <button className="button" disabled={manualBusy}>Check manual proposal</button>
      {manualNotice && <p role="status">{manualNotice}</p>}
    </form></details>}
    <section className="panel padded"><details><summary>All triggered diagnostics · {report.diagnostics.length}</summary><DiagnosticList records={report.diagnostics}/></details></section>
  </div>;
}
