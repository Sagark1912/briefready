import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { inputSchema } from '../shared/contracts';
import { analyze } from './analysis';
import { AnalysisError, analysisProvider } from './provider';
import { createLocalClient } from './local/client';
import { localConfig } from './local/config';
import { analyzeSourceOnly } from './compiler/integration';
import { assistanceInput, clarifyLocally } from './local/clarify';
import { registerProjectRoutes } from './projectRoutes';
import { compileRequirements } from './compiler/engine';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { benchmarkCases, benchmarkVersion } from './reliability/cases';
import { faultIds, runFault } from './reliability/lab';

export function createApp(run = analyze) {
  const app = express();
  const isServerless = Boolean(process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.BRIEFREADY_BROWSER_STORAGE === 'true');
  app.disable('x-powered-by');
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS) || (isServerless ? 1 : false));
  app.use((_req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'SAMEORIGIN' });
    next();
  });
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  registerProjectRoutes(app);
  function measured(filename:string):unknown {
    try {return JSON.parse(readFileSync(filename,'utf8'));}
    catch {return undefined;}
  }
  app.get('/api/reliability',(_req,res)=>res.json({version:benchmarkVersion,caseCount:benchmarkCases.length,faults:faultIds,
    offline:measured('docs/benchmark-offline-results.json'),live:measured('docs/benchmark-live-results.json')}));
  app.get('/api/reliability/fault/:id',(req,res)=>{
    const result=runFault(req.params.id);
    if(!result) {res.status(404).json({error:'Unknown synthetic fault case.'});return;}
    res.json(result);
  });
  app.get('/api/local-models', async (_req,res) => {
    try {
      if (analysisProvider() !== 'ollama') {
        res.json({ connected: false, analyst: process.env.GROQ_ANALYST_MODEL?.trim() || process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b', reviewer: process.env.GROQ_REVIEW_MODEL?.trim() || 'qwen/qwen3.8-27b', installed: [], contextTokens: 0, resourceMode: 'cloud', maxActive: 1, error: 'Local Ollama is disabled while cloud inference is active.' });
        return;
      }
      res.json(await createLocalClient(localConfig()).settings());
    }
    catch (error) { res.status(503).json({error: error instanceof AnalysisError ? error.message : 'Could not inspect Ollama settings.'}); }
  });
  app.get('/api/health', (_req, res) => {
    try {
      res.json({
        status: 'ok',
        provider: analysisProvider(),
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
        storage: isServerless ? 'browser' : 'sqlite',
        accessCodeRequired: Boolean(process.env.ACCESS_CODE?.trim())
      });
    } catch (error) {
      res.status(503).json({ status: 'error', error: (error as AnalysisError).message });
    }
  });
  const requireAccess: express.RequestHandler = (req, res, next) => {
    const required = process.env.ACCESS_CODE?.trim();
    if (required && req.get('X-BriefReady-Access')?.trim() !== required) {
      res.status(401).json({ error: 'A valid competition access code is required.' });
      return;
    }
    next();
  };
  const limiter = rateLimit({
    windowMs: 60000,
    limit: 6,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    validate: { ip: false, trustProxy: false },
    keyGenerator: req => ipKeyGenerator(req.get('x-nf-client-connection-ip')?.trim() || req.get('x-forwarded-for')?.split(',')[0]?.trim() || req.ip || '127.0.0.1'),
    message: { error: 'Too many analysis requests. Wait one minute and retry.' }
  });
  app.post('/api/verify-manual',limiter,express.json({limit:'300kb'}),(req,res)=>{
    const payload=z.object({input:inputSchema,claim:z.string().trim().min(1).max(1000),quote:z.string().trim().min(1).max(3000),segmentId:z.string().max(60),dimension:z.string().max(80)}).safeParse(req.body);
    if(!payload.success) {res.status(400).json({error:'Choose a source passage and enter a requirement with its verbatim quotation.'});return;}
    const {input,claim,quote,segmentId,dimension}=payload.data;
    res.json(compileRequirements(input,[{id:'MANUAL-'+randomUUID().slice(0,8),category:'Manual proposal',dimension,claim,citations:[{quote,segmentIds:[segmentId]}]}],{origin:'Source-only'}));
  });
  app.post('/api/local-assistance',requireAccess,limiter,express.json({limit:'24kb'}),async(req,res)=>{
    const input=assistanceInput.safeParse(req.body);
    if(!input.success) {res.status(400).json({error:'Provide up to four source entries for local assistance.'});return;}
    const controller=new AbortController();
    res.once('close',()=>controller.abort());
    try {res.json(await clarifyLocally(input.data,controller.signal));}
    catch(error) {
      if(res.destroyed) return;
      const safe=error instanceof AnalysisError?error:new AnalysisError(502,'Local assistance failed or reached its time limit.');
      res.status(safe.status).json({error:safe.message});
    }
  });
  app.post('/api/compile-source', limiter, express.json({ limit: '300kb' }), (req,res) => {
    const parsed=inputSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({error:'Enter a nonempty request of up to 12,000 characters and valid clarification answers.'}); return; }
    res.json(analyzeSourceOnly(parsed.data));
  });
  app.post(['/api/analyze','/api/reanalyze'], requireAccess, limiter, express.json({ limit: '300kb' }), async (req, res) => {
    const parsed = inputSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Enter a nonempty request of up to 12,000 characters and valid clarification answers.' }); return; }
    if (req.path === '/api/analyze' && parsed.data.clarifications.length) { res.status(400).json({ error: 'Use reanalysis to submit clarification answers.' }); return; }
    const controller = new AbortController();
    let provider: ReturnType<typeof analysisProvider>;
    try { provider = analysisProvider(); }
    catch (error) { res.status(503).json({ error: (error as AnalysisError).message }); return; }
    const expected = req.get('X-BriefReady-Provider');
    if (expected && expected !== provider) {
      res.status(409).json({ error: 'The analysis provider changed. Refresh the page to review the current provider before submitting.' });
      return;
    }
    const timer = provider === 'ollama' ? undefined : setTimeout(() => controller.abort(),90000);
    const stream = provider === 'ollama' && req.get('Accept') === 'application/x-ndjson';
    if (stream) res.type('application/x-ndjson');
    res.once('close', () => controller.abort());
    try {
      const result = await run(parsed.data, controller.signal, undefined, stream ? event => {
        if (!res.destroyed) res.write(JSON.stringify({type:'progress',event})+'\n');
      } : undefined);
      if (!res.destroyed) {
        if (stream) res.end(JSON.stringify({type:'result',result})+'\n');
        else res.json(result);
      }
    } catch (error) {
      if (res.destroyed) return;
      const safe = error instanceof AnalysisError ? error : new AnalysisError(500, 'Analysis failed. Your original request is still available. Please retry.');
      if (stream && res.headersSent) res.end(JSON.stringify({type:'error',error:safe.message,status:safe.status})+'\n');
      else res.status(safe.status).json({ error: safe.message });
    } finally { clearTimeout(timer); }
  });
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'API route not found.' }); });
  const handleError: express.ErrorRequestHandler = (error, _req, res, _next) => {
    void _next;
    const status = error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
    res.status(status).json({ error: status === 413 ? 'Request is too large.' : status === 400 ? 'Invalid JSON request.' : 'The request could not be processed.' });
  };
  app.use(handleError);
  return app;
}

