import { AnalysisError } from '../provider';

export function createInferenceQueue() {
  let active = false;
  return async function run<T>(signal: AbortSignal, task: () => Promise<T>): Promise<T> {
    signal.throwIfAborted();
    if (active) throw new AnalysisError(409, 'Another local analysis is running. Try again when it finishes.');
    active = true;
    try { return await task(); }
    finally { active = false; }
  };
}

export const runLocalJob = createInferenceQueue();
