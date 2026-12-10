import 'dotenv/config';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import express from 'express';
import { createApp } from './app';

const app = createApp();
const server = createHttpServer(app);
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
  app.use(vite.middlewares);
} else {
  const root = path.resolve('dist/client');
  app.use(express.static(root));
  app.get(/.*/, (_req, res) => { res.sendFile(path.join(root, 'index.html')); });
}
const port = Number(process.env.PORT) || 3000;
const host = process.env.BRIEFREADY_HOST?.trim() || '127.0.0.1';
server.listen(port, host, () => { console.log(`BriefReady listening on ${host}:${port}`); });

