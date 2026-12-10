import assert from 'node:assert/strict';
import { test } from 'node:test';
import { optimizeQuestions, validTestThresholds, templateTests, reconcileTests, readiness, traceMatrix, type CandidateQuestion, type Decision } from '../shared/clarification';
import { analyzeSourceOnly } from '../server/compiler/integration';
import { evaluateScope } from '../shared/knowledge/scope';

const decision=(id:string,weight:number,prerequisites:string[]=[],status:Decision['status']='Open'):Decision=>({id,dimension:id,weight,prerequisites,status,effort:1});
const question=(id:string,covers:string[],effort:1|2|3=1):CandidateQuestion=>({id,text:id,covers,effort,priority:'High',prerequisites:[],evidenceIds:[]});
test('weighted cover handles overlap, prerequisites, resolved and uncovered critical decisions',()=>{
  const result=optimizeQuestions([decision('scope',8),decision('method',8,['scope']),decision('owner',2),decision('resolved',25,[],'Resolved'),decision('uncovered',9)],
    [question('method',['method']),question('scope',['scope','owner']),question('owner',['owner']),question('known',['resolved']),question('bad',['foreign'])],10);
  assert.deepEqual(result.selected.map(item=>item.id),['scope','method']);
  assert.deepEqual(result.uncovered,['uncovered']);
});
test('acceptance thresholds must have evidence, and changed revisions invalidate tests',()=>{
  const analysis=analyzeSourceOnly({request:'Build a website.',category:null,clarifications:[]});
  const cases=templateTests(analysis,evaluateScope({analysis}));
  assert.ok(cases.length);
  assert.equal(validTestThresholds({given:'Ready',when:'Open it',then:'Loads in 2 seconds'},cases[0].evidence),false);
  const changed={...analysis,requirements:analysis.requirements.map(item=>({...item,claim:'Build a larger website.'}))};
  assert.equal(reconcileTests(changed,cases)[0].status,'Needs revalidation');
  assert.ok(traceMatrix(analysis,evaluateScope({analysis}),cases)[0].evidence.length);
  assert.notEqual(readiness(analysis,evaluateScope({analysis}),cases,true).stage,'Approved scope under configured checks');
});
