// Brings an older database up to date. Every file in db/migrations is written to be safe to run again,
// so the server runs them all at start-up: a new version never needs a manual database step.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../db/migrations');

export async function runMigrations({ log = console.log } = {}) {
  const files = fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort();
  for (const f of files) await pool.query(fs.readFileSync(path.join(dir, f), 'utf8'));
  log(`Database up to date (${files.length} upgrade files checked)`);
}
