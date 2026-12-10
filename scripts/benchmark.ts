import 'dotenv/config';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { z } from 'zod';
import { createLocalClient, type LocalClient } from '../server/local/client';
import { localConfig } from '../server/local/config';
import { orchestrateLocal } from '../server/local/orchestrator';
import { challengeSchema, proposalSchema } from '../server/local/prompts';
import { benchmarkCases, benchmarkVersion } from '../server/reliability/cases';
import { metricRow, runOfflineBench } from '../server/reliability/lab';
import { evaluateScope } from '../shared/knowledge/scope';

const live=process.argv.includes('--live');
const limit=Math.max(1,Math.min(40,Number(process.argv.find(item=>item.startsWith('--limit='))?.slice(8) ?? (live?1:40)) || 1));
const repeat=Math.max(1,Math.min(5,Number(process.argv.find(item=>item.startsWith('--repeat='))?.slice(9) ?? 1) || 1));
const file=live?'docs/benchmark-live-results.json':'docs/benchmark-offline-results.json';
if(!live) {
  const result=runOfflineBench(limit);
  writeFileSync(file,JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({version:result.version,cases:result.cases.length,output:file}));
} else {
  const config=localConfig();
  const controller=new AbortController();
  process.on('SIGINT',()=>controller.abort());
  const report={version:benchmarkVersion,config,method:'A primary proposals; B the same proposals plus reviewer assessment; C checked compiler output. Stages share model calls. Author-labeled synthetic cases.',cases:[] as Record<string,unknown>[]};
  if(process.argv.includes('--resume') && existsSync(file)) {
    const previous=JSON.parse(readFileSync(file,'utf8'));
    if(JSON.stringify(previous.config)!==JSON.stringify(config)) throw new Error('Resume requires identical local model settings.');
    report.cases=previous.cases;
  }
  for(const item of benchmarkCases.slice(0,limit)) {
    if(controller.signal.aborted) break;
    if(report.cases.some(entry=>entry.id===item.id && !entry.error)) continue;
    const primary:z.infer<typeof proposalSchema>[]=[];
    const secondary:z.infer<typeof challengeSchema>[]=[];
    const client=createLocalClient(config);
    const hooks:LocalClient={...client,async generate<T>(model:string,schema:z.ZodType<T>,prompt:string,payload:object,signal:AbortSignal,cpu?:boolean){
      const output=await client.generate(model,schema,prompt,payload,signal,cpu);
      if(schema===proposalSchema) primary.push(proposalSchema.parse(output));
      if(schema===challengeSchema) secondary.push(challengeSchema.parse(output));
      return output;
    }};
    const start=performance.now();
    let peakRssBytes=process.memoryUsage().rss;
    const raw=()=>({primary,secondary});
    let row:Record<string,unknown>;
    try {
      const runs:Array<{claims:string[];statuses:string[];quotes:string[];decisions:string[];totalMs:number}>=[];
      let analysis!:Awaited<ReturnType<typeof orchestrateLocal>>;
      for(let attempt=0;attempt<repeat;attempt++) {
        const runStart=performance.now();
        if(attempt>0) {primary.length=0;secondary.length=0;}
        analysis=await orchestrateLocal({request:item.source,category:null,clarifications:[],mode:'deep'},controller.signal,undefined,config,hooks);
        peakRssBytes=Math.max(peakRssBytes,process.memoryUsage().rss);
        if(analysis.local?.partial) throw new Error('The local benchmark analysis was partial.');
        const runScope=evaluateScope({analysis});
        const runReqs=analysis.compiler?.requirements.filter(r=>r.classification!=='Missing') ?? [];
        runs.push({
          claims:runReqs.map(r=>r.interpretation).sort(),
          statuses:runReqs.map(r=>`${r.classification}:${r.validationState}`).sort(),
          quotes:runReqs.map(r=>r.evidence[0]?.quote ?? '').sort(),
          decisions:runScope.questions.map(q=>q.dimension).sort(),
          totalMs:Math.round(performance.now()-runStart)
        });
      }
      const expected=item.requirements.map(value=>value.text);
      const A=primary.flatMap(part=>part.findings.map(finding=>({claim:finding.claim,quote:finding.quote,accepted:!finding.unclear})));
      const B=A.map((finding,index)=>({...finding,accepted:finding.accepted && secondary.flatMap(part=>part.reviews).some(review=>review.candidateId===`REQ-${String(index+1).padStart(3,'0')}` && review.assessment==='Supported')}));
      const C=analysis.compiler?.requirements.filter(item=>item.classification!=='Missing').map(item=>({claim:item.interpretation,quote:item.evidence[0]?.quote ?? '',accepted:item.classification==='Confirmed' && item.validationState==='Accepted'})) ?? [];
      const scope=evaluateScope({analysis});
      const consistency=repeat>1?{
        repeats:repeat,
        identicalClaims:runs.every(r=>JSON.stringify(r.claims)===JSON.stringify(runs[0].claims)),
        identicalStatuses:runs.every(r=>JSON.stringify(r.statuses)===JSON.stringify(runs[0].statuses)),
        identicalQuotes:runs.every(r=>JSON.stringify(r.quotes)===JSON.stringify(runs[0].quotes)),
        identicalDecisions:runs.every(r=>JSON.stringify(r.decisions)===JSON.stringify(runs[0].decisions)),
        runTimingsMs:runs.map(r=>r.totalMs)
      }:undefined;
      row={id:item.id,raw:raw(),systems:{A:metricRow(expected,A,item.source),B:metricRow(expected,B,item.source),C:metricRow(expected,C,item.source)},
        totalMs:Math.round(performance.now()-start),peakRssBytes,inference:analysis.local?.calls,coverage:{linked:analysis.compiler?.segments.filter(item=>item.requirementIds.length).length,total:analysis.compiler?.segments.length},
        review:analysis.compiler?.reviewRequired.length,openDecisions:scope.questions.map(item=>item.dimension),diagnostics:analysis.compiler?.diagnostics.map(item=>item.code),...(consistency?{consistency}:{})};
    } catch(error){row={id:item.id,raw:raw(),error:error instanceof Error?error.message:'Inference failed.',totalMs:Math.round(performance.now()-start),peakRssBytes:Math.max(peakRssBytes,process.memoryUsage().rss),inference:client.calls};process.exitCode=1;}
    report.cases=report.cases.filter(entry=>entry.id!==item.id);
    report.cases.push(row);
    writeFileSync(file,JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify({id:item.id,status:row.error?'failed':'measured',output:file}));
  }
}
