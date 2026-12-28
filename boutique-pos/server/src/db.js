import pg from 'pg';
import 'dotenv/config';

// Return NUMERIC and BIGINT columns as JS numbers (amounts here are well within double precision)
pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
pg.types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));
// Return DATE columns as 'YYYY-MM-DD' strings (no timezone shifting)
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  // Serverless (Vercel) opens many short-lived instances: keep each one's pool tiny
  max: process.env.VERCEL ? 1 : 10,
  ssl: /supabase|sslmode=require/.test(process.env.DATABASE_URL || '') ? { rejectUnauthorized: false } : undefined,
});

export const TZ = process.env.STORE_TZ || 'Asia/Kolkata';

/** Which database the app will use, with the password hidden (printed at startup). */
export function describeDb() {
  const raw = process.env.DATABASE_URL;
  if (raw === undefined) return process.env.PGHOST ? `PGHOST ${process.env.PGHOST}` : 'DATABASE_URL is NOT SET - the app will try localhost:5432 and fail';
  if (!raw.trim()) return 'DATABASE_URL is EMPTY - check the variable reference';
  try { const u = new URL(raw); return `${u.protocol}//${u.username}:****@${u.host}${u.pathname}`; }
  catch { return 'DATABASE_URL is not a valid address (quotes, spaces or a # in the password?)'; }
}

export const q = (text, params) => pool.query(text, params);
export const one = async (text, params) => (await pool.query(text, params)).rows[0];

/** Run fn(client) inside a transaction. */
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Settings row, camelCased for the GST engine. */
export async function getSettings(client = pool) {
  const s = (await client.query('SELECT * FROM settings WHERE id = 1')).rows[0];
  return toCamel(s);
}

export function toCamel(row) {
  if (!row) return row;
  const o = {};
  for (const [k, v] of Object.entries(row)) o[k.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase())] = v;
  return o;
}
