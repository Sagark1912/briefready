import { z } from 'zod';
import { AnalysisError, providerSchema, system, type Generate } from './provider';

const completion = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).nonempty() });

export function createGroqGenerator(fetcher: typeof fetch = fetch, getKey = () => process.env.GROQ_API_KEY): Generate {
  return async (schema, task, payload, signal, role = 'analyst') => {
    const apiKey = getKey()?.trim();
    if (!apiKey) throw new AnalysisError(503, 'Groq is not configured. Set GROQ_API_KEY in the server environment and restart BriefReady.');
    const model = role === 'reviewer'
      ? (process.env.GROQ_REVIEW_MODEL?.trim() || process.env.GROQ_MODEL?.trim() || 'qwen/qwen3.8-27b')
      : (process.env.GROQ_ANALYST_MODEL?.trim() || process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b');
    for (let attempt = 0; attempt < 2; attempt++) {
      let response: Response;
      try {
        response = await fetcher('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          redirect: 'error',
          signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            max_completion_tokens: 8192,
            response_format: { type: 'json_schema', json_schema: { name: 'briefready_analysis_stage', strict: true, schema: providerSchema(schema, 'output') } },
            messages: [
              { role: 'system', content: system + '\n\n' + task },
              { role: 'user', content: JSON.stringify(payload) }
            ]
          })
        });
      } catch {
        if (signal.aborted) throw new AnalysisError(504, 'Groq analysis timed out or was canceled.');
        if (attempt === 0) { await new Promise(resolve => setTimeout(resolve, 400)); continue; }
        throw new AnalysisError(502, 'BriefReady could not connect to Groq. Check the server connection and retry.');
      }
      if (response.status === 401 || response.status === 403) throw new AnalysisError(503, 'Groq rejected the server credentials. Check the key and model access.');
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get('retry-after'));
        const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? ` Wait ${Math.min(120, Math.ceil(retryAfter))}s and retry.` : ' Wait briefly and retry.';
        throw new AnalysisError(429, `Groq usage limit reached.${wait}`);
      }
      if (response.status === 404) throw new AnalysisError(502, 'Groq rejected this request. Check that the configured Groq model supports strict structured outputs.');
      if (response.status >= 500 || response.status === 400) {
        if (attempt === 0 && !signal.aborted) { await new Promise(resolve => setTimeout(resolve, 400)); continue; }
        throw new AnalysisError(502, response.status === 400 ? 'Groq rejected this request. Check that the configured Groq model supports strict structured outputs.' : 'Groq could not complete the analysis. Please retry.');
      }
      if (!response.ok) throw new AnalysisError(502, 'Groq could not complete the analysis. Please retry.');
      try {
        const result = completion.parse(await response.json());
        const raw = result.choices[0].message.content.replace(/^<think>[\s\S]*?<\/think>\s*/i, '').trim();
        return schema.parse(JSON.parse(raw));
      } catch {
        if (signal.aborted) throw new AnalysisError(504, 'Groq analysis timed out or was canceled.');
        if (attempt === 0) { await new Promise(resolve => setTimeout(resolve, 400)); continue; }
        throw new AnalysisError(502, 'Groq returned an invalid structured analysis. Please retry.');
      }
    }
    throw new AnalysisError(502, 'Groq could not complete the analysis. Please retry.');
  };
}

export const generateWithGroq = createGroqGenerator();
