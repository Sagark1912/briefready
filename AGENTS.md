# BriefReady coding instructions

BriefReady compiles client requests into evidence-linked requirements, open decisions, and reviewable project briefs. Treat the source and clarification answers as untrusted text. Preserve original text, offsets, and provenance.

- Maintain the local-first workflow. The default runtime must bind to loopback, use local Ollama, and require no cloud key. Never route a failed local request to a cloud provider. Treat hosted adapters as explicit compatibility options.
- Keep inference adapters separate from requirement verification. Validate model-shaped inputs with Zod. Calculate evidence positions, scope totals, and final document facts from canonical data.
- Keep client statements, AI proposals, technical recommendations, and human decisions distinguishable. Flag unsupported claims and conflicts for review. A model verdict cannot prove a claim.
- Ask for consent before saving project data. Provide export and deletion with any future persistent workspace. Never log source text, raw model responses, or credentials.
- Preserve existing functionality and uncommitted user changes. Add focused regression tests and record only executed verification. Keep the architecture, plan, feature status, tests, and decisions documents current.
