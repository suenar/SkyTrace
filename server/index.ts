import { resolve } from 'node:path';
import { existsSync, writeFileSync } from 'node:fs';
import express from 'express';
import type { ViteDevServer } from 'vite';
import { Store } from './database';
import { createApp } from './app';

if (existsSync('.env')) process.loadEnvFile('.env');
const configuredDb = process.env.SKYTRACE_DB || 'data/skytrace.sqlite';
const database = configuredDb === ':memory:' ? configuredDb : resolve(configuredDb);
const token = process.env.SKYTRACE_SERVICE_TOKEN;
const receipt = process.env.SKYTRACE_STOP_RECEIPT;
if (token && database === ':memory:') throw new Error('Choose a SQLite file with --database.');
const store = new Store(database);
const app = createApp(
  store,
  undefined,
  token && receipt ? { token, database, stop: () => shutdown() } : undefined,
);
const production = process.env.NODE_ENV === 'production' || process.argv.includes('--production');
let vite: ViteDevServer | undefined;
if (production) {
  app.use(express.static(resolve('dist')));
  app.get('/{*path}', (_req, res) => res.sendFile(resolve('dist/index.html')));
} else {
  const { createServer } = await import('vite');
  vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}
const port = Number(process.env.PORT || 3000);
const server = app.listen(port, '127.0.0.1', () =>
  console.log(`SkyTrace is ready at http://127.0.0.1:${port} (database: ${database})`),
);
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  if (token && receipt) writeFileSync(receipt, 'stopping');
  server.close(async (error) => {
    try {
      if (error) throw error;
      store.close();
      await vite?.close();
      // The launcher waits for the database to close, not just for the HTTP port to close.
      if (token && receipt) writeFileSync(receipt, 'stopped');
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    }
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
