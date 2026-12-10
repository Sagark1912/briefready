import { useState, type PointerEvent } from 'react';
import { features, knowledgeBases } from '../shared/knowledge/catalog';
import { cycles, traverse } from '../shared/knowledge/graph';
import { compareScopes } from '../shared/knowledge/scope';
import type { DependencyGraph, NodeType, ScenarioChange, ScopeReport } from '../shared/knowledge/types';

export function ScopeCoverage({ report }: {report:ScopeReport}) {
  const {coverage,category}=report;
  return <section className="panel padded coverage">
    <h2>Scope coverage</h2>
    <p>{coverage.resolved} of {coverage.applicable} applicable decisions resolved</p>
    <strong className="coverage-number">{coverage.percent===null?'Applicability uncertain':`${coverage.percent}%`}</strong>
    <p className="quiet">{category.label} · {category.basis} · Rules v{category.version}</p>
    <p>{category.reason}</p>
    {coverage.undetermined.length>0 && <p>{coverage.undetermined.length} decisions are deferred until applicability is established.</p>}
    <details><summary>Included dimensions</summary><ul>{report.dimensions.filter(item=>coverage.included.includes(item.id)).map(item=><li key={item.id}>{item.title} · {item.status}</li>)}</ul></details>
  </section>;
}

export function ScopeRadar({ report,category,changeCategory,question }: { report:ScopeReport;category?:string;changeCategory:(id:string)=>void;question:(id:string)=>void }) {
  const [showAll,setShowAll]=useState(false);
  return <div className="stack">
    <section className="panel padded"><label>Project category<select value={category ?? ''} onChange={event=>changeCategory(event.target.value)}>
      <option value="">Use cited project terminology</option>{knowledgeBases.map(base=><option key={base.id} value={base.id}>{base.label}</option>)}
    </select></label><p className="quiet">Category corrections guide decision rules and are recorded separately from client evidence.</p></section>
    <ScopeCoverage report={report}/>
    <label><input type="checkbox" checked={showAll} onChange={event=>setShowAll(event.target.checked)}/> Show dimensions that do not apply</label>
    <div className="scope-grid">{report.dimensions.filter(item=>showAll || item.inclusion!=='Excluded').map(item=><article className="panel padded" key={item.id}>
      <p className="quiet">{item.status} · {item.priority} importance</p><h3>{item.title}</h3><p>{item.reason}</p>
      {item.linkedIds.length>0 && <p className="mono quiet">{item.linkedIds.join(', ')}</p>}
      {item.question && <button className="plain-link" onClick={()=>question(item.question!.id)}>{item.question.text}</button>}
      <details><summary>Knowledge-base rule</summary><p>{item.rule.explanation}</p><p>{item.rule.validation.explanation}</p><p>{item.readiness?'Required decision for readiness':'Optional planning decision'}</p></details>
    </article>)}</div>
  </div>;
}

const nodeTypes:NodeType[]=['Confirmed requirement','Conditional requirement','Explicit exclusion','Technical consideration','Open decision','Acceptance criterion','External dependency'];
const edgeLegend=['Requires','Depends on','Enables','Conflicts with','Excludes','Potentially affects','Verified by'];
const origins=['Client evidence','Knowledge-base rule','AI suggestion','User approval'];

