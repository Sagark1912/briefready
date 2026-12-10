import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileRequirements, type CompilerCandidate } from '../server/compiler/engine';
import { analyzeSourceOnly } from '../server/compiler/integration';
import { segmentSources } from '../server/compiler/source';
import { recordHumanDecision } from '../shared/compiler';
import type { Input } from '../shared/contracts';

const input=(request:string):Input=>({request,category:null,clarifications:[]});
function compile(request:string, claim:string, quote=request, segmentIds=['SRC-1-1']) {
  return compileRequirements(input(request),[{id:'R1',category:'Website',dimension:'deliverables',claim,citations:[{quote,segmentIds}]} satisfies CompilerCandidate]);
}

test('fabricated quotations and foreign segment IDs produce separate errors',()=>{
  const wrongQuote=compile('Build a website.','Build a website.','Build an application.');
  assert.deepEqual(wrongQuote.rejected,['R1']);
  assert.ok(wrongQuote.diagnostics.some(item=>item.code==='BR-E004' && item.requirementId==='R1'));
  const wrongId=compile('Build a website.','Build a website.','Build a website.',['SRC-99-99']);
  assert.deepEqual(wrongId.rejected,['R1']);
  assert.ok(wrongId.diagnostics.some(item=>item.code==='BR-E007'));
  assert.equal(wrongId.requirements[0].evidence.length,0);
});

test('incorrect numbers, units and changed dates are rejected and diagnosed',()=>{
  const amount=compile('Build a website with five pages.','Build a website with seven pages.');
  const unit=compile('Retain the records for 5 days.','Retain the records for 5 weeks.');
  const date=compile('Deliver by 15 March 2027.','Deliver by 2027-03-16.');
  for (const result of [amount,unit,date]) {
    assert.deepEqual(result.rejected,['R1']);
    assert.ok(result.diagnostics.some(item=>item.code==='BR-E002'));
  }
  assert.equal(unit.requirements[0].checks.find(check=>check.rule==='Unit consistency')?.status,'Failed');
  assert.equal(date.requirements[0].values[0].kind,'date');
});

test('equivalent counts, durations and dates pass without identical typography',()=>{
  for (const [source,claim] of [
    ['Build a website with five pages.','Build a website with 5 pages.'],
    ['Deliver within 2 hours.','Deliver within 120 minutes.'],
    ['Deliver by 15 March 2027.','Deliver by 2027-03-15.']
  ]) {
    const result=compile(source,claim);
    assert.deepEqual(result.accepted,['R1']);
    assert.ok(result.diagnostics.some(item=>item.code==='BR-I002'));
  }
});

test('explicit exclusions and their changed polarity remain separate from accepted scope',()=>{
  const source='Do not include online payments.';
  const rejected=compile(source,'Include online payments.');
  assert.deepEqual(rejected.rejected,['R1']);
  assert.ok(rejected.diagnostics.some(item=>item.code==='BR-E005'));
  const preserved=compile(source,source);
  assert.deepEqual(preserved.exclusions,['R1']);
  assert.deepEqual(preserved.accepted,[]);
  assert.ok(preserved.diagnostics.some(item=>item.code==='BR-I003'));
});

test('a lost condition across a clause boundary and optional-to-mandatory change are rejected',()=>{
  const conditional=compile('Add a chatbot only if the budget permits.','A chatbot must be implemented.','Add a chatbot');
  assert.deepEqual(conditional.rejected,['R1']);
  assert.ok(conditional.diagnostics.some(item=>item.code==='BR-E006'));
  const optional=compile('Adding search is optional.','Search must be added.');
  assert.ok(optional.diagnostics.some(item=>item.code==='BR-E006'));
  const retained=compile('Add a chatbot only if the budget permits.','Add a chatbot only if the budget permits.','Add a chatbot only if the budget permits.',['SRC-1-1','SRC-1-2']);
  assert.deepEqual(retained.conditional,['R1']);
});

test('a valid unrelated quote and agreeing reviewer cannot approve an unsupported mandatory feature',()=>{
  const result=compileRequirements(input('Build a website.'),[
    {id:'R1',category:'Website',dimension:'functionality',claim:'A database must be implemented.',citations:[{quote:'Build a website.',segmentIds:['SRC-1-1']}],semanticReview:'Supported'}
  ]);
  assert.deepEqual(result.accepted,[]);
  assert.deepEqual(result.reviewRequired,['R1']);
  assert.ok(result.diagnostics.some(item=>item.code==='BR-E003'));
});

test('contradictory actions and equivalent-context values are kept out of final scope',()=>{
  for (const [first,second,expected] of [
    ['Users must share reports.','Users must not share reports.','BR-E001'],
    ['The site must have five pages.','The site must have seven pages.','BR-E002']
  ]) {
    const result=compileRequirements(input(first+' '+second),[first,second].map((quote,index)=>({id:`R${index+1}`,category:'Website',dimension:'deliverables',claim:quote,citations:[{quote,segmentIds:[`SRC-1-${index+1}`]}]})));
    assert.deepEqual(result.accepted,[]);
    assert.ok(result.diagnostics.some(item=>item.code===expected && item.sourceSegmentIds.length===2));
    assert.ok(result.segments.every(segment=>segment.status==='Contradictory'));
  }
});

test('exact repeated Unicode quotations retain original UTF-16 offsets and all valid occurrences',()=>{
  const quote='Build café 🍰.';
  const request=quote+' '+quote;
  const result=compile(request,quote,quote,['SRC-1-1','SRC-1-2']);
  const matches=result.requirements[0].evidence[0].matches;
  assert.equal(matches.length,2);
  assert.deepEqual(matches.map(match=>request.slice(match.start,match.end)),[quote,quote]);
  assert.equal(matches[1].start,quote.length+1);
  assert.deepEqual(result.segments.map(item=>item.requirementIds),[['R1'],['R1']]);
});

