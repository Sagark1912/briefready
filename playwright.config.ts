import { defineConfig } from '@playwright/test';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: true,
  use: { baseURL: 'http://127.0.0.1:41731', channel: existsSync(edge) ? 'msedge' : undefined },
  webServer: {
    command: 'node dist/server/index.js',
    url: 'http://127.0.0.1:41731/api/health',
    env: { PORT: '41731', BRIEFREADY_HOST: '127.0.0.1', AI_PROVIDER: 'ollama',BRIEFREADY_PROJECT_DB:join(mkdtempSync(join(tmpdir(),'briefready-edge-')),'projects.sqlite') },
    timeout: 20000,
    stdout: 'pipe',
    reuseExistingServer: false
  }
});

