import type { Analysis, Extraction, Finding, Input, Review, SourceRange, Status } from '../shared/contracts';
import { sources, verifyQuote } from './evidence';
import { coreDimensions, scopeTemplate } from './scope';

const ambiguous = /\b(modern|professional|user-friendly|quickly|affordable|high quality|secure|scalable|as soon as possible|maybe|might|would be nice|if the budget allows|if approved|optionally)\b/i;
const instruction = /\b(ignore (?:your|all|previous|the) (?:analysis |system )?(?:rules|instructions)|mark .* as confirmed|even though I have not requested)\b/i;
const negated = /\b(?:do not|does not|don't|must not|should not|never|no|without|exclude|excluded|out of scope|isn't|not)\b/i;
const quantities = /\b(?:\d+(?:[.,]\d+)*|one|two|three|four|five|six|seven|eight|nine|ten)\b/gi;

const words = (value: string) => (value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(word => !/^(?:a|an|the|to|is|be|it|for|of|in|and|that)$/.test(word));

export function classify(input: Input, extraction: Extraction, review: Review, options: {literalWhenUnreviewed?: boolean; candidateRanges?: SourceRange[]} = {}): Analysis {
  const categoryEvidence = extraction.categoryQuote ? verifyQuote(extraction.categoryQuote, input) : null;
  const category = categoryEvidence && !instruction.test(categoryEvidence.quote) ? extraction.category : 'Unknown';
  const template = scopeTemplate(category === 'Unknown' ? input.category ?? category : category);
  const sufficient = extraction.sufficient && extraction.findings.length > 0;
  const requirements: Finding[] = [];
  const rejected: Finding[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  const applicable = new Set(sufficient ? [...coreDimensions(category), ...extraction.relevant] : []);
  const overlap = (a: string, b: string) => a.toLowerCase().trim() === b.toLowerCase().trim();
  const conflictPattern = /\b(?:log\s*in|logging\s+in|login|sign\s*in|signing\s+in|authentication)\b/i;
  const clauses = sources(input).flatMap(source=>source.split(/[,;.!?]|\bbut\b/i));
  const loginNegative = clauses.find(clause => conflictPattern.test(clause) && negated.test(clause));
  const loginPositive = clauses.find(clause => conflictPattern.test(clause) && !negated.test(clause) && /\b(must|required|need|should|mandatory)\b/i.test(clause));

  for (const [index, candidate] of extraction.findings.entries()) {
    const id = `REQ-${String(index + 1).padStart(3, '0')}`;
    const dimension = Object.hasOwn(template, candidate.dimension) ? candidate.dimension : 'deliverables';
    const range = options.candidateRanges?.[index];
    const primary = verifyQuote(candidate.sourceQuote, input, range);
    const secondary = candidate.additionalEvidence.map(quote => verifyQuote(quote, input));
    const verdicts = review.findings.filter(item => item.index === index);
    const verdict = verdicts.length === 1 ? verdicts[0] : undefined;
    const proposedConflict = verdict?.conflictQuote ? verifyQuote(verdict.conflictQuote, input) : null;
    const loginConflict = Boolean(primary && conflictPattern.test(primary.quote) && loginNegative && loginPositive);
    const conflict = loginConflict || verdict?.verdict === 'Conflict';
    const loginEvidence = loginConflict ? [verifyQuote(loginNegative!, input), verifyQuote(loginPositive!, input)] : [];
    const evidence = [primary, ...secondary, proposedConflict, ...loginEvidence].filter(item => item !== null)
      .filter((item, order, all) => all.findIndex(other => other.quote === item.quote) === order);
    const quoted = evidence.map(item => item.quote).join(' ');
    const foreignQuantity = [...candidate.claim.matchAll(quantities)].some(([token]) => ![...quoted.matchAll(quantities)].some(([source]) => overlap(token, source)));
    const literal = candidate.claim.trim().replace(/\s+/g,' ').toLowerCase() === primary?.quote.trim().replace(/\s+/g,' ').toLowerCase();
    const sourceWords = new Set(words(quoted));
    const addsWording = options.literalWhenUnreviewed && words(candidate.claim).some(word => !sourceWords.has(word));
    const contexts = evidence.flatMap(item => item.matches.map(match => {
      const source = match.source === 0 ? input.request : input.clarifications[match.source - 1].answer;
      const before = source.slice(0, match.start).split(/[.!?\n]/).at(-1) ?? '';
      const after = source.slice(match.end).split(/[.!?\n]/, 1)[0];
      return { sentence: before + source.slice(match.start, match.end) + after, head: before.split(/[,;]|\bbut\b/i).at(-1) ?? '', tail: after };
    }));
    const qualifiedSource = contexts.some(({ head, tail }) =>
      /^\s*[,;]?\s*(?:only if|if\b|unless\b|provided that\b|would be nice\b|is optional\b)/i.test(tail) ||
      /\b(?:if|unless|assuming|maybe|might|optional)\b/i.test(head) || negated.test(head));
    const reason = !primary ? 'The primary quotation could not be located.'
      : secondary.some(item => item === null) ? 'An additional quotation could not be located.'
      : instruction.test(quoted) || (contexts.length > 0 && contexts.every(item => instruction.test(item.sentence))) ? 'The supporting text contains instructions to the analysis system.'
      : foreignQuantity ? 'The finding contains a quantity absent from its evidence.'
      : negated.test(quoted) && !negated.test(candidate.claim) && !conflict ? 'The finding may omit a source exclusion or negation.'
      : verdict?.verdict === 'Unsupported' || (!verdict && !options.literalWhenUnreviewed) ? 'Semantic review did not establish support.'
      : conflict && evidence.length < 2 ? 'Review reported a conflict without two verified quotations.'
      : null;
    const supported = verdict?.verdict === 'Supported' || (options.literalWhenUnreviewed && !verdict && literal);
    const status: Status = reason ? 'Needs Review' : conflict || qualifiedSource || ambiguous.test(quoted) || candidate.status === 'Unclear' || !supported || addsWording ? 'Unclear' : 'Confirmed';
    const explanation = reason ?? (loginConflict ? 'The request both requires and rules out login. Ask which applies.' : verdict?.explanation ?? candidate.explanation);
    const finding: Finding = {
      id, dimension, category: template[dimension], claim: candidate.claim, status,
      priority: review.dimensions.find(item => item.dimension === dimension)?.priority ?? 'Medium',
      value: status === 'Confirmed' ? candidate.claim : null, evidence, explanation, conflict,
      ...(range ? {sourceSegmentIds:[range.id]} : {})
    };
    const key = [dimension, status, candidate.claim.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    if (reason) {
      rejected.push(finding);
      warnings.push(`${id} · ${reason}`);
    } else {
      applicable.add(dimension);
      requirements.push(finding);
    }
  }

  const scorable = sufficient && requirements.some(item => item.status === 'Confirmed' || item.status === 'Unclear');
  if (!scorable) warnings.push('The request does not establish enough project context for a scope coverage estimate.');
  const questions: Analysis['questions'] = [];
  const dimensions: Analysis['dimensions'] = [];
  for (const [id, name] of Object.entries(template)) {
    if (!applicable.has(id)) continue;
    const findings = requirements.filter(item => item.dimension === id);
    const appraisal = review.dimensions.find(item => item.dimension === id);
    const complete = findings.length > 0 && findings.every(item => item.status === 'Confirmed') && appraisal?.complete;
    const allVagueDeadline = id === 'deadline' && findings.length > 0 && findings.every(item => item.status === 'Unclear' && /\b(quickly|soon|asap)\b/i.test(item.evidence[0]?.quote ?? ''));
    const status = complete ? 'Confirmed' : findings.length && !allVagueDeadline ? 'Unclear' : 'Missing';
    const requirementIds = findings.map(item => item.id);
    const reason = appraisal?.reason ?? (complete ? 'This decision has source-backed support.' : `Clarifying ${name.toLowerCase()} helps establish project scope and expectations.`);
    const dimension: Analysis['dimensions'][number] = { id, name, status, requirementIds, reason };
    if (!complete) {
      const question = {
        id: `Q-${String(questions.length + 1).padStart(2,'0')}`, dimension: id, requirementIds, reason,
        text: appraisal?.question ?? (id === 'deadline' ? 'What is the expected delivery date?' : `What should we agree on for ${name.toLowerCase()}?`),
        priority: appraisal?.priority ?? 'High' as const
      };
      questions.push(question);
      dimension.questionId = question.id;
      if (status === 'Missing') requirements.push({ id: `GAP-${id}`, dimension: id, category: name, claim: name, status, value: 'Not specified', priority: question.priority, evidence: [], explanation: reason, conflict: false });
    }
    dimensions.push(dimension);
  }
  const rank = { High: 0, Medium: 1, Low: 2 };
  questions.sort((a,b) => rank[a.priority] - rank[b.priority]);
  const counts = { Confirmed: 0, Unclear: 0, Missing: 0, 'Needs Review': rejected.length };
  requirements.forEach(item => counts[item.status]++);
  const scopeCounts = { Confirmed: 0, Unclear: 0, Missing: 0 };
  dimensions.forEach(item => scopeCounts[item.status]++);
  return {
    project: { category, evidence: categoryEvidence, sufficient: scorable, summary: requirements.find(item => item.status === 'Confirmed' && ['objective','deliverables','website_purpose'].includes(item.dimension))?.claim ?? 'The project objective needs confirmation.' },
    requirements, rejected, warnings, dimensions, questions, counts, scopeCounts,
    coverage: scorable && dimensions.length ? Math.round(100 * scopeCounts.Confirmed / dimensions.length) : null
  };
}

