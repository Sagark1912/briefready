# Performance Report

- **Production Client Bundle (`npm run build`):** Main entry `459.41 kB` (`146.63 kB` gzip), deferred `Results` chunk `110.23 kB` (`32.35 kB` gzip), CSS `27.61 kB` (`7.66 kB` gzip).
- **Serverless SSR Bundle:** `dist/server/index.js` `129.87 kB` (`38.70 kB` gzip).
- **Deterministic Engine (`analyzeSourceOnly`):** `444.18 ms` total across all 40 benchmark cases (~`11.1 ms` per case).
- **Local Ollama CPU Mode (`BR-01`, `BR-02` × 2 repeats):** `51.3 s – 55.8 s` per 2-stage run; Node runner peak RSS `64 MiB`.
- **Live GroqCloud Dual-Model (`openai/gpt-oss-120b` + `qwen/qwen3.8-27b`):** `5,886 ms` observed in 1 completed 2-stage run (not an average; subsequent runs hit `502` on `qwen/qwen3.8-27b` and `429` free-tier rate limit).
- **Quota & Duplicate Request Protections:** Single active request guard (`active.current`) in `src/App.tsx`, `express-rate-limit` (6 req/min), optional server-side `ACCESS_CODE`, zero automatic retries on `429` with `Retry-After` parsing, and max 1 bounded retry on transient `5xx`/`400`/parse errors.
