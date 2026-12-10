import { createHash } from 'node:crypto';
import type { CompilationReport, CompilerSegment } from '../../shared/compiler';
import type { Analysis, Extraction, Finding, Input, Review, SourceRange } from '../../shared/contracts';
import { classify } from '../firewall';
import { verifyQuote } from '../evidence';
import { compileRequirements, type CompilerCandidate } from './engine';
import { segmentIdsForMatch, segmentSources } from './source';

const reqId=(index:number)=>`REQ-${String(index+1).padStart(3,'0')}`;
export const projectIdFor=(input:Input)=>'PRJ-'+createHash('sha256').update(input.request).digest('hex').slice(0,16);

function citationsFor(quote:string,input:Input,segments:CompilerSegment[],range?:SourceRange) {
  const evidence=verifyQuote(quote,input,range);
  const ids=[...new Set(evidence?.matches.flatMap(match=>segmentIdsForMatch(segments,match)) ?? [])];
  return {quote,segmentIds:ids.length ? ids : range ? segments.filter(segment=>segment.source===range.source && segment.end>range.start && segment.start<range.end).map(segment=>segment.id) : segments.map(segment=>segment.id).slice(0,1)};
}

export function compileAnalysis(input: Input, baseline: Analysis, extraction: Extraction, review: Review, settings: {
  ranges?:SourceRange[]; processed?:SourceRange[]; ignored?:CompilerCandidate[]; origin?:CompilationReport['origin']
}={}):Analysis {
  const segments=segmentSources(input);
  const legacy=new Map([...baseline.requirements,...baseline.rejected].map(finding=>[finding.id,finding]));
  const candidates:CompilerCandidate[]=extraction.findings.map((item,index)=>{
    const verdict=review.findings.find(entry=>entry.index===index);
    const original=legacy.get(reqId(index));
    const semanticReview=verdict?.verdict==='Supported'?'Supported':verdict?.verdict==='Unsupported'?'Disputed':verdict?'Uncertain':'Not checked';
    return {
      id:reqId(index),category:original?.category ?? baseline.project.category,dimension:original?.dimension ?? item.dimension,claim:item.claim,
      citations:[citationsFor(item.sourceQuote,input,segments,settings.ranges?.[index]), ...item.additionalEvidence.map(quote=>citationsFor(quote,input,segments))],
      semanticReview,unclear:item.status==='Unclear',conflictAdvisory:verdict?.verdict==='Conflict' || original?.conflict,
      dependencies:baseline.local?.advisories.filter(advisory=>advisory.candidateId===reqId(index)).flatMap(advisory=>advisory.dependency?[advisory.dependency]:[]) ?? []
    };
  });
  const missing=baseline.requirements.filter(item=>item.status==='Missing');
  const report=compileRequirements(input,[...candidates,...settings.ignored ?? []],{
    projectId:projectIdFor(input),processed:settings.processed,origin:settings.origin,
    unresolved:missing.map(item=>({id:item.id,category:item.category,dimension:item.dimension,description:item.claim}))
  });
  const contradicted=new Set(report.diagnostics.filter(item=>item.code==='BR-E001').map(item=>item.requirementId));
  const compiled:Finding[]=[]; const rejected:Finding[]=[];
  const allowed=new Set([...report.accepted,...report.exclusions]);
  for(const item of report.requirements) {
    if (item.classification==='Missing') continue;
    const old=legacy.get(item.id);
    const conflict=contradicted.has(item.id) || Boolean(old?.conflict);
    const status=item.validationState==='Rejected' || item.validationState==='Needs Review' && !conflict ? 'Needs Review'
      : item.classification==='Confirmed' && allowed.has(item.id) && old?.status==='Confirmed' && !conflict ? 'Confirmed' : 'Unclear';
    const record:Finding={id:item.id,dimension:item.scopeDimension,category:item.category,claim:item.interpretation,status,
      priority:old?.priority ?? 'Medium',evidence:conflict && old?.evidence.length ? old.evidence : item.evidence,
      sourceSegmentIds:item.sourceSegmentIds,value:status==='Confirmed'?item.interpretation:null,conflict,
      explanation:report.diagnostics.find(entry=>entry.requirementId===item.id && entry.severity==='Error')?.explanation ?? old?.explanation ?? 'See the compiler checks for this interpretation.'};
    (status==='Needs Review'?rejected:compiled).push(record);
  }
  const requirements=[...compiled,...missing];
  const statusById=new Map(requirements.map(item=>[item.id,item.status]));
  const dimensions=baseline.dimensions.map(item=>{
    if(item.status==='Confirmed' && item.requirementIds.some(id=>statusById.get(id)!=='Confirmed')) return {...item,status:'Unclear' as const};
    return item;
  });
  const scopeCounts={Confirmed:0,Unclear:0,Missing:0}; dimensions.forEach(item=>scopeCounts[item.status]++);
  const counts={Confirmed:0,Unclear:0,Missing:0,'Needs Review':rejected.length}; requirements.forEach(item=>counts[item.status]++);
  const summary=compiled.find(item=>item.status==='Confirmed' && ['deliverables','objective','website_purpose'].includes(item.dimension))?.claim ?? 'The project objective needs confirmation.';
  return {
    ...baseline,project:{...baseline.project,summary},requirements,rejected,dimensions,scopeCounts,counts,
    coverage:baseline.coverage===null || !dimensions.length ? null : Math.round(100*scopeCounts.Confirmed/dimensions.length),
    compiler:report
  };
}

