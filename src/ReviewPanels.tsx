import { Clipboard, Link2, MessageSquare, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { priorities, states, type Analysis, type Finding, type Input, type Status } from '../shared/contracts';

export function Badge({ status }: { status: Status }) {
  return <span className={`status ${status.replace(' ', '-')}`}>{status}</span>;
}

export type Amendment = { claim?: string; note?: string; flagged?: boolean };
export type Amendments = Record<string, Amendment>;

export function Requirements({ findings, amendments, update, remove, inspect }: {
  findings: Finding[]; amendments: Amendments; update: (id: string, value: Amendment) => void;
  remove: (id: string) => void; inspect: (id: string, quote: number) => void;
}) {
  const [filter, setFilter] = useState<Status | 'All'>('All');
  const [search, setSearch] = useState('');
  const visible = findings.filter(item => (filter === 'All' || item.status === filter) && [item.claim,item.category,...item.evidence.map(source => source.quote),amendments[item.id]?.claim].join(' ').toLowerCase().includes(search.toLowerCase().trim()));
  return <>
    <div className="panel filter-bar"><label><span className="sr-only">Search requirements</span><input placeholder="Search requirements or evidence" value={search} onChange={event => setSearch(event.target.value)}/></label>
      <label><span className="sr-only">Filter by status</span><select value={filter} onChange={event => setFilter(event.target.value as Status | 'All')}><option>All</option>{states.map(status => <option key={status}>{status}</option>)}</select></label></div>
    <div className="panel requirements"><div className="requirement-row table-head"><span>ID</span><span>Requirement</span><span>Category</span><span>Status</span><span>Priority</span><span>Evidence</span></div>
      {!visible.length && <p className="empty">No findings match these filters.</p>}
      {visible.map(item => <details key={item.id} className="requirement-detail">
        <summary className="requirement-row"><span className="mono">{item.id}</span><strong>{item.claim}{amendments[item.id]?.claim?.trim() && <small className="manual amendment-label">Manual amendment</small>}</strong><span>{item.category}</span><Badge status={item.status}/><span>{item.priority}</span><span>{item.evidence.length ? `${item.evidence.length} quote${item.evidence.length === 1 ? '' : 's'}` : '—'}</span></summary>
        <div className="expanded"><p>{item.value === 'Not specified' && <strong>Not specified. </strong>}{item.explanation}</p>
          {item.evidence.map((evidence,index) => <button className="quote-button" key={evidence.quote} onClick={() => inspect(item.id,index)}><Link2 size={15}/> “{evidence.quote}”</button>)}
          <div className="edit-fields">
            <label><Pencil size={15}/> Manual amendment<input value={amendments[item.id]?.claim ?? ''} placeholder="Enter your own wording" onChange={event => update(item.id,{ claim: event.target.value })}/></label>
            <label>Personal note<input value={amendments[item.id]?.note ?? ''} onChange={event => update(item.id,{ note: event.target.value })}/></label>
          </div>
          <div className="actions"><label className="check-label"><input type="checkbox" checked={Boolean(amendments[item.id]?.flagged)} onChange={event => update(item.id,{ flagged: event.target.checked })}/> Flag for clarification</label><button className="button" onClick={() => remove(item.id)}><Trash2 size={15}/> Remove</button></div>
        </div>
      </details>)}
    </div>
  </>;
}

export function EvidenceExplorer({ input, findings, selected, initialQuote, choose }: { input: Input; findings: Finding[]; selected: string; initialQuote: number; choose: (id: string) => void }) {
  const eligible = findings.filter(item => item.evidence.length);
  const finding = eligible.find(item => item.id === selected) ?? eligible[0];
  const [pick, setPick] = useState({ id: '', quote: 0, occurrence: 0 });
  const quoteIndex = pick.id === finding?.id ? pick.quote : finding?.id === selected ? initialQuote : 0;
  const occurrence = pick.id === finding?.id ? pick.occurrence : 0;
  const evidence = finding?.evidence[quoteIndex];
  const match = evidence?.matches[occurrence];
  const source = match?.source ? input.clarifications[match.source - 1]?.answer ?? '' : input.request;
  const highlight = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    highlight.current?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
  }, [finding?.id, quoteIndex, occurrence]);
  return <div className="evidence-grid">
    <section className="panel padded"><p className="eyebrow">SOURCE TEXT</p><h2>{match?.source ? 'Client clarification answer' : 'Original client request'}</h2>
      {match?.source ? <p className="quiet">{input.clarifications[match.source - 1]?.question}</p> : null}
      <div className="source-text">{match ? <>{source.slice(0, match.start)}<button ref={highlight} className="highlight" key={`${finding?.id}-${quoteIndex}-${occurrence}`} onClick={() => document.getElementById('evidence-finding')?.focus()} aria-label={`Inspect evidence for ${finding?.id}`}>{source.slice(match.start, match.end)}</button>{source.slice(match.end)}</> : source}</div>
      {match && evidence && evidence.matches.length > 1 && <label className="occurrences">Quotation occurrence<select value={occurrence} onChange={event => setPick({ id: finding!.id, quote: quoteIndex, occurrence: Number(event.target.value) })}>{evidence.matches.map((position,index) => <option value={index} key={`${position.source}-${position.start}`}>{index + 1} of {evidence.matches.length} · {position.source ? `Clarification ${position.source}` : 'Original request'}</option>)}</select></label>}
    </section>
    <section className="panel padded"><p className="eyebrow">LINKED FINDING</p><h2>Evidence details</h2>
      {finding ? <><label>Finding<select id="evidence-finding" value={finding.id} onChange={event => { choose(event.target.value); setPick({ id: '', quote: 0, occurrence: 0 }); }}>{eligible.map(item => <option key={item.id} value={item.id}>{item.id} · {item.claim}</option>)}</select></label>
        <p><Badge status={finding.status}/></p><p>{finding.explanation}</p>
        {finding.sourceSegmentIds?.length ? <p className="quiet">Source segments · {finding.sourceSegmentIds.join(', ')}</p> : null}
        {finding.evidence.map((quote,index) => <button key={quote.quote} className="quote-button" aria-pressed={index === quoteIndex} onClick={() => setPick({ id: finding.id, quote: index, occurrence: 0 })}><Link2 size={15}/> “{quote.quote}”</button>)}
        {evidence && <p className="quiet">{evidence.normalized ? 'Matched with whitespace normalization. The highlight retains the original wording and spacing.' : 'Exact quotation verified.'}</p>}
      </> : <p>No linked evidence is available for this analysis.</p>}
    </section>
  </div>;
}

