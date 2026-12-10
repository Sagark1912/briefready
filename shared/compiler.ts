import type { Evidence, SourceRange } from './contracts';

export type CoverageStatus = 'Linked to requirement' | 'Contextual information' | 'Ambiguous' | 'Contradictory' | 'Non-requirement content' | 'Unprocessed' | 'Needs human review';
export type CompilerSegment = Readonly<SourceRange & { messageId: string; text: string; order: number; sentence: number; requirementIds: string[]; status: CoverageStatus }>;
export type CheckStatus = 'Passed' | 'Failed' | 'Not applicable' | 'Not checked' | 'Needs review';
export type VerificationCheck = { rule: string; status: CheckStatus; reason: string };
export type DiagnosticCode = `BR-${'E'|'W'|'I'}00${1|2|3|4|5|6|7|8}`;
export type Diagnostic = {
  code: DiagnosticCode; severity: 'Error' | 'Warning' | 'Information'; rule: string;
  requirementId: string | null; sourceSegmentIds: string[]; evidence: Evidence[];
  explanation: string; resolution: string; kind: 'Machine-checkable' | 'Advisory'; status: 'Open' | 'Recorded';
};
export type HumanReview = 'Pending' | 'Approved' | 'Changes requested' | 'Rejected' | 'Deferred' | 'Needs clarification' | 'Not applicable';
export type Revision = { at: string; actor: 'Compiler' | 'Human'; action: string };
export type StructuredValue = { kind: 'quantity'; amount: number; unit: string | null; text: string } | { kind:'date'; iso: string; text: string };
export type RequirementIR = {
  id: string; projectId: string; category: string; scopeDimension: string;
  subject: string; action: string; values: StructuredValue[]; unit: string | null;
  qualifiers: string[]; polarity: 'Positive' | 'Negative'; obligation: 'Required' | 'Optional' | 'Conditional' | 'Unspecified';
  conditions: string[]; sourceSegmentIds: string[]; quotations: string[]; evidence: Evidence[];
  interpretation: string; semanticReview: 'Supported' | 'Disputed' | 'Uncertain' | 'Not checked';
  classification: 'Confirmed' | 'Unclear' | 'Missing';
  validationState: 'Accepted' | 'Needs Review' | 'Rejected';
  checks: VerificationCheck[]; humanReview: HumanReview; history: Revision[];
  dependencies: { text:string; provenance:'Technical suggestion' }[];
};
export type CompilationReport = {
  projectId:string; origin:'Model proposals' | 'Source-only';
  requirements: RequirementIR[]; segments: CompilerSegment[]; diagnostics: Diagnostic[];
  accepted: string[]; exclusions: string[]; conditional: string[]; unresolved: string[]; rejected: string[]; reviewRequired: string[]; coverageQueue: string[];
};

export function recordHumanDecision(report: CompilationReport, id: string, decision: Exclude<HumanReview,'Pending'>, time = new Date().toISOString()): CompilationReport {
  const item = report.requirements.find(requirement=>requirement.id===id);
  if (!item || item.humanReview===decision) return report;
  const entry: Diagnostic = {
    code:'BR-I004',severity:'Information',rule:'Human decision',requirementId:id,
    sourceSegmentIds:item.sourceSegmentIds,evidence:item.evidence,explanation:`Human review decision: ${decision}.`,
    resolution:'Consult the revision history for previous decisions.',kind:'Machine-checkable',status:'Recorded'
  };
  return {
    ...report,
    requirements:report.requirements.map(requirement=>requirement.id!==id?requirement:{
      ...requirement,humanReview:decision,history:[...requirement.history,{at:time,actor:'Human',action:decision}],
      checks:requirement.checks.map(check=>check.rule!=='Human approval'?check:{...check,status:decision==='Approved'?'Passed':'Needs review',reason:`A human marked this requirement ${decision.toLowerCase()}.`})
    }),
    diagnostics:[...report.diagnostics,entry]
  };
}
