import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { AnalysisError, providerSchema, system, type Generate } from './provider';

export const generateWithGemini: Generate = async (schema, task, payload, signal) => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new AnalysisError(503, 'Gemini is not configured. Set GEMINI_API_KEY on the server and retry.');
  const client = new GoogleGenAI({ apiKey });
  try {
    const responseJsonSchema = providerSchema(schema, 'input');
    const result = await client.models.generateContent({
      model: process.env.GEMINI_MODEL?.trim() || 'gemini-3.1-flash-lite',
      contents: JSON.stringify(payload),
      config: { systemInstruction: system + '\n\n' + task, responseMimeType: 'application/json', responseJsonSchema, maxOutputTokens: 16000, abortSignal: signal, httpOptions: { timeout: 45000 } }
    });
    return schema.parse(JSON.parse(result.text ?? ''));
  } catch (error) {
    if (signal.aborted || (error instanceof Error && /timeout|timed out/i.test(error.message))) throw new AnalysisError(504, 'Gemini timed out. Your request is still available. Please retry.');
    if (error instanceof z.ZodError || error instanceof SyntaxError) throw new AnalysisError(502, 'Gemini returned an incomplete or invalid analysis. Please retry.');
    const status = Number((error as { status?: number }).status);
    const connectionCode = (error as { cause?: { code?: string } }).cause?.code;
    if (connectionCode && /CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(connectionCode)) throw new AnalysisError(502, 'Node could not verify Gemini’s connection certificate. Use the system trust store and restart BriefReady.');
    if (connectionCode === 'ENOTFOUND' || connectionCode === 'EAI_AGAIN') throw new AnalysisError(502, 'The server could not resolve Gemini’s hostname. Check the server network or DNS settings.');
    if (status === 404) throw new AnalysisError(503, 'The configured Gemini model is unavailable for this request. Set GEMINI_MODEL to an available model and restart BriefReady.');
    if (status === 400 && error instanceof Error && /schema.*(?:constraints?|states|complex)/i.test(error.message)) throw new AnalysisError(502, 'The configured Gemini model rejected BriefReady’s response schema. Try another Gemini model or use Ollama.');
    if (status === 504) throw new AnalysisError(504, 'The Gemini gateway timed out. Your request is still available. Please retry.');
    if (status === 429) throw new AnalysisError(429, 'Gemini usage limit reached. Wait briefly and retry.');
    if (status === 401 || status === 403 || (error instanceof Error && /API_KEY_INVALID/i.test(error.message))) throw new AnalysisError(503, 'Gemini rejected the server credentials. Check the server key and model access.');
    throw new AnalysisError(502, 'Gemini could not complete the analysis. Check the server model and connection, then retry.');
  }
};
