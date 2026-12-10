# Implementation plan

| Phase | Work and completion condition |
| --- | --- |
| 1. Baseline and boundaries | Audit the existing code and inference paths, make ordinary operation local by default, separate inference from compilation, document limitations, and run baseline and regression checks. |
| 2. Local inference and source construction | Implemented model discovery, compact schemas, sequential model roles, runtime metrics, source segments, and three processing modes. Verified both installed Qwen models in a synthetic CPU run. Continued reliability profiling and an AI-independent fallback remain follow-up work. |
| 3. Verification and requirements compiler | Implemented typed records, canonical source ranges, diagnostic and check registries, a source coverage queue, separate compilation outputs, and a model-free verification path. Domain-specific knowledge base and broader contradiction and quantity semantics remain follow-up work. |
| 4. Knowledge and dependencies | Implemented category rules, applicability and payment gating, an interactive graph, isolated scope simulation and hidden-scope exploration. |
| 5. Clarification and readiness | Implemented weighted question optimization, advisory interpretation and acceptance proposals, traceability CSV and deterministic readiness checks. |
| 6. Project memory and revisions | Implemented SQLite snapshots, immutable message records and baselines, revisions, scoped comparisons, guided human identity association, and archive operations. |
| 7. Briefs and fallback | Extended deterministic briefs, manual notes, exports, evidence checks, source-only recovery, and explicit retry/fallback actions. |
| 8. Product UI | Grouped navigation, editorial visual identity, graph and simulator panels, and local settings. Desktop graph and responsive workflow checks recorded. |
| 9. Reliability | Added 40 synthetic examples, ten fault cases, peak RSS and `--repeat` consistency tracking, and recorded source-only and 2-case/2-repeat live results. Held-out evaluation remains pending. |
| 10. Audit | Executed static checks, browser flows, isolated storage tests and browser external-request blocking. See `FINAL_AUDIT.md`. |
| 11. Demo and release | Added Windows scripts, synthetic conversation, measured reports and competition guides. The three-message source-only demo is covered by a browser workflow test. |
