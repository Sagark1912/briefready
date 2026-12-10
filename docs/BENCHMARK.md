# BriefReady-Bench methodology and measured results

The dataset contains 40 synthetic, author-annotated examples in `server/reliability/cases.ts`. The proposed development and holdout labels are recorded. Independent ground-truth review and an untouched held-out evaluation are pending. The measurements are engineering observations.

A is the local analyst's structured output. B uses the same proposals and the paired review. C applies the actual compiler to that run. D uses source-only rules. A/B/C share one execution rather than making independent calls. Matching normalizes punctuation, case and recognized number words. Unrecognized paraphrases can count as misses. A matched extraction can remain unconfirmed. An empty acceptance denominator yields no measurable unsupported-acceptance rate.

## Executed measurements

| System | Cases | Matched / produced | Matched / expected | Unsupported / accepted | Valid / quoted |
| --- | ---: | ---: | ---: | ---: | ---: |
| A · analyst | 2 | 2/2 | 2/2 | 0/0 | 2/2 |
| B · analyst + review | 2 | 2/2 | 2/2 | 0/0 | 2/2 |
| C · compiler | 2 | 2/2 | 2/2 | 0/0 | 2/2 |
| D · source-only | 40 | 52/53 | 52/57 | 1/45 | 53/53 |

The two-case, two-repeat live run (`BR-01` and `BR-02`) measured `108.652 s` (`55.838 s` + `52.812 s`) and `104.494 s` (`53.197 s` + `51.296 s`) respectively, with Node runner peak RSS of `64 MiB` (separate from Ollama's server-side model allocations). Across two repeats per case with identical settings, `identicalClaims`, `identicalStatuses`, `identicalQuotes`, and `identicalDecisions` were all `true`. Both cases are ambiguous starter requests (`BR-W001`), so all three stages yielded `0` confirmed acceptances and `2/2` matched findings; a larger, independently reviewed sample is still required to establish system-level separation.

The 40 source-only cases took **444.18 ms** in summed per-case processing time in this run. Precision was 98.1%, recall was 91.2%, and F1 was 94.5% under the current author annotations and matcher. Four findings required review. The one unsupported accepted item and the false negatives warrant manual inspection before external reporting.

Machine-readable data is in [live results](benchmark-live-results.json) and [source-only results](benchmark-offline-results.json). The live file records model settings, raw synthetic response data, token counts, and per-call timing.

## Reproduce

```powershell
npm run bench
$env:OLLAMA_RESOURCE_MODE='cpu'
$env:OLLAMA_TIMEOUT_MS='140000'
npm run bench -- --live --limit=2 --repeat=2
```

Use `--resume` with identical settings to continue the saved case list. Interrupt with Ctrl+C. The runner checkpoints completed cases and records attempted failures.
