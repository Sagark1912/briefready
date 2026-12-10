import { ArrowDown, ArrowUp, CheckSquare, Clipboard, Download, FileDown, Plus, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Analysis, Finding, Input } from '../shared/contracts';
import { buildBrief, disclaimer, download, draftHeader, formatBrief } from './brief';
import type { Amendments } from './ReviewPanels';

export type ManualItem = { id: string; name: string };
type Props = { analysis: Analysis; input: Input; findings: Finding[]; copy: (text: string) => void };

export function BriefEditor({ analysis, input, findings, amendments, copy, onDraft, previous }: Props & {
  amendments: Amendments; onDraft:(sections:ReturnType<typeof buildBrief>|undefined)=>void; previous?:ReturnType<typeof buildBrief>
}) {
  const [edited, setEditedState] = useState(analysis.briefSections);
  const [includeSource, setIncludeSource] = useState(false);
  const [exportError, setExportError] = useState('');
  const generated=buildBrief(analysis,findings);
  const sections = edited?.map(section=>section.manual ? section : generated.find(item=>item.id===section.id) ?? section) ?? generated;
  const source = includeSource ? input.request : undefined;
  function setEdited(value:ReturnType<typeof buildBrief>|undefined){setEditedState(value);onDraft(value);}
  function move(index: number, direction: number) {
    const next = [...sections];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    setEdited(next);
  }
  function exportFile(format: 'md' | 'txt' | 'json') {
    try {
      setExportError('');
      if (format === 'json') {
        const compiler=analysis.compiler && (includeSource ? analysis.compiler : {
          ...analysis.compiler,
          segments:analysis.compiler.segments.map(({text,...segment})=>{void text;return segment;}),
          diagnostics:analysis.compiler.diagnostics.map(item=>item.requirementId ? item : {...item,evidence:[]})
        });
        const data = { ...analysis, compiler, draftBrief: sections, manualAmendments: amendments, workingRequirements: findings, ...(includeSource ? { originalRequest: input.request } : {}) };
        download('briefready-analysis.json', JSON.stringify(data, null, 2), 'application/json');
      } else {
        download(`briefready-project-brief.${format}`, formatBrief(sections, findings, source, format === 'md'), format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8');
      }
    } catch { setExportError('Export failed. Try again or copy the brief.'); }
  }
  return <>
    <div className="panel document">
      <div className="form-top"><div><p className="eyebrow">EDITABLE DOCUMENT</p><h2>{draftHeader}</h2></div><button className="button" onClick={() => {
        if (!edited || window.confirm('Regenerate the brief and discard its manual changes?')) setEdited(undefined);
      }}><RotateCcw size={16}/> Regenerate</button></div>
      <div className="section-list">{sections.map((section, index) => <div className="edit-section" key={section.id}>
        <div className="form-top"><label htmlFor={`section-${section.id}`}>{section.title} {section.manual && <small className="manual">Manually edited</small>}</label><div className="actions">
          <button className="icon-button" aria-label={`Move ${section.title} up`} disabled={!index} onClick={() => move(index,-1)}><ArrowUp size={16}/></button>
          <button className="icon-button" aria-label={`Move ${section.title} down`} disabled={index === sections.length - 1} onClick={() => move(index,1)}><ArrowDown size={16}/></button>
          <button className="icon-button" aria-label={`Remove ${section.title}`} onClick={() => setEdited(sections.filter(item => item.id !== section.id))}><Trash2 size={16}/></button>
        </div></div>
        <textarea id={`section-${section.id}`} rows={Math.min(8, Math.max(2, section.body.split('\n').length))} value={section.body} onChange={event => setEdited(sections.map(item => item.id === section.id ? { ...item, body: event.target.value, manual: true } : item))}/>
      </div>)}</div>
      <p className="quiet">{disclaimer}</p>
      <div className="actions"><button className="button" onClick={()=>setEdited([...sections,{id:`note-${Date.now()}`,title:'Manual note',body:'',manual:true}])}>Add a manual note</button>
        <button className="button" disabled={!edited} onClick={()=>{if(edited){onDraft(edited);setExportError('Document changes approved for this workspace draft.');}}}>Approve document edits</button></div>
      {previous?.length ? <details><summary>Compare with saved document</summary>{sections.filter(item=>previous.find(old=>old.id===item.id)?.body!==item.body).map(item=><div className="scope-grid" key={item.id}><p>{previous.find(old=>old.id===item.id)?.body ?? 'No earlier section'}</p><p>{item.body}</p></div>)}</details>:null}
    </div>
    <section className="panel export-panel">
      <h2>Copy and export</h2>
      <label className="check-label"><input type="checkbox" checked={includeSource} onChange={event => setIncludeSource(event.target.checked)}/> Include the full original request</label>
      <p className="quiet">Exports include supporting quotations and the draft disclaimer.</p>
      {exportError && <p role="alert">{exportError}</p>}
      <div className="actions">
        <button className="button primary" onClick={() => copy(formatBrief(sections, findings, source))}><Clipboard size={16}/> Copy project brief</button>
        <button className="button" onClick={() => exportFile('md')}><Download size={16}/> Markdown</button>
        <button className="button" onClick={() => exportFile('txt')}><Download size={16}/> Plain text</button>
        <button className="button" onClick={() => exportFile('json')}><FileDown size={16}/> Analysis JSON</button>
        <button className="button" onClick={() => window.print()}><Printer size={16}/> Print / PDF</button>
        {analysis.compiler && <button className="button" onClick={()=>download('briefready-verification.txt',analysis.compiler!.diagnostics.map(item=>`${item.code} · ${item.requirementId ?? item.sourceSegmentIds.join(', ')}\n${item.explanation}\n${item.resolution}`).join('\n\n'),'text/plain;charset=utf-8')}>Export verification report</button>}
      </div>
    </section>
    <article className="print-only">
      <p className="print-brand">BriefReady · {new Date().toLocaleDateString()}</p>
      <h1>{draftHeader}</h1>
      {sections.map(section => <section key={section.id}>
        <h2>{section.title}{section.manual && <small> · Manually edited</small>}</h2>
        <p>{section.body}</p>
      </section>)}
      {findings.some(item => item.status === 'Confirmed' && item.evidence.length > 0) && <section>
        <h2>Evidence references</h2>
        {findings.filter(item => item.status === 'Confirmed' && item.evidence.length > 0).map(item => <p key={item.id}>{item.id} · {item.evidence.map(evidence => evidence.quote).join(' / ')}</p>)}
      </section>}
      {source !== undefined && <section><h2>Original client request</h2><p>{source}</p></section>}
      <footer>{disclaimer}</footer>
    </article>
  </>;
}

export function Checklist({ findings, copy }: Pick<Props, 'findings' | 'copy'>) {
  const [manual, setManual] = useState<ManualItem[]>([]);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [name, setName] = useState('');
  const deliverables = findings.filter(item => item.status === 'Confirmed' && ['deliverables','page_names','screens','campaign_assets'].includes(item.dimension));
  const items = [...deliverables.map(item => ({ id: item.id, name: item.claim, item })), ...manual.map(item => ({ ...item, item: undefined }))];
  return <section className="panel checklist">
    <h2><CheckSquare size={23}/> Deliverables checklist</h2>
    <p className="quiet">Track delivery separately from scope confirmation.</p>
    {!items.length && <p>No confirmed deliverables yet.</p>}
    {items.map(entry => {
      const criteria = entry.item ? findings.filter(finding => finding.status === 'Confirmed' && finding.dimension === 'acceptance_criteria' && finding.evidence.some(evidence => entry.item?.evidence.some(related => evidence.matches.some(a => related.matches.some(b => a.source === b.source && a.start < b.end && b.start < a.end))))).map(finding => finding.claim) : [];
      return <div className="checklist-item" key={entry.id}><label className="check-label"><input type="checkbox" checked={Boolean(done[entry.id])} onChange={event => setDone({ ...done, [entry.id]: event.target.checked })}/><strong>{entry.name}</strong></label>
        {entry.item ? <div className="quiet">{entry.id} · “{entry.item.evidence[0]?.quote}”{criteria.length > 0 && <p>Acceptance criteria · {criteria.join(' · ')}</p>}</div> : <small className="manual">Manual item</small>}
      </div>;
    })}
    <form className="actions checklist-form" onSubmit={event => { event.preventDefault(); if (name.trim()) { setManual([...manual, { id: crypto.randomUUID(), name: name.trim() }]); setName(''); } }}>
      <input aria-label="Manual checklist item" value={name} maxLength={300} onChange={event => setName(event.target.value)} placeholder="Add a manual deliverable"/>
      <button className="button" disabled={!name.trim()}><Plus size={16}/> Add item</button>
      <button className="button" type="button" disabled={!items.length} onClick={() => copy(items.map(item => `- [${done[item.id] ? 'x' : ' '}] ${item.name}${item.item ? ` [${item.id}] — “${item.item.evidence[0]?.quote}”` : ' (Manual item)'}`).join('\n'))}><Clipboard size={16}/> Copy checklist</button>
    </form>
  </section>;
}

