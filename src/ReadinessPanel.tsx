import { useState } from 'react';
import type { Analysis } from '../shared/contracts';
import { interpretations, readiness, requirementRevision, traceMatrix, validTestThresholds, type CandidateQuestion, type CandidateTest, type Interpretation } from '../shared/clarification';
import type { ScopeReport } from '../shared/knowledge/types';
import { download } from './brief';

export function ReadinessPanel({analysis,scope,tests,setTests,approved,setApproved,extras,setExtras,inspect}:{
  analysis:Analysis;scope:ScopeReport;tests:CandidateTest[];setTests:(tests:CandidateTest[])=>void;approved:boolean;setApproved:(value:boolean)=>void;
  extras:CandidateQuestion[];setExtras:(items:CandidateQuestion[])=>void;inspect:(id:string)=>void
}) {
  const [context,setContext]=useState<Interpretation[]>([]);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const ambiguities=interpretations(analysis);
  const gate=readiness(analysis,scope,tests,approved);
  const matrix=traceMatrix(analysis,scope,tests);
  const orphans=tests.filter(test=>!matrix.some(row=>row.id===test.requirementId));
  async function run(task:'interpretations'|'acceptance') {
    const accepted=analysis.requirements.filter(item=>item.status==='Confirmed' && item.evidence.length && item.dimension!=='exclusions');
    const entries=task==='interpretations'?ambiguities.slice(0,3).map(item=>({id:item.id,text:item.quote.slice(0,500)}))
      :accepted.slice(0,3).map(item=>({id:item.id,text:item.evidence.map(evidence=>evidence.quote).join(' ').slice(0,500)}));
    if(!entries.length) {setStatus('There are no eligible source entries for this request.');return;}
    setBusy(true);setStatus('');
    try {
      const response=await fetch('/api/local-assistance',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({task,entries,decisions:scope.questions.slice(0,8).map(item=>({id:item.dimension,label:item.text}))})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error);
      if(task==='interpretations') {
        const lookup=new Map(ambiguities.map(item=>[item.id,item]));
        const suggestions=(data.suggestions as Omit<Interpretation,'term'|'quote'|'origin'>[] & {decisionId?:string}[]).flatMap(item=>{
          const source=lookup.get(item.id);return source?[{...source,...item,origin:'Local AI' as const}]:[];
        });
        setContext(suggestions);
        const generated=(data.suggestions as {id:string;question:string;decisionId:string|null}[]).flatMap(item=>{
          const decision=scope.questions.find(candidate=>candidate.dimension===item.decisionId);
          return decision && lookup.has(item.id)?[{id:`AI-${item.id}`,text:item.question,covers:[decision.dimension],effort:1 as const,prerequisites:[],priority:decision.priority,evidenceIds:[item.id]}]:[];
        });
        setExtras([...extras.filter(item=>!generated.some(record=>record.id===item.id)),...generated]);
        setStatus(`${suggestions.length} advisory interpretations returned.`);
      } else {
        const suggestions=(data.tests as ({id:string}&Pick<CandidateTest,'title'|'given'|'when'|'then'|'category'>)[]).flatMap((item,index)=>{
          const source=accepted.find(requirement=>requirement.id===item.id);
          if(!source || !entries.some(entry=>entry.id===source.id) || !validTestThresholds(item,source.evidence)) return [];
          return [{...item,id:`AI-TEST-${source.id}-${Date.now()}-${index}`,requirementId:source.id,revision:requirementRevision(source),evidence:source.evidence,origin:'Local AI' as const,status:'Proposed' as const}];
        });
        setTests([...tests,...suggestions]);
        setStatus(`${suggestions.length} proposals retained after evidence and threshold checks.`);
      }
    } catch(error) {setStatus(error instanceof Error?error.message:'Local assistance was unavailable.');}
    finally {setBusy(false);}
  }
  return <div className="stack">
    <section className="panel padded"><h2>Development readiness</h2><strong>{gate.stage}</strong><ul>{gate.rules.map(item=><li key={item.label}><strong>{item.label} · {item.state}</strong><p>{item.explanation}</p>{item.linked.length>0&&<p className="quiet">{item.linked.join(', ')}</p>}</li>)}</ul>
      <label><input type="checkbox" checked={approved} onChange={event=>setApproved(event.target.checked)}/> Record workspace scope approval</label>
    </section>
    <section className="panel padded"><h2>Possible interpretations</h2><button className="button" disabled={busy} onClick={()=>void run('interpretations')}>Request local interpretation suggestions</button>
      {[...ambiguities,...context].map((item,index)=><details key={`${item.id}-${index}`}><summary>{item.term} · {item.origin}</summary><blockquote>{item.quote}</blockquote><p>Business reading · {item.business}</p><p>Technical reading · {item.technical}</p><p>{item.uncertainty}</p><p>{item.question}</p></details>)}
    </section>
    <section className="panel padded"><h2>Acceptance tests</h2>
      <div className="actions"><button className="button" disabled={busy} onClick={()=>void run('acceptance')}>Request local acceptance test proposals</button>
        <button className="button" onClick={()=>download('briefready-acceptance-tests.txt',tests.map(test=>`${test.id} · ${test.title} · ${test.status}\nGiven ${test.given}\nWhen ${test.when}\nThen ${test.then}`).join('\n\n'),'text/plain')}>Export acceptance tests</button></div>
      {tests.map(test=><details key={test.id}><summary>{test.title} · {test.origin} · {test.status}</summary>
        <p>Given {test.given}</p><p>When {test.when}</p><p>Then {test.then}</p><p className="quiet">{test.category} · {test.requirementId}</p>
        <button className="button" disabled={test.status==='Needs revalidation'} onClick={()=>setTests(tests.map(item=>item.id===test.id?{...item,status:item.status==='Approved'?'Proposed':'Approved'}:item))}>{test.status==='Approved'?'Return to proposed':'Approve test'}</button>
        {test.evidence.length>0 && <button className="plain-link" onClick={()=>inspect(test.requirementId)}>Open source evidence</button>}
      </details>)}
    </section>
    {status && <p role="status">{status}</p>}
    <section className="panel padded"><h2>Traceability matrix</h2>
      <div className="trace-table"><table><thead><tr>{['Source','Requirement','Dependencies','Deliverable','Acceptance tests','Review'].map(field=><th key={field}>{field}</th>)}</tr></thead><tbody>
        {matrix.map(row=><tr key={row.id}><td>{row.evidence.length?<button className="plain-link" onClick={()=>inspect(row.id)}>{row.sourceIds.join(', ') || 'Open evidence'}</button>:'—'}</td><td>{row.requirement}</td><td>{row.dependencies.join(', ') || '—'}</td><td>{row.deliverable ?? '—'}</td><td>{row.tests.join(', ') || '—'}</td><td>{row.issues.join(', ') || '—'}</td></tr>)}
      </tbody></table></div>
      {orphans.length>0 && <p>Tests without a current requirement · {orphans.map(item=>item.id).join(', ')}</p>}
      <button className="button" onClick={()=> {
        const csv=(value:string)=>`"${(/^[=@+\-\t\r]/.test(value)?"'"+value:value).replaceAll('"','""')}"`;
        const rows=matrix.map(row=>[row.sourceIds.join(' '),row.requirement,row.dependencies.join('; '),row.deliverable ?? '',row.tests.join(' '),row.issues.join('; ')].map(csv).join(','));
        download('briefready-traceability.csv',['Source,Requirement,Dependencies,Deliverable,Tests,Review',...rows].join('\r\n'),'text/csv;charset=utf-8');
      }}>Export traceability CSV</button>
    </section>
  </div>;
}
