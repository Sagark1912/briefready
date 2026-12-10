import { useState } from 'react';
import type { Snapshot, LocalProject, ProjectRecord, ProjectArchive } from '../shared/project';
import { compareRequirements } from '../shared/project';
import type { DependencyGraph } from '../shared/knowledge/types';
import { download } from './brief';
import { browserProjectStore } from './browserProjectStore';

const endpoint='/api/projects';
async function request<T>(url:string,method='GET',body?:unknown):Promise<T> {
  const response=await fetch(url,{method,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  if(response.status===204) return undefined as T;
  const data=await response.json();
  if(!response.ok) throw new Error(data.error ?? 'Project operation failed.');
  return data;
}

export function ProjectsPanel({snapshot,project,change,open,addMessage,clear,graph,storageMode='sqlite'}:{
  snapshot?:Snapshot;project?:ProjectRecord;change:(value:ProjectRecord|undefined)=>void;open:(value:ProjectRecord)=>void;
  addMessage?:(text:string,label:string)=>void;clear?:()=>void;graph?:DependencyGraph;storageMode?:'sqlite'|'browser'
}) {
  const [items,setItems]=useState<LocalProject[]>([]);
  const [title,setTitle]=useState(project?.title ?? '');
  const [note,setNote]=useState('');
  const [writing,setWriting]=useState(false);
  const [archive,setArchive]=useState<ProjectArchive>();
  const [left,setLeft]=useState('current');
  const [right,setRight]=useState('revision:1');
  const [message,setMessage]=useState('');
  const [author,setAuthor]=useState('');
  const [baseline,setBaseline]=useState('');
  const [associations,setAssociations]=useState<Record<string,string>>({});
  async function perform(work:()=>Promise<void>) {
    setWriting(true);setNote('');
    try {await work();} catch(error){setNote(error instanceof Error?error.message:'Project operation failed.');}
    finally {setWriting(false);}
  }
  const browser=storageMode==='browser';
  const refresh=()=>perform(async()=>{setItems(browser?await browserProjectStore.list():await request<LocalProject[]>(endpoint));});
  const findSnapshot=(key:string)=>key==='current'?(snapshot ?? project?.snapshot):key.startsWith('baseline:')?archive?.baselines[Number(key.split(':')[1])]?.snapshot:archive?.revisions[Number(key.split(':')[1])-1]?.snapshot;
  const before=findSnapshot(right);
  const after=findSnapshot(left);
  const changes=before && after ? compareRequirements(before.analysis,after.analysis,graph,associations):[];
  function adopt(record:ProjectRecord) {setTitle(record.title);setArchive(undefined);open(record);}
  return <div className="stack">
    <section className="panel padded"><h2>Local projects</h2><p>{browser?'Analyses stay temporary until you save or import a project. Saved projects are stored in this browser\u2019s IndexedDB storage.':'Analyses stay temporary until you save or import a project. The local SQLite file uses ordinary, unencrypted storage.'}</p>
      <label>Local project title<input value={title} maxLength={160} onChange={event=>setTitle(event.target.value)}/></label>
      <div className="actions">
        <button className="button primary" disabled={writing || !snapshot || !title.trim()} onClick={()=>void perform(async()=>{
          const saved=browser
            ? await browserProjectStore.save(title.trim(),snapshot!,project?.id,project?.revision)
            : await request<ProjectRecord>(project?`${endpoint}/${project.id}`:endpoint,project?'PUT':'POST',{title:title.trim(),snapshot,expected:project?.revision});
          change(saved);setArchive(undefined);setNote(`Saved revision ${saved.revision}.`);
        })}>Save local revision</button>
        <button className="button" disabled={writing} onClick={()=>void refresh()}>List saved projects</button>
        {clear && <button className="button" onClick={()=>{if(window.confirm('Clear this temporary workspace? Saved projects will still be available.')) clear();}}>Clear temporary workspace</button>}
      </div>
      <label>Import project archive<input type="file" accept=".json,application/json" disabled={writing} onChange={event=>{
        const file=event.target.files?.[0];event.target.value='';
        if(file && window.confirm('Import this archive into local project storage?')) void perform(async()=>{
          if(file.size>15_000_000) throw new Error('This archive exceeds the supported size.');
          const parsed=JSON.parse(await file.text());
          adopt(browser?await browserProjectStore.importArchive(parsed):await request<ProjectRecord>(endpoint+'/import','POST',parsed));
          setNote('Imported as a separate local project.');
        });
      }}/></label>
      {items.map(item=><p key={item.id}><button className="plain-link" onClick={()=>void perform(async()=>adopt(browser?await browserProjectStore.record(item.id):await request<ProjectRecord>(`${endpoint}/${item.id}`)))}>Open {item.title}</button> · revision {item.revision}</p>)}
    </section>
    {addMessage && <section className="panel padded"><h2>Add a client message</h2><p>Each message is analyzed alongside earlier source text. You can then review the resulting revision before saving.</p>
      <label>Author label (optional)<input maxLength={120} value={author} onChange={event=>setAuthor(event.target.value)}/></label>
      <label>New client message<textarea maxLength={1500} value={message} onChange={event=>setMessage(event.target.value)}/></label>
      <button className="button" disabled={!message.trim() || (snapshot?.input.clarifications.length ?? 0)>=16} onClick={()=>{addMessage(message,author);setMessage('');}}>Analyze new message</button>
    </section>}
    {project && <section className="panel padded"><h2>{project.title} · revision {project.revision}</h2>
      <div className="actions"><button className="button" disabled={writing} onClick={()=>void perform(async()=>setArchive(browser?await browserProjectStore.archive(project.id):await request<ProjectArchive>(`${endpoint}/${project.id}/archive`)))}>Load revision comparison</button>
        <button className="button" disabled={writing} onClick={()=>void perform(async()=>download('briefready-project-archive.json',JSON.stringify(browser?await browserProjectStore.archive(project.id):await request<ProjectArchive>(`${endpoint}/${project.id}/archive`),null,2),'application/json'))}>Export complete project archive</button>
        <button className="button" disabled={writing} onClick={()=>{if(window.confirm(`Delete the local project “${project.title}” and its stored history?`)) void perform(async()=>{
          if(browser) await browserProjectStore.remove(project.id); else await request(`${endpoint}/${project.id}`,'DELETE');
          change(undefined);setArchive(undefined);setItems(previous=>previous.filter(item=>item.id!==project.id));setNote('Local project deleted.');
        });}}>Delete saved project</button></div>
      <details><summary>Immutable client messages · {project.messages.length}</summary><ol>{project.messages.map(item=><li key={item.id}><strong>{item.label || `Client message ${item.order}`}</strong><p>{item.text}</p><p className="quiet">Recorded locally · {new Date(item.at).toLocaleString()}</p></li>)}</ol></details>
      <details><summary>Revision history</summary><ol>{project.history.map(item=><li key={item.revision}>
        {item.kind} revision {item.revision} · {new Date(item.at).toLocaleString()}
        {item.revision!==project.revision && <button className="button" onClick={()=>{if(window.confirm('Restore this scope as a new revision?')) void perform(async()=>adopt(browser?await browserProjectStore.restore(project.id,item.revision):await request<ProjectRecord>(`${endpoint}/${project.id}/restore`,'POST',{revision:item.revision})));}}>Restore revision {item.revision}</button>}
      </li>)}</ol></details>
      <label>Baseline name<input maxLength={160} value={baseline} onChange={event=>setBaseline(event.target.value)}/></label>
      <button className="button" disabled={writing || !baseline.trim() || !snapshot?.analysis.readinessApproval} onClick={()=>{if(snapshot && window.confirm('Record this approved snapshot as an immutable baseline?')) void perform(async()=>{
        change(browser?await browserProjectStore.baseline(project.id,baseline.trim(),snapshot,project.revision):await request<ProjectRecord>(`${endpoint}/${project.id}/baseline`,'POST',{name:baseline.trim(),expected:project.revision,snapshot}));setArchive(undefined);setBaseline('');setNote('Baseline created.');
      });}}>Create reviewed baseline</button>
      <p className="quiet">Baseline creation requires a workspace approval and saved source messages.</p>
      {archive && <div><h3>Compare saved scope</h3><div className="form-fields">{([['Earlier scope',right,setRight],['Later scope',left,setLeft]] as const).map(([label,value,select])=><label key={label}>{label}<select value={value} onChange={event=>select(event.target.value)}>
        <option value="current">Current workspace</option>{archive.revisions.map((_,index)=><option key={index} value={`revision:${index+1}`}>Revision {index+1}</option>)}
        {archive.baselines.map((item,index)=><option key={index} value={`baseline:${index}`}>Baseline · {item.name}</option>)}
      </select></label>)}</div>
        <button className="button" onClick={()=>download('briefready-scope-changes.txt',changes.map(item=>`${item.type}\nBefore ${item.before?.claim ?? '—'}\nAfter ${item.after?.claim ?? '—'}\n${item.reason}`).join('\n\n'),'text/plain')}>Export scope change report</button>
        {changes.map((item,index)=><details key={index}><summary>{item.type} · {item.after?.claim ?? item.before?.claim}</summary>
          <div className="scope-grid"><div><strong>Earlier</strong><p>{item.before?.claim ?? '—'}</p>{item.before?.evidence.map(evidence=><blockquote key={evidence.quote}>{evidence.quote}</blockquote>)}</div>
            <div><strong>Later</strong><p>{item.after?.claim ?? '—'}</p>{item.after?.evidence.map(evidence=><blockquote key={evidence.quote}>{evidence.quote}</blockquote>)}</div></div>
          <p>{item.reason}</p>{item.paths.length>0 && <p>Affected paths · {item.paths.map(path=>path.map(id=>graph?.nodes.find(node=>node.id===id)?.label ?? id).join(' → ')).join(' · ')}</p>}
          {item.type==='Needs matching' && item.after && item.candidates && <label>Associate with earlier requirement
            <select value={associations[item.after.id] ?? ''} onChange={event=>{const value=event.target.value;const id=item.after!.id;setAssociations(prev=>{const next={...prev};if(!value) delete next[id]; else next[id]=value;return next;});}}>
              <option value="">Unresolved — keep for review</option>
              <option value="__new__">Treat as new requirement</option>
              {item.candidates.map(candidate=><option key={candidate.id} value={candidate.id}>{candidate.claim}</option>)}
            </select>
          </label>}
        </details>)}
      </div>}
    </section>}
    {note && <p role="status">{note}</p>}
  </div>;
}
