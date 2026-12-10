import type { Input, SourceRange } from '../../shared/contracts';
import { sources } from '../evidence';

export type Segment = SourceRange & { text: string };
const bytes = (text: string) => Buffer.byteLength(JSON.stringify(text), 'utf8') - 2;

export function sourceSegments(input: Input, budget: number): Segment[] {
  return sources(input).flatMap((text, source) => {
    const result: Segment[] = [];
    let start = 0;
    while (start < text.length) {
      let end = start;
      let size = 0;
      while (end < text.length) {
        const point = String.fromCodePoint(text.codePointAt(end)!);
        size += bytes(point);
        if (size > budget) break;
        end += point.length;
      }
      if (end < text.length) {
        const boundary = text.slice(start, end).search(/[.!?\n][^.!?\n]{0,100}$/);
        if (boundary > (end - start) * 0.65) end = start + boundary + 1;
      }
      result.push({ id: `S${source + 1}.${result.length + 1}`, source, start, end, text: text.slice(start,end) });
      if (end === text.length) break;
      const tail = [...text.slice(start,end)].slice(-Math.min(100, Math.floor((end-start)/4))).join('');
      start = end - tail.length;
    }
    return result;
  });
}

export function rangeOf({id, source, start, end}: Segment): SourceRange {
  return { id, source, start, end };
}

export function missingPassages(input: Input, processed: Segment[], evidence: {source:number;start:number;end:number}[]): SourceRange[] {
  const endBySource = new Map<number,number>();
  for (const item of processed) endBySource.set(item.source,Math.max(endBySource.get(item.source) ?? 0,item.end));
  const splitter = new Intl.Segmenter(undefined,{granularity:'sentence'});
  return sources(input).flatMap((text,source) => {
    const ranges: SourceRange[] = [];
    let ordinal = 0;
    for (const {segment,index:start} of splitter.segment(text)) {
      const end = start + segment.length;
      ordinal++;
      if (end>(endBySource.get(source) ?? 0)) break;
      if (segment.trim() && !evidence.some(match=>match.source===source && match.start<end && match.end>start)) {
        ranges.push({id:`S${source+1}.P${ordinal}`,source,start,end});
      }
    }
    return ranges;
  });
}
