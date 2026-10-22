import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import express from 'express';
import { Store } from './database';
import { createApp } from './app';

if (existsSync('.env')) process.loadEnvFile('.env');
const store = new Store(process.env.SKYTRACE_DB || 'data/skytrace.sqlite');
const app = createApp(store);
const production = process.env.NODE_ENV === 'production' || process.argv.includes('--production');
if (production) {
  app.use(express.static(resolve('dist')));
  app.get('/{*path}', (_req, res) => res.sendFile(resolve('dist/index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}
const port = Number(process.env.PORT || 3000);
const server = app.listen(port, '127.0.0.1', () =>
  console.log(`SkyTrace is ready at http://127.0.0.1:${port}`),
);
const shutdown = () =>
  server.close(() => {
    store.close();
    process.exit(0);
  });
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
