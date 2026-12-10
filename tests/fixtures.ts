import type { Extraction, Input, Review } from '../shared/contracts';

type Candidate = Extraction['findings'][number];
export function fixture(request: string, findings: Candidate[], category: Extraction['category'] = 'Website Development', categoryQuote = 'website') {
  const input: Input = { request, category: null, clarifications: [] };
  const extraction: Extraction = { category, categoryQuote, sufficient: true, relevant: [], findings };
  const review: Review = {
    findings: findings.map((item, index) => ({ index, verdict: item.status === 'Confirmed' ? 'Supported' : 'Ambiguous', explanation: item.explanation, conflictQuote: null })),
    dimensions: [...new Set(findings.map(item => item.dimension))].map(dimension => ({ dimension, complete: true, priority: 'High', reason: 'Defines a project decision.', question: `What should we agree on for ${dimension.replaceAll('_',' ')}?` }))
  };
  return { input, extraction, review };
}
export function finding(dimension: string, claim: string, sourceQuote = claim, status: Candidate['status'] = 'Confirmed'): Candidate {
  return { dimension, claim, sourceQuote, status, additionalEvidence: [], explanation: 'The finding follows from the wording.' };
}
export const vague = fixture('Build a modern website quickly.', [
  finding('deliverables','Build a website','website'),
  finding('quality_requirements','Modern design','modern','Unclear'),
  finding('deadline','Fast delivery','quickly','Unclear')
]);
