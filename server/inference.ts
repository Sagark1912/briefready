import type { analysisProvider } from './provider';

export async function hostedGenerator(provider: Exclude<ReturnType<typeof analysisProvider>, 'ollama'>) {
  return provider === 'gemini' ? (await import('./gemini')).generateWithGemini : (await import('./groq')).generateWithGroq;
}
