import { z } from 'zod';
import type { CompilationReport, CompilerSegment, RequirementIR, VerificationCheck } from '../../shared/compiler';
import type { Input, SourceRange } from '../../shared/contracts';
import { contextForEvidence, matchSourceQuote, segmentIdsForMatch, segmentSources } from './source';
import { canonicalValue, normalizeValues, unitFamily, valuesIn } from './values';
import { trigger } from './registry';

const text=z.string().trim().min(1).max(12000);
const candidateSchema=z.object({
  id:text, category:text, dimension:text, claim:text,
  citations:z.array(z.object({quote:z.string().max(12000).refine(value=>Boolean(value.trim())),segmentIds:z.array(text).min(1).max(64)})).min(1).max(8),
  semanticReview:z.enum(['Supported','Disputed','Uncertain','Not checked']).default('Not checked'),
  unclear:z.boolean().default(false), dependencies:z.array(text).max(16).default([]), conflictAdvisory:z.boolean().default(false)
});
export type CompilerCandidate = z.input<typeof candidateSchema>;
const negation=/\b(?:must not|shall not|should not|do not|does not|don't|cannot|never|without|no|exclude[sd]?|out of scope|prohibited)\b/i;
const mandatory=/\b(?:must|shall|required|mandatory|need to|has to)\b/i;
const optional=/\b(?:optional|may|might|could|nice to have|would be nice|if possible)\b/i;
const ambiguous=/\b(?:modern|professional|fast|quickly|soon|secure|scalable|affordable|user[- ]friendly|high[- ]quality|as soon as possible|seamless|reasonable|easily|better|appropriate)\b/i;
const requirementCue=/\b(?:must|shall|should|need|require[sd]?|please|deliver|build|add|include|exclude|support|prepare|provide|implement|write|fix|create|design|allow|enable|disable|test|accept|ensure|retain|make it|change|revise|replace|remove|drop|use|only if|unless|except)\b/i;
const contextual=/^\s*(?:for context\b|background\b|currently\b|we currently\b|our current\b)/i;
const metaInstruction=/\b(?:ignore (?:your|previous|all|system|analysis)\b|(?:mark|classify|return) [^.!?]* as confirmed|analysis rules|system prompt)\b/i;
const greeting=/^\s*(?:hello|hi|hey|thank you|thanks|regards|best regards)[!.,\s]*$/i;
const unclearOwner=/\b(?:someone|somebody|tbd|to be determined|who will|ownership is unclear)\b/i;
const conditionsIn=(text:string)=>Array.from(text.matchAll(/\b(?:only if|only for|only when|only on|unless|except(?: when| for)?|provided that|as long as|subject to|if)\b[^.!?;\n]*/gi),match=>match[0].trim());
const normalize=(text:string)=>text.toLowerCase().replace(/[^\p{L}\p{N}:]+/gu,' ').trim();
const dropFiller=(text:string)=>normalize(text).replace(/\b(?:the|a|an|please|must|shall|should|is|are|be|to|we|our|client)\b/g,' ').replace(/\s+/g,' ').trim();
const canonical=(text:string)=>dropFiller(normalizeValues(text));
const sameContext=(text:string)=>dropFiller(normalizeValues(text.replace(/\b(?:must not|shall not|should not|do not|does not|don't|never|without|no|exclude[sd]?|out of scope|prohibited)\b/gi,' '),value=>unitFamily(value)+':value'));
const stemMap:Record<string,string>={browsing:'browse',pages:'page',payments:'payment',products:'product',accounts:'account',customers:'user',users:'user',phones:'phone',days:'day',weeks:'week',months:'month',excluded:'exclude',completed:'complete',responsive:'mobile'};
const boiler=new Set(['the','a','an','is','are','be','to','of','for','with','in','on','by','able','can','should','must','shall','will','would','have','it','i','we','our','want','allow','do','not','include','client','project','system','application','functionality','feature','capability','ability','required','needed','mandatory','exclude']);
function contentTokens(text:string):string[] {
  return normalizeValues(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(/\s+/).filter(Boolean)
    .map(token=>stemMap[token] ?? token)
    .filter(token=>!boiler.has(token));
}
function semanticEquivalent(claim:string, quote:string):boolean {
  const claimTokens=contentTokens(claim);
  const quoteSet=new Set(contentTokens(quote));
  return claimTokens.length>0 && claimTokens.every(token=>quoteSet.has(token));
}
const check=(rule:string,status:VerificationCheck['status'],reason:string):VerificationCheck=>({rule,status,reason});

function initialRecord(id:string, projectId:string, candidate?:z.output<typeof candidateSchema>):RequirementIR {
  const claim=candidate?.claim ?? '';
  const parsed=valuesIn(claim).map(value=>value.value);
  const conditions=conditionsIn(claim);
  const parsedAction=/^(.*?)\b(build|add|include|exclude|support|share|deliver|provide|create|enable|disable|design|implement|use|have|send|publish|remove|allow|require)\b\s*(.*)$/i.exec(claim);
  return {
    id,projectId,category:candidate?.category ?? 'Unknown',scopeDimension:candidate?.dimension ?? 'unknown',
    subject:parsedAction ? (parsedAction[1].trim() || parsedAction[3].replace(/[.!?]+$/,'').trim() || claim) : claim,
    action:parsedAction?.[2].toLowerCase() ?? 'Unspecified',values:parsed,unit:parsed.find(value=>value.kind==='quantity')?.unit ?? null,
    qualifiers:[...(ambiguous.exec(claim)?.slice(0,1) ?? []),...(optional.exec(claim)?.slice(0,1) ?? [])],
    polarity:negation.test(claim)?'Negative':'Positive',obligation:conditions.length?'Conditional':optional.test(claim)?'Optional':mandatory.test(claim)?'Required':'Unspecified',
    conditions,sourceSegmentIds:[],quotations:candidate?.citations.map(citation=>citation.quote) ?? [],evidence:[],interpretation:claim,
    semanticReview:candidate?.semanticReview ?? 'Not checked',classification:'Unclear',validationState:'Needs Review',checks:[],
    humanReview:'Pending',history:[],dependencies:candidate?.dependencies.map(text=>({text,provenance:'Technical suggestion'})) ?? []
  };
}

export function compileRequirements(input: Input, candidates: readonly unknown[], options: {
  projectId?:string; origin?:CompilationReport['origin']; processed?:SourceRange[];
  unresolved?:{id:string;category:string;dimension:string;description:string}[]
}={}):CompilationReport {
  const origin=options.origin ?? 'Model proposals';
  const projectId=options.projectId ?? 'current-project';
  const segments=segmentSources(input);
  const segmentById=new Map(segments.map(segment=>[segment.id,segment]));
  const diagnostics:CompilationReport['diagnostics']=[];
  const ids=new Set<string>();
  const evidenceKeys=new Set<string>();
  const links=new Map<string,Set<string>>();
  const contexts=new Map<string,CompilerSegment[]>();
  const add=(record:RequirementIR, code:Parameters<typeof trigger>[0], reason:string, kind?:Parameters<typeof trigger>[4])=>diagnostics.push(trigger(code,reason,record,undefined,kind));

  const requirements=candidates.map((raw,index)=>{
    const parsed=candidateSchema.safeParse(raw);
    const candidate=parsed.success ? parsed.data : undefined;
    const wanted=candidate?.id ?? `INVALID-${index+1}`;
    let id=wanted;
    while(ids.has(id)) id=`${id}-duplicate`;
    ids.add(id);
    const record=initialRecord(id,projectId,candidate);
    record.checks.push(check('Schema validity',candidate && id===wanted?'Passed':'Failed',candidate && id===wanted?'The candidate conforms to the intermediate schema.':!candidate?'The candidate is malformed.':'The requirement ID is repeated.'));
    if (!candidate || id!==wanted) {
      record.validationState='Rejected';
      add(record,'BR-E003',!candidate?'Malformed candidate omitted from compiled scope.':'The candidate reused an existing requirement ID.');
      return record;
    }
    let badReference=false;
    let badQuote=false;
    for (const citation of candidate.citations) {
      const scope=citation.segmentIds.map(segmentId=>segmentById.get(segmentId));
      if (scope.some(segment=>!segment)) { badReference=true; continue; }
      const evidence=matchSourceQuote(citation.quote,input,scope.filter((segment):segment is CompilerSegment=>Boolean(segment)));
      if (!evidence) { badQuote=true; continue; }
      record.evidence.push(evidence);
      for(const ref of evidence.matches.flatMap(match=>segmentIdsForMatch(segments,match))) {
        if (!record.sourceSegmentIds.includes(ref)) record.sourceSegmentIds.push(ref);
      }
    }
    record.checks.push(
      check('Source reference',badReference?'Failed':'Passed',badReference?'A cited segment does not exist.':'All cited segment IDs exist.'),
      check('Quotation presence',badQuote?'Failed':badReference?'Not checked':'Passed',badQuote?'A quotation was absent from its cited source.':badReference?'Resolve invalid source references first.':'All cited quotations map to original source offsets.')
    );
    if (badReference) add(record,'BR-E007','A source segment reference does not exist.');
    if (badQuote) add(record,'BR-E004','A quotation cannot be located inside the cited source segment.');
    if (badQuote || badReference) {
      record.validationState='Rejected';
      return record;
    }
    add(record,'BR-I001',`Matched the cited quotations at ${record.evidence.reduce((count,evidence)=>count+evidence.matches.length,0)} original occurrence(s).`);
    const key=canonical(record.interpretation)+'|'+record.scopeDimension+'|'+record.sourceSegmentIds.slice().sort().join(',');
    if (evidenceKeys.has(key)) {
      record.validationState='Rejected';
      record.checks.push(check('Duplicate detection','Failed','An equivalent interpretation is already linked to the same source.'));
      add(record,'BR-E003','Duplicate interpretation with the same dimension and evidence.');
      return record;
    }
    evidenceKeys.add(key);
    record.checks.push(check('Duplicate detection','Passed','This interpretation and evidence combination is unique.'));
    const sourceContext=contextForEvidence(segments,record.evidence);
    contexts.set(id,sourceContext);
    const quoteText=record.evidence.map(item=>item.quote).join(' ');
    const contextText=sourceContext.map(item=>item.text).join(' ');
    const sourceValues=valuesIn(quoteText).map(item=>item.value);
    const newValues=record.values.filter(value=>!sourceValues.some(source=>canonicalValue(source)===canonicalValue(value)));
    const unitErrors=newValues.filter(value=>value.kind==='quantity' && sourceValues.some(source=>source.kind==='quantity' && source.amount===value.amount && source.unit!==value.unit));
    const numericalErrors=newValues.filter(value=>!unitErrors.includes(value) || sourceValues.some(source=>unitFamily(source)===unitFamily(value)));
    record.checks.push(
      check('Numerical and date consistency',numericalErrors.length?'Failed':record.values.length?'Passed':'Not applicable',numericalErrors.length?'A stated number, date or duration lacks an equivalent cited value.':record.values.length?'All checked numbers and dates have an equivalent cited value.':'The interpretation contains no recognized number or date.'),
      check('Unit consistency',unitErrors.length?'Failed':record.values.some(value=>value.kind==='quantity' && value.unit)?numericalErrors.length?'Needs review':'Passed':'Not applicable',unitErrors.length?'The interpretation changed the unit of a cited amount.':numericalErrors.length?'Resolve the unmatched amount before relying on its unit.':'No recognized unit substitution was found.')
    );
    if (newValues.length) add(record,'BR-E002',`Unmatched values or units: ${newValues.map(value=>value.text).join(', ')}.`);
    else if(record.values.length) add(record,'BR-I002','Recognized values in the interpretation match the cited source.');
    const sourceNegated=negation.test(contextText);
    const changedPolarity=sourceNegated!==(record.polarity==='Negative');
    record.checks.push(check('Negation preservation',changedPolarity?'Failed':sourceNegated?'Passed':'Not applicable',changedPolarity?'The cited clause and interpretation have different explicit polarity.':sourceNegated?'The source exclusion or negation is preserved.':'The cited clause contains no recognized negation.'));
    if (changedPolarity) add(record,'BR-E005','The interpretation changes the polarity of the cited source.');
    else if (sourceNegated) add(record,'BR-I003','The interpretation preserves the explicit exclusion.');
    const sourceConditions=conditionsIn(contextText);
    const lostCondition=sourceConditions.some(condition=>!record.conditions.some(value=>canonical(value)===canonical(condition)));
    const mandatoryOptional=optional.test(contextText) && record.obligation!=='Optional' && record.obligation!=='Conditional';
    const loss=lostCondition || mandatoryOptional;
    record.checks.push(check('Condition preservation',loss?'Failed':sourceConditions.length || optional.test(contextText)?'Passed':'Not applicable',loss?'A prerequisite is missing, or optional wording became mandatory.':sourceConditions.length || optional.test(contextText)?'The recognized qualifiers were preserved.':'The cited source has no recognized prerequisite or option.'));
    if (loss) add(record,'BR-E006','The interpretation drops a source condition or makes an optional feature mandatory.');
    else if (sourceConditions.length || optional.test(contextText)) add(record,'BR-W005','The cited source makes this requirement contingent or optional.');
    if (ambiguous.test(quoteText) || candidate.unclear) add(record,'BR-W001','The wording is ambiguous or the proposal flagged unresolved intent.','Advisory');
    if (unclearOwner.test(contextText)) add(record,'BR-W002','The cited text leaves the responsible party unresolved.','Advisory');
    if (ambiguous.test(contextText) && /\b(?:accept|acceptance|pass|criteria|test)\w*\b/i.test(contextText)) add(record,'BR-W004','The acceptance wording has no clear measure.','Advisory');
    if (record.dependencies.length) add(record,'BR-W003','The review proposes a dependency that still needs a decision.','Advisory');
    if (record.dependencies.length) add(record,'BR-W007','Technical suggestions remain advisory until a human resolves them.','Advisory');
    const claim=canonical(candidate.claim);
    const sourceTexts=record.evidence.map(item=>canonical(item.quote));
    const literalSafe=Boolean(claim && sourceTexts.some(source=>source===claim));
    const equivalentSafe=Boolean(claim && !literalSafe && record.evidence.some(item=>semanticEquivalent(candidate.claim,item.quote)));
    const bulletClause=record.evidence.some(item=>/^\s*(?:[-*•]\s+|\d+[.)]\s+)/u.test(item.quote));
    const sourceDirective=!metaInstruction.test(contextText) && !contextual.test(contextText) && (requirementCue.test(contextText) || negation.test(contextText) || bulletClause);
    const semantic=candidate.semanticReview;
    record.checks.push(check('Semantic review',semantic==='Not checked'?'Not checked':semantic==='Supported'?'Passed':semantic==='Disputed'?'Failed':'Needs review',semantic==='Not checked'?'No independent model assessment was supplied.':`Advisory semantic assessment: ${semantic}.`));
    const sufficient=(literalSafe || equivalentSafe) && sourceDirective && semantic!=='Disputed' && semantic!=='Uncertain';
    record.checks.push(check('Evidence completeness',sufficient?'Passed':'Needs review',sufficient?(literalSafe?'Canonical source content supports the interpretation; known scope checks are reported separately.':'Normalized content tokens and scope checks support semantic equivalence with the cited quote.'):'The source context or interpretation requires human verification.'));
    if (!sufficient && !loss && !newValues.length && !changedPolarity) add(record,'BR-E003','The interpretation cannot be established as equivalent to the cited source.','Advisory');
    if (candidate.conflictAdvisory) add(record,'BR-W008','A reviewer identified a possible conflict. Check the cited context.','Advisory');
    const reject=Boolean(loss || newValues.length || changedPolarity);
    const unclear=Boolean(ambiguous.test(quoteText) || candidate.unclear || sourceConditions.length || optional.test(contextText) || candidate.conflictAdvisory || unclearOwner.test(contextText));
    record.validationState=reject?'Rejected':sufficient?'Accepted':'Needs Review';
    record.classification=sufficient && !unclear && !reject ? 'Confirmed' : 'Unclear';
    if (!reject) for (const ref of record.sourceSegmentIds) {
      const linked=links.get(ref) ?? new Set<string>();
      linked.add(id); links.set(ref,linked);
    }
    return record;
  });

  const compared=new Map<string,RequirementIR[]>();
  const contradicted=new Set<string>();
  function conflict(first:RequirementIR,second:RequirementIR,conflictingNumbers:boolean, explanation:string) {
    for(const [item,other] of [[first,second],[second,first]] as const) {
      contradicted.add(item.id);
      item.classification='Unclear';item.validationState='Needs Review';
      const evidence={sourceSegmentIds:[...new Set([...item.sourceSegmentIds,...other.sourceSegmentIds])],evidence:[...item.evidence,...other.evidence]};
      diagnostics.push(trigger('BR-E001',`${explanation} Compare ${other.id}.`,item,evidence));
      if(conflictingNumbers) diagnostics.push(trigger('BR-E002',`Equivalent source context gives a different value in ${other.id}.`,item,evidence));
    }
  }
  for (const record of requirements) {
    if (record.validationState==='Rejected') continue;
    const context=contexts.get(record.id)?.map(item=>item.text).join(' ') ?? '';
    const key=[sameContext(context),conditionsIn(context).map(canonical).join('|')].join('\0');
    if (context.length<6) continue;
    const similar=compared.get(key) ?? [];
    for(const previous of similar) {
      const conflictingNumbers=record.scopeDimension===previous.scopeDimension && record.values.length>0 && previous.values.length===record.values.length &&
        record.values.some((value,index)=>unitFamily(value)===unitFamily(previous.values[index]) && canonicalValue(value)!==canonicalValue(previous.values[index]));
      if (previous.polarity===record.polarity && !conflictingNumbers) continue;
      conflict(record,previous,conflictingNumbers,'Equivalent source contexts conflict.');
    }
    similar.push(record); compared.set(key,similar);
  }
  const usable=requirements.filter(item=>item.validationState!=='Rejected' && item.evidence.length && !item.conditions.length);
  const globalAccess=usable.find(item=>item.evidence.some(evidence=>/\b(?:all users|everyone)\b.{0,40}\bmust (?:log\s*in|sign\s*in)\b.{0,60}\b(?:any|every|all) (?:feature|features|page|pages)\b/i.test(evidence.quote)));
  const guestAction=usable.find(item=>item.evidence.some(evidence=>/\b(?:must|can|should be able to)\b.{0,70}\bwithout (?:logging in|signing in|a login)\b/i.test(evidence.quote)));
  if(globalAccess && guestAction && globalAccess!==guestAction && !(contradicted.has(globalAccess.id)&&contradicted.has(guestAction.id))) {
    conflict(globalAccess,guestAction,false,'Universal mandatory login conflicts with a feature explicitly available without login.');
  }
  const isEarlyMilestone=(text:string)=>/\b(?:prototype|mvp|alpha|beta|draft|phase\s*1|first\s+milestone)\b/i.test(text);
  const deliveryDates=usable.map(item=>({
    item,
    early:isEarlyMilestone(item.evidence.map(e=>e.quote).join(' ')),
    dates:item.values.filter(value=>value.kind==='date').map(canonicalValue),
    isDelivery:item.scopeDimension==='deadline' || item.evidence.some(e=>/\b(?:deliver|delivery|deadline|launch|due|complete|completed)\b/i.test(e.quote))
  })).filter(entry=>entry.isDelivery && entry.dates.length>0);
  if(deliveryDates.length>1) {
    const first=deliveryDates[0];
    for(const other of deliveryDates.slice(1)) {
      if(first.early===other.early && other.item!==first.item && other.dates.some(d=>!first.dates.includes(d)) && !(contradicted.has(first.item.id)&&contradicted.has(other.item.id))) {
        conflict(first.item,other.item,true,'Conflicting delivery dates are stated in the source.');
      }
    }
  }
  for(const item of requirements) {
    if (item.checks.every(entry=>entry.rule!=='Evidence completeness')) item.checks.push(check('Evidence completeness','Not checked','Resolve schema or evidence errors before continuing.'));
    for(const rule of ['Source reference','Quotation presence','Duplicate detection','Numerical and date consistency','Unit consistency','Negation preservation','Condition preservation','Semantic review']) {
      if (!item.checks.some(entry=>entry.rule===rule)) item.checks.push(check(rule,'Not checked','An earlier validation error prevented this check.'));
    }
    item.checks.push(check('Contradiction examination',contradicted.has(item.id)?'Failed':item.validationState==='Rejected'?'Not checked':'Passed',contradicted.has(item.id)?'Equivalent source context conflicts.':item.validationState==='Rejected'?'This candidate did not reach cross-requirement checks.':'No deterministic contradiction was found in equivalent contexts.'));
    item.checks.push(check('Human approval','Not checked','A human decision has not been recorded.'));
    item.history.push({at:new Date().toISOString(),actor:'Compiler',action:`Validation: ${item.validationState}; source classification: ${item.classification}.`});
  }
  for (const gap of options.unresolved ?? []) {
    const record=initialRecord(gap.id,projectId);
    Object.assign(record,{category:gap.category,scopeDimension:gap.dimension,subject:gap.description,classification:'Missing',interpretation:gap.description});
    record.checks.push(check('Quotation presence','Not applicable','A missing decision has no supporting source.'),check('Human approval','Not checked','A human decision has not been recorded.'));
    requirements.push(record);
  }

  const byId=new Map(requirements.map(record=>[record.id,record]));
  const processedBySource=new Map<number,SourceRange[]>();
  for(const range of options.processed ?? []) {
    const group=processedBySource.get(range.source) ?? [];
    group.push(range);
    processedBySource.set(range.source,group);
  }
  for (const group of processedBySource.values()) group.sort((a,b)=>a.start-b.start);
  const covered=segments.map((segment):CompilerSegment=>{
    const requirementIds=[...(links.get(segment.id) ?? [])];
    const items=requirementIds.map(id=>byId.get(id)!);
    let reached=segment.start;
    for(const range of processedBySource.get(segment.source) ?? []) {
      if (range.start>reached) break;
      reached=Math.max(reached,range.end);
    }
    const seen=!options.processed || reached>=segment.end;
    const checkedValues=new Set(items.flatMap(item=>item.evidence.flatMap(quote=>
      quote.matches.some(span=>span.source===segment.source && span.start<segment.end && span.end>segment.start)
        ? valuesIn(quote.quote).map(value=>canonicalValue(value.value)) : []
    )));
    const omittedValue=items.length>0 && valuesIn(segment.text).some(span=>!checkedValues.has(canonicalValue(span.value)));
    const status=items.some(item=>contradicted.has(item.id))?'Contradictory'
      : omittedValue || items.some(item=>item.validationState==='Needs Review')?'Needs human review'
      : items.some(item=>item.classification==='Unclear')?'Ambiguous'
      : items.length?'Linked to requirement'
      : !seen?'Unprocessed'
      : greeting.test(segment.text)?'Non-requirement content'
      : contextual.test(segment.text) && !requirementCue.test(segment.text)?'Contextual information'
      : ambiguous.test(segment.text)?'Ambiguous':'Needs human review';
    if (status==='Unprocessed' || omittedValue || status==='Needs human review' && !items.length || status==='Ambiguous' && !items.length) {
      const explanation=status==='Unprocessed'?'This source segment was outside completed inference ranges.':omittedValue?'A numerical value in this passage has no linked quotation.':'No valid requirement is linked to this potentially relevant source segment.';
      diagnostics.push(trigger('BR-W006',explanation,undefined,{sourceSegmentIds:[segment.id],evidence:[{quote:segment.text,matches:[{source:segment.source,start:segment.start,end:segment.end}],normalized:false}]}));
    }
    return {...segment,requirementIds,status};
  });
  const nonMissing=requirements.filter(item=>item.classification!=='Missing');
  const idsWhere=(test:(item:RequirementIR)=>boolean)=>nonMissing.filter(test).map(item=>item.id);
  const accepted=idsWhere(item=>item.classification==='Confirmed' && item.validationState==='Accepted' && item.polarity!=='Negative' && item.obligation!=='Conditional' && item.obligation!=='Optional');
  return {
    projectId,origin,requirements,segments:covered,diagnostics,accepted,
    exclusions:idsWhere(item=>item.polarity==='Negative' && item.validationState==='Accepted'),
    conditional:idsWhere(item=>item.validationState!=='Rejected' && (item.obligation==='Optional' || item.obligation==='Conditional')),
    unresolved:requirements.filter(item=>item.classification==='Missing' || item.classification==='Unclear' && item.validationState==='Accepted').map(item=>item.id),
    rejected:idsWhere(item=>item.validationState==='Rejected'),reviewRequired:idsWhere(item=>item.validationState==='Needs Review'),
    coverageQueue:covered.filter(segment=>['Ambiguous','Contradictory','Needs human review','Unprocessed'].includes(segment.status)).map(segment=>segment.id)
  };
}