test('whitespace normalization is applied only when necessary and preserves original positions',()=>{
  const result=compile('Build a\twebsite.','Build a website.','Build a website.');
  assert.equal(result.requirements[0].evidence[0].quote,'Build a\twebsite.');
  assert.equal(result.requirements[0].evidence[0].normalized,true);
  assert.deepEqual(result.accepted,['R1']);
  const exact=compile('Build a\twebsite. Build a website.','Build a website.','Build a website.',['SRC-1-1','SRC-1-2']);
  assert.equal(exact.requirements[0].evidence[0].matches.length,1);
  assert.equal(exact.requirements[0].evidence[0].normalized,false);
});

test('exact quotation matching retains leading and trailing source whitespace when cited',()=>{
  const source='  Build a café website. ';
  const result=compile(source,'Build a café website.',source);
  const evidence=result.requirements[0].evidence[0];
  assert.equal(evidence.quote,source);
  assert.equal(evidence.normalized,false);
  assert.deepEqual(evidence.matches,[{source:0,start:0,end:source.length}]);
});

test('source audit detects overlooked clauses and retains connectors and stable source order',()=>{
  const request='Build a website, but include a contact form.\n• Provide admin access.';
  const result=compile(request,'Build a website','Build a website');
  const segments=segmentSources(input(request));
  assert.deepEqual(segments.map(item=>item.order),[1,2,3]);
  assert.ok(segments[1].text.trimStart().startsWith('but'));
  assert.ok(segments.every(item=>item.text===request.slice(item.start,item.end)));
  assert.ok(result.coverageQueue.includes(segments[1].id));
  assert.ok(result.diagnostics.some(item=>item.code==='BR-W006' && item.sourceSegmentIds.includes(segments[2].id)));
});

test('a verified partial quotation leaves unlinked numerical scope in the coverage queue',()=>{
  const result=compile('Build a website with five pages.','Build a website','Build a website');
  assert.ok(result.diagnostics.some(item=>item.code==='BR-I001'));
  assert.ok(result.diagnostics.some(item=>item.code==='BR-W006' && item.explanation.includes('numerical value')));
  assert.deepEqual(result.coverageQueue,['SRC-1-1']);
});

test('ambiguity has its own diagnostic, and human approval never promotes a requirement',()=>{
  const result=compile('Build a modern website.','Build a modern website.');
  assert.deepEqual(result.accepted,[]);
  assert.ok(result.diagnostics.some(item=>item.code==='BR-W001'));
  const updated=recordHumanDecision(result,'R1','Approved','2026-12-09T05:00:00.000Z');
  assert.ok(updated.diagnostics.some(item=>item.code==='BR-I004'));
  assert.equal(updated.requirements[0].humanReview,'Approved');
  assert.equal(updated.requirements[0].classification,'Unclear');
  assert.deepEqual(updated.accepted,[]);
});

test('malformed and duplicate records cannot enter compiled scope',()=>{
  const candidate={id:'R1',category:'Website',dimension:'deliverables',claim:'Build a website.',citations:[{quote:'Build a website.',segmentIds:['SRC-1-1']}]};
  const result=compileRequirements(input('Build a website.'),[candidate,candidate,{claim:'malformed'}]);
  assert.deepEqual(result.accepted,['R1']);
  assert.equal(result.rejected.length,2);
  assert.equal(new Set(result.requirements.map(record=>record.id)).size,3);
});

test('model-free analysis finds literal scope while keeping inferred background in the review queue',()=>{
  const result=analyzeSourceOnly(input('Build a website. There are three existing departments.'));
  assert.equal(result.compiler?.origin,'Source-only');
  assert.equal(result.compiler?.accepted.length,1);
  assert.equal(result.counts.Confirmed,1);
  assert.ok(result.compiler?.segments.some(segment=>segment.text.includes('departments') && result.compiler?.coverageQueue.includes(segment.id)));
});

test('conflicting delivery dates are flagged with BR-E001 and BR-E002 and kept out of confirmed scope',()=>{
  const result=analyzeSourceOnly(input('Deliver the application by 10 January 2027. The final delivery date must be 25 January 2027.'));
  assert.ok(result.compiler?.diagnostics.some(d=>d.code==='BR-E001'));
  assert.ok(result.compiler?.diagnostics.some(d=>d.code==='BR-E002'));
  assert.equal(result.counts.Confirmed,0);
  assert.ok(result.requirements.some(r=>r.conflict));
});

test('conservative semantic equivalence accepts faithful paraphrases while rejecting invented details and preserving milestones/conditions',()=>{
  const equiv=compileRequirements(input('Customers should be able to browse products.'),[
    {id:'R1',category:'E-commerce',dimension:'functionality',claim:'Product browsing functionality is required.',citations:[{quote:'Customers should be able to browse products.',segmentIds:['SRC-1-1']}]}
  ]);
  assert.deepEqual(equiv.accepted,['R1']);
  const invented=compileRequirements(input('I need a simple website.'),[
    {id:'R2',category:'Website',dimension:'deliverables',claim:'The project requires a five-page React website.',citations:[{quote:'simple website',segmentIds:['SRC-1-1']}]}
  ]);
  assert.equal(invented.accepted.length,0);
  const milestones=analyzeSourceOnly(input('Deliver the prototype by 10 January 2027 and the final application by 25 January 2027.'));
  assert.ok(!milestones.compiler?.diagnostics.some(d=>d.code==='BR-E001'));
  const conditional=analyzeSourceOnly(input('Use online payments only for international orders.'));
  assert.equal(conditional.counts.Confirmed,0);
  assert.equal(conditional.compiler?.conditional.length,1);
});
