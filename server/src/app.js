import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { requireAuth, verifyToken } from './auth.js';
import { sseHandler } from './events.js';
import { pool } from './db.js';
import { publicRoutes, router as core } from './routes/core.js';
import { router as catalog } from './routes/catalog.js';
import { router as sales } from './routes/sales.js';
import { router as reports } from './routes/reports.js';
import { router as places } from './routes/places.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Health check. /api/health?db=1 also tests the database connection (useful after deploying).
app.get('/api/health', async (req, res) => {
  if (!req.query.db) return res.json({ ok: true });
  try {
    const r = await pool.query("SELECT to_regclass('public.products') IS NOT NULL AS tables, (SELECT count(*) FROM users) AS users");
    const row = r.rows[0];
    res.json({ ok: true, database: 'connected', tables: row.tables ? 'present' : 'missing - run npm run db:empty', users: row.users });
  } catch (e) {
    // Connection failures can arrive as an AggregateError with an empty message: show the inner errors
    const inner = Array.isArray(e.errors) ? e.errors.map((x) => `${x.code || ''} ${x.message || ''}`.trim()).join('; ') : '';
    res.status(500).json({
      ok: false, database: 'error', code: e.code || e.errors?.[0]?.code || null,
      message: String(e.message || inner || e).slice(0, 300),
      host: (() => { try { return new URL(process.env.DATABASE_URL).host; } catch { return process.env.DATABASE_URL ? 'unreadable DATABASE_URL' : 'DATABASE_URL not set'; } })(),
    });
  }
});
app.use('/api', publicRoutes);

// Live stock stream (EventSource cannot send headers, so the token comes as a query param)
// On serverless hosts (Vercel) long-lived connections aren't suitable: 204 tells the browser to stop trying.
app.get('/api/events', (req, res) => {
  if (process.env.VERCEL || process.env.DISABLE_LIVE_STOCK) return res.status(204).end();
  return verifyToken(req.query.token) ? sseHandler(req, res) : res.status(401).end();
});

app.use('/api', requireAuth, core, catalog, sales, reports, places);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, _req, res, _next) => {
  const status = err.status || (err.code === '23505' ? 409 : 500);
  if (status >= 500) console.error(err);
  const inner = Array.isArray(err.errors) ? err.errors.map((x) => x.message).filter(Boolean).join('; ') : '';
  const message = err.code === '23505' ? `Duplicate value: ${err.detail || 'already exists'}`
    : err.message || (inner ? `Database connection failed: ${inner}` : 'Server error');
  res.status(status).json({ error: message });
};
app.use(errorHandler);

export default app;
