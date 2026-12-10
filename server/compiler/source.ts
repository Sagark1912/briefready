import type { CompilerSegment } from '../../shared/compiler';
import type { Evidence, Input, SourceRange } from '../../shared/contracts';
import { sources, verifyQuote } from '../evidence';

const splitter = new Intl.Segmenter(undefined,{granularity:'sentence'});
const connector = /[,;]?\s+(?=(?:but|unless|except|only if|instead)\b|and\s+(?:add|include|provide|deliver|build|require|support|enable|disable)\b)|\r?\n+/gi;

export function segmentSources(input: Input): CompilerSegment[] {
  let order=0;
  return sources(input).flatMap((original,source)=>{
    let sentence=0;
    const segments:CompilerSegment[]=[];
    for (const {segment,index} of splitter.segment(original)) {
      sentence++;
      const boundaries=[0,...Array.from(segment.matchAll(connector),match=>match.index+match[0].length),segment.length];
      for (let part=0;part<boundaries.length-1;part++) {
        const start=index+boundaries[part];
        const end=index+boundaries[part+1];
        const text=original.slice(start,end);
        if (!text.trim()) continue;
        segments.push({id:`SRC-${source+1}-${segments.length+1}`,messageId:`MSG-${source+1}`,source,text,start,end,order:++order,sentence,requirementIds:[],status:'Unprocessed'});
      }
    }
    return segments;
  });
}

export function segmentIdsForMatch(segments: CompilerSegment[], match: Evidence['matches'][number]) {
  return segments.filter(segment=>segment.source===match.source && segment.start<match.end && segment.end>match.start).map(segment=>segment.id);
}

export function matchSourceQuote(quote: string, input: Input, scope: CompilerSegment[]) {
  if (!quote.trim()) return null;
  const bySource=new Map<number,CompilerSegment[]>();
  for (const segment of scope) {
    const group=bySource.get(segment.source) ?? [];
    group.push(segment);
    bySource.set(segment.source,group);
  }
  const original=sources(input);
  const exact:Evidence['matches']=[];
  const normalized:Evidence['matches']=[];
  for (const [source, sourceSegments] of bySource) {
    const range:SourceRange={id:'quote-window',source,start:Math.min(...sourceSegments.map(item=>item.start)),end:Math.max(...sourceSegments.map(item=>item.end))};
    const admissible=(span: Evidence['matches'][number])=>{
      const touching=sourceSegments.filter(segment=>segment.start<span.end && segment.end>span.start).sort((a,b)=>a.start-b.start);
      return touching.length>0 && touching[0].start<=span.start && touching[touching.length-1].end>=span.end &&
        !touching.slice(1).some((segment,index)=>original[source].slice(touching[index].end,segment.start).trim());
    };
    for(let start=original[source].indexOf(quote,range.start); start>=0 && start+quote.length<=range.end; start=original[source].indexOf(quote,start+1)) {
      const span={source,start,end:start+quote.length};
      if(admissible(span)) exact.push(span);
    }
    normalized.push(...(verifyQuote(quote,input,range)?.matches.filter(admissible) ?? []));
  }
  const chosen=exact.length ? exact : normalized;
  if (!chosen.length) return null;
  chosen.sort((a,b)=>a.source-b.source || a.start-b.start);
  const first=chosen[0];
  return {quote:original[first.source].slice(first.start,first.end),matches:chosen,normalized:!exact.length} satisfies Evidence;
}

export function contextForEvidence(segments: CompilerSegment[], evidence: Evidence[]) {
  const ids=new Set(evidence.flatMap(item=>item.matches.flatMap(match=>segmentIdsForMatch(segments,match))));
  return segments.filter((segment,index)=>{
    if (ids.has(segment.id)) return true;
    const prior=segments[index-1];
    return prior && ids.has(prior.id) && prior.source===segment.source && prior.sentence===segment.sentence && /^\s*(?:only if|unless|except)\b/i.test(segment.text);
  });
}
