# BriefReady

BriefReady is a compiler for human requirements. It turns informal client requests into evidence-linked project briefs for freelancers, designers, developers, consultants, and small teams.

See the [Windows setup](docs/SETUP.md), [user guide](docs/USER_GUIDE.md), [architecture](docs/ARCHITECTURE.md), [implementation plan](docs/IMPLEMENTATION_PLAN.md), [feature status](docs/FEATURE_STATUS.md), [testing record](docs/TESTING.md), and [engineering decisions](docs/DECISIONS.md).

For a technical walkthrough, use the [competition script](docs/DEMO_SCRIPT.md), [benchmark methodology and results](docs/BENCHMARK.md), [final engineering audit](docs/FINAL_AUDIT.md), and [release readiness report](docs/RELEASE_READINESS.md).

## What it does

- **Evidence Traceability** finds quotations in the original request and separately submitted clarification answers. The Evidence Explorer highlights source text and lets reviewers inspect repeated occurrences.
- **Assumption Firewall** combines structured extraction, a separate semantic review, and deterministic checks for evidence, quantities, duplicates, conflicting login statements, and selected qualifiers and exclusions. Findings that fail validation appear under Needs Review.
- **Missing Scope Radar** compares the request with category-specific templates. Scope Coverage is the fraction of applicable decisions established by confirmed evidence and assessed as complete.
- Reviewers can filter and amend requirements, record answers, draft client messages, edit and reorder the project brief, and track delivery. Exports include Markdown, plain text, analysis JSON, and a browser print/PDF view.

## Architecture

```mermaid
flowchart LR
  UI["React workspace"] --> API["Express analysis endpoint"]
  API --> Extract["Model extraction"]
  Extract --> Review["Model challenge"]
  Review --> Firewall["Deterministic evidence and claim checks"]
  Firewall --> Scope["Scope dimensions and questions"]
  Scope --> UI
  UI --> Brief["Editable draft, checklist and exports"]
```

React, Vite, Tailwind CSS, Lucide, and Motion power the frontend. Express and Zod run the analysis server. Ollama handles extraction and review by default. The server validates both responses with Zod, recomputes evidence positions and coverage, and keeps rejected candidates separate. Brief assembly uses confirmed findings and open scope decisions.

The evidence matcher collapses whitespace runs for comparison, then maps matches back to the original UTF-16 string positions and displays the exact source characters. Offsets are local to each source, with source 0 reserved for the original request and sources 1 onward for clarification answers.

## Local development

Requires Node.js 22.19 or later and a downloaded local model running in Ollama. The start, development, and live test scripts enable Node’s system certificate trust store for optional hosted use.

```powershell
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
ollama list
npm run dev
```

Open http://127.0.0.1:3000. Select **Open workspace**, load an illustrative request or paste your own, then click **Analyze request**. The example selector fills the text field for a real analysis. The landing-page preview is illustrative.

Use **Compile without models** to run conservative source rules when Ollama is unavailable or you want to inspect the source directly. Open the **Compiler** tab to inspect separate scope outputs, follow source-to-requirement links, check diagnostics, and record human decisions.

| Environment variable | Purpose |
| --- | --- |
| `AI_PROVIDER` | `ollama` (default), `gemini`, or `groq`. |
| `AI_ALLOW_CLOUD` | Set to `true` only when intentionally using a hosted provider. Defaults to disabled. |
| `GEMINI_API_KEY` | Server-only Gemini Developer API key. |
| `GEMINI_MODEL` | Flash model ID. Defaults to `gemini-3.1-flash-lite`. Change it if your account uses another structured-output model. |
| `OLLAMA_MODEL` | Downloaded Ollama proposal model. Defaults to `qwen2.5:7b`. |
| `OLLAMA_REVIEW_MODEL` | Downloaded Ollama review model. Defaults to `qwen2.5-coder:3b`. |
| `OLLAMA_CONTEXT_TOKENS` | Context window. Defaults to 4096. |
| `OLLAMA_OUTPUT_TOKENS` | Maximum output per call. Defaults to 512. |
| `OLLAMA_TIMEOUT_MS` | Combined local inference deadline. Defaults to 300000. |
| `OLLAMA_SEED` | Seed requested from Ollama. Defaults to 7. Outputs can still vary. |
| `OLLAMA_RESOURCE_MODE` | `standard` (default), `cpu` (disable accelerator placement), or `small` (use the reviewer model for extraction as well). |
| `GROQ_API_KEY` | Server-only Groq API key. |
| `GROQ_MODEL` | Model with strict structured output support. Defaults to `openai/gpt-oss-20b`. |
| `PORT` | HTTP port. Defaults to 3000 locally. |
| `BRIEFREADY_HOST` | Bind interface. Defaults to `127.0.0.1`. |
| `TRUST_PROXY_HOPS` | Trusted reverse proxy count. Defaults to 0. Configure only for a known production proxy topology. |