export type QuestionEdit = { text?: string; answer?: string; selected?: boolean };
export type QuestionEdits = Record<string, QuestionEdit>;

export function Questions({ analysis, edits, update, remove, highlighted, copy, reanalyze, busy }: {
  analysis: Analysis; edits: QuestionEdits; update: (id: string, value: QuestionEdit) => void; remove: (id: string) => void;
  highlighted: string; copy: (text: string) => void; reanalyze: (items: Input['clarifications']) => void; busy: boolean;
}) {
  const selected = analysis.questions.filter(item => edits[item.id]?.selected !== false && (edits[item.id]?.text ?? item.text).trim());
  const batch = selected.map((item,index) => `${index + 1}. ${edits[item.id]?.text ?? item.text}`).join('\n');
  const answers = analysis.questions.flatMap(item => {
    const answer = edits[item.id]?.answer?.trim();
    return answer ? [{ question: edits[item.id]?.text?.trim() || item.text, answer }] : [];
  });
  const [showMessage, setShowMessage] = useState(false);
  const message = `Hi, thank you for sharing the project requirements. Before starting development, I’d like to clarify a few details so the final result matches your expectations.\n\n${batch}\n\nThank you!`;
  useEffect(() => {
    if (highlighted) document.getElementById(highlighted)?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);
  return <>
    <div className="panel padded"><div className="actions">
      <button className="button primary" disabled={!batch} onClick={() => copy(batch)}><Clipboard size={16}/> Copy selected questions</button>
      <button className="button" disabled={!batch} onClick={() => setShowMessage(!showMessage)}><MessageSquare size={16}/> {showMessage ? 'Hide client message' : 'Draft client message'}</button>
      <button className="button" disabled={!answers.length || busy || answers.length > 16} onClick={() => reanalyze(answers)}>Reanalyze with answers</button>
    </div>
    {answers.length > 16 && <p role="alert">Reanalysis supports up to 16 answers at a time.</p>}
    {showMessage && batch && <div className="message"><pre>{message}</pre><button className="button" onClick={() => copy(message)}>Copy client message</button></div>}</div>
    {!analysis.questions.length && <p className="panel empty">No clarification questions were generated.</p>}
    {priorities.map(priority => {
      const items = analysis.questions.filter(item => item.priority === priority);
      return items.length > 0 && <section key={priority}><h2 className="priority-title">{priority} priority</h2>
        <div className="stack">{items.map(item => <article id={item.id} key={item.id} className={`panel padded ${highlighted === item.id ? 'focused-question' : ''}`}>
          <div className="form-top"><label className="check-label"><input type="checkbox" checked={edits[item.id]?.selected !== false} onChange={event => update(item.id,{ selected: event.target.checked })}/> {item.id} · {analysis.dimensions.find(dimension => dimension.id === item.dimension)?.name}</label>
          <button className="icon-button" aria-label={`Remove ${item.id}`} onClick={() => remove(item.id)}><Trash2 size={16}/></button></div>
          <label className="question-input"><span className="sr-only">{item.id} question</span><textarea rows={2} maxLength={1000} value={edits[item.id]?.text ?? item.text} onChange={event => update(item.id,{ text: event.target.value })}/></label>
          <p className="quiet">{item.reason}{item.requirementIds.length ? ` · ${item.requirementIds.join(', ')}` : ''}</p>
          <label>Client clarification answer<textarea rows={2} maxLength={1500} value={edits[item.id]?.answer ?? ''} onChange={event => update(item.id,{ answer: event.target.value })} placeholder="Record the client’s answer"/></label>
          <button className="button" onClick={() => copy(edits[item.id]?.text ?? item.text)}><Clipboard size={15}/> Copy question</button>
        </article>)}</div>
      </section>;
    })}
  </>;
}

