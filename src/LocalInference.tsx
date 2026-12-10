import { useState } from 'react';
import type { Analysis, AnalysisMode, LocalReport, LocalSettings, LocalStage } from '../shared/contracts';

export function LocalSettingsPanel({mode,onMode,busy}: {mode:AnalysisMode;onMode:(mode:AnalysisMode)=>void;busy:boolean}) {
  const [settings,setSettings] = useState<LocalSettings>();
  const [checking,setChecking] = useState(false);
  const [error,setError] = useState('');
  async function check() {
    setChecking(true);
    setError('');
    try {
      const response = await fetch('/api/local-models',{signal:AbortSignal.timeout(5000)});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setSettings(data);
    } catch (error) {
      setSettings(undefined);
      setError(error instanceof Error ? error.message : 'Unable to check Ollama.');
    } finally {setChecking(false);}
  }
  return <section className="panel padded">
    <h2>Local inference</h2>
    <label>Analysis mode<select disabled={busy} value={mode} onChange={event=>onMode(event.target.value as AnalysisMode)}>
      <option value="fast">Fast — extraction and evidence checks</option>
      <option value="verified">Verified — targeted second-model review</option>
      <option value="deep">Deep Review — broader review and source coverage</option>
    </select></label>
    <p><button type="button" className="button secondary" disabled={checking || busy} onClick={()=>void check()}>{checking?'Checking Ollama…':'Test Ollama connection'}</button></p>
    <div role="status">
      {error && <p>{error}</p>}
      {!settings && !error && !checking && <p>Ollama connection has not been tested.</p>}
      {settings && <>
        <p>Ollama {settings.connected?'connected':'unavailable'}. {settings.error}</p>
        <p>Analyst {settings.analyst} · Reviewer {settings.reviewer}</p>
        <p>Installed models · {settings.installed.join(', ') || 'None reported'}</p>
        <p>{settings.contextTokens} context tokens · {settings.resourceMode} resource mode · {settings.maxActive} active job</p>
      </>}
    </div>
  </section>;
}

export async function readAnalysis(response: Response, progress: (event: LocalStage)=>void): Promise<Analysis> {
  if (!response.ok || !response.headers.get('content-type')?.includes('application/x-ndjson')) {
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? 'Analysis failed. Please retry.');
    return data;
  }
  if (!response.body) throw new Error('Analysis stream is unavailable.');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      buffer += value;
      let end = buffer.indexOf('\n');
      while (end !== -1) {
        const message = JSON.parse(buffer.slice(0,end));
        buffer = buffer.slice(end+1);
        if (message.type === 'error') throw new Error(message.error);
        if (message.type === 'result') return message.result;
        if (message.type === 'progress') progress(message.event);
        end = buffer.indexOf('\n');
      }
    }
  } finally { await reader.cancel().catch(()=>{}); }
  throw new Error('The analysis stream ended before a result was available.');
}

export function LocalReportPanel({report,onRetry,onFallback,busy}: {report:LocalReport;onRetry?:()=>void;onFallback?:()=>void;busy?:boolean}) {
  return <section className="panel padded">
    <h2>Local verification report</h2>
    <p>{report.partial?'Partial analysis · ':''}{report.mode} · {(report.elapsedMs/1000).toFixed(1)} seconds</p>
    <p>Analyst {report.analyst} · Reviewer {report.reviewer}</p>
    <p>{report.segments.length} source segments · {report.unprocessed.length} unprocessed</p>
    {report.partial && <div className="actions">
      {onRetry && <button type="button" className="button secondary" disabled={busy} onClick={onRetry}>Retry local AI analysis</button>}
      {onFallback && <button type="button" className="button" disabled={busy} onClick={onFallback}>Continue in rule-based mode</button>}
    </div>}
    {report.unprocessed.length > 0 && <details><summary>Unprocessed source ranges</summary><ul>
      {report.unprocessed.map(item=><li key={item.id}>{item.id} · {item.source===0?'original request':`clarification ${item.source}`} · character offsets {item.start}–{item.end}</li>)}
    </ul></details>}
    {report.mode === 'deep' && <details><summary>Source passages without matched findings · {report.uncovered.length}</summary>
      {report.uncovered.length>0 && <ul>{report.uncovered.map(item=><li key={item.id}>{item.id} · {item.source===0?'original request':`clarification ${item.source}`} · character offsets {item.start}–{item.end}</li>)}</ul>}
    </details>}
    {report.calls.length>0 && <details><summary>Inference timings and model metrics</summary><ul>{report.calls.map((call,index)=><li key={index}>
      {call.model} · {call.outcome} · {(call.milliseconds/1000).toFixed(1)} s
      {call.promptTokens !== undefined && ` · ${call.promptTokens} prompt tokens`}
      {call.outputTokens !== undefined && ` · ${call.outputTokens} output tokens`}
      {call.loadMilliseconds !== undefined && ` · ${(call.loadMilliseconds/1000).toFixed(1)} s loading`}
      {call.residentBytes !== undefined && ` · ${Math.round(call.residentBytes/1048576)} MiB model allocation`}
      {call.vramBytes !== undefined && ` · ${Math.round(call.vramBytes/1048576)} MiB reported in VRAM`}
    </li>)}</ul></details>}
    {report.advisories.length>0 && <details><summary>Reviewer suggestions for human review</summary><ul>{report.advisories.map(item=><li key={item.candidateId}>
      <strong>{item.candidateId} · {item.assessment}</strong> · {item.evidenceIds.join(', ')}<p>{item.reason}</p><p>{item.action}</p>
      {item.dependency && <p>Suggested dependency · {item.dependency}</p>}
      {item.acceptanceTest && <p>Suggested acceptance test · {item.acceptanceTest}</p>}
    </li>)}</ul></details>}
  </section>;
}
