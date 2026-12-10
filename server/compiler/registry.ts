import type { Diagnostic, DiagnosticCode, RequirementIR } from '../../shared/compiler';

export const rules = {
  'BR-E001':['Contradiction','Ask the client which conflicting statement applies.'],
  'BR-E002':['Numerical consistency','Use the original value, unit or date, or ask the client to clarify.'],
  'BR-E003':['Interpretation support','Use source wording or obtain explicit clarification.'],
  'BR-E004':['Quotation lookup','Quote an exact span from the cited source.'],
  'BR-E005':['Exclusion and polarity','Restore the original polarity or record the change separately.'],
  'BR-E006':['Condition and optionality','Preserve the prerequisite and conditional or optional wording.'],
  'BR-E007':['Source reference','Link the finding to existing source segments.'],
  'BR-W001':['Ambiguity','Clarify the highlighted terminology or expected outcome.'],
  'BR-W002':['Responsibility','Identify who owns the action or deliverable.'],
  'BR-W003':['Dependency decision','Ask the client to confirm this proposed dependency.'],
  'BR-W004':['Measurability','Agree on a measurable acceptance condition.'],
  'BR-W005':['Unresolved condition','Confirm the condition before including it in agreed delivery scope.'],
  'BR-W006':['Source processing','Review and link this source passage or classify it as context.'],
  'BR-W007':['Technical assumption','Record an explicit human decision before treating the suggestion as scope.'],
  'BR-W008':['Potential contradiction','Compare both passages and request a decision.'],
  'BR-I001':['Evidence matched','Inspect the original source and linked findings.'],
  'BR-I002':['Numerical check','No numerical correction was required for the quantities checked.'],
  'BR-I003':['Exclusion preserved','Keep this condition visible during scope review.'],
  'BR-I004':['Human decision','Consult the revision history for previous decisions.']
} satisfies Partial<Record<DiagnosticCode,[string,string]>>;

export function trigger(code:keyof typeof rules, explanation:string, requirement?: RequirementIR, origin?: Pick<Diagnostic,'sourceSegmentIds'|'evidence'>, kind:Diagnostic['kind']='Machine-checkable'):Diagnostic {
  const [rule,resolution]=rules[code];
  const severity=code.startsWith('BR-E')?'Error':code.startsWith('BR-W')?'Warning':'Information';
  return {code,rule,resolution,severity,requirementId:requirement?.id ?? null,sourceSegmentIds:origin?.sourceSegmentIds ?? requirement?.sourceSegmentIds ?? [],evidence:origin?.evidence ?? requirement?.evidence ?? [],explanation,kind,status:severity==='Information'?'Recorded':'Open'};
}
