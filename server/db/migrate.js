// Applies every file in db/migrations to the database in DATABASE_URL. Keeps all data; safe to re-run.
//   npm run db:migrate      (the server also does this by itself when it starts)
import { pool } from '../src/db.js';
import { runMigrations } from '../src/migrations.js';

await runMigrations();
await pool.end();