export function ScopeGraph({graph}:{graph:DependencyGraph}) {
  const [search,setSearch]=useState('');
  const [type,setType]=useState('');
  const [selected,setSelected]=useState('');
  const [zoom,setZoom]=useState(1);
  const [offset,setOffset]=useState({x:0,y:0});
  const [drag,setDrag]=useState<{x:number;y:number}>();
  const filtered=graph.nodes.filter(node=>(!type || node.type===type) && `${node.label} ${node.id}`.toLowerCase().includes(search.toLowerCase().trim()));
  const ordered=[...filtered].sort((a,b)=>nodeTypes.indexOf(a.type)-nodeTypes.indexOf(b.type));
  const visible=ordered.slice(0,48);
  const positions=new Map(visible.map((node,index)=>[node.id,{x:24+(index%3)*246,y:24+Math.floor(index/3)*114}]));
  const active=graph.nodes.find(node=>node.id===selected);
  const edges=graph.edges.filter(edge=>positions.has(edge.from) && positions.has(edge.to));
  const nearby=active ? graph.edges.filter(edge=>edge.from===active.id || edge.to===active.id):[];
  const dependencies=active?traverse(graph,active.id):undefined;
  const cycleReport=cycles(graph);
  function begin(event:PointerEvent<HTMLDivElement>) {
    if((event.target as HTMLElement).closest('button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({x:event.clientX-offset.x,y:event.clientY-offset.y});
  }
  function move(event:PointerEvent<HTMLDivElement>) {
    if(drag) setOffset({x:event.clientX-drag.x,y:event.clientY-drag.y});
  }
  return <div className="stack">
    <section className="panel padded">
      <div className="form-fields"><label>Search graph<input value={search} onChange={event=>setSearch(event.target.value)}/></label>
        <label>Node type<select value={type} onChange={event=>setType(event.target.value)}><option value="">All types</option>{nodeTypes.map(value=><option key={value}>{value}</option>)}</select></label></div>
      <div className="actions">
        <button className="button" aria-label="Zoom out" onClick={()=>setZoom(value=>Math.max(.45,value-.15))}>−</button><span>{Math.round(zoom*100)}%</span>
        <button className="button" aria-label="Zoom in" onClick={()=>setZoom(value=>Math.min(2,value+.15))}>+</button>
        <button className="button" onClick={()=>{setZoom(1);setOffset({x:0,y:0});}}>Reset view</button>
        <button className="button" onClick={()=>setOffset(value=>({...value,x:value.x-100}))}>Pan left</button>
        <button className="button" onClick={()=>setOffset(value=>({...value,x:value.x+100}))}>Pan right</button>
        <button className="button" onClick={()=>setOffset(value=>({...value,y:value.y-100}))}>Pan up</button>
        <button className="button" onClick={()=>setOffset(value=>({...value,y:value.y+100}))}>Pan down</button>
      </div>
      <p className="quiet">{visible.length} of {filtered.length} matching nodes shown. {cycleReport.paths.length} dependency cycles detected{cycleReport.truncated?' in the bounded scan':''}.</p>
      <div className="scope-graph" onPointerDown={begin} onPointerMove={move} onPointerCancel={()=>setDrag(undefined)} onPointerUp={()=>setDrag(undefined)}>
        <div className="scope-graph-content" style={{transform:`translate(${offset.x}px,${offset.y}px) scale(${zoom})`}}>
          {edges.map(edge=>{
            const a=positions.get(edge.from)!;
            const b=positions.get(edge.to)!;
            const x=a.x+100,y=a.y+42,dx=b.x-a.x,dy=b.y-a.y;
            return <span key={edge.id} aria-hidden="true" className={`scope-edge ${edge.provenance.replaceAll(' ','-')}`}
              style={{left:x,top:y,width:Math.hypot(dx,dy),transform:`rotate(${Math.atan2(dy,dx)}rad)`}}/>;
          })}
          {visible.map(node=><button key={node.id} className="scope-node" aria-pressed={selected===node.id} style={{left:positions.get(node.id)!.x,top:positions.get(node.id)!.y}} onClick={()=>setSelected(node.id)}>
            <span className="quiet">{node.type}</span><strong>{node.label}</strong>
          </button>)}
        </div>
      </div>
      <details><summary>Relationship and provenance legend</summary><p>{edgeLegend.join(' · ')}</p><p>{origins.join(' · ')}</p><p className="quiet">Select a node to inspect edge directions and explanations.</p></details>
    </section>
    {active && <section className="panel padded"><h2>{active.label}</h2><p>{active.type} · {active.provenance}</p><p>{active.detail}</p>
      {active.sourceIds?.length ? <p>Source references · {active.sourceIds.join(', ')}</p>:null}
      <details open><summary>Direct relationships · {nearby.length}</summary><ul>{nearby.map(edge=>{
        const target=graph.nodes.find(item=>item.id===(edge.from===active.id?edge.to:edge.from))!;
        return <li key={edge.id}><button className="plain-link" onClick={()=>setSelected(target.id)}>{edge.from===active.id?'Outgoing':'Incoming'} · {edge.relation} · {target.label}</button><p>{edge.provenance} · {edge.reason}</p></li>;
      })}</ul></details>
      <details><summary>Transitive dependencies · {dependencies?.paths.filter(path=>path.length>2).length ?? 0}</summary>
        <ul>{dependencies?.paths.filter(path=>path.length>2).map(path=><li key={path.join('|')}>{path.map(id=>graph.nodes.find(node=>node.id===id)?.label ?? id).join(' → ')}</li>)}</ul>
        {dependencies?.truncated && <p>Traversal reached its expansion limit.</p>}
      </details>
      {cycleReport.paths.length>0 && <details><summary>Detected cycles</summary><ul>{cycleReport.paths.map((path,index)=><li key={index}>{path.map(id=>graph.nodes.find(node=>node.id===id)?.label ?? id).join(' → ')}</li>)}</ul></details>}
    </section>}
  </div>;
}

export function ScopeIceberg({report}:{report:ScopeReport}) {
  const [selected,setSelected]=useState('');
  const visible=report.features.filter(item=>item.state==='Included' && item.basis==='Client evidence');
  const active=visible.find(item=>item.id===selected) ?? visible[0];
  const related=active?report.dimensions.filter(item=>typeof item.rule.applicability==='object' && item.rule.applicability.feature===active.id && item.inclusion==='Included'):[];
  const requirements=report.graph.nodes.filter(node=>node.type==='Confirmed requirement' && node.provenance==='Client evidence');
  return <section className="panel scope-iceberg">
    <div className="scope-surface"><h2>Above the surface</h2><p>Explicit client features</p>
      <div className="actions">{visible.map(item=><button key={item.id} className="button" aria-pressed={active?.id===item.id} onClick={()=>setSelected(item.id)}>{features.find(rule=>rule.id===item.id)?.label}</button>)}</div>
      {visible.length===0 && <p>No source-backed feature has a matching dependency rule yet.</p>}
      {requirements.length>0 && <details><summary>All confirmed requirements · {requirements.length}</summary><ul>{requirements.map(node=><li key={node.id}>{node.label}</li>)}</ul></details>}
    </div>
    <div className="scope-depth"><h2>Below the surface</h2><p>Related decisions and proposed verification areas</p>
      {related.map(item=><details key={item.id}><summary>{item.title} · {item.status}</summary><p>{item.rule.explanation}</p><p>{item.rule.question}</p><p>Proposed check · {item.rule.acceptance}</p>{item.rule.external && <p>External dependency · {item.rule.external}</p>}</details>)}
    </div>
  </section>;
}

export function ScopeSimulator({baseline, preview, apply}:{
  baseline:ScopeReport;preview:(changes:ScenarioChange[])=>ScopeReport;apply:(changes:ScenarioChange[])=>void
}) {
  const [alternatives,setAlternatives]=useState<[ScenarioChange[],ScenarioChange[]]>([[],[]]);
  const [active,setActive]=useState<0|1>(0);
  const [target,setTarget]=useState('feature:payments');
  const [action,setAction]=useState<ScenarioChange['action']>('add');
  const [text,setText]=useState('');
  const [pending,setPending]=useState(false);
  const [notice,setNotice]=useState('');
  const changes=alternatives[active];
  const after=preview(changes);
  const comparison=compareScopes(baseline,after,changes);
  const clear=(index:0|1)=>setAlternatives(previous=>index===0?[[],previous[1]]:[previous[0],[]]);
  const labels=new Map([...features.map(item=>[`feature:${item.id}`,item.label] as const),...baseline.graph.nodes.map(node=>[node.id,node.label] as const)]);
  const label=(value:string)=>labels.get(value) ?? value;
  const summary=(change:ScenarioChange)=>`${change.action} ${label(change.target)}${change.text?` · ${change.text}`:''}`;
  const formatted=(coverage:ScopeReport['coverage'])=>`${coverage.resolved}/${coverage.applicable} resolved · ${coverage.percent===null?'uncertain':coverage.percent+'%'}`;
  return <div className="stack">
    <section className="panel padded">
      <h2>Compare scope alternatives</h2><p>Draft alternatives are compared locally with your current workspace plan.</p>
      <div className="actions">{([0,1] as const).map(index=><button className="button" key={index} aria-pressed={active===index} onClick={()=>{setActive(index);setPending(false);}}>Alternative {index===0?'A':'B'} · {alternatives[index].length} changes</button>)}</div>
      <form className="stack" onSubmit={event=>{
        event.preventDefault();
        const change={target:target==='custom'?('custom:'+text.trim().toLowerCase()):target,action,text:text.trim()};
        const next=[...changes.filter(item=>item.target!==change.target),change];
        setAlternatives(previous=>active===0?[next,previous[1]]:[previous[0],next]);setPending(false);setNotice('');setText('');
      }}>
        <div className="form-fields">
          <label>Proposed change<select value={action} onChange={event=>setAction(event.target.value as ScenarioChange['action'])}><option value="add">Add feature</option><option value="remove">Remove feature</option><option value="value">Modify value</option><option value="condition">Change condition</option></select></label>
          <label>Target<select value={target} onChange={event=>setTarget(event.target.value)}>
            {features.map(item=><option key={item.id} value={`feature:${item.id}`}>{item.label}</option>)}
            {baseline.graph.nodes.filter(item=>item.id.startsWith('req:') || item.id.startsWith('decision:')).map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
            <option value="custom">Other proposed feature</option>
          </select></label>
        </div>
        <label>Proposed value, condition, or feature name<input value={text} onChange={event=>setText(event.target.value)} maxLength={180} required={target==='custom' || action==='value' || action==='condition'}/></label>
        <div className="actions"><button className="button primary" type="submit">Preview change</button><button className="button" type="button" disabled={!changes.length} onClick={()=>{clear(active);setPending(false);}}>Discard alternative</button></div>
      </form>
      {changes.length>0 && <ul>{changes.map(change=><li key={change.target}>{summary(change)}</li>)}</ul>}
    </section>
    <section className="panel padded">
      <h2>Before and after</h2>
      <p>Current scope · {formatted(baseline.coverage)}</p><p>Alternative A · {formatted(preview(alternatives[0]).coverage)}</p><p>Alternative B · {formatted(preview(alternatives[1]).coverage)}</p>
      <div className="scope-grid">
        <div><h3>Activated dependencies · {comparison.dependencies.length}</h3><ul>{comparison.dependencies.map(edge=><li key={edge.id}>{after.graph.nodes.find(node=>node.id===edge.to)?.label ?? edge.to} · {edge.relation}</li>)}</ul></div>
        <div><h3>New unresolved decisions · {comparison.newDecisions.length}</h3><ul>{comparison.newDecisions.map(item=><li key={item.id}>{item.text}</li>)}</ul></div>
        <div><h3>Affected requirements</h3><ul>{comparison.impacted.map(item=><li key={item}>{item}</li>)}</ul></div>
        <div><h3>Additional technical considerations</h3><ul>{comparison.technical.map(item=><li key={item.id}>{item.label}</li>)}</ul></div>
        <div><h3>New acceptance areas</h3><ul>{comparison.newAcceptance.map(item=><li key={item.id}>{item.detail}</li>)}</ul></div>
        <div><h3>Potential conflicts</h3><ul>{comparison.conflicts.map(item=><li key={item}>{item}</li>)}</ul></div>
      </div>
      <button className="button" disabled={!changes.length} onClick={()=>setPending(true)}>Review application</button>
      {pending && <section className="panel padded" aria-label="Confirm scope changes">
        <h3>Apply these changes to the workspace plan?</h3><ul>{changes.map(change=><li key={change.target}>{summary(change)}</li>)}</ul>
        <p className="quiet">Applied changes are recorded as workspace decisions alongside the original client evidence.</p>
        <div className="actions"><button className="button primary" onClick={()=>{apply(changes);clear(active);setPending(false);setNotice('Applied to the workspace plan.');}}>Confirm and apply</button><button className="button" onClick={()=>setPending(false)}>Cancel</button></div>
      </section>}
      {notice && <p role="status">{notice}</p>}
    </section>
  </div>;
}
