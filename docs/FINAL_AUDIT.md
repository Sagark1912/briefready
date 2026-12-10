# Final engineering audit

## Verified implementation

- Production Express/Vite builds keep the default listener on loopback. Both installed local models passed Phase 2 analysis and Phase 5 assistance probes. Failed accelerator startup falls back to CPU with a recorded explanation.
- The compiler validates source anchors, known numeric values and units, conditions, exclusions and comparable conflicts. Model agreement leaves uncertain wording for review.
- The rule catalog has 13 profiles. The radar displays included dimensions, exclusions, and undetermined applicability. Payment-provider decisions activate only after the inclusion decision is established. Graph relationships include provenance, bounded traversal and cycle checks.
- Planning alternatives are immutable previews until confirmed. Applied changes update the current planning overlay and leave client evidence intact.
- Weighted questions and readiness use visible decision rules. Acceptance proposals are checked for unsupported numerical thresholds and tied to requirement revisions.
- Local SQLite saves are explicit. Tested operations include rollback on immutable-source replacement, baseline creation, archive round-trip, restore-as-new-revision, deletion and close/reopen on temporary stores.
- The programmatic brief separates exclusions, conditional scope, review state and technical suggestions. Source-only evidence and compiler, checklist, CSV/TXT/JSON exports and PDF output are available.
- The Reliability Lab executes synthetic fault injections. The benchmark recorded 40 source-only cases and one matched live A/B/C smoke. See [benchmark methodology and measurements](BENCHMARK.md).

## Findings and changes

- The new local project title had the same accessible label as the draft title. The workspace now gives the storage field a distinct label.
- The graph contains separate feature and feature-scope decision nodes. The test now selects the exact feature node and verifies its incoming exclusion.
- The source-only compiler previously split trailing correction markers and lost “instead” in revision matching. It now retains explicitly linked correction wording.
- The dashboard bundle exceeded the initial size warning once planning views were added. Analysis results now load as a separate entry. A production build reported about 453 kB for the main client entry and 109 kB for the deferred results entry before compression.
- Startup scripts ran on a dedicated port and stopped the recorded process. The measured check plus launch reached local health in 4.819 s.

## Executed checks

- `npm ls --depth=0`, TypeScript, ESLint, production build, 65 automated tests, seven Edge tests, ten deterministic fault injectors, Phase 5 local assistance probes, benchmark runs (including 2-case/2-repeat live Ollama consistency and Node runner peak RSS), and the Windows startup/shutdown smoke passed. Edge exercised desktop and mobile flows. The graph screenshot was inspected, and the heading was updated to display the rule-engine category instead of the legacy analysis label.

## Privacy and security verification

The offline release browser test denies non-loopback requests while it compiles the synthetic conversation, writes to an isolated local database, reopens the project and runs a compiler fault. Hosted adapters are disabled by default; the normal local route does not select them. The browser test is distinct from an operating-system-wide network disconnection. Source values render as text. Project operations use JSON validation, fixed SQL and validated IDs. Filesystem paths are selected by local runtime configuration. Ordinary SQLite storage is unencrypted.

## Remaining gaps

- The benchmark annotations require independent review. The live A/B/C sample is two cases (`BR-01`, `BR-02`) with 2 repeats each; a larger held-out live sample and Ollama server-side peak memory remain unmeasured. Both live cases are ambiguous starter requests, so the acceptance denominator is zero.
- Rule-based requirement identity and cross-message change matching cover recognizable cases and now provide guided human association for `Needs matching` items. Broader semantic matching and finer obsolete-revision rules remain follow-up work.
- Baselines capture a versioned snapshot and workspace approval. Compiler and project memory are not a multi-user client-signoff system.
- The browser release test exercises the complete three-message **source-only** demonstration. Both real-model stages were verified independently and through previous live workflows. A timed three-message live demonstration, a disconnected-OS rehearsal, and production deployment were not exercised.
- Local startup and model performance vary with available RAM and accelerator health. Use the [setup instructions](SETUP.md) and rehearse before a timed presentation.
