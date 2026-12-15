import { ean13Check } from '../../shared/gst.js';
import { TZ } from './db.js';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const bad = (msg) => new HttpError(400, msg);

/** Wrap async route handlers so errors reach the error middleware. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export async function audit(client, userId, action, entity, entityId, details) {
  await client.query(
    'INSERT INTO audit_logs (user_id, action, entity, entity_id, details) VALUES ($1,$2,$3,$4,$5)',
    [userId ?? null, action, entity ?? null, entityId ?? null, details ? JSON.stringify(details) : null]
  );
}

/** Indian financial year label for a date, e.g. 2026-12-11 -> "26-27". */
export function fyLabel(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit' }).formatToParts(d);
  const y = Number(parts.find((p) => p.type === 'year').value);
  const m = Number(parts.find((p) => p.type === 'month').value);
  const start = m >= 4 ? y : y - 1;
  return `${String(start).slice(2)}-${String(start + 1).slice(2)}`;
}

/** Next document number in a series, per financial year: INV/26-27/00001 (max 16 chars as GST requires). */
export async function nextDocNo(client, series) {
  const fy = fyLabel();
  const r = await client.query(
    `INSERT INTO doc_counters (series, fy, last_no) VALUES ($1,$2,1)
     ON CONFLICT (series, fy) DO UPDATE SET last_no = doc_counters.last_no + 1
     RETURNING last_no`,
    [series, fy]
  );
  return `${series}/${fy}/${String(r.rows[0].last_no).padStart(5, '0')}`;
}

/** In-store EAN-13 barcode using the restricted-circulation prefix 29 (valid as both EAN-13 and Code128). */
export async function nextBarcode(client) {
  const n = (await client.query("SELECT nextval('barcode_seq') AS n")).rows[0].n;
  const d12 = '29' + String(n).padStart(10, '0');
  return d12 + ean13Check(d12);
}

const clean = (s, n) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, n);

/** Readable SKU like KUR-AN101-M-RED, made unique if needed. */
export async function makeSku(client, product, v) {
  const base = [clean(product.category, 3) || 'GEN', clean(product.design_code || product.id, 8), clean(v.size, 4) || 'FS', clean(v.color, 3)]
    .filter(Boolean).join('-');
  let sku = base, i = 1;
  while ((await client.query('SELECT 1 FROM variants WHERE sku = $1', [sku])).rowCount) sku = `${base}-${++i}`;
  return sku;
}

export const todayISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
export const isPhone = (p) => /^[6-9]\d{9}$/.test(String(p || ''));
