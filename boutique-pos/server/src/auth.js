import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { q } from './db.js';
import { HttpError } from './util.js';

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

export const signToken = (u) => jwt.sign({ id: u.id, name: u.name, role: u.role }, SECRET, { expiresIn: '14h' });

export function verifyToken(token) {
  try { return jwt.verify(token, SECRET); } catch { return null; }
}

export function requireAuth(req, _res, next) {
  const h = req.headers.authorization || '';
  const user = verifyToken(h.startsWith('Bearer ') ? h.slice(7) : '');
  if (!user) return next(new HttpError(401, 'Please sign in again'));
  req.user = user;
  next();
}

export const requireAdmin = (req, _res, next) =>
  req.user?.role === 'ADMIN' ? next() : next(new HttpError(403, 'Admin access required'));

/** Returns the approving admin's id if the PIN matches any active admin, else null. */
export async function checkAdminPin(pin) {
  if (!pin) return null;
  const { rows } = await q("SELECT id, pin_hash FROM users WHERE role = 'ADMIN' AND active AND pin_hash IS NOT NULL");
  for (const r of rows) if (await bcrypt.compare(String(pin), r.pin_hash)) return r.id;
  return null;
}
