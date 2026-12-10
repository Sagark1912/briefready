# Judge questions

**Why two local models?** The larger model proposes requirements, and the smaller reviewer challenges selected interpretations and suggests technical checks. Scheduling them sequentially helps fit the desktop memory budget.

**What happens when both are wrong?** The compiler still checks evidence, known value formats, exclusions and conditions. It routes uncertain interpretations to review and exposes source passages that lack a validated link.

**How does the question engine work?** It ranks each eligible question by newly covered decision weight divided by answer effort. Prerequisites are ordered first, and selection leaves the decisions open until answers are verified.

**How does the dependency graph work?** Each node and relationship carries explicit provenance. Deterministic rules activate downstream decisions only when their parent scope applies. Bounded traversal and cycle detection prevent repeated expansion.

**How is it different from a chatbot?** The source and model output remain inspectable through a typed compiler, reverse traceability, planning simulation, review decisions, and revision history.

**What happens offline?** The default application and Ollama run on local loopback, and source-only compilation works even when Ollama is unavailable. The browser release test blocked external requests. The local saved file is unencrypted SQLite.

**What did the benchmark establish?** A single live smoke exercised both models and all three model-path views. The 40-case source-only run revealed both matches and errors. Independent review and broader matched comparisons are pending.
