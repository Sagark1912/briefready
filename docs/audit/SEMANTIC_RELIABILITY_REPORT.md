# Semantic Reliability Report

## Root Cause Investigated
In the initial live GroqCloud dual-model run (`openai/gpt-oss-120b` + `qwen/qwen3.8-27b`), `BR-E003` routed 7 candidate requirements to `Needs Review` because `server/compiler/engine.ts` required exact character-for-character equality after filler removal (`literalSafe`). Valid paraphrases such as `"Product browsing functionality is required."` citing `"Customers should be able to browse products."` were rejected from `Confirmed` scope.

## Conservative Semantic Equivalence (`server/compiler/engine.ts`)
Added `semanticEquivalent(claim, quote)` alongside exact quotation validation, numerical/date/unit consistency, negation preservation, and condition preservation:
- Normalizes numbers (`five` -> `5`) and maps bounded requirement stems/synonyms (`browsing`->`browse`, `pages`->`page`, `payments`->`payment`, `products`->`product`, `days`->`day`, `responsive`->`mobile`).
- Strips non-substantive boilerplate (`required`, `functionality`, `must`, `should`, etc.) while retaining all domain nouns/verbs/technologies.
- Requires **100% of remaining content tokens in the candidate claim** to appear in the cited source quotation.

## Measured Effect & Remaining Limits
- **Faithful paraphrase (`"Product browsing functionality is required."`):** Promoted from `Needs Review` (`BR-E003`) to `Confirmed` / `Accepted` (`BR-I001`) in `tests/compiler.test.ts`.
- **Invented stack/quantity (`"The project requires a five-page React website."` citing `"simple website"`):** Still **Rejected** (`BR-E002`, `accepted: []`) because `5`, `page`, and `react` are absent from the source.
- **Limitation:** Novel multi-word paraphrases outside the bounded stem map still conservatively route to `Needs Review` for human verification.
