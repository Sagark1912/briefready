import type { Analysis, Evidence, Finding, Question } from './contracts';
import type { ScopeReport } from './knowledge/types';
import { traverse } from './knowledge/graph';

export type QuestionMode='essential'|'balanced'|'detailed';
export type Decision={id:string;weight:number;status:'Open'|'Resolved';prerequisites:string[];effort:1|2|3;dimension:string};
export type CandidateQuestion={id:string;text:string;covers:string[];effort:1|2|3;prerequisites:string[];priority:Question['priority'];evidenceIds:string[];context?:string};
export type CandidateTest={id:string;requirementId:string;revision:string;title:string;given:string;when:string;then:string;
  category:'Normal'|'Invalid input'|'Boundary'|'Failure'|'Performance'|'Compatibility'|'Technical';evidence:Evidence[];origin:'Template'|'Local AI';status:'Proposed'|'Approved'|'Needs revalidation'};
export type Interpretation={id:string;term:string;quote:string;business:string;technical:string;uncertainty:string;question:string;origin:'Knowledge base'|'Local AI'};
const weight={High:5,Medium:3,Low:1};

export function optimizeQuestions(decisions:readonly Decision[],questions:readonly CandidateQuestion[],limit:number) {
  const byId=new Map(decisions.map(item=>[item.id,item]));
  const open=new Set(decisions.filter(item=>item.status==='Open').map(item=>item.id));
  const covered=new Set<string>();
  const selected:CandidateQuestion[]=[];
  const selectedIds=new Set<string>();
  for(let step=0;step<Math.max(0,Math.min(100,limit));step++) {
    const eligible=questions.flatMap(question=>{
      if(selectedIds.has(question.id) || !question.covers.length || question.covers.some(id=>!byId.has(id))) return [];
      const additions=[...new Set(question.covers)].filter(id=>open.has(id) && !covered.has(id));
      if(!additions.length || question.prerequisites.some(id=>!byId.has(id) || open.has(id) && !covered.has(id))) return [];
      if(additions.some(id=>byId.get(id)!.prerequisites.some(prereq=>!byId.has(prereq) || open.has(prereq) && !covered.has(prereq)))) return [];
      return [{question,additions,score:additions.reduce((sum,id)=>sum+byId.get(id)!.weight,0)/question.effort}];
    }).sort((a,b)=>b.score-a.score || a.question.id.localeCompare(b.question.id));
    const winner=eligible[0];
    if(!winner) break;
    selected.push(winner.question);selectedIds.add(winner.question.id);winner.additions.forEach(id=>covered.add(id));
  }
  return {selected,covered:[...covered],uncovered:[...open].filter(id=>!covered.has(id))};
}

export function scopeDecisions(scope:ScopeReport):Decision[] {
  const included=scope.dimensions.filter(item=>item.inclusion==='Included');
  const ids=new Set(included.map(item=>item.id));
  return included.map(item=>({
    id:item.id,dimension:item.title,weight:weight[item.priority],status:item.status==='Resolved'?'Resolved':'Open',
    prerequisites:[...new Set(scope.graph.edges.filter(edge=>edge.from===`decision:${item.id}` && edge.relation==='Depends on' && edge.to.startsWith('decision:')).map(edge=>edge.to.slice(9)).filter(id=>ids.has(id)))],
    effort:item.priority==='High'?2:1
  }));
}

export function questionPlan(scope:ScopeReport,mode:QuestionMode,limit:number,priorities:Question['priority'][]=['High','Medium','Low'],extras:CandidateQuestion[]=[]){
  const decisions=scopeDecisions(scope);
  const known=new Set(decisions.map(item=>item.id));
  const candidates:CandidateQuestion[]=scope.questions.filter(item=>priorities.includes(item.priority)).map(item=>({
    id:item.id,text:item.text,covers:[item.dimension],effort:decisions.find(decision=>decision.id===item.dimension)?.effort ?? 1,
    prerequisites:[],priority:item.priority,evidenceIds:item.requirementIds,context:scope.category.label
  }));
  const allowed=(item:CandidateQuestion)=>priorities.includes(item.priority) && (mode!=='essential' || item.priority==='High');
  return optimizeQuestions(decisions,[...candidates,...extras.filter(item=>item.covers.every(id=>known.has(id)))].filter(allowed),limit);
}

