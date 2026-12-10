import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeSourceOnly } from '../server/compiler/integration';
import { benchmarkCases } from '../server/reliability/cases';
import { faultIds, runFault, runOfflineBench } from '../server/reliability/lab';
import { buildBrief, formatBrief } from '../src/brief';
import { evaluateScope } from '../shared/knowledge/scope';
import { demoMessages } from '../shared/demo';

test('deterministic briefs separate exclusions and omit unsupported budget values',()=>{
  const input={request:'Build a café website. Do not include online payments. Add login only if approved.',category:null,clarifications:[]};
  const analysis=analyzeSourceOnly(input);
  const sections=buildBrief(analysis,analysis.requirements);
  assert.deepEqual(buildBrief(analysis,analysis.requirements),sections);
  assert.ok(sections.find(item=>item.title==='Explicit exclusions')?.body.includes('Do not include online payments'));
  assert.ok(!sections.find(item=>item.title==='Confirmed scope')?.body.includes('Do not include online payments'));
  assert.ok(!sections.some(item=>item.title==='Budget'));
  assert.ok(formatBrief(sections,analysis.requirements,undefined,true).includes('café'));
});
test('synthetic faults reach the designated compiler rules and benchmark spans use original text',()=>{
  assert.equal(benchmarkCases.length,40);
  for(const item of benchmarkCases) for(const evidence of item.requirements) assert.equal(item.source.slice(evidence.start,evidence.end),evidence.text);
  const outcomes=faultIds.map(id=>runFault(id));
  assert.equal(outcomes.length,10);
  assert.ok(outcomes.every(item=>item?.matched),JSON.stringify(outcomes.filter(item=>!item?.matched).map(item=>item?.expected)));
  assert.equal(runOfflineBench(4).cases.length,4);
});
test('source-only compiler and brief work across seven application categories',()=>{
  for(const [request,category] of [
    ['Build an online store. Include online payments.','ecommerce'],
    ['Build a portfolio website.','website'],
    ['Build a mobile app for bookings.','mobile'],
    ['Build firmware for a motor controller.','embedded'],
    ['Build an IoT monitoring system. Support MQTT.','iot'],
    ['Design a logo.','graphic'],
    ['Build a machine learning model.','ai_ml']
  ]) {
    const analysis=analyzeSourceOnly({request,category:null,clarifications:[]});
    const scope=evaluateScope({analysis});
    assert.equal(scope.category.id,category);
    assert.ok(buildBrief(analysis,analysis.requirements).length>=15);
  }
});

test('the demonstration keeps the payment exclusion, recognizes account scope and reports the guest-login conflict',()=>{
  const base={request:demoMessages[0],category:null,clarifications:[]};
  const first=evaluateScope({analysis:analyzeSourceOnly(base)});
  assert.equal(first.features.find(item=>item.id==='payments')?.state,'Excluded');
  const second={...base,clarifications:[{question:'Next client message',answer:demoMessages[1]}]};
  assert.equal(evaluateScope({analysis:analyzeSourceOnly(second)}).features.find(item=>item.id==='login')?.state,'Included');
  const third=analyzeSourceOnly({...second,clarifications:[...second.clarifications,{question:'Next client message',answer:demoMessages[2]}]});
  assert.ok(third.compiler?.diagnostics.some(item=>item.code==='BR-E001' && item.sourceSegmentIds.length===2));
});
