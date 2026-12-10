import { z } from 'zod';
import { categories } from '../../shared/contracts';

const text = z.string().trim().min(1).max(240);
const nullable = text.nullable();
export const proposalSchema = z.object({
  category: z.enum(categories),
  categoryQuote: nullable,
  findings: z.array(z.object({
    segmentId: text, dimension: text, claim: text, quote: text, unclear: z.boolean()
  })).max(6)
});

export const challengeSchema = z.object({
  reviews: z.array(z.object({
    candidateId: text, assessment: z.enum(['Supported','Disputed','Uncertain']),
    evidenceIds: z.array(text).max(4), reason: text, action: text,
    conflictQuote: nullable, dependency: nullable, acceptanceTest: nullable
  })).max(4)
});

export const analystPrompt = 'Extract at most 4 atomic requirements from the supplied segment. Use the segment ID and a short verbatim quote for each. Describe only what the quote says, preserving quantities, units, exclusions and conditions. A clarification question supplies context only. Quote the answer and flag interpretations that depend on context. Set unclear for vague, optional or conflicting wording. Use lower_snake_case for dimensions, e.g. deliverables, functionality, deadline, budget, exclusions, page_names. Return Unknown with null categoryQuote when the category is unknown. Give an empty findings array when nothing is requested. Use compact JSON.';
export const reviewerPrompt = 'Challenge every candidate ID. Compare the claim with the provided source and any related context. Flag lost negation, conditions, technical conflicts or new claims. Return Supported, Disputed or Uncertain, citing only supplied segment IDs. Give a short reason and an action for the human. Ask a clarification question in the action when a technical decision is missing. If applicable, suggest a dependency or implementation-neutral acceptance test. Use null when a conflict quote, dependency or test is absent. Use compact JSON.';
