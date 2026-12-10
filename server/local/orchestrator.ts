import type { Analysis, Extraction, Input, LocalReport, LocalStage, Review } from '../../shared/contracts';
import { classify } from '../firewall';
import { verifyQuote } from '../evidence';
import { AnalysisError } from '../provider';
import { createLocalClient, OllamaResourceError, type LocalClient } from './client';
import { localConfig, type LocalConfig } from './config';
import { analystPrompt, challengeSchema, proposalSchema, reviewerPrompt } from './prompts';
import { runLocalJob } from './queue';
import { missingPassages, rangeOf, sourceSegments, type Segment } from './segments';
import { compileAnalysis } from '../compiler/integration';
import { segmentSources } from '../compiler/source';
import type { CompilerCandidate } from '../compiler/engine';

type Candidate = Extraction['findings'][number] & { segment: Segment };
const technical = /\b(auth|log\s?in|security|integration|payment|database|api|data|deploy|budget|date|deadline|must|except|unless)\b|\d/i;
const compact = (value: string) => value.trim().replace(/\s+/g,' ');
const questionContext = (value: string) => {
  let kept = '';
  for (const point of value) {
    if (Buffer.byteLength(JSON.stringify(kept + point))-2>400) break;
    kept += point;
  }
  return kept;
};
const keyFor = (candidate: Candidate) => [candidate.dimension,compact(candidate.claim).toLowerCase(),compact(candidate.sourceQuote)].join('|');
const reqId = (index: number) => `REQ-${String(index + 1).padStart(3,'0')}`;
const inSegment = (quote: string, segment: Segment, input: Input) => Boolean(verifyQuote(quote,input,segment));
const negative = /\b(?:must not|do not|shall not|should not|never|no longer)\b/i;
const contextCondition = /\b(?:only if|unless|except|must not|do not|exclude|optional)\b/i;
type ReviewTarget = {item:Candidate;index:number};

function reviewPayload(batch: ReviewTarget[], known: Candidate[], budget: number) {
  const supplied = [...new Map(batch.map(({item})=>[item.segment.id,item.segment])).values()];
  const descriptions = batch.map(({item,index})=>({id:reqId(index),claim:item.claim,quote:item.sourceQuote,segmentId:item.segment.id}));
  const payload = (items: Segment[]) => ({candidates:descriptions,sources:items.map(segment=>({id:segment.id,text:segment.text}))});
  const size = (items: Segment[]) => Buffer.byteLength(JSON.stringify(payload(items)));
  const related = known.find(candidate =>
    !supplied.some(segment=>segment.id===candidate.segment.id) &&
    batch.some(({item})=>item.dimension===candidate.dimension) &&
    contextCondition.test(candidate.sourceQuote)
  );
  if (related && size([...supplied,related.segment]) <= budget) supplied.push(related.segment);
  return size(supplied) <= budget ? {supplied,payload:payload(supplied)} : undefined;
}

function actionKey(text: string) {
  return compact(text.toLowerCase().replace(/\b(?:must not|do not|shall not|should not|never|no longer|must|shall|should|required to|please|we|you|users?|the app|the website|the system)\b/g, ' ').replace(/[^\p{L}\p{N}]+/gu,' '));
}

export function compileLocal(input: Input, extraction: Extraction, review: Review, candidates: Candidate[]) {
  const stances = new Map<string, { positive?: number; negative?: number }>();
  candidates.forEach((entry,index) => {
    const subject = entry.dimension + ':' + actionKey(entry.sourceQuote);
    if (subject.split(':')[1].length < 5) return;
    const matched = stances.get(subject) ?? {};
    const side = negative.test(entry.sourceQuote) ? 'negative' : 'positive';
    matched[side] ??= index;
    stances.set(subject,matched);
  });
  const conflicts = new Map<number, string>();
  for (const { positive, negative } of stances.values()) {
    if (positive !== undefined && negative !== undefined) {
      conflicts.set(positive,candidates[negative].sourceQuote);
      conflicts.set(negative,candidates[positive].sourceQuote);
    }
  }
  review.findings = candidates.flatMap((candidate,index) => {
    const conflictQuote = conflicts.get(index);
    if (conflictQuote) return [{index,verdict:'Conflict',conflictQuote,explanation:'Source passages give opposite instructions for the same action. Ask the client which applies.'}];
    const advisory = review.findings.find(result => result.index === index);
    if (advisory) return [advisory];
    return [];
  });
  return classify(input,extraction,review,{literalWhenUnreviewed:true,candidateRanges:candidates.map(item=>item.segment)});
}

