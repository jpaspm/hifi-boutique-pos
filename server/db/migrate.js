// Applies every file in db/migrations to the database in DATABASE_URL. Keeps all data; safe to re-run.
//   npm run db:migrate
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/db.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
  await pool.query(fs.readFileSync(path.join(dir, f), 'utf8'));
  console.log('✓', f);
}
await pool.end();
