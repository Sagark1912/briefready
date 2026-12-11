import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { analyze } from '../server/analysis';
import { AnalysisError } from '../server/provider';
import { createApp } from '../server/app';
import { vague } from './fixtures';

async function withServer(run: typeof analyze, check: (base: string) => Promise<void>) {
  const server = createApp(run).listen(0,'127.0.0.1');
  await new Promise<void>((resolve,reject) => { server.once('listening',resolve); server.once('error',reject); });
  try { await check(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); }
  finally { await new Promise<void>((resolve,reject) => server.close(error => error ? reject(error) : resolve())); }
}
function post(base: string, data: unknown, route = '/api/analyze') {
  return fetch(base + route,{ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
}

test('source compiler works without calling the configured inference service',async()=>{
  await withServer(async()=>{throw new Error('inference must not run');},async base=>{
    const response=await post(base,{request:'Build a website. There are three existing departments.'},'/api/compile-source');
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'no-store');
    const result=await response.json();
    assert.equal(result.compiler.origin,'Source-only');
    assert.equal(result.counts.Confirmed,1);
    assert.equal(result.compiler.coverageQueue.length,1);
  });
});

test('API validates inputs, separates clarification evidence and disables caching', async () => {
  await withServer((input,signal) => analyze(input,signal,async (schema) => schema.parse(schema.safeParse(vague.extraction).success ? vague.extraction : vague.review)), async base => {
    const health = await fetch(base + '/api/health');
    assert.equal(health.status,200);
    assert.equal(health.headers.get('cache-control'),'no-store');
    assert.equal((await post(base,{ request: '' })).status,400);
    assert.equal((await post(base,{ request: 'a'.repeat(12001) })).status,400);
    assert.equal((await post(base,{ request: 'a'.repeat(310000) })).status,413);
    const context = { ...vague.input, clarifications: [{ question: 'When?', answer: 'Next Tuesday.' }] };
    assert.equal((await post(base,context)).status,400);
    const response = await post(base,context,'/api/reanalyze');
    assert.equal(response.status,200);
    assert.equal((await response.json()).counts.Confirmed,1);
    assert.equal((await post(base,vague.input)).status,200);
    assert.equal((await post(base,vague.input)).status,429);
  });
});

for (const [status, message] of [[429,'Gemini usage limit reached.'],[504,'Gemini timed out.'],[502,'Gemini returned an invalid analysis.']] as const) {
  test(`API returns safe provider error ${status} without fabricated results`, async () => {
    await withServer(async () => { throw new AnalysisError(status,message); },async base => {
      const response = await post(base,vague.input);
      assert.equal(response.status,status);
      assert.deepEqual(await response.json(),{ error: message });
    });
  });
}

test('health reports browser storage and access code enforcement protects AI endpoints', async () => {
  const prevStorage = process.env.BRIEFREADY_BROWSER_STORAGE;
  const prevAccess = process.env.ACCESS_CODE;
  const prevProvider = process.env.AI_PROVIDER;
  const prevCloud = process.env.AI_ALLOW_CLOUD;
  process.env.BRIEFREADY_BROWSER_STORAGE = 'true';
  process.env.ACCESS_CODE = 'demo-secret-2026';
  process.env.AI_PROVIDER = 'groq';
  process.env.AI_ALLOW_CLOUD = 'true';
  try {
    await withServer((input,signal) => analyze(input,signal,async (schema) => schema.parse(schema.safeParse(vague.extraction).success ? vague.extraction : vague.review)), async base => {
      const health = await (await fetch(base + '/api/health')).json();
      assert.equal(health.storage, 'browser');
      assert.equal(health.accessCodeRequired, true);
      assert.equal(health.provider, 'groq');
      const localModels = await (await fetch(base + '/api/local-models')).json();
      assert.equal(localModels.connected, false);
      const unauthorized = await post(base, vague.input);
      assert.equal(unauthorized.status, 401);
      const authorized = await fetch(base + '/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-BriefReady-Access': 'demo-secret-2026' },
        body: JSON.stringify(vague.input)
      });
      assert.equal(authorized.status, 200);
    });
  } finally {
    if (prevStorage === undefined) delete process.env.BRIEFREADY_BROWSER_STORAGE; else process.env.BRIEFREADY_BROWSER_STORAGE = prevStorage;
    if (prevAccess === undefined) delete process.env.ACCESS_CODE; else process.env.ACCESS_CODE = prevAccess;
    if (prevProvider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = prevProvider;
    if (prevCloud === undefined) delete process.env.AI_ALLOW_CLOUD; else process.env.AI_ALLOW_CLOUD = prevCloud;
  }
});

test('Netlify serverless handler processes POST /api/compile-source without socket IP', async () => {
  const { handler } = await import('../netlify/functions/api');
  const res = await handler({
    httpMethod: 'POST',
    path: '/api/compile-source',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ request: 'Build a five-page website.', category: null, clarifications: [] }),
    isBase64Encoded: false
  }, {}) as { statusCode: number; body: string };
  assert.equal(res.statusCode, 200);
  const parsed = JSON.parse(res.body);
  assert.equal(parsed.compiler.origin, 'Source-only');
  assert.equal(parsed.counts.Confirmed, 1);
});