`GET /api/health` reports process health and whether a key is configured. `POST /api/analyze` accepts the original request and optional category hint. `POST /api/reanalyze` also accepts separately labeled clarification answers.

### Run with a local open-weight model

Start Ollama and run `ollama list` to check the installed models. Keep Ollama bound to `127.0.0.1:11434`. You can disable the Ollama application's cloud features with `OLLAMA_NO_CLOUD=1` in Ollama’s own environment before restarting it. [Ollama local FAQ](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features)

Set these values in `.env` and restart BriefReady. Use the exact model tag shown by `ollama list`.

```env
AI_PROVIDER=ollama
OLLAMA_MODEL=qwen2.5:7b
OLLAMA_REVIEW_MODEL=qwen2.5-coder:3b
```

BriefReady calls `127.0.0.1:11434` from its server. In the workspace, use **Test Ollama connection** to inspect models and choose **Fast**, **Verified**, or **Deep Review**. Verified is the default. Fast skips the reviewer. Deep Review targets every candidate and reports processed source passages without matched findings. One analysis runs at a time. The first analysis can take longer while a model loads.

On an allocation or accelerator startup error, standard mode tries CPU placement and can continue with the configured smaller reviewer as analyst if resources still prevent loading. The progress view and report disclose either change. Set `OLLAMA_RESOURCE_MODE=cpu` to use CPU placement from the outset. Local mode requires no hosted key and keeps Ollama on the same machine as BriefReady.

### Run with a Groq API key

Create a key in the [Groq Console](https://console.groq.com/keys). Set these values in `.env` and restart BriefReady with `npm run dev`.

```env
AI_PROVIDER=groq
AI_ALLOW_CLOUD=true
GROQ_API_KEY=
GROQ_MODEL=openai/gpt-oss-20b
```

Groq runs both analysis stages with strict JSON Schema output. BriefReady still validates the response and checks evidence against the original text. [Groq structured outputs](https://console.groq.com/docs/structured-outputs)

## Verification

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run test:live
```

The unit and integration suites exercise evidence validation, scope classification, and API error handling with controlled fixtures. Browser tests use controlled API responses to check the interface independently of the provider. They use Edge when it is detected on Windows or Playwright Chromium otherwise. Hosted live tests use synthetic requests and require explicit cloud opt-in and a provider key.

### Implementation verification

- Production build, ESLint, and TypeScript checks passed.
- See the [testing record](docs/TESTING.md) for the phase 1 command results and local model verification.
- The [testing record](docs/TESTING.md) summarizes the browser suite and live model runs.
- The client bundle scan found no Gemini secret variable references or Gemini API endpoints.
- Live Gemini verified the repaired Flash Lite configuration with a synthetic request. Groq live verification requires a Groq key. Google AI Studio Preview and Cloud Run deployment were not exercised.

## Production and deployment

Run `npm ci`, `npm run build`, and `npm start` on a Node host. The production server serves the frontend and API on the same origin.

For the legacy hosted Cloud Run mode, use the included Dockerfile, set `BRIEFREADY_HOST=0.0.0.0`, `AI_PROVIDER=gemini`, and `AI_ALLOW_CLOUD=true`, and configure `GEMINI_API_KEY` through Secret Manager. Cloud Run supplies the port. Configure ingress and access for the intended reviewers. The offline desktop flow runs directly on the same machine as Ollama.

Google AI Studio Build supports GitHub import for full-stack projects. Import the repository through the Build interface, configure its server-side key, and use `npm run dev` for a Node preview if a start command is requested. Verify health and send a synthetic request in the preview after import. [Google AI Studio Build documentation](https://ai.google.dev/gemini-api/docs/aistudio-build-mode)

## Privacy and limitations

- Unsaved work stays in React state. Only explicitly saved or imported projects are persisted in local SQLite. The application provides local export and deletion. Ordinary SQLite storage is unencrypted. Default analysis uses Ollama on loopback. Hosted providers require explicit selection and opt-in. The application has no analytics or automatic messaging.
- Exports include evidence excerpts. The full original request is opt-in. Review exported content before sharing.
- Exact quotation matching verifies location and wording. Semantic entailment and broad contradiction detection still rely partly on model judgment and need human review. The deterministic contextual checks use conservative heuristics and can flag legitimate findings or miss conflicts, especially outside English. Category, question relevance, and coverage depend on extraction and review quality.
- Rate limiting is per process and resets on restart. Multi-instance deployments should enforce shared limits at ingress if they need a global quota. Browser cancellation stops the local wait and aborts the upstream SDK call where supported. A provider may continue processing a request after disconnection.
- The MVP is a single-request workspace with explicit exports. Delivery completion, editable wording, and client agreement remain human decisions.

