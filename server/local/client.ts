import { z } from 'zod';
import type { InferenceCall, LocalSettings } from '../../shared/contracts';
import { AnalysisError, providerSchema, system } from '../provider';
import type { LocalConfig } from './config';

const base = 'http://127.0.0.1:11434';
const names = z.object({models:z.array(z.object({name:z.string()}))});
const resident = z.object({models:z.array(z.object({name:z.string(),size:z.number(),size_vram:z.number()}))});
const chat = z.object({message:z.object({content:z.string()}),done_reason:z.string().optional(),prompt_eval_count:z.number().optional(),eval_count:z.number().optional(),load_duration:z.number().optional()});
const modelTag = (model: string) => model.slice(model.lastIndexOf('/') + 1).includes(':') ? model : model + ':latest';

export class OllamaResourceError extends AnalysisError {
  constructor(public causeKind: 'memory' | 'accelerator') {
    super(503, causeKind === 'memory'
      ? 'Ollama ran out of memory. Use OLLAMA_RESOURCE_MODE=cpu or small, or free memory before retrying.'
      : 'Ollama could not start its accelerator runner. Try OLLAMA_RESOURCE_MODE=cpu.');
  }
}

export function createLocalClient(config: LocalConfig, fetcher: typeof fetch = fetch) {
  const calls: InferenceCall[] = [];
  const lifetime = (signal?: AbortSignal) => signal ? AbortSignal.any([signal,AbortSignal.timeout(3000)]) : AbortSignal.timeout(3000);
  async function models(signal?: AbortSignal) {
    try {
      const response = await fetcher(base + '/api/tags',{signal:lifetime(signal),redirect:'error'});
      if (!response.ok) throw new Error('model listing failed');
      return names.parse(await response.json()).models.map(item => item.name);
    } catch {
      signal?.throwIfAborted();
      throw new AnalysisError(503,'Cannot connect to local Ollama. Start it on 127.0.0.1:11434 and retry.');
    }
  }

  function checkModel(model: string, installed: string[]) {
    if (/(?:^|[/:.-])cloud(?:$|[/:.-])/i.test(model) || !installed.some(name => modelTag(name) === modelTag(model))) {
      throw new AnalysisError(503,`Local model ${model} is unavailable. Check the installed models and server settings.`);
    }
  }

  async function settings(): Promise<LocalSettings> {
    const common = {analyst:config.analyst,reviewer:config.reviewer,resourceMode:config.resourceMode,contextTokens:config.contextTokens,maxActive:1};
    let installed: string[];
    try { installed = await models(); }
    catch (error) { return {...common,connected:false,installed:[],error:(error as Error).message}; }
    try { checkModel(config.analyst,installed); checkModel(config.reviewer,installed); }
    catch (error) { return {...common,connected:true,installed,error:(error as Error).message}; }
    return {...common,connected:true,installed};
  }

  async function measure(call: InferenceCall, signal: AbortSignal) {
    try {
      const result = await fetcher(base + '/api/ps',{signal:lifetime(signal),redirect:'error'});
      if (!result.ok) return;
      const snapshot = resident.parse(await result.json()).models.find(item => modelTag(item.name) === modelTag(call.model));
      if (snapshot) {
        call.residentBytes = snapshot.size;
        call.vramBytes = snapshot.size_vram;
      }
    } catch { /* Metrics are optional. */ }
  }

  async function unload(model: string) {
    try {
      const response = await fetcher(base + '/api/generate',{
        method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',signal:lifetime(),
        body:JSON.stringify({model,keep_alive:0,stream:false})
      });
      await response.body?.cancel();
    } catch { /* A short keep-alive also expires if cleanup fails. */ }
  }

  async function generate<T>(model: string, schema: z.ZodType<T>, instruction: string, payload: object, signal: AbortSignal, cpu = config.resourceMode === 'cpu'): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
      signal.throwIfAborted();
      const started = performance.now();
      const call: InferenceCall = {model,milliseconds:0,outcome:'error'};
      calls.push(call);
      try {
        let response: Response;
        try {
          response = await fetcher(base + '/api/chat',{
            method:'POST', headers:{'Content-Type':'application/json'},signal,redirect:'error',
            body:JSON.stringify({model,stream:false,format:providerSchema(schema,'output'),keep_alive:'30s',
              options:{num_ctx:config.contextTokens,num_predict:config.outputTokens,temperature:0,seed:config.seed,...(cpu ? {num_gpu:0} : {})},
              messages:[{role:'system',content:system+'\n'+instruction+(attempt ? '\nReturn compact, valid JSON. Use short arrays and short reason strings.' : '')},{role:'user',content:JSON.stringify(payload)}]})
          });
        } catch {
          signal.throwIfAborted();
          throw new AnalysisError(502,'Connection to local Ollama interrupted.');
        }
        if (!response.ok) {
          const failure = await response.json().catch(() => undefined);
          if (response.status === 404) throw new AnalysisError(503,`Local model ${model} is unavailable.`);
          if (typeof failure?.error === 'string') {
            if (/out.of.memory|failed to allocate|unable to allocate|more system memory/i.test(failure.error)) throw new OllamaResourceError('memory');
            if (/\b(?:CUDA|HIP) error\b|accelerator initialization|Vulkan[^\n]*initiali[sz].*fail/i.test(failure.error)) throw new OllamaResourceError('accelerator');
          }
          throw new AnalysisError(502,`Ollama could not run ${model}.`);
        }
        try {
          const data = chat.parse(await response.json());
          call.promptTokens = data.prompt_eval_count;
          call.outputTokens = data.eval_count;
          if (data.load_duration !== undefined) call.loadMilliseconds = Math.round(data.load_duration / 1e6);
          if (data.done_reason === 'length' || (data.prompt_eval_count ?? 0) >= config.contextTokens - 16) {
            throw new Error('generation reached a context or output limit');
          }
          const output = schema.parse(JSON.parse(data.message.content));
          call.outcome = 'ok';
          call.milliseconds = Math.round(performance.now()-started);
          await measure(call,signal);
          signal.throwIfAborted();
          return output;
        } catch {
          signal.throwIfAborted();
          call.outcome = 'invalid';
          if (attempt) throw new AnalysisError(502,`Local model ${model} returned invalid structured output twice.`);
        }
      } finally {
        if (!call.milliseconds) call.milliseconds = Math.round(performance.now()-started);
      }
    }
    throw new AnalysisError(502,'Local inference failed.');
  }

  return {calls,models,checkModel,settings,unload,generate};
}
export type LocalClient = ReturnType<typeof createLocalClient>;
