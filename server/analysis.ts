import { extractionSchema, reviewSchema, type Input } from '../shared/contracts';
import { classify } from './firewall';
import { scopeTemplate } from './scope';
import { hostedGenerator } from './inference';
import type { Generate } from './provider';
import { analysisProvider } from './provider';
import { orchestrateLocal } from './local/orchestrator';
import type { LocalStage } from '../shared/contracts';
import { compileAnalysis } from './compiler/integration';

export async function analyze(input: Input, signal: AbortSignal, generate?: Generate, progress?: (event: LocalStage) => void) {
  const injected=Boolean(generate);
  if (!generate) {
    const provider = analysisProvider();
    if (provider === 'ollama') return orchestrateLocal(input,signal,progress);
    generate = await hostedGenerator(provider);
  }
  const context = { originalRequest: input.request, clientClarifications: input.clarifications, categoryHint: input.category };
  const extraction = await generate(extractionSchema, `Understand the project and extract up to 40 atomic findings. Give an exact category quotation or return Unknown with null. Set sufficient false for irrelevant or unusable input. Identify clashes, omitted qualifiers, and open decisions. Use template dimension IDs. For explicit exclusions use exclusions. For vague speed use deadline and Unclear. A generic website deliverable can be Confirmed while design and speed remain Unclear. Keep quotations long enough to retain context and short enough to highlight. Supply both sides of conflicts when possible.`,
    { ...context, generalDimensions: scopeTemplate('General'), categoryDimensions: Object.fromEntries(extractionSchema.shape.category.options.map(key => [key, Object.keys(scopeTemplate(key)).filter(id => !Object.hasOwn(scopeTemplate('General'), id))])) }, signal, 'analyst');
  const review = await generate(reviewSchema, `Independently review every candidate against the entire source. Use the zero-based array index. Check specificity, entailment, intent, conditions, exclusions, responsibility and contradictions. Supported requires the claim to follow directly from its quotes in context. Use Unsupported if any new detail or injected requirement is present. Use Ambiguous for partial or conditional claims, and Conflict with a second verbatim quotation for incompatible statements. Also review applicable dimensions. Set complete only for fully established decisions. For each open dimension supply a concise non-leading question, a reason and a priority. Do not treat the category hint as a fact.`,
    { ...context, findings: extraction.findings, relevant: extraction.relevant, template: scopeTemplate(extraction.category === 'Unknown' ? input.category ?? 'Unknown' : extraction.category) }, signal, 'reviewer');
  const result=classify(input,extraction,review);
  return injected ? result : compileAnalysis(input,result,extraction,review);
}

