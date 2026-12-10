import { AnalysisError } from '../provider';

function integer(value: string | undefined, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  if (!value?.trim()) return fallback;
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new AnalysisError(503, `Invalid Ollama runtime setting. Expected a whole number from ${min} to ${max}.`);
  return parsed;
}

export function localConfig(env = process.env) {
  const resourceMode = env.OLLAMA_RESOURCE_MODE?.trim() || 'standard';
  if (!['standard','cpu','small'].includes(resourceMode)) throw new AnalysisError(503, 'Set OLLAMA_RESOURCE_MODE to standard, cpu or small.');
  const reviewer = env.OLLAMA_REVIEW_MODEL?.trim() || 'qwen2.5-coder:3b';
  return {
    analyst: resourceMode === 'small' ? reviewer : env.OLLAMA_MODEL?.trim() || 'qwen2.5:7b',
    reviewer, resourceMode,
    contextTokens: integer(env.OLLAMA_CONTEXT_TOKENS, 4096, 3072, 16384),
    outputTokens: integer(env.OLLAMA_OUTPUT_TOKENS, 512, 192, 2048),
    timeoutMs: integer(env.OLLAMA_TIMEOUT_MS, 300000, 1000, 1800000),
    seed: integer(env.OLLAMA_SEED, 7, 0, 2147483647)
  };
}
export type LocalConfig = ReturnType<typeof localConfig>;
