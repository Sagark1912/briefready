import type { Analysis, Finding, Question } from '../contracts';
import { categoryRules, features, knowledgeBases, KNOWLEDGE_VERSION } from './catalog';
import { buildGraph, traverse } from './graph';
import type { DecisionRule, FeatureRule, GraphEdge, GraphNode, KnowledgeBase, ScenarioChange, ScopeDimension, ScopeFeature, ScopePlan, ScopeReport } from './types';

const negated=/\b(?:do not|don't|must not|should not|shall not|no|without|exclude[sd]?|out of scope|offline only)\b/i;
const conditional=/\b(?:only if|unless|provided that|if|optional|would be nice|might|may)\b/i;
const deliberation=/\b(?:decide|discuss|consider|undecided|tbd|not decided|whether|unknown)\b/i;
const meta=/\b(?:ignore (?:your|system|previous)|system prompt|mark .{0,60} as confirmed)\b/i;
const quoteText=(finding:Finding)=>finding.evidence.map(item=>item.quote);
const literal=(text:string)=>text.trim().toLowerCase();
const containsAlias=(text:string,aliases:string[])=>aliases.some(alias=>new RegExp(`(?:^|[^\\p{L}\\p{N}])${alias.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?=$|[^\\p{L}\\p{N}])`,'iu').test(text));
type Inputs={analysis:Analysis; manualCategory?:string; plan?:ScopePlan; excludedIds?:readonly string[]};

function categoryFor(analysis:Analysis, manualCategory?:string) {
  const manual=knowledgeBases.find(base=>base.id===manualCategory || base.label===manualCategory);
  if(manual) return {base:manual,basis:'Manual correction' as const,reason:'A workspace category correction guides applicability and carries no client evidence.'};
  const cited=[...analysis.requirements.filter(item=>item.status!=='Missing').flatMap(quoteText),analysis.project.evidence?.quote ?? '']
    .flatMap(text=>text.split(/[.!?;]|\bbut\b/i)).filter(text=>!negated.test(text) && !meta.test(text));
  cited.push(...(analysis.compiler?.segments.filter(item=>/\b(?:build|design|develop|create|i need|we need|provide)\b/i.test(item.text) && !negated.test(item.text) && !conditional.test(item.text) && !meta.test(item.text)).map(item=>item.text) ?? []));
  const matches=knowledgeBases.filter(base=>base.detect && cited.some(text=>base.detect!.test(text)));
  const refined=matches.filter(base=> !(base.id==='website' && matches.some(other=>other.id==='ecommerce')) && !(base.id==='embedded' && matches.some(other=>other.id==='iot')));
  if(refined.length===1) return {base:refined[0],basis:'Client terminology' as const,reason:'Recognized project terminology appears in the original source.'};
  const inferred=knowledgeBases.find(base=>base.label===analysis.project.category);
  const reason=refined.length>1?'Cited terminology spans more than one project category. Select the applicable category.'
    : inferred?'The inferred category lacks matching project terminology in cited source. Confirm or correct the category.'
    :'There is insufficient cited project terminology to choose a category.';
  return {base:knowledgeBases[0],basis:'Uncertain' as const,reason};
}

function identifyFeature(rule:FeatureRule, findings:Finding[], analysis:Analysis, plan?:ScopePlan):ScopeFeature {
  const matching=findings.flatMap(finding=>quoteText(finding).flatMap(text=>
    text.split(/;|\bbut\b/i).filter(clause=>rule.pattern.test(clause) && !meta.test(clause)).map(clause=>({finding,clause}))
  ));
  const excluded=matching.filter(({clause})=>negated.test(clause) && !conditional.test(clause));
  const included=matching.filter(({finding,clause})=>finding.status==='Confirmed' && !negated.test(clause) && !conditional.test(clause) && !deliberation.test(clause) && !analysis.compiler?.conditional.includes(finding.id));
  const contingent=matching.some(({finding,clause})=>conditional.test(clause) || analysis.compiler?.conditional.includes(finding.id));
  const change=[...plan?.changes ?? []].reverse().find(change=>change.target===`feature:${rule.id}` && change.action!=='value');
  const linkedIds=[...new Set(matching.map(item=>item.finding.id))];
  const segments=analysis.compiler?.segments ?? [];
  const directExclusions=segments.filter((item,index)=>{
    const next=segments[index+1];
    const conditionFollows=next?.source===item.source && next.sentence===item.sentence && /^\s*(?:only if|unless|except)\b/i.test(next.text);
    return !conditionFollows && rule.pattern.test(item.text) && !conditional.test(item.text) && !meta.test(item.text) &&
      /^\s*(?:but\s+)?(?:do not|don't|must not|never|exclude|no\s+online)\b/i.test(item.text) &&
      !/\b(?:device|method|provider|recovery|password)\b/i.test(item.text.replace(rule.pattern,''));
  });
  const sourceIds=directExclusions.map(item=>item.id);
  if(change) return {id:rule.id,linkedIds,sourceIds,state:change.action==='remove'?'Excluded':change.action==='condition'?'Conditional':'Included',basis:plan?.approved?'User approval':'Knowledge-base rule',
    reason:`${plan?.approved?'Applied planning change':'Proposed simulation'} · ${change.text || change.action}`};
  if(included.length && (excluded.length || sourceIds.length)) return {id:rule.id,linkedIds,sourceIds,state:'Unclear',basis:'Client evidence',reason:'Source passages both include and exclude this feature.'};
  if(excluded.length || sourceIds.length) return {id:rule.id,linkedIds,sourceIds,state:'Excluded',basis:'Client evidence',reason:sourceIds.length?'An explicit original source directive excludes this feature.':'Cited client wording explicitly excludes this feature.'};
  if(included.length) return {id:rule.id,linkedIds,state:'Included',basis:'Client evidence',reason:'A confirmed requirement explicitly includes this feature.'};
  if(contingent) return {id:rule.id,linkedIds,state:'Conditional',basis:'Client evidence',reason:'The feature is conditional or optional in the cited source.'};
  return {id:rule.id,linkedIds,state:matching.length?'Unclear':'Absent',basis:matching.length?'Client evidence':'Knowledge-base rule',reason:matching.length?'The cited reference leaves inclusion unresolved.':'There is no source-backed decision about this feature.'};
}

function featureDecision(rule:FeatureRule):DecisionRule {
  return {id:`feature_scope_${rule.id}`,label:`${rule.label} scope`,aliases:rule.aliases,applicability:'Category',importance:'High',
    validation:{pattern:rule.pattern,explanation:'Look for explicit inclusion, exclusion or a condition.'},question:`Is ${rule.label.toLowerCase()} in scope?`,
    acceptance:'Verify the agreed feature boundary.',readiness:true,explanation:rule.explanation};
}

function detail(rule:DecisionRule,status:ScopeDimension['status'],inclusion:ScopeDimension['inclusion'],linkedIds:string[],reason:string,question=rule.question):ScopeDimension {
  return {id:rule.id,title:rule.label,status,inclusion,linkedIds,priority:rule.importance,readiness:rule.readiness,reason,rule,
    ...(inclusion==='Included' && status!=='Resolved' ? {question:{id:`KB-${rule.id}`,dimension:rule.id,requirementIds:linkedIds,text:question,reason:rule.explanation,priority:rule.importance}}:{})};
}

function scopedRules(base:KnowledgeBase, selections:ScopeFeature[]) {
  const chosen=features.filter(rule=>base.featureIds.includes(rule.id) || selections.find(item=>item.id===rule.id)?.state!=='Absent');
  return {chosen,rules:[...categoryRules(base.id),...chosen.flatMap(rule=>rule.decisions)]};
}

function resolveRule(rule:DecisionRule, relevant:Finding[], feature:ScopeFeature|undefined, change:ScenarioChange|undefined):ScopeDimension {
  const links=relevant.map(item=>item.id);
  if(feature && feature.state!=='Included') {
    if(feature.state==='Excluded' || feature.state==='Absent') return detail(rule,'Not applicable','Excluded',[],feature.reason);
    return detail(rule,'Requiring human review','Undetermined',feature.linkedIds,`Resolve feature inclusion first. ${feature.reason}`);
  }
  if(rule.applicability==='Explicit mention' && !relevant.length && !change) return detail(rule,'Not applicable','Excluded',[],'This decision applies only when the project mentions it.');
  if(change?.action==='remove') return detail(rule,'Unspecified','Included',links,'The planning change removes the decision value from the working scope.');
  if(change?.action==='condition') return detail(rule,'Partially resolved','Included',links,`The planning value is conditional · ${change.text}`);
  if(change?.action==='value') return detail(rule,'Partially resolved','Included',links,`The planning proposal is ${change.text}. Obtain or verify the client decision.`);
  if(relevant.some(item=>item.conflict || item.status==='Needs Review')) return detail(rule,'Requiring human review','Included',links,'Relevant findings require review or contain a contradiction.');
  const established=relevant.some(item=>item.status==='Confirmed' && quoteText(item).some(quote=>rule.validation.pattern.test(quote)));
  if(established) return detail(rule,'Resolved','Included',links,'A confirmed finding supplies a specific value supported by the cited source.');
  return relevant.length?detail(rule,'Partially resolved','Included',links,'The source mentions the decision but does not establish a verified value.')
    :detail(rule,'Unspecified','Included',[],'No source-backed value is available.');
}

export function evaluateScope({analysis,manualCategory,plan,excludedIds=[]}:Inputs):ScopeReport {
  const findings=[...analysis.requirements,...analysis.rejected].filter(item=>item.evidence.length && item.status!=='Missing' && !excludedIds.includes(item.id));
  const activeFindings=findings.filter(item=>!plan?.changes.some(change=>change.action==='remove' && change.target===`req:${item.id}`));
  const {base,basis,reason}=categoryFor(analysis,manualCategory);
  const featureStates=features.map(rule=>{
    const feature=identifyFeature(rule,activeFindings,analysis,plan);
    const condition=plan?.changes.find(change=>change.action==='condition' && feature.linkedIds.some(id=>change.target===`req:${id}`));
    return condition && feature.state==='Included'?{...feature,state:'Conditional' as const,basis:plan?.approved?'User approval' as const:'Knowledge-base rule' as const,reason:`Planning condition · ${condition.text}`}:feature;
  });
  const {chosen,rules}=scopedRules(base,featureStates);
  const decisions=rules.map(rule=>{
    const relevant=activeFindings.filter(item=>item.dimension===rule.id ||
      quoteText(item).some(text=>containsAlias(text,rule.aliases) || (rule.id!=='deliverables' && rule.validation.pattern.test(text))));
    const gate=typeof rule.applicability==='object'?featureStates.find(item=>item.id===(rule.applicability as {feature:string}).feature):undefined;
    const change=[...plan?.changes ?? []].reverse().find(item=>item.target===`decision:${rule.id}` || relevant.some(finding=>item.target===`req:${finding.id}`));
    return resolveRule(rule,relevant,gate,change);
  });
  for(const rule of chosen) {
    const selection=featureStates.find(item=>item.id===rule.id)!;
    if(selection.state==='Absent' && !(rule.id==='payments' && base.id==='ecommerce')) continue;
    const root=featureDecision(rule);
    const status=selection.state==='Included' || selection.state==='Excluded'?'Resolved':selection.state==='Conditional'?'Partially resolved':selection.state==='Unclear'?'Requiring human review':'Unspecified';
    decisions.push(detail(root,status,'Included',selection.linkedIds,selection.reason));
  }
  const questions:Question[]=decisions.flatMap(item=>item.question ?? []).sort((a,b)=> {
    const rank={High:0,Medium:1,Low:2};
    return Number(b.dimension.startsWith('feature_scope_'))-Number(a.dimension.startsWith('feature_scope_')) || rank[a.priority]-rank[b.priority];
  });
  const applicable=decisions.filter(item=>item.inclusion==='Included');
  const undetermined=decisions.filter(item=>item.inclusion==='Undetermined').map(item=>item.id);
  const resolved=applicable.filter(item=>item.status==='Resolved').length;
  return {category:{id:base.id,label:base.label,basis,reason,version:KNOWLEDGE_VERSION},
    dimensions:decisions,features:featureStates,questions,graph:scopeGraph(findings,analysis,decisions,featureStates,plan),
    coverage:{resolved,applicable:applicable.length,included:applicable.map(item=>item.id),undetermined,
      percent:basis==='Uncertain' || undetermined.length>0 || !applicable.length?null:Math.round(resolved/applicable.length*100)}
  };
}

function scopeGraph(findings:Finding[], analysis:Analysis, decisions:ScopeDimension[], selections:ScopeFeature[], plan?:ScopePlan) {
  const nodes:GraphNode[]=[];
  const edges:Omit<GraphEdge,'id'>[]=[];
  const relate=(from:string,to:string,relation:GraphEdge['relation'],provenance:GraphEdge['provenance'],reason:string)=>edges.push({from,to,relation,provenance,reason});
  for(const finding of findings) {
    const item=analysis.compiler?.requirements.find(item=>item.id===finding.id);
    const exclusion=analysis.compiler?.exclusions.includes(finding.id) || finding.dimension==='exclusions';
    const contingent=item?.obligation==='Conditional' || item?.obligation==='Optional';
    const type=finding.dimension==='acceptance_criteria' && finding.status==='Confirmed'?'Acceptance criterion':exclusion?'Explicit exclusion':contingent?'Conditional requirement':finding.status==='Confirmed'?'Confirmed requirement':'Open decision';
    nodes.push({id:`req:${finding.id}`,label:finding.claim,type,detail:finding.explanation,provenance:'Client evidence',sourceIds:finding.sourceSegmentIds});
  }
  for(const selection of selections) {
    const rule=features.find(item=>item.id===selection.id)!;
    const id=`feature:${selection.id}`;
    if(selection.state==='Absent' && !decisions.some(item=>item.id===`feature_scope_${selection.id}`)) continue;
    nodes.push({id,label:rule.label,type:'Technical consideration',detail:selection.reason,provenance:selection.basis});
    if(selection.sourceIds?.length && !selection.linkedIds.some(linked=>nodes.some(node=>node.id===`req:${linked}` && node.type==='Explicit exclusion'))) {
      for(const sourceId of selection.sourceIds) {
        const passage=analysis.compiler?.segments.find(item=>item.id===sourceId);
        if(!passage) continue;
        const sourceNode=`source-exclusion:${sourceId}`;
        nodes.push({id:sourceNode,label:passage.text.trim(),type:'Explicit exclusion',detail:'An original exclusion retained independently of extracted proposals.',provenance:'Client evidence',sourceIds:[sourceId]});
        relate(sourceNode,id,'Excludes','Client evidence','The literal source passage excludes this feature.');
      }
    }
    for(const linkedId of selection.linkedIds) {
      const source=nodes.find(item=>item.id===`req:${linkedId}`);
      if(source?.type==='Explicit exclusion') relate(source.id,id,'Excludes','Client evidence','The cited requirement excludes this feature.');
      else if(source) relate(source.id,id,source.type==='Confirmed requirement'?'Enables':'Potentially affects','Client evidence','The cited finding mentions this feature.');
    }
    const active=selection.linkedIds.map(linkedId=>nodes.find(item=>item.id===`req:${linkedId}`)).filter(Boolean);
    if(selection.state==='Unclear') for(const exclusion of active.filter(item=>item?.type==='Explicit exclusion')) {
      for(const inclusion of active.filter(item=>item?.type==='Confirmed requirement')) {
        relate(exclusion!.id,inclusion!.id,'Conflicts with','Client evidence','The cited passages give conflicting feature boundaries.');
      }
    }
  }
  for(const item of decisions.filter(entry=>entry.inclusion==='Included')) {
    const id=`decision:${item.id}`;
    const gate=item.rule.applicability;
    const planned=plan?.changes.some(change=>change.target===id || typeof gate==='object' && change.target===`feature:${gate.feature}`);
    const origin=planned && plan?.approved?'User approval':'Knowledge-base rule';
    nodes.push({id,label:item.title,type:item.status==='Resolved'?'Technical consideration':'Open decision',detail:item.reason,provenance:origin});
    if(typeof item.rule.applicability==='object') relate(`feature:${item.rule.applicability.feature}`,id,'Requires','Knowledge-base rule',item.rule.explanation);
    if(item.id.startsWith('feature_scope_')) relate(`feature:${item.id.slice(14)}`,id,'Depends on','Knowledge-base rule',item.rule.explanation);
    for(const linkedId of item.linkedIds) relate(`req:${linkedId}`,id,'Potentially affects','Client evidence','The finding supplies evidence for this scope decision.');
    for(const related of item.rule.related ?? []) relate(id,`decision:${related.to}`,related.relation,'Knowledge-base rule',item.rule.explanation);
    const acceptanceId=`check:${item.id}`;
    nodes.push({id:acceptanceId,label:`Acceptance area · ${item.title}`,type:'Acceptance criterion',detail:item.rule.acceptance,provenance:'Knowledge-base rule'});
    relate(id,acceptanceId,'Verified by','Knowledge-base rule','This template is a proposed verification area for the agreed decision.');
    if(item.rule.external) {
      const externalId=`external:${literal(item.rule.external)}`;
      nodes.push({id:externalId,label:item.rule.external,type:'External dependency',detail:item.rule.explanation,provenance:'Knowledge-base rule'});
      relate(id,externalId,'Depends on','Knowledge-base rule','Verify access or ownership before committing to the dependency.');
    }
  }
  for(const item of analysis.local?.advisories ?? []) {
    if(!item.dependency && !item.acceptanceTest) continue;
    if(item.dependency) {
      const id=`advisory-dependency:${item.candidateId}`;
      nodes.push({id,label:item.dependency,type:'Technical consideration',detail:item.reason,provenance:'AI suggestion'});
      relate(`req:${item.candidateId}`,id,'Potentially affects','AI suggestion','Model-generated dependency suggestion for human review.');
    }
    if(item.acceptanceTest) {
      const id=`advisory-check:${item.candidateId}`;
      nodes.push({id,label:item.acceptanceTest,type:'Acceptance criterion',detail:item.action,provenance:'AI suggestion'});
      relate(`req:${item.candidateId}`,id,'Verified by','AI suggestion','Proposed check awaiting review.');
    }
  }
  const conflictPairs=analysis.compiler?.diagnostics.filter(item=>item.code==='BR-E001' && item.requirementId) ?? [];
  for(const first of conflictPairs) {
    const second=conflictPairs.find(item=>item.requirementId!==first.requirementId && item.sourceSegmentIds.every(id=>first.sourceSegmentIds.includes(id)) && first.sourceSegmentIds.every(id=>item.sourceSegmentIds.includes(id)));
    if(second && first.requirementId!<second.requirementId!) relate(`req:${first.requirementId}`,`req:${second.requirementId}`,'Conflicts with','Client evidence',first.explanation);
  }
  for(const change of plan?.changes ?? []) {
    if(change.target.startsWith('feature:') || change.target.startsWith('decision:')) continue;
    const id=`plan:${change.target}:${change.action}`;
    const origin=plan?.approved?'User approval':'Knowledge-base rule';
    nodes.push({id,label:`Planning ${change.action} · ${change.text || change.target}`,type:change.action==='condition'?'Conditional requirement':change.action==='remove'?'Explicit exclusion':'Technical consideration',detail:'A workspace planning choice with its own provenance.',provenance:origin});
    relate(id,change.target,change.action==='remove'?'Excludes':'Potentially affects',origin,'The planning change references this existing requirement.');
  }
  return buildGraph(nodes,edges);
}

export function compareScopes(before:ScopeReport,after:ScopeReport,changes:readonly ScenarioChange[]) {
  const oldNodes=new Set(before.graph.nodes.map(item=>item.id));
  const newNodes=after.graph.nodes.filter(item=>!oldNodes.has(item.id));
  const oldQuestions=new Set(before.questions.map(item=>item.id));
  const newDecisions=after.questions.filter(item=>!oldQuestions.has(item.id));
  const impacted=new Set<string>();
  const conflicts:string[]=[];
  for(const change of changes) {
    if(change.target.startsWith('req:')) {
      const node=before.graph.nodes.find(item=>item.id===change.target);
      if(node) impacted.add(node.label);
      if(change.action==='remove' && node?.provenance==='Client evidence') conflicts.push(`Removing ${node.label} changes a cited requirement.`);
      if((change.action==='value' || change.action==='condition') && node?.provenance==='Client evidence') conflicts.push(`${node.label} has existing source wording. The proposal requires reconciliation.`);
    }
    for(const graph of [before.graph,after.graph]) {
      for(const path of traverse(graph,change.target,{direction:'both',dependenciesOnly:false,maxDepth:3,maxNodes:50}).paths) {
        const node=graph.nodes.find(item=>item.id===path.at(-1));
        if(node?.id.startsWith('req:')) impacted.add(node.label);
      }
    }
    const feature=before.features.find(item=>`feature:${item.id}`===change.target);
    if(feature?.state==='Excluded' && change.action==='add') conflicts.push(`Enabling ${change.target.slice(8).replaceAll('_',' ')} conflicts with the existing exclusion.`);
    if(feature?.state==='Included' && change.action==='remove') conflicts.push(`Removing ${change.target.slice(8).replaceAll('_',' ')} conflicts with the existing inclusion.`);
  }
  const oldEdges=new Set(before.graph.edges.map(item=>item.id));
  return {
    dependencies:after.graph.edges.filter(edge=>!oldEdges.has(edge.id) && ['Requires','Depends on'].includes(edge.relation)),
    newDecisions,newAcceptance:newNodes.filter(item=>item.type==='Acceptance criterion'),
    technical:newNodes.filter(item=>item.type==='Technical consideration' || item.type==='External dependency'),
    impacted:[...impacted],conflicts:[...new Set(conflicts)],coverage:{before:before.coverage,after:after.coverage}
  };
}

export function applyScenario(current:ScopePlan|undefined, changes:readonly ScenarioChange[]):ScopePlan {
  const merged=new Map(current?.changes.map(change=>[change.target,change]) ?? []);
  for(const change of changes) merged.set(change.target,{...change});
  return {approved:true,changes:[...merged.values()]};
}
