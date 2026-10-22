import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { Store } from '../server/database';
import { previewImport, commitImport } from '../server/import-export';
const path = process.argv[2];
if (!path) throw new Error('Usage: pnpm run import <path> [--commit]');
const store = new Store(process.env.SKYTRACE_DB || 'data/skytrace.sqlite');
try {
  const preview = previewImport(store, readFileSync(path), basename(path));
  console.log(
    JSON.stringify(
      {
        counts: preview.counts,
        issues: preview.rows
          .filter((r) => r.state === 'invalid')
          .map((r) => ({ sheet: r.sheet, row: r.row, message: r.message })),
      },
      null,
      2,
    ),
  );
  if (process.argv.includes('--commit')) console.log(commitImport(store, preview));
  else console.log('Preview only. Add --commit to import these rows.');
} finally {
  store.close();
}
