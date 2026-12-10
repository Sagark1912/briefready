# Production Verification

- **Vercel Configuration:** `vercel.json` routes `/api/(.*)` to `api/index.ts` (Express `createApp()`), serves `dist/client` for SPA routes, and bundles `docs/benchmark-*.json` via `includeFiles`.
- **Laptop Independence:** No runtime dependency on `localhost`, `127.0.0.1`, local Ollama, or server-side SQLite when `VERCEL=1`, `AI_PROVIDER=groq`, and `AI_ALLOW_CLOUD=true` are set.
- **Persistent Browser Storage:** Verified in Playwright (`storage: 'browser'`) using `src/browserProjectStore.ts` (IndexedDB).
- **Live Public URL Status:** **Pending user Vercel deployment** (Vercel account/CLI credentials are not configured in this local environment).

## Exact Remaining Steps to Deploy
1. Push repository to GitHub or run `vercel` CLI from the project root.
2. In Vercel Project Settings -> Environment Variables, set:
   - `AI_PROVIDER=groq`
   - `AI_ALLOW_CLOUD=true`
   - `GROQ_API_KEY=<your-key>`
   - `GROQ_ANALYST_MODEL=openai/gpt-oss-120b`
   - `GROQ_REVIEW_MODEL=qwen/qwen3.8-27b`
   - `ACCESS_CODE=<optional-judge-code>`
3. Deploy and smoke-test `/#workspace` in a fresh browser session.