export async function orchestrateLocal(input: Input, caller: AbortSignal, progress: (event: LocalStage) => void = () => {}, config: LocalConfig = localConfig(), initialClient: LocalClient = createLocalClient(config)): Promise<Analysis> {
  return runLocalJob(caller,async () => {
    const started = performance.now();
    const deadline = AbortSignal.timeout(config.timeoutMs);
    const signal = AbortSignal.any([caller,deadline]);
    const mode = input.mode ?? 'verified';
    const payloadBudget = config.contextTokens - config.outputTokens - 650;
    const segments = sourceSegments(input,Math.max(150,Math.min(1100,Math.floor(payloadBudget/2))));
    const processed = new Set<string>();
    const candidates: Candidate[] = [];
    const seen = new Set<string>();
    const warnings: string[] = [];
    const ignored:CompilerCandidate[]=[];
    const canonicalSegments=segmentSources(input);
    const categoryVotes = new Map<Extraction['category'], {count:number; quote:string}>();
    const advisories: LocalReport['advisories'] = [];
    const assessments: Review['findings'] = [];
    let analyst = config.analyst;
    let analystCpu = config.resourceMode === 'cpu';
    let reviewerCpu = analystCpu;
    const client = initialClient;
    let issue: unknown;
    try {
      progress({stage:'connecting',message:'Checking the installed Ollama models.'});
      const models = await client.models(signal);
      client.checkModel(analyst,models);
      if (mode !== 'fast') client.checkModel(config.reviewer,models);
      try {
        for (const [index, segment] of segments.entries()) {
          progress({stage:'extracting',message:`Extracting requirements from segment ${index + 1} of ${segments.length}.`});
          const question = segment.source ? input.clarifications[segment.source-1].question : undefined;
          const context = question && questionContext(question);
          if (question && question !== context) warnings.push(`Question context for clarification ${segment.source} was shortened to fit the inference budget. The answer text remained intact.`);
          const payload = {segmentId:segment.id,source:segment.source ? 'client clarification answer' : 'original request',text:segment.text,categoryHint:input.category,questionContext:context};
          let result;
          try { result = await client.generate(analyst,proposalSchema,analystPrompt,payload,signal,analystCpu); }
          catch (error) {
            if (!(error instanceof OllamaResourceError)) throw error;
            await client.unload(analyst);
            if (!analystCpu) {
              analystCpu = true;
              reviewerCpu ||= error.causeKind === 'accelerator';
              const reason = error.causeKind === 'memory' ? 'could not allocate accelerator memory' : 'could not start the accelerator runner';
              warnings.push(`${analyst} ${reason}. Extraction retried on the CPU.`);
              progress({stage:'extracting',message:`Retrying ${analyst} on the CPU.`});
              try { result = await client.generate(analyst,proposalSchema,analystPrompt,payload,signal,true); }
              catch (retryError) { if (!(retryError instanceof OllamaResourceError)) throw retryError; }
            }
            if (!result) {
              if (analyst === config.reviewer) throw error;
              client.checkModel(config.reviewer,models);
              await client.unload(analyst);
              analyst = config.reviewer;
              analystCpu = reviewerCpu;
              warnings.push(`The primary model could not run within the available local resources. Remaining extraction used ${analyst}.`);
              progress({stage:'extracting',message:`Retrying this segment with the smaller local model ${analyst}.`});
              result = await client.generate(analyst,proposalSchema,analystPrompt,payload,signal,analystCpu);
            }
          }
          processed.add(segment.id);
          if (result.categoryQuote && inSegment(result.categoryQuote,segment,input)) {
            const vote = categoryVotes.get(result.category);
            categoryVotes.set(result.category,{count:(vote?.count ?? 0)+1,quote:result.categoryQuote});
          }
          for (const item of result.findings) {
            if (item.segmentId !== segment.id || !inSegment(item.quote,segment,input)) {
              warnings.push(`A proposal from ${segment.id} was omitted because its source reference or quotation could not be verified.`);
              const refs=item.segmentId===segment.id
                ? canonicalSegments.filter(part=>part.source===segment.source && part.start<segment.end && part.end>segment.start).map(part=>part.id)
                : [`Unrecognized window ${item.segmentId}`];
              ignored.push({id:`INVALID-${ignored.length+1}`,category:result.category,dimension:item.dimension,claim:item.claim,citations:[{quote:item.quote,segmentIds:refs}]});
              continue;
            }
            const candidate: Candidate = {dimension:item.dimension,claim:item.claim,sourceQuote:item.quote,additionalEvidence:[],status:item.unclear?'Unclear':'Confirmed',explanation:'Extracted from local source text.',segment};
            const key = keyFor(candidate);
            if (!seen.has(key)) { seen.add(key); candidates.push(candidate); }
          }
        }
      } finally { await client.unload(analyst); }

      if (mode !== 'fast') {
        const targets = candidates.map((item,index) => ({item,index})).filter(({item}) => mode === 'deep' || item.status === 'Unclear' || technical.test(item.claim + ' ' + item.sourceQuote) || compact(item.claim) !== compact(item.sourceQuote));
        if (targets.length) try {
          for (let start = 0; start < targets.length;) {
            let batch = targets.slice(start,start+2);
            let context = reviewPayload(batch,candidates,payloadBudget);
            if (!context && batch.length>1) {
              batch = batch.slice(0,1);
              context = reviewPayload(batch,candidates,payloadBudget);
            }
            progress({stage:'reviewing',message:`Reviewing findings ${start + 1}–${start + batch.length} of ${targets.length}.`});
            start += batch.length;
            if (!context) {
              issue = true;
              warnings.push(`${reqId(batch[0].index)} exceeded the reviewer context budget and was left for human review.`);
              continue;
            }
            const {supplied,payload} = context;
            let review;
            try { review = await client.generate(config.reviewer,challengeSchema,reviewerPrompt,payload,signal,reviewerCpu); }
            catch (error) {
              if (!(error instanceof OllamaResourceError) || reviewerCpu) throw error;
              reviewerCpu = true;
              await client.unload(config.reviewer);
              warnings.push(`${config.reviewer} could not use the accelerator. Review retried on the CPU.`);
              progress({stage:'reviewing',message:`Retrying ${config.reviewer} on the CPU.`});
              review = await client.generate(config.reviewer,challengeSchema,reviewerPrompt,payload,signal,true);
            }
            for (const {item,index} of batch) {
              const matches = review.reviews.filter(record => record.candidateId === reqId(index));
              const record = matches.length === 1 ? matches[0] : undefined;
              if (!record || !record.evidenceIds.includes(item.segment.id) || record.evidenceIds.some(id => !supplied.some(segment => segment.id === id))) {
                warnings.push(`${reqId(index)} has no valid advisory review.`);
                assessments.push({index,verdict:'Ambiguous',explanation:'The targeted review did not establish support.',conflictQuote:null});
                continue;
              }
              advisories.push({candidateId:reqId(index),assessment:record.assessment,evidenceIds:record.evidenceIds,reason:record.reason,action:record.action,dependency:record.dependency ?? undefined,acceptanceTest:record.acceptanceTest ?? undefined});
              const conflictQuote = record.conflictQuote && supplied.some(segment => record.evidenceIds.includes(segment.id) && inSegment(record.conflictQuote!,segment,input)) && compact(record.conflictQuote) !== compact(item.sourceQuote) ? record.conflictQuote : null;
              const verdict = record.assessment === 'Disputed' ? conflictQuote ? 'Conflict' : 'Unsupported' : record.assessment === 'Uncertain' ? 'Ambiguous' : 'Supported';
              assessments.push({index,verdict,explanation:record.reason,conflictQuote});
            }
          }
        } finally { await client.unload(config.reviewer); }
      }
    } catch (error) {
      caller.throwIfAborted();
      if (!processed.size) {
        if (deadline.aborted) throw new AnalysisError(504,'Local analysis reached its time limit before completing the first segment.');
        throw error;
      }
      issue = error;
      warnings.push(deadline.aborted ? 'Local analysis reached its time limit. This report is partial.' : `Local analysis stopped early. ${error instanceof AnalysisError ? error.message : 'The inference stage did not finish.'}`);
    }

    progress({stage:'verifying',message:'Checking source evidence, contradictions and coverage.'});
    const categoriesByVotes = [...categoryVotes].filter(([category]) => category !== 'Unknown').sort((a,b) => b[1].count-a[1].count);
    const winner = categoriesByVotes[0];
    const decisive = winner && winner[1].count !== categoriesByVotes[1]?.[1].count;
    const extraction: Extraction = { category:decisive ? winner[0] : 'Unknown',categoryQuote:decisive ? winner[1].quote : null,sufficient:candidates.length>0,relevant:[...new Set(candidates.map(item=>item.dimension))],findings:candidates };
    const review={findings:assessments,dimensions:[]};
    const result = compileLocal(input,extraction,review,candidates);
    const unprocessed = segments.filter(segment=>!processed.has(segment.id));
    const covered = [...result.requirements,...result.rejected].filter(item=>item.status !== 'Needs Review').flatMap(item=>item.evidence.flatMap(evidence=>evidence.matches));
    const uncovered = mode === 'deep' ? missingPassages(input,segments.filter(segment=>processed.has(segment.id)),covered) : [];
    if (unprocessed.length) warnings.push(`${unprocessed.length} source segments were not processed.`);
    if (issue) { result.coverage = null; }
    result.warnings.push(...new Set(warnings));
    result.local = {mode,analyst,reviewer:config.reviewer,elapsedMs:Math.round(performance.now()-started),calls:client.calls,segments:segments.map(rangeOf),unprocessed:unprocessed.map(rangeOf),uncovered,partial:Boolean(issue),advisories};
    return compileAnalysis(input,result,extraction,review,{ranges:candidates.map(item=>item.segment),processed:segments.filter(item=>processed.has(item.id)),ignored});
  });
}
