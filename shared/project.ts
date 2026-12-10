import { z } from 'zod';
import { inputSchema, states, type Analysis, type Finding } from './contracts';
import { traverse } from './knowledge/graph';
import type { DependencyGraph } from './knowledge/types';

export type Snapshot={input:z.infer<typeof inputSchema>;analysis:Analysis};
const bounded=z.string().min(1).max(160);
const finding=z.object({id:z.string(),claim:z.string(),dimension:z.string(),status:z.enum(states),
  evidence:z.array(z.object({quote:z.string(),matches:z.array(z.object({source:z.number().int().nonnegative(),start:z.number().int().nonnegative(),end:z.number().int().nonnegative()})),normalized:z.boolean()}))}).passthrough();
const analysisCore=z.object({
  project:z.object({category:z.string(),summary:z.string(),sufficient:z.boolean()}),
  requirements:z.array(finding),rejected:z.array(finding),warnings:z.array(z.string()),
  dimensions:z.array(z.object({id:z.string(),name:z.string(),status:z.string(),requirementIds:z.array(z.string())})),
  questions:z.array(z.object({id:z.string(),dimension:z.string(),text:z.string()})),
  counts:z.record(z.string(),z.number()),scopeCounts:z.record(z.string(),z.number()),coverage:z.number().nullable(),
  compiler:z.object({requirements:z.array(z.object({id:z.string(),checks:z.array(z.object({rule:z.string(),status:z.string(),reason:z.string()})),history:z.array(z.object({action:z.string(),actor:z.string(),at:z.string()})),sourceSegmentIds:z.array(z.string()),interpretation:z.string(),evidence:z.array(z.unknown())})),segments:z.array(z.object({id:z.string(),text:z.string(),requirementIds:z.array(z.string())})),coverageQueue:z.array(z.string()),diagnostics:z.array(z.object({code:z.string(),sourceSegmentIds:z.array(z.string()),evidence:z.array(z.unknown())})),accepted:z.array(z.string()),exclusions:z.array(z.string()),conditional:z.array(z.string()),unresolved:z.array(z.string()),rejected:z.array(z.string()),reviewRequired:z.array(z.string())}).optional(),
  acceptanceTests:z.array(z.object({id:z.string(),requirementId:z.string(),revision:z.string(),evidence:z.array(z.unknown()),title:z.string(),given:z.string(),when:z.string(),then:z.string(),status:z.string()})).optional(),
  scopePlan:z.object({approved:z.boolean(),changes:z.array(z.object({target:z.string(),action:z.enum(['add','remove','value','condition']),text:z.string()}))}).optional()
});
export const snapshotSchema=z.object({input:inputSchema,analysis:z.custom<Analysis>(value=>analysisCore.safeParse(value).success)}).strict();
export const archiveSchema=z.object({format:z.literal('BriefReady Project'),version:z.literal(1),title:bounded,
  revisions:z.array(z.object({kind:z.enum(['Saved','Restored']),at:z.iso.datetime(),snapshot:snapshotSchema})).min(1).max(60),
  baselines:z.array(z.object({name:bounded,at:z.iso.datetime(),snapshot:snapshotSchema})).max(60)
}).strict();
export type ProjectArchive=z.infer<typeof archiveSchema>;
export type LocalProject={id:string;title:string;updated:string;revision:number};
export type ProjectRecord=LocalProject & {snapshot:Snapshot;history:{revision:number;kind:'Saved'|'Restored';at:string}[];baselines:{id:number;name:string;at:string}[];messages:{id:number;order:number;text:string;label?:string;at:string}[]};
export const localId=z.uuid();
export const titleSchema=bounded;
type ChangeType='Added'|'Modified'|'Explicitly removed'|'Unchanged'|'Superseded'|'Newly clarified'|'Newly conditional'|'Conflicting'|'Needs matching'|'Retained';
export type ScopeChange={type:ChangeType;before?:Finding;after?:Finding;reason:string;paths:string[][];candidates?:Finding[]};
const normalize=(value:string)=>value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const numeric=/\b(?:\d+(?:\.\d+)?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty)\b/gi;
const subject=(item:Finding)=>{
  const text=item.evidence.map(entry=>entry.quote).join(' ') || item.claim;
  if(/\bpages?\b/i.test(text) && /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(text)) return 'page count';
  if(/\b(?:days?|months?|deadline|deliver by|due by)\b/i.test(text)) return 'delivery timeline';
  return normalize(text.replace(numeric,' value ').replace(/\b(?:actually|instead|please|must|should|we|the|a|an|add|include|remove|drop|provide|build|create|no longer)\b/gi,' '));
};
export function compareRequirements(before:Analysis,after:Analysis,graph?:DependencyGraph,associations?:Record<string,string>):ScopeChange[] {
  const prior=before.requirements.filter(item=>item.status!=='Missing' && item.evidence.length);
  const next=after.requirements.filter(item=>item.status!=='Missing' && item.evidence.length);
  const seen=new Set<string>();
  const changes:ScopeChange[]=next.map(item=>{
    const manual=associations?.[item.id];
    const manualMatch=manual && manual!=='__new__' ? prior.find(old=>old.id===manual) : undefined;
    const exact=manualMatch ? [manualMatch] : manual==='__new__' ? [] : prior.filter(old=>normalize(old.claim)===normalize(item.claim));
    const comparable=manualMatch ? [manualMatch] : manual==='__new__' ? [] : exact.length?exact:prior.filter(old=>subject(old)===subject(item) && subject(item).length>4);
    const previous=comparable.length===1?comparable[0]:undefined;
    if(previous) seen.add(previous.id);
    const latest=item.evidence.map(entry=>entry.quote).join(' ');
    const remove=/\b(?:remove|drop|no longer|omit)\b/i.test(latest);
    const correction=/\b(?:actually|instead|change|make it|revise|replace|now)\b/i.test(latest);
    const changed=previous && normalize(previous.claim)!==normalize(item.claim);
    const type:ChangeType=manual==='__new__'?'Added':comparable.length>1?'Needs matching':!previous?(remove?'Needs matching':'Added'):remove?'Explicitly removed'
      :item.conflict?'Conflicting':item.status==='Unclear' && /\b(?:only if|unless|optional)\b/i.test(latest) && previous.status==='Confirmed'?'Newly conditional'
      :previous.status==='Unclear' && item.status==='Confirmed'?'Newly clarified':changed?(manualMatch || correction?'Modified':'Needs matching'):'Unchanged';
    const reason=manual==='__new__'?'Marked as a new requirement by human review.':manualMatch?'Linked by human review to the selected earlier requirement.':type==='Needs matching'?'A possible association needs human review. Existing approved information is retained.':type==='Modified'?'Explicit correction wording matches a stable decision subject. Review the new revision before adopting it.':type==='Added'?'A source-linked requirement was not present in the selected earlier revision.':type==='Explicitly removed'?'An explicit removal was detected in cited wording.':type==='Conflicting'?'The compiler retained contradictory source wording.':`The compared requirement is ${type.toLowerCase()}.`;
    const candidates=type==='Needs matching'?(comparable.length?comparable:prior):undefined;
    return {type,before:previous,after:item,reason,paths:graph?traverse(graph,`req:${item.id}`,{direction:'both',maxDepth:4,dependenciesOnly:false}).paths:[],...(candidates?{candidates}:{})};
  });
  for(const item of prior.filter(record=>!seen.has(record.id))) changes.push({type:'Retained',before:item,reason:'A later message omitted this requirement. Its existing revision remains relevant until an explicit change is reviewed.',paths:[]});
  return changes;
}