const language:Record<string,[string,string,string]> = {
  fast:['Users perceive the task as responsive.','Specific operations finish within a measured budget.','Which operation, device, and measurable response time should we verify?'],
  quickly:['The client wants reduced waiting or an earlier handoff.','A workflow or deadline needs a measurable target.','What does quickly refer to and what target should we verify?'],
  modern:['The experience should match current customer expectations.','The design may use agreed platform patterns and browser support.','Which examples or design traits define modern for this project?'],
  secure:['Customers should trust that their data is protected.','The scope may require defined access, storage, and threat controls.','What data and risks must be covered, and which controls are required?'],
  professional:['The result should fit the organization’s public image.','The deliverable needs specific style and review criteria.','Which references and review criteria describe professional here?'],
  scalable:['The project should support future growth.','The system needs an agreed usage level and test conditions.','What usage level and operating conditions should be supported?'],
  simple:['Users should complete the core task with low friction.','The scope may keep the workflow, configuration, or feature set small.','Which flow or feature should be simplified, and what behavior is essential?'],
  affordable:['The project should fit an available budget.','Implementation choices must fit an explicit spending constraint.','What budget and ongoing costs are acceptable?'],
  'user-friendly':['The intended audience can complete common tasks comfortably.','The experience can be assessed against agreed usability checks.','Which tasks and users should we observe to verify usability?'],
  'high quality':['The client expects a dependable, polished outcome.','Acceptance needs observable quality checks.','What defects, checks, and handoff standards define acceptable quality?']
};
export function interpretations(analysis:Analysis):Interpretation[]{
  const corpus=analysis.compiler?.segments.map(item=>({id:item.id,text:item.text})) ??
    analysis.requirements.flatMap(item=>item.evidence.map(evidence=>({id:item.id,text:evidence.quote})));
  return corpus.flatMap(item=>Object.entries(language).filter(([term])=>new RegExp(`\\b${term}\\b`,'i').test(item.text)).map(([term,[business,technical,question]])=>({
    id:`INT-${item.id}-${term}`,term,quote:item.text,business,technical,question,uncertainty:'The source leaves the acceptance meaning open.',origin:'Knowledge base' as const
  })));
}

export const requirementRevision=(item:Finding)=>JSON.stringify([item.id,item.claim,item.status,item.evidence.map(evidence=>[evidence.quote,evidence.matches])]);
export function templateTests(analysis:Analysis,scope:ScopeReport):CandidateTest[] {
  return analysis.requirements.filter(item=>item.status==='Confirmed' && item.evidence.length && item.dimension!=='exclusions' && !analysis.compiler?.exclusions.includes(item.id)).map(item=>{
    const rule=scope.dimensions.find(dimension=>dimension.id===item.dimension)?.rule;
    return {id:`TEST-${item.id}`,requirementId:item.id,revision:requirementRevision(item),title:`Verify ${item.id}`,
      given:'The agreed test environment and applicable prerequisites are available.',when:'The reviewer exercises the behavior or inspects the deliverable described in the source.',
      then:rule ? `${rule.acceptance} Source requirement: ${item.claim}` : `The behavior or deliverable satisfies the cited requirement: ${item.claim}`,
      category:'Normal',evidence:item.evidence,origin:'Template',status:'Proposed'};
  });
}
const numbers=(value:string)=>[...value.matchAll(/\b\d+(?:\.\d+)?(?:\s*(?:ms|seconds?|minutes?|hours?|days?|mb|gb|users?|requests?))?/gi)].map(match=>match[0].toLowerCase().replace(/\s+/g,' '));
export function validTestThresholds(test:Pick<CandidateTest,'given'|'when'|'then'>, evidence:Evidence[]) {
  const values=new Set(evidence.flatMap(item=>numbers(item.quote)));
  return numbers(`${test.given} ${test.when} ${test.then}`).every(value=>values.has(value));
}
export function reconcileTests(analysis:Analysis,tests:readonly CandidateTest[]) {
  const byId=new Map(analysis.requirements.map(item=>[item.id,item]));
  return tests.map(test=>{
    const requirement=byId.get(test.requirementId);
    return requirement && requirementRevision(requirement)===test.revision ? test : {...test,status:'Needs revalidation' as const};
  });
}

