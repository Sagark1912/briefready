import type { Input } from '../../shared/contracts';
import { compileRequirements, type CompilerCandidate } from '../compiler/engine';
import { analyzeSourceOnly } from '../compiler/integration';
import { evaluateScope } from '../../shared/knowledge/scope';
import { benchmarkCases, benchmarkVersion } from './cases';

const faults=[
  ['fabricated','Build a website.','Build a website.','Develop a webshop.','BR-E004'],
  ['number','Build a website with five pages.','Build a website with seven pages.','Build a website with five pages.','BR-E002'],
  ['unit','Keep the records for 5 days.','Keep the records for 5 weeks.','Keep the records for 5 days.','BR-E002'],
  ['negation','Do not include online payments.','Include online payments.','Do not include online payments.','BR-E005'],
  ['condition','Add a chatbot only if the budget permits.','Add a chatbot.','Add a chatbot','BR-E006'],
  ['unsupported','Build a website.','Build a database.','Build a website.','BR-E003'],
  ['reference','Build a website.','Build a website.','Build a website.','BR-E007'],
  ['duplicate','Build a website.','Build a website.','Build a website.','BR-E003'],
  ['omitted','Build a website. Provide a contact form.','Build a website.','Build a website.','BR-W006'],
  ['deadline','Deliver within 10 days. Deliver within 20 days.','Deliver within 10 days.','Deliver within 10 days.','BR-E001']
];
export const faultIds=faults.map(item=>item[0]);
export function runFault(id:string) {
  const fault=faults.find(item=>item[0]===id);
  if(!fault) return undefined;
  const [,source,claim,quote,expected]=fault;
  const input:Input={request:source,category:null,clarifications:[]};
  const candidate:CompilerCandidate={id:'TEST-1',category:'General',dimension:'deliverables',claim,citations:[{quote,segmentIds:[id==='reference'?'SRC-99-99':'SRC-1-1']}]};
  const candidates=[candidate];
  if(id==='duplicate') candidates.push({...candidate});
  if(id==='deadline') candidates.push({...candidate,id:'TEST-2',claim:'Deliver within 20 days.',citations:[{quote:'Deliver within 20 days.',segmentIds:['SRC-1-2']}]});
  const report=compileRequirements(input,candidates);
  return {source,candidates,expected,report,matched:report.diagnostics.some(item=>item.code===expected)};
}
export const normalizeMatch=(text:string)=>text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
  .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/g,word=>String('one two three four five six seven eight nine ten'.split(' ').indexOf(word)+1));
export function metricRow(expected:string[],observed:{claim:string;quote:string;accepted:boolean}[],source:string) {
  const expectedKeys=new Set(expected.map(normalizeMatch));
  const supported=new Set(observed.map(item=>normalizeMatch(item.claim)).filter(key=>expectedKeys.has(key))).size;
  const accepted=observed.filter(item=>item.accepted);
  const unsupported=accepted.filter(item=>!expectedKeys.has(normalizeMatch(item.claim))).length;
  const valid=observed.filter(item=>item.quote && source.includes(item.quote)).length;
  return {supported,produced:observed.length,expected:expected.length,unsupported,accepted:accepted.length,valid,quotes:observed.length};
}
export function runOfflineBench(limit:number) {
  return {version:benchmarkVersion,system:'D · rule-based compiler',cases:benchmarkCases.slice(0,limit).map(item=>{
    const start=performance.now();
    const analysis=analyzeSourceOnly({request:item.source,category:null,clarifications:[]});
    const results=analysis.compiler?.requirements.filter(record=>record.classification!=='Missing') ?? [];
    const findings=results.map(record=>({claim:record.interpretation,quote:record.evidence[0]?.quote ?? '',accepted:record.validationState==='Accepted' && record.classification==='Confirmed'}));
    const scope=evaluateScope({analysis});
    return {id:item.id,category:item.category,milliseconds:Math.round((performance.now()-start)*100)/100,counts:metricRow(item.requirements.map(item=>item.text),findings,item.source),
      review:analysis.compiler?.reviewRequired.length ?? 0,coverage:analysis.compiler?.segments.filter(item=>item.requirementIds.length).length ?? 0,
      segments:analysis.compiler?.segments.length ?? 0,openDecisions:scope.questions.map(question=>question.dimension),diagnostics:analysis.compiler?.diagnostics.map(item=>item.code) ?? []};
  })};
}
