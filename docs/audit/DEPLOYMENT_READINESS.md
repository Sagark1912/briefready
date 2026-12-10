# Online Deployment Readiness (Vercel + GroqCloud)

## Architecture for Hosted Competition Deployment
BriefReady can now run in two modes without changing application code:
1. **Local Development Mode (default):** `AI_PROVIDER=ollama`, `BRIEFREADY_HOST=127.0.0.1`, SQLite storage (`server/projectStore.ts`).
2. **Hosted Serverless Mode (Vercel):** `api/index.ts` exports the Express app (`createApp()`) and `vercel.json` routes `/api/*` to the serverless function while serving the Vite production bundle (`dist/client`) for SPA routes.

## Required Vercel Environment Variables
Set the following in the Vercel project settings (never commit secrets to `.env` or Git):
- `AI_PROVIDER=groq`
- `AI_ALLOW_CLOUD=true`
- `GROQ_API_KEY=<your-groq-api-key>`
- `GROQ_ANALYST_MODEL=openai/gpt-oss-120b` (verified available on GroqCloud)
- `GROQ_REVIEW_MODEL=qwen/qwen3.8-27b` (verified available on GroqCloud; supports `json_schema` strict output)
- `ACCESS_CODE=<optional-competition-access-code>` (enforced server-side via `X-BriefReady-Access` to protect free-tier quotas)

## Persistent Storage on Serverless Hosting
- When running on Vercel (`VERCEL=1`), `/api/health` automatically reports `storage: "browser"`.
- `src/ProjectsPanel.tsx` switches to `src/browserProjectStore.ts` (IndexedDB `briefready-projects`), keeping saved projects, revisions, baselines, and archive imports/exports persistent in the judge's browser without relying on ephemeral serverless filesystems.

## Verification Status
- `npm run build` produces `dist/client` and `dist/server` cleanly.
- `api/index.ts` and `vercel.json` (with `includeFiles: "docs/benchmark-*.json"`) are in place and typechecked (`tsc --noEmit` includes `api`).
- Live GroqCloud dual-model inference (`openai/gpt-oss-120b` + `qwen/qwen3.8-27b`) completed in `5,886 ms` without Ollama.
- **Pending:** Live Vercel public URL verification after deploying to a Vercel account.
