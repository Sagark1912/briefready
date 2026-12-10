import type { StructuredValue } from '../../shared/compiler';

const smallWords = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tensWords = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const basic = [...smallWords,...tensWords,'hundred'];
const numberPattern = `(?:[+-]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?|(?:${basic.join('|')})(?:[- ](?:${basic.join('|')}|and)){0,4})`;
const unitGroups: Record<string,[string,number]> = {};
for (const [base,variants] of Object.entries({
  seconds:{seconds:1,second:1,secs:1,sec:1,minutes:60,minute:60,mins:60,min:60,hours:3600,hour:3600,hrs:3600,hr:3600,days:86400,day:86400,weeks:604800,week:604800},
  metres:{mm:.001,cm:.01,m:1,metres:1,metre:1,meters:1,meter:1,km:1000},
  bytes:{kb:1000,mb:1000000,gb:1000000000,kib:1024,mib:1048576,gib:1073741824},
  page:{pages:1,page:1}, screen:{screens:1,screen:1}, user:{users:1,user:1},
  percent:{percent:1,'%':1}, usd:{usd:1,dollars:1,'$':1}, inr:{inr:1,rupees:1,'₹':1}, eur:{eur:1,'€':1},
  months:{months:1,month:1}, years:{years:1,year:1}
})) {
  for (const [unit,scale] of Object.entries(variants)) unitGroups[unit]=[base,scale];
}
const units=Object.keys(unitGroups).filter(unit=>/^\w/.test(unit)).sort((a,b)=>b.length-a.length).join('|');
const quantity=new RegExp(`(?<![\\p{L}\\p{N}])([$₹€])?\\s*(${numberPattern})(?:\\s*(${units}|%))?(?![\\p{L}\\p{N}])`,'giu');
const months='january february march april may june july august september october november december'.split(' ');
const monthPattern=months.map(month=>month.length>3?`${month}|${month.slice(0,3)}`:month).join('|');
const date=new RegExp(`\\b(?:\\d{4}-\\d{2}-\\d{2}|(?:${monthPattern})\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${monthPattern})\\s+\\d{4})\\b`,'gi');

function numeric(text: string) {
  const number=Number(text.replaceAll(',',''));
  if (Number.isFinite(number)) return number;
  let value=0;
  for (const word of text.toLowerCase().split(/[- ]/)) {
    const small=smallWords.indexOf(word);
    const ten=tensWords.indexOf(word);
    if (small>=0) value+=small;
    else if (ten>=0) value+=(ten+2)*10;
    else if (word==='hundred') value*=100;
  }
  return value;
}

function parseDate(text: string): string | null {
  const iso=/^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const named=text.toLowerCase().match(new RegExp(`\\b(${monthPattern})\\b`));
  const year=iso ? Number(iso[1]) : Number(text.match(/\b\d{4}\b/)?.[0]);
  const month=iso ? Number(iso[2]) : months.findIndex(value=>value.startsWith(named?.[0] ?? '_'))+1;
  const day=iso ? Number(iso[3]) : Number(text.match(/\b\d{1,2}(?=\D|$)/)?.[0]);
  const value=new Date(Date.UTC(year,month-1,day));
  return value.getUTCFullYear()===year && value.getUTCMonth()===month-1 && value.getUTCDate()===day ? value.toISOString().slice(0,10) : null;
}

export function valuesIn(text: string) {
  const spans: {start:number;end:number;value:StructuredValue}[]=[];
  for (const match of text.matchAll(date)) {
    const iso=parseDate(match[0]);
    if (iso) spans.push({start:match.index,end:match.index+match[0].length,value:{kind:'date',iso,text:match[0]}});
  }
  for (const match of text.matchAll(quantity)) {
    const start=match.index+match[0].length-match[0].trimStart().length;
    const end=match.index+match[0].length;
    if (spans.some(span=>span.start<end && span.end>start)) continue;
    const unit=(match[3] || match[1])?.toLowerCase() ?? null;
    spans.push({start,end,value:{kind:'quantity',amount:numeric(match[2]),unit,text:text.slice(start,end)}});
  }
  return spans.sort((a,b)=>a.start-b.start);
}

export function canonicalValue(value:StructuredValue) {
  if (value.kind==='date') return `date:${value.iso}`;
  const [unit,scale]=value.unit ? unitGroups[value.unit] ?? [value.unit,1] : ['unitless',1];
  return `${unit}:${Number((value.amount*scale).toPrecision(12))}`;
}

export function unitFamily(value:StructuredValue) {
  return canonicalValue(value).split(':')[0];
}

export function normalizeValues(text:string, replace:(value:StructuredValue)=>string=canonicalValue) {
  let offset=0;
  let output='';
  for (const span of valuesIn(text)) {
    output+=text.slice(offset,span.start)+' '+replace(span.value)+' ';
    offset=span.end;
  }
  return output+text.slice(offset);
}
