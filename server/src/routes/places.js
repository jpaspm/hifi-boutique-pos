// Tamil Nadu villages / towns with district and pincode (India Post directory), plus any
// village names already typed for customers, so places missing from the list are learnt.
import { Router } from 'express';
import data from '../../../shared/tn-places.json' with { type: 'json' };
import { getSettings, q } from '../db.js';

export const router = Router();
const ah = (fn) => (req, res, next) => fn(req, res).catch(next);

const D = data.districts;
const PLACES = data.places.map(([name, d, pin]) => ({ name, district: D[d], pincode: pin, key: name.toLowerCase().replace(/[^a-z0-9]/g, '') }));
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

router.get('/places/districts', (_req, res) => res.json(D));

// ?q=kandam  or  ?q=637203  (pincode)  [&district=Namakkal]
router.get('/places', ah(async (req, res) => {
  const raw = String(req.query.q || '').trim();
  const term = norm(raw);
  if (term.length < 2) return res.json([]);
  const { storeDistrict = 'Namakkal' } = await getSettings();
  const district = String(req.query.district || '');
  const isPin = /^\d{3,6}$/.test(raw);

  // villages already used for customers (also covers places without a post office)
  const known = (await q(
    `SELECT area AS name, district, pincode, count(*)::int AS customers FROM customers
      WHERE area IS NOT NULL AND (lower(area) LIKE $1 OR pincode LIKE $2) GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 10`,
    [`%${raw.toLowerCase()}%`, `${raw}%`])).rows.map((r) => ({ ...r, key: norm(r.name) }));

  const hits = PLACES.filter((p) => (isPin ? p.pincode.startsWith(raw) : p.key.includes(term)) && (!district || p.district === district));
  // exact name, then names starting with the text, then the rest; the shop's district first within each
  const score = (p) => (isPin || p.key === term ? 0 : p.key.startsWith(term) ? 20 : 40) + (p.district === storeDistrict ? 0 : 10);
  hits.sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));

  const seen = new Set(), out = [];
  for (const p of [...known, ...hits]) {
    const k = `${p.key}|${p.district || ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ name: p.name, district: p.district, pincode: p.pincode, customers: p.customers || 0 });
    if (out.length >= 20) break;
  }
  res.json(out);
}));
