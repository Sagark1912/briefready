# Testing

Use controlled provider fixtures for repeatable evidence, inference contract, API and browser regression tests. Inspect real Ollama connectivity separately from model loading, valid structured output, useful findings and verification accuracy.

## Phase 1 baseline

- `npm run build` and `npm run typecheck` succeeded before changes.
- `ollama list` and `ollama ps` reached the local service. Installed models were `qwen2.5:7b` and `qwen2.5-coder:3b`. No model was loaded during the initial audit.
- Earlier local verification found a CUDA host-memory allocation error with 7B. The 3B model answered a basic prompt, and a previous full analysis timed out after 90 seconds. Those results establish connectivity, with full workflow performance still to be measured.

## Commands

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser -- --workers=1
```

`npm run test:live` exercises hosted adapters only when explicitly enabled with `AI_ALLOW_CLOUD=true` and the relevant key. Prefer synthetic requests for live tests. Run browser tests after building.

## Phase 1 verification

- TypeScript, ESLint, and the production build succeeded. All 22 unit and API tests passed.
- The production app reported a loopback listener. All three Edge tests passed against controlled analysis responses.
- Both hosted live cases were skipped by default. No hosted smoke request was sent.
- Windows reported Ollama listening on `127.0.0.1:11434`. A synthetic schema-constrained probe using the installed 3B model returned HTTP 200 and the expected Boolean. No models were downloaded.
- A separate live request through both BriefReady analysis stages using `qwen2.5-coder:3b` hit the 90-second smoke-test deadline and returned the application's timeout error. No requirements were returned.
- The built client had no Gemini or Groq endpoint strings, corresponding key variable names, or Google Fonts URLs.

## Phase 2 live verification

Both existing models were reachable via `ollama list`. No downloads were performed. One synthetic Deep Review run through the local orchestrator in CPU mode, with a 4096-token context, completed with one confirmed finding, one advisory review and no unprocessed source. Measurements are one observation for each call. Allocation is the model size Ollama reported via `/api/ps` after generation. It is neither process peak memory nor total machine usage.

| Model and stage | Call duration | Load time | Prompt / output tokens | Reported model allocation | Reported VRAM |
| --- | ---: | ---: | ---: | ---: | ---: |
| `qwen2.5:7b` analyst | 31.314 s | 9.088 s | 267 / 82 | 4,835 MiB | 0 MiB |
| `qwen2.5-coder:3b` reviewer | 15.325 s | 3.966 s | 283 / 127 | 2,068 MiB | 0 MiB |

The initial standard-mode HTTP run encountered an Ollama CUDA initialization error. After adding CPU retry for that failure, the streamed HTTP run completed in 85.931 s with two confirmed findings, two advisories, and zero unprocessed chunks. That included a 22.490 s failed accelerator attempt, 38.177 s for the 7B CPU call, and 25.086 s for the 3B CPU review. Ollama reported the same allocation sizes and zero VRAM for the successful CPU calls. Context budgeting, cancellation, long input, malformed responses, resource fallback and repeated jobs are also exercised with deterministic fixtures.

Final Phase 2 regression run: `npm run typecheck`, `npm run lint`, `npm test` (31 passing), `npm run build`, and `npm run test:browser -- --workers=1` (4 passing). The browser suite controls model responses. The local HTTP smoke run above exercised the real model transport.

## Phase 3 compiler verification

- `npm run typecheck`, `npm run lint`, and `npm run build` passed.
- `npm test` passed **47 tests**. Compiler tests injected fabricated quotations, wrong segment IDs, changed quantities, units and dates, lost conditions and exclusions, unsupported mandates, duplicates, contradictions, repeated Unicode quotes, uncovered clauses, and equivalent values. Exact matching preserves leading and trailing whitespace when cited. An API test used an inference function that throws on any call and compiled a real request through the source-only endpoint.
- `npm run test:browser -- --workers=1` passed **5 tests**. The new case uses the production app and real source-only compiler endpoint, verifies reverse source links and exact highlighting, and records a human decision. Other analysis cases use controlled model responses.
- The first compiler run identified a unit verdict bug for equal nominal amounts with different duration units. The check now reports the unit substitution and changed duration. A later API fixture expected a review item from an explicitly contextual sentence. The revised fixture uses an unlabeled statement that belongs in the review queue.
- Phase 3 verification ran without loading an LLM. Earlier live timing results are retained as Phase 2 observations. Compiler rules cover explicitly recognized wording, quantity families and strictly comparable contexts. Paraphrases, ambiguous dates and broader natural-language contradictions can require human review.

## Phases 4–11 release checks

- `npm ls --depth=0`, `npm run typecheck`, `npm run lint`, `npm test` (65 passing, including guided human association for `Needs matching` identities), and the production build succeeded.
- `npm run test:browser -- --workers=1` passed all seven Edge workflows, including simulator application, the three-message source-only demo with browser external requests blocked, reopening a saved SQLite project, and fault injection. The graph screenshot was inspected, and the heading now displays the rule-engine category and provenance.
- Phase 5 live Ollama probes returned one structured analyst interpretation in 48.251 s and one structured reviewer acceptance proposal in 19.012 s. Inputs were synthetic and CPU placement was enabled.
- Database tests used an in-memory or temporary-file SQLite database. They exercised save, reopen, immutable-message rejection with rollback, approved baseline creation, restore as a new revision, archive validation and reimport, and deletion.
- The release fixtures compile source in seven project categories. The exact demonstration regression verifies payment exclusion, account activation, and compiler detection of the guest-checkout conflict.
- `npm run bench` recorded 40 source-only cases. `npm run bench -- --live --limit=2 --repeat=2` recorded a 2-case, 2-repeat live Ollama benchmark with `peakRssMiB: 64` (Node runner) and consistent claims/statuses/quotes/decisions across repeats. Ten injected faults triggered their annotated diagnostic codes in the regression suite. [Measured results](BENCHMARK.md)
- Windows startup and shutdown ran on a separate loopback port. Ollama listed both installed models. Startup and its checks reached health in 4.819 s.
