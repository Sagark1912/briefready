import { useState } from 'react';
import { download } from './brief';

type Counts={supported:number;produced:number;expected:number;unsupported:number;accepted:number;valid:number;quotes:number};
type Offline={system:string;cases:{id:string;category:string;milliseconds:number;counts:Counts;review:number;coverage:number;segments:number}[]};
type Live={cases:{id:string;systems?:Record<string,Counts>;totalMs:number;review?:number;error?:string}[]};
type Fault={source:string;candidates:{claim:string;citations:{quote:string}[]}[];expected:string;matched:boolean;report:{accepted:string[];rejected:string[];reviewRequired:string[];diagnostics:{code:string;explanation:string}[]}};
type Lab={version:string;caseCount:number;faults:string[];offline?:Offline;live?:Live};
const percent=(value:number,total:number)=>total?`${(100*value/total).toFixed(1)}%`:'Not measured';
function score(counts:Counts) {
  const precision=percent(counts.supported,counts.produced);
  const recall=percent(counts.supported,counts.expected);
  const f1=percent(2*counts.supported,counts.produced+counts.expected);
  return {precision,recall,f1};
}
export function ReliabilityPanel() {
  const [lab,setLab]=useState<Lab>();
  const [fault,setFault]=useState<Fault>();
  const [selected,setSelected]=useState('number');
  const [category,setCategory]=useState('');
  const [error,setError]=useState('');
  async function get<T>(url:string):Promise<T> {
    setError('');
    const response=await fetch(url);
    if(!response.ok) throw new Error('Could not load the Reliability Lab data.');
    return response.json();
  }
  const fail=(error:unknown)=>setError(String(error));
  const rows=lab?.offline?.cases.filter(item=>!category||item.category===category) ?? [];
  const live=lab?.live?.cases.filter(item=>item.systems) ?? [];
  return <div className="stack">
    <section className="panel padded"><h2>Reliability Lab</h2><p>Run fault injection against separate synthetic fixtures or inspect measured benchmark reports.</p>
      <button className="button" onClick={()=>void get<Lab>('/api/reliability').then(setLab).catch(fail)}>Load benchmark results</button>
      {lab && <p>{lab.version} · {lab.caseCount} synthetic cases · Author annotations awaiting independent review</p>}
      {lab && <button className="button" onClick={()=>download('briefready-evaluation.json',JSON.stringify(lab,null,2),'application/json')}>Export evaluation data</button>}
    </section>
    <section className="panel padded"><h2>Controlled fault injection</h2>
      <label>Injected defect<select value={selected} onChange={event=>setSelected(event.target.value)}>
        {(lab?.faults ?? ['number','fabricated','unit','negation','condition','unsupported','reference','duplicate','omitted','deadline']).map(item=><option key={item}>{item}</option>)}
      </select></label>
      <button className="button" onClick={()=>void get<Fault>('/api/reliability/fault/'+encodeURIComponent(selected)).then(setFault).catch(fail)}>Run isolated fault case</button>
      {fault && <div className="scope-grid"><div><h3>Original synthetic source</h3><blockquote>{fault.source}</blockquote><h3>Injected candidate</h3>{fault.candidates.map((item,index)=><p key={index}>{item.claim} · “{item.citations[0].quote}”</p>)}</div>
        <div><h3>Verification outcome</h3><p>Expected {fault.expected} · {fault.matched?'Observed':'Missing'}</p>
          <p>{fault.report.accepted.length} accepted · {fault.report.rejected.length} rejected · {fault.report.reviewRequired.length} require review</p>
          <ul>{fault.report.diagnostics.map((item,index)=><li key={index}>{item.code} · {item.explanation}</li>)}</ul>
        </div></div>}
    </section>
    {lab && <section className="panel padded"><h2>Measured system comparison</h2><p>A primary proposals · B proposals with second-model review · C compiler · D source-only.</p>
      {live.length ? <div className="trace-table"><table><thead><tr>{['Case','System','Precision','Recall','F1','Unsupported acceptance','Evidence validity'].map(item=><th key={item}>{item}</th>)}</tr></thead><tbody>
        {live.flatMap(row=>Object.entries(row.systems ?? {}).map(([system,counts])=><tr key={row.id+system}><td>{row.id}</td><td>{system}</td><td>{score(counts).precision} · {counts.supported}/{counts.produced}</td><td>{score(counts).recall} · {counts.supported}/{counts.expected}</td><td>{score(counts).f1}</td><td>{percent(counts.unsupported,counts.accepted)} · {counts.unsupported}/{counts.accepted}</td><td>{percent(counts.valid,counts.quotes)} · {counts.valid}/{counts.quotes}</td></tr>))}
      </tbody></table></div>:<p>Live baselines · Not measured</p>}
      {lab.live?.cases.map(item=><p key={item.id}>{item.id} · {(item.totalMs/1000).toFixed(2)} s total across shared stages · {item.error ?? `Compiler review burden ${item.review ?? 'Not measured'}`}</p>)}
      <label>Benchmark category<select value={category} onChange={event=>setCategory(event.target.value)}><option value="">All measured categories</option>{[...new Set(lab.offline?.cases.map(item=>item.category))].map(item=><option key={item}>{item}</option>)}</select></label>
      {rows.map(row=><details key={row.id}><summary>{row.id} · {row.category} · {row.milliseconds} ms</summary><p>D precision {score(row.counts).precision} · Recall {score(row.counts).recall} · Coverage {row.coverage}/{row.segments} · Review burden {row.review}</p><p>Unsupported acceptance {row.counts.unsupported}/{row.counts.accepted} · Evidence {row.counts.valid}/{row.counts.quotes}</p></details>)}
      {!rows.length && <p>Rule-based benchmark · Not measured for the selected category</p>}
    </section>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
