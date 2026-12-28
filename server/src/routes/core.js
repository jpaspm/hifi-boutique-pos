// Auth, users, settings, held bills, audit log
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { q, one, tx, getSettings, TZ } from '../db.js';
import { requireAdmin, signToken } from '../auth.js';
import { ah, audit, bad } from '../util.js';

export const publicRoutes = Router();
export const router = Router();

publicRoutes.post('/auth/login', ah(async (req, res) => {
  const { username, password } = req.body || {};
  const u = await one('SELECT * FROM users WHERE lower(username) = lower($1) AND active', [username || '']);
  if (!u || !(await bcrypt.compare(String(password || ''), u.password_hash))) throw bad('Wrong username or password');
  await audit({ query: q }, u.id, 'LOGIN', 'user', u.id);
  res.json({ token: signToken(u), user: { id: u.id, name: u.name, role: u.role, username: u.username } });
}));

// ---------------------------------------------------------------- settings
router.get('/settings', ah(async (_req, res) => res.json(await getSettings())));

const SETTING_FIELDS = ['store_name', 'legal_name', 'address', 'city', 'state_code', 'gstin', 'phone', 'email', 'invoice_prefix',
  'return_prefix', 'price_mode', 'upi_vpa', 'upi_payee_name', 'apparel_threshold', 'apparel_low_rate', 'apparel_high_rate',
  'discount_pin_pct', 'loyalty_earn_per_100', 'loyalty_point_value', 'receipt_footer', 'receipt_format', 'label_width_mm',
  'label_height_mm', 'label_columns', 'label_gap_mm', 'barcode_format', 'label_style', 'label_rotate', 'store_district', 'receipt_font_weight', 'receipt_font_size', 'receipt_width_mm', 'receipt_left_mm', 'receipt_paper_mm', 'receipt_font_face'];
const camel = (k) => k.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());

router.put('/settings', requireAdmin, ah(async (req, res) => {
  const sets = [], vals = [];
  for (const f of SETTING_FIELDS) {
    if (req.body[camel(f)] !== undefined) { vals.push(req.body[camel(f)] === '' ? null : req.body[camel(f)]); sets.push(`${f} = $${vals.length}`); }
  }
  if (!sets.length) throw bad('Nothing to update');
  await tx(async (c) => {
    await c.query(`UPDATE settings SET ${sets.join(', ')} WHERE id = 1`, vals);
    await audit(c, req.user.id, 'SETTINGS', 'settings', 1, req.body);
  });
  res.json(await getSettings());
}));

// ---------------------------------------------------------------- users
router.get('/users', requireAdmin, ah(async (_req, res) => {
  res.json((await q('SELECT id, name, username, role, active, (pin_hash IS NOT NULL) AS has_pin, created_at FROM users ORDER BY id')).rows);
}));

router.post('/users', requireAdmin, ah(async (req, res) => {
  const { name, username, password, role, pin } = req.body;
  if (!name || !username || !password || String(password).length < 6) throw bad('Name, username and a 6+ character password are needed');
  const u = await tx(async (c) => {
    const r = await c.query(
      'INSERT INTO users (name, username, password_hash, pin_hash, role) VALUES ($1,$2,$3,$4,$5) RETURNING id, name, username, role',
      [name, username, await bcrypt.hash(password, 10), pin ? await bcrypt.hash(String(pin), 10) : null, role === 'ADMIN' ? 'ADMIN' : 'CASHIER']
    );
    await audit(c, req.user.id, 'USER_CREATE', 'user', r.rows[0].id, { username, role });
    return r.rows[0];
  });
  res.json(u);
}));

router.put('/users/:id', requireAdmin, ah(async (req, res) => {
  const { name, password, role, pin, active } = req.body;
  await tx(async (c) => {
    if (name) await c.query('UPDATE users SET name = $2 WHERE id = $1', [req.params.id, name]);
    if (role) await c.query('UPDATE users SET role = $2 WHERE id = $1', [req.params.id, role === 'ADMIN' ? 'ADMIN' : 'CASHIER']);
    if (active !== undefined) await c.query('UPDATE users SET active = $2 WHERE id = $1', [req.params.id, !!active]);
    if (password) await c.query('UPDATE users SET password_hash = $2 WHERE id = $1', [req.params.id, await bcrypt.hash(password, 10)]);
    if (pin) await c.query('UPDATE users SET pin_hash = $2 WHERE id = $1', [req.params.id, await bcrypt.hash(String(pin), 10)]);
    await audit(c, req.user.id, 'USER_EDIT', 'user', Number(req.params.id), { name, role, active, passwordChanged: !!password, pinChanged: !!pin });
  });
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- held / parked bills
router.get('/holds', ah(async (_req, res) => {
  res.json((await q(
    `SELECT h.*, c.name AS customer_name, c.phone AS customer_phone, u.name AS user_name
       FROM held_bills h LEFT JOIN customers c ON c.id = h.customer_id JOIN users u ON u.id = h.user_id
      ORDER BY h.created_at DESC`
  )).rows);
}));

router.post('/holds', ah(async (req, res) => {
  const { label, customerId, cart } = req.body;
  if (!cart?.lines?.length) throw bad('Cart is empty');
  const r = await one('INSERT INTO held_bills (label, customer_id, cart, user_id) VALUES ($1,$2,$3,$4) RETURNING id',
    [label || null, customerId || null, JSON.stringify(cart), req.user.id]);
  res.json(r);
}));

router.delete('/holds/:id', ah(async (req, res) => {
  await q('DELETE FROM held_bills WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- audit log
router.get('/audit', requireAdmin, ah(async (req, res) => {
  const { action, from, to, userId } = req.query;
  const where = [], vals = [];
  if (action) { vals.push(action); where.push(`a.action = $${vals.length}`); }
  if (userId) { vals.push(userId); where.push(`a.user_id = $${vals.length}`); }
  if (from) { vals.push(from); where.push(`(a.created_at AT TIME ZONE '${TZ}')::date >= $${vals.length}::date`); }
  if (to) { vals.push(to); where.push(`(a.created_at AT TIME ZONE '${TZ}')::date <= $${vals.length}::date`); }
  res.json((await q(
    `SELECT a.*, u.name AS user_name FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY a.created_at DESC LIMIT 500`, vals
  )).rows);
}));
