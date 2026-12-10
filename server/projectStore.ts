import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type { LocalProject, ProjectArchive, ProjectRecord, Snapshot } from '../shared/project';
import { AnalysisError } from './provider';

type Row={id:string;title:string;updated:string;revision:number};
type RevisionRow={number:number;kind:'Saved'|'Restored';at:string;body:string};
type BaselineRow={id:number;name:string;at:string;body:string};
const encode=(value:unknown)=>JSON.stringify(value);
const parse=(body:string)=>JSON.parse(body) as Snapshot;
export const projectDatabasePath=()=>process.env.BRIEFREADY_PROJECT_DB || path.join(process.env.LOCALAPPDATA ?? process.env.XDG_DATA_HOME ?? process.env.USERPROFILE ?? process.cwd(),'BriefReady','projects.sqlite');

export function createProjectStore(filename:string) {
  if(filename!==':memory:') mkdirSync(path.dirname(filename),{recursive:true});
  const db=new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');
  if((db.prepare('PRAGMA user_version').get() as {user_version:number}).user_version===0) {
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE projects (id TEXT PRIMARY KEY,title TEXT NOT NULL,updated TEXT NOT NULL,revision INTEGER NOT NULL);
      CREATE TABLE revisions (project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,number INTEGER NOT NULL,kind TEXT NOT NULL,at TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(project_id,number));
      CREATE TABLE messages (id INTEGER PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,ordinal INTEGER NOT NULL,text TEXT NOT NULL,label TEXT,at TEXT NOT NULL,UNIQUE(project_id,ordinal));
      CREATE TABLE baselines (id INTEGER PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,name TEXT NOT NULL,at TEXT NOT NULL,body TEXT NOT NULL);
      PRAGMA user_version=1; COMMIT;`);
  }
  function transaction<T>(work:()=>T):T {
    db.exec('BEGIN IMMEDIATE');
    try {const result=work();db.exec('COMMIT');return result;}
    catch(error){db.exec('ROLLBACK');throw error;}
  }
  const revisions=(id:string)=>db.prepare('SELECT number,kind,at,body FROM revisions WHERE project_id=? ORDER BY number').all(id) as unknown as RevisionRow[];
  const baselines=(id:string)=>db.prepare('SELECT id,name,at,body FROM baselines WHERE project_id=? ORDER BY id').all(id) as unknown as BaselineRow[];
  function project(id:string) {
    const row=db.prepare('SELECT id,title,updated,revision FROM projects WHERE id=?').get(id) as Row|undefined;
    if(!row) throw new AnalysisError(404,'Local project was not found.');
    return row;
  }
  const messages=(id:string)=>db.prepare('SELECT id,ordinal AS "order",text,label,at FROM messages WHERE project_id=? ORDER BY ordinal').all(id) as unknown as ProjectRecord['messages'];
  function record(id:string):ProjectRecord {
    const row=project(id);
    const history=revisions(id);
    const latest=history.find(item=>item.number===row.revision)!;
    return {...row,snapshot:parse(latest.body),history:history.map(({number,kind,at})=>({revision:number,kind,at})),baselines:baselines(id).map(({id,name,at})=>({id,name,at})),messages:messages(id)};
  }
  function addMessages(id:string,snapshot:Snapshot,at:string) {
    const previous=messages(id);
    const incoming=[{text:snapshot.input.request,label:null},...snapshot.input.clarifications.map(item=>({text:item.answer,label:item.question}))];
    if(previous.some((message,index)=>incoming[index]?.text!==message.text)) throw new AnalysisError(409,'Original client messages are immutable. Start a new project to replace earlier text.');
    for(let i=previous.length;i<incoming.length;i++) {
      const item=incoming[i];
      db.prepare('INSERT INTO messages(project_id,ordinal,text,label,at) VALUES(?,?,?,?,?)').run(id,i+1,item.text,item.label,at);
    }
  }
  function save(title:string,snapshot:Snapshot,id?:string,expected?:number) {
    return transaction(()=>{
      const at=new Date().toISOString();
      if(!id) {
        id=randomUUID();
        db.prepare('INSERT INTO projects VALUES(?,?,?,0)').run(id,title,at);
      }
      const row=project(id);
      if(expected!==undefined && expected!==row.revision) throw new AnalysisError(409,'This project changed in another workspace. Reopen it before saving.');
      addMessages(id,snapshot,at);
      const number=row.revision+1;
      db.prepare("INSERT INTO revisions VALUES(?,?,'Saved',?,?)").run(id,number,at,encode(snapshot));
      db.prepare('UPDATE projects SET updated=?,revision=?,title=? WHERE id=?').run(at,number,title,id);
      return record(id);
    });
  }
  function restore(id:string,number:number) {
    return transaction(()=>{
      const row=project(id);
      const target=revisions(id).find(item=>item.number===number);
      if(!target) throw new AnalysisError(404,'Revision was not found.');
      const current=record(id).snapshot;
      const restored=parse(target.body);
      const snapshot={...restored,input:{...restored.input,clarifications:current.input.clarifications}};
      const at=new Date().toISOString();
      db.prepare("INSERT INTO revisions VALUES(?,?,'Restored',?,?)").run(id,row.revision+1,at,encode(snapshot));
      db.prepare('UPDATE projects SET updated=?,revision=? WHERE id=?').run(at,row.revision+1,id);
      return record(id);
    });
  }
  function baseline(id:string,name:string,snapshot:Snapshot,expected:number) {
    return transaction(()=>{
      const row=project(id);
      if(row.revision!==expected) throw new AnalysisError(409,'Reopen the current revision before creating a baseline.');
      if(!snapshot.analysis.readinessApproval) throw new AnalysisError(400,'Record workspace scope approval before creating a baseline.');
      if(encode(snapshot.input)!==encode(record(id).snapshot.input)) throw new AnalysisError(409,'Save the current source messages before creating a baseline.');
      db.prepare('INSERT INTO baselines(project_id,name,at,body) VALUES(?,?,?,?)').run(id,name,new Date().toISOString(),encode(snapshot));
      return record(id);
    });
  }
  function archive(id:string):ProjectArchive {
    return {format:'BriefReady Project',version:1,title:project(id).title,
      revisions:revisions(id).map(item=>({kind:item.kind,at:item.at,snapshot:parse(item.body)})),
      baselines:baselines(id).map(item=>({name:item.name,at:item.at,snapshot:parse(item.body)}))};
  }
  function importArchive(data:ProjectArchive) {
    return transaction(()=>{
      const id=randomUUID();
      const at=new Date().toISOString();
      db.prepare('INSERT INTO projects VALUES(?,?,?,?)').run(id,data.title,at,data.revisions.length);
      for(const [index,item] of data.revisions.entries()) {
        addMessages(id,item.snapshot,item.at);
        db.prepare('INSERT INTO revisions VALUES(?,?,?,?,?)').run(id,index+1,item.kind,item.at,encode(item.snapshot));
      }
      for(const item of data.baselines) db.prepare('INSERT INTO baselines(project_id,name,at,body) VALUES(?,?,?,?)').run(id,item.name,item.at,encode(item.snapshot));
      return record(id);
    });
  }
  return {close:()=>db.close(),list:()=>db.prepare('SELECT id,title,updated,revision FROM projects ORDER BY updated DESC').all() as unknown as LocalProject[],
    record,save,restore,baseline,archive,importArchive,remove(id:string){project(id);db.prepare('DELETE FROM projects WHERE id=?').run(id);}};
}
export function openExistingProjectStore() {
  const filename=projectDatabasePath();
  return existsSync(filename)?createProjectStore(filename):undefined;
}
