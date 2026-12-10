import 'dotenv/config';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyze } from '../server/analysis';
import { generateWithGemini } from '../server/gemini';
import { generateWithGroq } from '../server/groq';

test('configured Gemini model returns live structured analysis with linked scope', { skip: (process.env.AI_ALLOW_CLOUD !== 'true' || !process.env.GEMINI_API_KEY) && 'Explicitly enable cloud tests and configure GEMINI_API_KEY.' }, async () => {
  const request = 'Build a responsive portfolio website with Home, About, Projects and Contact pages. I will provide all images and written content. Deliver it by 15 February 2027.';
  const result = await analyze({request,category:null,clarifications:[]},AbortSignal.timeout(95000),generateWithGemini);
  const confirmed = result.requirements.filter(item => item.status === 'Confirmed');
  assert.ok(confirmed.length);
  assert.ok(confirmed.every(item => item.evidence.length && item.evidence.every(evidence => request.includes(evidence.quote))));
  assert.ok(result.dimensions.length);
});

test('configured Groq model returns verified evidence', { skip: (process.env.AI_ALLOW_CLOUD !== 'true' || !process.env.GROQ_API_KEY) && 'Explicitly enable cloud tests and configure GROQ_API_KEY.' }, async () => {
  const request = 'Build a responsive portfolio website with Home, About, Projects and Contact pages. Deliver it by 15 February 2027.';
  const result = await analyze({ request, category: null, clarifications: [] }, AbortSignal.timeout(90000), generateWithGroq);
  const confirmed = result.requirements.filter(item => item.status === 'Confirmed');
  assert.ok(confirmed.length);
  assert.ok(confirmed.every(item => item.evidence.length && item.evidence.every(evidence => request.includes(evidence.quote))));
});

