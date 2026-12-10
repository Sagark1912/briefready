import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLocalClient } from '../server/local/client';
import { localConfig } from '../server/local/config';
import { orchestrateLocal } from '../server/local/orchestrator';
import { sourceSegments } from '../server/local/segments';
import type { Input, LocalStage } from '../shared/contracts';

const config = localConfig({});
const input: Input = {request:'The website must include a contact form.',category:null,clarifications:[]};
const output = (value: unknown) => Response.json({message:{content:JSON.stringify(value)},eval_count:13,prompt_eval_count:48,load_duration:1000000});
type Chat = {model:string;options:{num_gpu?:number;num_ctx:number};format:unknown;messages:{role:string;content:string}[]};
type Payload = {segmentId:string;text:string;candidates?:{id:string;segmentId:string}[]};
function proposal(payload: Payload) {
  return {category:'Website Development',categoryQuote:'website',findings:[{segmentId:payload.segmentId,dimension:'functionality',claim:payload.text,quote:payload.text,unclear:false}]};
}
function mock(handler: (body:Chat,payload:Payload,signal:AbortSignal | null | undefined)=>Promise<Response> | Response, settings = config) {
  const events:string[] = [];
  const requests:Chat[] = [];
  const client = createLocalClient(settings,async (url,options) => {
    const path = new URL(String(url)).pathname;
    assert.equal(new URL(String(url)).origin,'http://127.0.0.1:11434');
    if (path === '/api/tags') return Response.json({models:[{name:config.analyst},{name:config.reviewer}]});
    if (path === '/api/ps') return Response.json({models:[{name:config.analyst,size:1234,size_vram:567}]});
    if (path === '/api/generate') {
      const body = JSON.parse(String(options?.body));
      assert.equal(body.keep_alive,0);
      events.push(`unload:${body.model}`);
      return Response.json({done:true});
    }
    const body = JSON.parse(String(options?.body));
    requests.push(body);
    events.push(body.model);
    assert.equal(path,'/api/chat');
    assert.equal(body.options.num_ctx,settings.contextTokens);
    assert.equal(body.messages[0].role,'system');
    assert.equal(body.messages[1].role,'user');
    assert.equal(body.tools,undefined);
    return handler(body,JSON.parse(body.messages[1].content),options?.signal);
  });
  return {client,events,requests};
}
const signal = () => new AbortController().signal;

test('Verified analysis uses both installed model roles in order, unloading at stage boundaries',async () => {
  const {client,events} = mock((_body,payload)=>output(payload.candidates
    ? {reviews:payload.candidates.map(item=>({candidateId:item.id,assessment:'Supported',evidenceIds:[item.segmentId],reason:'Explicit wording.',action:'Check the form fields.',conflictQuote:null,dependency:'Form delivery destination',acceptanceTest:'Submit a valid form.'}))}
    : proposal(payload)));
  const stages:LocalStage['stage'][]=[];
  const result=await orchestrateLocal(input,signal(),stage=>stages.push(stage.stage),config,client);
  assert.deepEqual(events,[config.analyst,`unload:${config.analyst}`,config.reviewer,`unload:${config.reviewer}`]);
  assert.deepEqual(stages,['connecting','extracting','reviewing','verifying']);
  assert.equal(result.requirements[0].status,'Confirmed');
  assert.equal(result.local?.mode,'verified');
  assert.equal(result.local?.advisories[0].acceptanceTest,'Submit a valid form.');
  assert.equal(result.local?.calls[0].residentBytes,1234);
  assert.equal(result.local?.calls[0].outputTokens,13);
});

test('Fast skips review and repeated requests release the single-job gate',async () => {
  for (let run=0;run<2;run++) {
    const {client,events} = mock((_body,payload)=>output(proposal(payload)));
    const result=await orchestrateLocal({...input,mode:'fast'},signal(),undefined,config,client);
    assert.deepEqual(events,[config.analyst,`unload:${config.analyst}`]);
    assert.equal(result.requirements[0].status,'Confirmed');
  }
});

test('invalid JSON is retried once, then validated or surfaced as a failure',async () => {
  let count=0;
  const fixed=mock((_body,payload)=>++count===1?output(undefined):output(proposal(payload)));
  const result=await orchestrateLocal({...input,mode:'fast'},signal(),undefined,config,fixed.client);
  assert.deepEqual(result.local?.calls.map(item=>item.outcome),['invalid','ok']);
  const invalid=mock(()=>Response.json({message:{content:'bad JSON'}}));
  await assert.rejects(orchestrateLocal(input,signal(),undefined,config,invalid.client),/invalid structured output twice/);
  assert.equal(invalid.requests.length,2);
});

test('unavailable Ollama and unavailable model return safe errors',async () => {
  const offline=createLocalClient(config,async()=>{throw new TypeError('network');});
  await assert.rejects(orchestrateLocal(input,signal(),undefined,config,offline),/Cannot connect to local Ollama/);
  const absent=createLocalClient(config,async()=>Response.json({models:[]}));
  await assert.rejects(orchestrateLocal(input,signal(),undefined,config,absent),/Local model .* is unavailable/);
});

test('canceling an active job cancels transport, unloads, and frees the gate',async () => {
  const controller = new AbortController();
  let ready!:()=>void;
  const started = new Promise<void>(resolve=>{ready=resolve;});
  const blocked=mock((_body,_payload,abort)=>new Promise((_resolve,reject)=>{
    ready();
    abort?.addEventListener('abort',()=>reject(abort.reason),{once:true});
  }));
  const operation=orchestrateLocal(input,controller.signal,undefined,config,blocked.client);
  await started;
  await assert.rejects(orchestrateLocal(input,signal(),undefined,config,blocked.client),/Another local analysis/);
  controller.abort();
  await assert.rejects(operation,{name:'AbortError'});
  assert.equal(blocked.events.at(-1),`unload:${config.analyst}`);
  const available=mock((_body,payload)=>output(proposal(payload)));
  await orchestrateLocal({...input,mode:'fast'},signal(),undefined,config,available.client);
});