export function analyzeSourceOnly(input: Input): Analysis {
  const segments=segmentSources(input);
  const ranges:SourceRange[]=[];
  const findings:Extraction['findings']=[];
  const direction=/^\s*(?:(?:[-*•]|\d+[.)])\s*)?(?:(?:please|but|actually[, ]*)\s+)?(?:build|provide|deliver|add|include|exclude|support|implement|create|design|enable|disable|allow|prepare|supply|do not|don't|make it|change|revise|replace|remove|drop|use)\b/i;
  for(const [index,segment] of segments.entries()) {
    if(!direction.test(segment.text) && !/^\s*(?:we|i|our team)\s+(?:need|require|want)\b/i.test(segment.text) && !/\b(?:must|shall|should|is required|are required)\b/i.test(segment.text)) continue;
    const next=segments[index+1];
    const end=next && next.source===segment.source && next.sentence===segment.sentence && /^\s*(?:only if|unless|except|instead)\b/i.test(next.text) ? next.end : segment.end;
    const original=segment.source===0?input.request:input.clarifications[segment.source-1].answer;
    const quote=original.slice(segment.start,end).trim();
    const dimension=/\b(?:do not|don't|must not|without|exclude|never)\b/i.test(quote)?'exclusions'
      : /\b(?:budget|cost per)\b/i.test(quote) && /[\d$₹€]/.test(quote)?'budget'
      : /\b(?:deadline|deliver by|due by|within\s+\d+\s+(?:days?|weeks?|months?|hours?))\b/i.test(quote)?'deadline'
      : /\b(?:build|create|design|deliver)\b/i.test(quote)?'deliverables':'functionality';
    findings.push({dimension,claim:quote,sourceQuote:quote,additionalEvidence:[],status:'Confirmed',explanation:'Literal directive detected by a source rule.'});
    ranges.push({...segment,end});
  }
  const site=input.request.match(/\bwebsite\b/i)?.[0];
  const extraction:Extraction={category:site?'Website Development':'Unknown',categoryQuote:site ?? null,findings,relevant:[...new Set(findings.map(item=>item.dimension))],sufficient:findings.length>0};
  const review:Review={findings:[],dimensions:[]};
  const verified=classify(input,extraction,review,{literalWhenUnreviewed:true,candidateRanges:ranges});
  return compileAnalysis(input,verified,extraction,review,{ranges,origin:'Source-only'});
}
