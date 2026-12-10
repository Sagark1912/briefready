# Benchmark Validation (`BriefReady-Bench`)

- **Dataset:** 40 author-labeled synthetic cases in `server/reliability/cases.ts` (`BriefReady-Bench 1.0`).
- **Structure:** Each case contains original client text, category, expected atomic requirements, expected exclusions/ambiguities, and forbidden unsupported claims.
- **Verification Status:** **Provisional (author-labeled).** Independent human ground-truth review and held-out separation have not yet been completed by external reviewers.
- **Source-only Baseline (`npm run bench`):** 40/40 cases executed in `444.18 ms` total; `52/53` matched/produced (98.1% precision), `52/57` matched/expected (91.2% recall, 94.5% F1), `1/45` unsupported/accepted, `53/53` valid quotes.
