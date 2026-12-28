// Local / shop-PC server: API + the built React app on one port.
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { fileURLToPath } from 'node:url';
import app from './app.js';
import { describeDb } from './db.js';
import { runMigrations } from './migrations.js';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => {
  console.log(`Boutique POS on http://localhost:${port}`);
  console.log(`Database: ${describeDb()}`);
  runMigrations().catch((e) => console.error('Database upgrade skipped:', e.message));
});
