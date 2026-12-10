# Architecture

BriefReady is a single-origin React and TypeScript app. Vite compiles the client and production server. Express serves the application and its REST API. Tailwind, Lucide, Motion, and locally packaged Inter and DM Serif Display provide the interface. Zod defines request, inference and archive boundaries. Explicitly saved projects use local SQLite.

```mermaid
flowchart LR
  UI["React workspace"] --> HTTP["Express validation and transport"]
  HTTP --> Flow["Analysis pipeline"]
  Flow --> Inference["Inference stage selection"]
  Inference --> Ollama["Local Ollama"]
  Flow --> Review["Evidence, firewall and scope decisions"]
  Review --> UI
  UI --> Brief["Deterministic draft and exports"]
```

- `server/index.ts` binds to loopback by default. Development HMR shares the HTTP server. `server/app.ts` enforces JSON/input limits, rate limits, deadlines and provider consistency.
- `server/analysis.ts` dispatches to the local orchestrator by default. `server/local/` owns configuration, installed-model discovery, a one-job admission gate, source segmentation, prompt/schema contracts, bounded retries, sequential model stages, and measured telemetry. The local client has a fixed loopback origin and grants no tools. `server/inference.ts` loads legacy hosted adapters only when explicitly selected and enabled.
- The local orchestrator maps model-reported segment IDs back to canonical UTF-16 source offsets, merges overlapping duplicates, checks known conflicts across chunks and records unprocessed ranges. The second model returns advisory assessments, dependencies, acceptance-test suggestions and human actions. The firewall independently checks source support before confirmation.
- `server/compiler/` consumes structured proposals independently of inference. It segments immutable request and answer text into ordered message-local ranges, validates cited references and exact quotations, normalizes supported values, applies compiler diagnostics, and builds forward and reverse traceability. Evidence positions are zero-based UTF-16 code units with inclusive start and exclusive end, matching JavaScript string slicing. Normalized whitespace matching returns original source offsets.
- The compiler exposes typed interpretation, evidence, semantic assessment, validation and human-decision fields. The analysis view enforces its outcome before the brief is built. Human decisions and their revisions stay in the browser session. Approval leaves the validation outcome intact. Source-only compilation uses conservative literal directives at `POST /api/compile-source` and calls no inference adapter.
- The app exposes the installed models and connection check at `GET /api/local-models`. The browser receives progress and the result over negotiated NDJSON. Other callers can still request the original JSON response. A client disconnect cancels inference. A deadline after some chunks finish returns a clearly marked partial report.
- `server/evidence.ts` matches whitespace-normalized quotes and maps them back to original UTF-16 offsets. `server/firewall.ts` combines runtime-validated model assessments with deterministic checks and constructs the view model. `server/scope.ts` defines category templates.
- `src/App.tsx` owns the session and provider notice. `src/ReviewPanels.tsx`, `src/Results.tsx`, and `src/BriefEditor.tsx` implement review and editing. `src/brief.ts` assembles drafts from confirmed findings and open decisions. Client requests stay in memory unless the user explicitly exports.
- Tests use injected inference or controlled HTTP responses for deterministic verification. Hosted live verification is separate and opt-in.
- `shared/knowledge/` evaluates versioned project rules, scope coverage, dependency relations, and separate what-if overlays. `shared/clarification.ts` selects questions, checks test revisions and composes the readiness gate. These modules do not call inference.
- `server/projectStore.ts` persists client messages, revision snapshots and immutable baselines in separate SQLite tables with foreign-key enforcement. `server/projectRoutes.ts` controls explicit API operations and archive inputs. The storage module loads lazily, and list/open does not create a missing database.
- `server/reliability/` holds synthetic benchmark inputs, measured-result reporting and isolated fault injection. `scripts/benchmark.ts` creates reproducible offline or live checkpoints.

Future phases can consume compiler records and stable source anchors for project comparisons. Segment identifiers are reproducible for identical message content and segmentation order. Edited source text is a new snapshot and may shift identifiers.
