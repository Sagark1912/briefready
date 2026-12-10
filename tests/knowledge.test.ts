import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeSourceOnly } from '../server/compiler/integration';
import { knowledgeBases } from '../shared/knowledge/catalog';
import { applyScenario,compareScopes,evaluateScope } from '../shared/knowledge/scope';
import { buildGraph,cycles,traverse } from '../shared/knowledge/graph';
import type { GraphNode, ScenarioChange } from '../shared/knowledge/types';

const analyze=(request:string)=>analyzeSourceOnly({request,category:null,clarifications:[]});
test('catalog is versioned, covers project categories and supplies actionable rule metadata',()=>{
  assert.equal(knowledgeBases.length,13);
  for(const category of knowledgeBases) {
    assert.ok(category.version && category.aliases.length && category.explanation);
    assert.ok(category.dimensions.every(item=>item.question && item.acceptance && item.validation.explanation));
  }
});
test('payment defaults are a scope decision, with downstream questions gated until included',()=>{
  const pending=evaluateScope({analysis:analyze('Build an e-commerce website.')});
  assert.ok(pending.questions.some(item=>item.dimension==='feature_scope_payments'));
  assert.equal(pending.questions.some(item=>item.dimension==='payment_provider'),false);
  const included=evaluateScope({analysis:analyze('Build an e-commerce website. Include online payments.')});
  assert.ok(included.questions.some(item=>item.dimension==='payment_provider'));
  assert.ok(included.graph.edges.some(edge=>edge.from==='feature:payments' && edge.to==='decision:payment_provider' && edge.provenance==='Knowledge-base rule'));
  const excluded=evaluateScope({analysis:analyze('Build an e-commerce website. Do not include online payments.')});
  assert.equal(excluded.dimensions.find(item=>item.id==='payment_provider')?.status,'Not applicable');
  assert.equal(excluded.questions.some(item=>item.dimension==='payment_provider'),false);
  assert.ok(excluded.graph.edges.some(edge=>edge.to==='feature:payments' && edge.relation==='Excludes'));
});

test('direct source exclusions stay active when a partial inference omitted all feature findings',()=>{
  const full=analyze('Build an e-commerce website. Do not include online payments.');
  const partial={...full,requirements:[],rejected:[],project:{...full.project,category:'Unknown' as const,evidence:null}};
  const report=evaluateScope({analysis:partial});
  assert.equal(report.category.id,'ecommerce');
  assert.equal(report.features.find(item=>item.id==='payments')?.state,'Excluded');
  assert.equal(report.questions.some(item=>item.dimension==='payment_provider'),false);
  assert.ok(report.graph.edges.some(edge=>edge.provenance==='Client evidence' && edge.relation==='Excludes'));
});
test('conditional payments ask for scope first, and notify that coverage is uncertain',()=>{
  const report=evaluateScope({analysis:analyze('Build an e-commerce website. Add online payments only if the budget permits.')});
  assert.notEqual(report.features.find(item=>item.id==='payments')?.state,'Included');
  assert.ok(report.questions.some(item=>item.dimension==='feature_scope_payments'));
  assert.equal(report.coverage.percent,null);
});
test('source terminology corrects a mistaken inferred category; manual corrections are labeled',()=>{
  const incorrect={...analyze('Build an Android app.'),project:{...analyze('Build a website.').project,category:'Website Development' as const,evidence:null}};
  assert.equal(evaluateScope({analysis:incorrect}).category.id,'mobile');
  const graphic=evaluateScope({analysis:incorrect,manualCategory:'graphic'});
  assert.equal(graphic.category.basis,'Manual correction');
  assert.equal(graphic.questions.some(item=>item.dimension==='payment_provider'),false);
  assert.equal(evaluateScope({analysis:analyze('Review the options.')}).coverage.percent,null);
});
test('coverage is calculated only from included items and no budget is invented',()=>{
  const report=evaluateScope({analysis:analyze('Build a website. Do not include online payments.')});
  assert.equal(report.coverage.applicable,report.coverage.included.length);
  assert.equal(report.coverage.resolved,report.dimensions.filter(item=>item.status==='Resolved' && item.inclusion==='Included').length);
  assert.equal(report.coverage.percent,Math.round(100*report.coverage.resolved/report.coverage.applicable));
  assert.equal(report.dimensions.find(item=>item.id==='budget')?.status,'Unspecified');
  assert.ok(!report.coverage.included.includes('payment_provider'));
});
test('graph deduplicates nodes and edges, reports cycles and bounds traversal',()=>{
  const nodes:GraphNode[]=['A','B','C'].map(id=>({id,label:id,type:'Open decision',provenance:'Knowledge-base rule',detail:'Test'}));
  const edge=(from:string,to:string)=>({from,to,relation:'Requires' as const,provenance:'Knowledge-base rule' as const,reason:'Test'});
  const graph=buildGraph([...nodes,nodes[0]],[edge('A','B'),edge('A','B'),edge('B','C'),edge('C','A'),edge('C','missing')]);
  assert.equal(graph.nodes.length,3);
  assert.equal(graph.edges.length,3);
  assert.deepEqual(traverse(graph,'A').paths,[['A','B'],['A','B','C']]);
  assert.equal(traverse(graph,'A',{maxDepth:1}).truncated,true);
  assert.deepEqual(cycles(graph).paths,[['A','B','C','A']]);
});
test('scenario preview is isolated, identifies conflicts and preserves source on explicit apply',()=>{
  const analysis=analyze('Build an e-commerce website. Do not include online payments.');
  const original=JSON.stringify(analysis);
  const baseline=evaluateScope({analysis});
  const changes:ScenarioChange[]=[{target:'feature:payments',action:'add',text:'Enable online checkout'}];
  const next=applyScenario(undefined,changes);
  const preview=evaluateScope({analysis,plan:{...next,approved:false}});
  const delta=compareScopes(baseline,preview,changes);
  assert.ok(delta.newDecisions.some(item=>item.dimension==='payment_provider'));
  assert.ok(delta.newAcceptance.length && delta.dependencies.length && delta.conflicts.length);
  assert.equal(evaluateScope({analysis}).features.find(item=>item.id==='payments')?.state,'Excluded');
  const applied=evaluateScope({analysis,plan:next});
  assert.equal(applied.features.find(item=>item.id==='payments')?.basis,'User approval');
  assert.equal(JSON.stringify(analysis),original);
});

test('embedded systems hardware keywords select Embedded Systems without inventing specs',()=>{
  const analysis=analyze('Build an ESP32-based temperature monitoring device. It must operate on battery power and transmit sensor readings wirelessly every 10 seconds.');
  const scope=evaluateScope({analysis});
  assert.equal(scope.category.label,'Embedded Systems');
  assert.ok(scope.questions.some(q=>q.dimension==='power'));
  assert.ok(scope.questions.some(q=>q.dimension==='operating_environment'));
});
