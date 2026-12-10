import serverless from 'serverless-http';
import { createApp } from '../../server/app';

const handle = serverless(createApp());

export const handler = async (event: { path?: string; rawUrl?: string; [key: string]: unknown }, context: Record<string, unknown> = {}) => {
  const path = typeof event.path === 'string' ? event.path : '';
  const normalized = path.startsWith('/.netlify/functions/api')
    ? '/api' + path.slice('/.netlify/functions/api'.length)
    : path;
  return handle({ ...event, path: normalized || '/api' }, context);
};
