# Contributing

Read AGENTS.md and the architecture and testing notes before changing inference, validation or storage. Preserve literal client text and evidence offsets. Add focused regression tests when changing compiler rules or project migrations.

Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and `npm run test:browser -- --workers=1`. Use synthetic inputs and isolated databases. Record benchmark settings, failures and denominators. Keep model credentials and any real client materials outside commits.
