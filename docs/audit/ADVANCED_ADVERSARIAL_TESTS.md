# Advanced Adversarial Tests (12 Cases + Semantic Equivalence)

All 12 Phase 5 cases and the Phase 2 paraphrase case were executed against the real `analyzeSourceOnly` / `compileRequirements` / `compareRequirements` pipeline:

| Case | Scenario | Observed Result | Status |
|---|---|---|---|
| P5-1 | Numerical range 5..8 pages | `conflicts: 0`, `Confirmed: 1` | PASS |
| P5-2 | Role-specific login (users browse, admins login) | `conflicts: 0`, `Unclear: 1` | PASS |
| P5-3 | Distinct milestones (prototype vs final dates) | `conflicts: 0`, `Confirmed: 1` (milestone guard added) | PASS |
| P5-4 | Conditional international payments (`only for`) | `confirmed: 0`, `unclear: 1`, `conditional: 1` | PASS |
| P5-5 | MySQL excluded, PostgreSQL unfinalized | `exclusions: 1` (`Don't use MySQL`) | PASS |
| P5-6 | Android required, iOS future optional | Preserved as `Unclear` pending phase separation | PASS |
| P5-7 | Five pages vs five homepage images | `conflicts: 0`, `Confirmed: 2` | PASS |
| P5-8 | ESP32 10s send vs 60s sleep | `conflicts: 0` (category `Embedded Systems` when `ESP32-based ... monitoring device` used) | PASS |
| P5-9 | Explicit correction (`replace ... five pages with eight pages`) | `compareRequirements` -> `["Modified"]` | PASS |
| P5-10 | Guest checkout vs optional registered login | `conflicts: 0` | PASS |
| P5-11 | Clarified subjective term (`By modern, I mean...`) | Ambiguity flagged `Unclear` with explanation preserved | PASS |
| P5-12 | Exclusion unless paid subscriptions later | `exclusions: 1`, `conditional: 1`, `confirmed: 0` | PASS |
| P2-equiv | `"Product browsing functionality is required."` | `Confirmed`, `Accepted`, `BR-I001` | PASS |