export function traceMatrix(analysis:Analysis,scope:ScopeReport,tests:CandidateTest[]) {
  return [...analysis.requirements,...analysis.rejected].filter(item=>item.status!=='Missing').map(item=>{
    const testRows=tests.filter(test=>test.requirementId===item.id);
    const paths=traverse(scope.graph,`req:${item.id}`,{dependenciesOnly:false,maxDepth:3,maxNodes:30}).paths;
    const dependencies=paths.map(path=>scope.graph.nodes.find(node=>node.id===path.at(-1))).filter(node=>node?.type==='Open decision' || node?.type==='External dependency');
    const deliverable=item.dimension==='deliverables' && item.status==='Confirmed'?item.claim:undefined;
    return {id:item.id,sourceIds:item.sourceSegmentIds ?? [],evidence:item.evidence.map(item=>item.quote),requirement:item.claim,
      dependencies:[...new Set(dependencies.map(node=>node!.label))],deliverable,tests:testRows.map(test=>test.id),
      issues:[...(!item.evidence.length?['No verified evidence']:[]),...(item.status==='Confirmed' && !testRows.some(test=>test.status==='Approved')?['No reviewed acceptance test']:[]),...(testRows.some(test=>test.status==='Needs revalidation')?['Obsolete acceptance test revision']:[])]};
  });
}

export function readiness(analysis:Analysis,scope:ScopeReport,tests:CandidateTest[],approved:boolean) {
  const result=(label:string,state:'Pass'|'Fail'|'Not applicable'|'Pending review',explanation:string,linked:string[]=[])=>({label,state,explanation,linked});
  const confirmed=analysis.requirements.filter(item=>item.status==='Confirmed');
  const critical=scope.dimensions.filter(item=>item.inclusion==='Included' && item.readiness && item.priority==='High' && item.status!=='Resolved');
  const conflict=analysis.compiler?.diagnostics.filter(item=>item.code==='BR-E001') ?? [];
  const rules=[
    result('Core deliverables',confirmed.some(item=>item.dimension==='deliverables')?'Pass':'Fail','A confirmed deliverable identifies the work boundary.',confirmed.filter(item=>item.dimension==='deliverables').map(item=>item.id)),
    result('Critical contradictions',conflict.length || analysis.requirements.some(item=>item.conflict)?'Fail':'Pass','Resolve contradictory source statements before approval.',conflict.flatMap(item=>item.requirementId?[item.requirementId]:[])),
    result('Category decisions',critical.length?'Fail':scope.category.basis==='Uncertain'?'Pending review':'Pass','Resolve applicable high-priority decisions and verify the project category.',critical.map(item=>item.id)),
    result('Responsibility and dependencies',scope.dimensions.some(item=>item.inclusion==='Undetermined' || item.inclusion==='Included' && (item.id==='responsibilities'||item.rule.external) && item.status!=='Resolved')?'Pending review':'Pass','Confirm required owners, external dependencies, and applicability.'),
    result('Source review',analysis.compiler?.coverageQueue.length?'Pending review':analysis.compiler?'Pass':'Not applicable','Review source passages without clear traceability.',analysis.compiler?.coverageQueue),
    result('Acceptance review',!confirmed.length?'Not applicable':confirmed.filter(item=>item.dimension!=='exclusions').every(item=>tests.some(test=>test.requirementId===item.id && test.status==='Approved'))?'Pass':'Pending review','Each supported deliverable or requirement needs a reviewed acceptance check.'),
    result('Workspace scope approval',approved?'Pass':'Pending review','A developer decision records approval under the configured checks.')
  ];
  const stage=!confirmed.length?'Insufficient information':rules.some(rule=>rule.state==='Fail')?'Clarification required':rules.every(rule=>rule.state==='Pass'||rule.state==='Not applicable')?'Approved scope under configured checks':'Ready for human review';
  return {rules,stage};
}