test('provider stalls respect the configured timeout',async () => {
  const settings={...config,timeoutMs:35};
  // AbortSignal.timeout uses an unref'ed timer. Keep the mocked transport alive until abort.
  const blocked=mock((_body,_payload,abort)=>new Promise((_resolve,reject)=>{
    const alive=setTimeout(()=>reject(new Error('transport never canceled')),1000);
    abort?.addEventListener('abort',()=>{clearTimeout(alive);reject(abort.reason);},{once:true});
  }),settings);
  await assert.rejects(orchestrateLocal(input,signal(),undefined,settings,blocked.client),/time limit before completing/);
});

test('long inputs preserve overlapping Unicode ranges and report unprocessed chunks after failure',async () => {
  const long:Input={...input,mode:'fast',request:'Build a website. '+ '界🙂 '.repeat(1000)+'Provide a contact form.'};
  const segments=sourceSegments(long,1100);
  assert.ok(segments.length>2);
  assert.equal(segments[0].start,0);
  assert.equal(segments.at(-1)?.end,long.request.length);
  segments.forEach((segment,i)=>{
    assert.equal(segment.text,long.request.slice(segment.start,segment.end));
    assert.ok(Buffer.byteLength(segment.text)<=1100);
    assert.equal(Buffer.from(segment.text).toString(),segment.text);
    if(i) assert.ok(segment.start < segments[i-1].end);
  });
  let count=0;
  const {client}=mock((_body,payload)=>++count===1?output({category:'Website Development',categoryQuote:'website',findings:[{segmentId:payload.segmentId,dimension:'deliverables',claim:'Build a website',quote:'Build a website',unclear:false}]}):new Response(null,{status:500}));
  const result=await orchestrateLocal(long,signal(),undefined,config,client);
  assert.ok(result.local?.partial);
  assert.equal(result.local?.unprocessed.length,segments.length-1);
  assert.equal(result.coverage,null);
});

test('Ollama memory pressure prompts a local CPU retry before changing the analyst model',async () => {
  const {client,requests}=mock((body,payload)=>body.options.num_gpu===0 ? output(proposal(payload)) : Response.json({error:'failed to allocate RAM'},{status:500}));
  const result=await orchestrateLocal({...input,mode:'fast'},signal(),undefined,config,client);
  assert.deepEqual(requests.map(item=>[item.model,item.options.num_gpu]),[[config.analyst,undefined],[config.analyst,0]]);
  assert.ok(result.warnings.some(warning=>warning.includes('retried on the CPU')));
});

test('a CUDA initialization failure selects CPU for both model stages',async () => {
  const {client,requests}=mock((body,payload)=>{
    if (body.options.num_gpu!==0) return Response.json({error:'CUDA error: shared object initialization failed'},{status:500});
    return output(payload.candidates
      ? {reviews:payload.candidates.map(item=>({candidateId:item.id,assessment:'Supported',evidenceIds:[item.segmentId],reason:'Explicit.',action:'Review.',conflictQuote:null,dependency:null,acceptanceTest:null}))}
      : proposal(payload));
  });
  const result=await orchestrateLocal(input,signal(),undefined,config,client);
  assert.deepEqual(requests.map(item=>[item.model,item.options.num_gpu]),[[config.analyst,undefined],[config.analyst,0],[config.reviewer,0]]);
  assert.equal(result.local?.partial,false);
});

test('Deep reports uncovered segments and defeats false model agreement on an invented claim',async () => {
  const {client}=mock((_body,payload)=>output(payload.candidates
    ? {reviews:payload.candidates.map(item=>({candidateId:item.id,assessment:'Supported',evidenceIds:[item.segmentId],reason:'Model agrees.',action:'Review.',conflictQuote:null,dependency:null,acceptanceTest:null}))}
    : {category:'Website Development',categoryQuote:'website',findings:payload.segmentId==='S1.1'?[{segmentId:payload.segmentId,dimension:'functionality',claim:'Require a CRM.',quote:payload.text,unclear:false}]:[]}));
  const result=await orchestrateLocal({...input,mode:'deep',clarifications:[{question:'Is there anything else?',answer:'Unrelated context.'}]},signal(),undefined,config,client);
  assert.equal(result.counts.Confirmed,0);
  assert.equal(result.local?.mode,'deep');
  assert.deepEqual(result.local?.uncovered.map(range=>range.id),['S2.P1']);
});

test('Fast mode flags conflicting directives from separate chunks and bounds evidence to source ranges',async () => {
  const positive='Users must share reports';
  const negative='Users must not share reports';
  const long:Input={...input,mode:'fast',request:`${positive}. ${'Background information. '.repeat(90)}${negative}.`};
  const {client}=mock((_body,payload)=>{
    const quote=[positive,negative].find(value=>payload.text.includes(value));
    return output({category:'Unknown',categoryQuote:null,findings:quote?[{segmentId:payload.segmentId,dimension:'functionality',claim:quote,quote,unclear:false}]:[]});
  });
  const result=await orchestrateLocal(long,signal(),undefined,config,client);
  const conflicts=result.requirements.filter(item=>item.conflict);
  assert.equal(conflicts.length,2);
  assert.ok(conflicts.every(item=>item.status==='Unclear' && item.evidence.length>=2 && item.sourceSegmentIds?.length===1));
});
