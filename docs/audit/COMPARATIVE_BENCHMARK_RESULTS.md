# Comparative Benchmark Results

## Local Dual-Model A/B/C vs Source-Only D (`docs/benchmark-live-results.json`, `docs/benchmark-offline-results.json`)
| System | Cases | Matched / produced | Matched / expected | Unsupported / accepted | Valid / quoted |
| --- | ---: | ---: | ---: | ---: | ---: |
| A · Ollama `qwen2.5:7b` analyst | 2 × 2 repeats | 2/2 | 2/2 | 0/0 | 2/2 |
| B · + `qwen2.5-coder:3b` review | 2 × 2 repeats | 2/2 | 2/2 | 0/0 | 2/2 |
| C · + BriefReady Core Engine | 2 × 2 repeats | 2/2 | 2/2 | 0/0 | 2/2 |
| D · Rule-based source-only | 40 | 52/53 | 52/57 | 1/45 | 53/53 |

## Live GroqCloud (`openai/gpt-oss-120b` + `qwen/qwen3.8-27b`)
- **Initial 2-stage live run:** Completed in `5,886 ms` on the synthetic e-commerce demo request (`E-commerce Development`, `1` confirmed, `7` missing, `7` needs review before semantic equivalence fix).
- **Subsequent live runs:** Encountered transient `400`/`502` on `qwen/qwen3.8-27b` and subsequently `429` (`Groq usage limit reached`), confirming free-tier quota limits and bounded non-looping `429` handling.
- **Conclusion:** Larger live multi-case A/B/C separation on GroqCloud requires higher free-tier quota or spaced execution; no reliability superiority is claimed beyond measured counts.
