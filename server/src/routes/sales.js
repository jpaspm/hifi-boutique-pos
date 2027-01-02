// Sales, returns, voids, customers & khata, credit notes, alterations
import { Router } from 'express';
import { cnFromScan, parseBillBarcode } from '../../../shared/gst.js';
import { q, one, tx, TZ } from '../db.js';
import { requireAdmin } from '../auth.js';
import { createSale, createReturn, voidInvoice } from '../billing.js';
import { broadcastStock } from '../events.js';
import { ah, audit, bad, isPhone } from '../util.js';

export const router = Router();

// ---------------------------------------------------------------- sales
router.post('/sales', ah(async (req, res) => {
  const out = await tx((c) => createSale(c, req.user, req.body));
  broadcastStock(out.stockChanges);
  res.json(out);
}));

router.get('/sales', ah(async (req, res) => {
  const { from, to, q: term, status, type } = req.query;
  const where = [], vals = [];
  if (from) { vals.push(from); where.push(`(i.created_at AT TIME ZONE '${TZ}')::date >= $${vals.length}`); }
  if (to) { vals.push(to); where.push(`(i.created_at AT TIME ZONE '${TZ}')::date <= $${vals.length}`); }
  if (status) { vals.push(status); where.push(`i.status = $${vals.length}`); }
  if (type) { vals.push(type); where.push(`i.doc_type = $${vals.length}`); }
  if (term) {
    vals.push(`%${term}%`);
    where.push(`(i.invoice_no ILIKE $${vals.length} OR i.customer_phone ILIKE $${vals.length} OR i.customer_name ILIKE $${vals.length})`);
  }
  res.json((await q(
    `SELECT i.id, i.invoice_no, i.doc_type, i.created_at, i.customer_name, i.customer_phone, i.grand_total, i.status,
            i.discount_total, u.name AS cashier,
            (SELECT string_agg(DISTINCT mode, ', ') FROM payments WHERE invoice_id = i.id) AS modes
       FROM invoices i JOIN users u ON u.id = i.cashier_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY i.created_at DESC LIMIT 300`, vals)).rows);
}));

/** Find bills for returns: by exact invoice number (typed or scanned) or customer phone. */
router.get('/sales/lookup', ah(async (req, res) => {
  const term = String(req.query.q || '').trim();
  if (!term) return res.json([]);
  // The receipt barcode is all digits (see billBarcode): 1262700001 = sale 26-27 no. 00001
  const bc = parseBillBarcode(term);
  const { rows } = await q(
    `SELECT id, invoice_no, doc_type, created_at, customer_name, customer_phone, grand_total, status FROM invoices
      WHERE upper(invoice_no) = upper($1) OR customer_phone = $1 OR upper(replace(invoice_no, '/', '-')) = upper($1)
         OR ($2::text IS NOT NULL AND invoice_no LIKE '%/' || $2 || '/' || $3 AND (doc_type = 'SALE') = $4)
      ORDER BY created_at DESC LIMIT 50`, [term, bc?.fy ?? null, bc?.serial ?? null, bc?.sale ?? false]);
  res.json(rows);
}));

router.get('/sales/:id', ah(async (req, res) => {
  const inv = await one(
    `SELECT i.*, u.name AS cashier_name, ref.invoice_no AS ref_invoice_no, vb.name AS voided_by_name
       FROM invoices i JOIN users u ON u.id = i.cashier_id
       LEFT JOIN invoices ref ON ref.id = i.ref_invoice_id LEFT JOIN users vb ON vb.id = i.voided_by
      WHERE i.id = $1`, [req.params.id]);
  if (!inv) throw bad('Bill not found');
  const [items, payments, alterations, customer] = await Promise.all([
    q('SELECT * FROM invoice_items WHERE invoice_id = $1 ORDER BY qty < 0 DESC, id', [inv.id]),
    q('SELECT * FROM payments WHERE invoice_id = $1 ORDER BY id', [inv.id]),
    q('SELECT * FROM alterations WHERE invoice_id = $1 ORDER BY id', [inv.id]),
    inv.customer_id ? one('SELECT id, name, phone, loyalty_points, advance_balance, due_balance, state_code, address, area, district, pincode FROM customers WHERE id = $1', [inv.customer_id]) : null,
  ]);
  const creditNote = await one('SELECT * FROM credit_notes WHERE source_invoice_id = $1', [inv.id]);
  if (req.user.role !== 'ADMIN') items.rows.forEach((r) => delete r.cost_price);
  res.json({ ...inv, items: items.rows, payments: payments.rows, alterations: alterations.rows, customer, creditNote });
}));

router.post('/sales/:id/void', requireAdmin, ah(async (req, res) => {
  const out = await tx((c) => voidInvoice(c, req.user, Number(req.params.id), req.body.reason));
  broadcastStock(out.stockChanges);
  res.json({ ok: true });
}));

router.post('/returns', ah(async (req, res) => {
  const out = await tx((c) => createReturn(c, req.user, req.body));
  broadcastStock(out.stockChanges);
  res.json(out);
}));

// ---------------------------------------------------------------- credit notes / vouchers
router.get('/credit-notes', ah(async (req, res) => {
  res.json((await q(
    `SELECT cn.*, c.name AS customer_name, c.phone AS customer_phone, i.invoice_no AS source_invoice_no
       FROM credit_notes cn LEFT JOIN customers c ON c.id = cn.customer_id LEFT JOIN invoices i ON i.id = cn.source_invoice_id
      ${req.query.status ? 'WHERE cn.status = $1' : ''} ORDER BY cn.created_at DESC LIMIT 200`,
    req.query.status ? [req.query.status] : [])).rows);
}));

router.get('/credit-notes/:code', ah(async (req, res) => {
  const cn = await one('SELECT * FROM credit_notes WHERE upper(code) = upper($1)', [cnFromScan(req.params.code)]);
  if (!cn) return res.status(404).json({ error: 'Credit note not found' });
  res.json(cn);
}));

// ---------------------------------------------------------------- customers
router.get('/customers', ah(async (req, res) => {
  const term = String(req.query.q || '').trim();
  const { rows } = await q(
    `SELECT c.*, (SELECT count(*)::int FROM invoices WHERE customer_id = c.id AND status = 'COMPLETED' AND doc_type = 'SALE') AS bills,
            (SELECT COALESCE(sum(grand_total),0) FROM invoices WHERE customer_id = c.id AND status = 'COMPLETED') AS lifetime_value,
            (SELECT max(created_at) FROM invoices WHERE customer_id = c.id) AS last_visit
       FROM customers c ${term ? 'WHERE c.phone LIKE $1 OR c.name ILIKE $1 OR c.area ILIKE $1 OR c.district ILIKE $1 OR c.pincode LIKE $1' : ''}
      ORDER BY last_visit DESC NULLS LAST, c.name LIMIT 200`, term ? [`%${term}%`] : []);
  res.json(rows);
}));

router.get('/customers/phone/:phone', ah(async (req, res) => {
  const c = await one('SELECT * FROM customers WHERE phone = $1', [req.params.phone]);
  if (!c) return res.status(404).json({ error: 'New customer' });
  res.json(c);
}));

router.get('/customers/:id', ah(async (req, res) => {
  const c = await one('SELECT * FROM customers WHERE id = $1', [req.params.id]);
  if (!c) throw bad('Customer not found');
  const [bills, ledger, alterations, notes, sizes] = await Promise.all([
    q(`SELECT id, invoice_no, doc_type, created_at, grand_total, status FROM invoices WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 100`, [c.id]),
    q(`SELECT l.*, i.invoice_no, u.name AS user_name FROM customer_ledger l LEFT JOIN invoices i ON i.id = l.invoice_id
        LEFT JOIN users u ON u.id = l.user_id WHERE l.customer_id = $1 ORDER BY l.created_at DESC LIMIT 200`, [c.id]),
    q('SELECT * FROM alterations WHERE customer_id = $1 ORDER BY created_at DESC', [c.id]),
    q(`SELECT * FROM credit_notes WHERE customer_id = $1 ORDER BY created_at DESC`, [c.id]),
    q(`SELECT ii.size, sum(ii.qty) AS qty FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
        WHERE i.customer_id = $1 AND i.status = 'COMPLETED' AND ii.size IS NOT NULL GROUP BY ii.size HAVING sum(ii.qty) > 0 ORDER BY 2 DESC LIMIT 5`, [c.id]),
  ]);
  res.json({ ...c, bills: bills.rows, ledger: ledger.rows, alterations: alterations.rows, creditNotes: notes.rows, sizeHistory: sizes.rows });
}));

function customerFields(b) {
  if (!isPhone(b.phone)) throw bad('Enter a valid 10-digit mobile number');
  if (!String(b.name || '').trim()) throw bad('Customer name is required');
  if (b.pincode && !/^\d{6}$/.test(String(b.pincode))) throw bad('Pincode must be 6 digits');
  const t = (v) => (String(v ?? '').trim() || null);
  return [b.phone, b.name.trim(), t(b.email), b.stateCode || null, t(b.gstin), t(b.preferredSizes), t(b.notes), t(b.address), t(b.area), t(b.district), t(b.pincode)];
}

router.post('/customers', ah(async (req, res) => {
  const vals = customerFields(req.body);
  const existing = await one('SELECT id FROM customers WHERE phone = $1', [vals[0]]);
  if (existing) throw bad('A customer with this mobile number already exists');
  res.json(await one(
    `INSERT INTO customers (phone, name, email, state_code, gstin, preferred_sizes, notes, address, area, district, pincode)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`, vals));
}));

router.put('/customers/:id', ah(async (req, res) => {
  const vals = customerFields(req.body);
  res.json(await one(
    `UPDATE customers SET phone=$2, name=$3, email=$4, state_code=$5, gstin=$6, preferred_sizes=$7, notes=$8,
        address=$9, area=$10, district=$11, pincode=$12 WHERE id = $1 RETURNING *`,
    [req.params.id, ...vals]));
}));

/** Khata / advance money movements: ADVANCE_IN (deposit for custom order), KHATA_PAYMENT (customer settles dues), ADVANCE_REFUND. */
router.post('/customers/:id/ledger', ah(async (req, res) => {
  const { type, amount, payMode, note } = req.body;
  const amt = Math.round(Number(amount) * 100) / 100;
  if (!(amt > 0)) throw bad('Enter an amount');
  if (!['CASH', 'UPI', 'CARD'].includes(payMode)) throw bad('Choose Cash, UPI or Card');
  const out = await tx(async (c) => {
    const cu = (await c.query('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [req.params.id])).rows[0];
    if (!cu) throw bad('Customer not found');
    let signed = amt;
    if (type === 'ADVANCE_IN') await c.query('UPDATE customers SET advance_balance = advance_balance + $2 WHERE id = $1', [cu.id, amt]);
    else if (type === 'KHATA_PAYMENT') {
      if (amt > Number(cu.due_balance) + 0.001) throw bad(`Customer owes only ₹${cu.due_balance}`);
      await c.query('UPDATE customers SET due_balance = due_balance - $2 WHERE id = $1', [cu.id, amt]);
    } else if (type === 'ADVANCE_REFUND') {
      if (amt > Number(cu.advance_balance) + 0.001) throw bad(`Advance balance is only ₹${cu.advance_balance}`);
      await c.query('UPDATE customers SET advance_balance = advance_balance - $2 WHERE id = $1', [cu.id, amt]);
      signed = -amt;
    } else throw bad('Unknown entry type');
    await c.query(
      'INSERT INTO customer_ledger (customer_id, entry_type, amount, pay_mode, note, user_id) VALUES ($1,$2,$3,$4,$5,$6)',
      [cu.id, type, signed, payMode, note || null, req.user.id]);
    await audit(c, req.user.id, 'KHATA', 'customer', cu.id, { type, amount: amt, payMode, note });
    return (await c.query('SELECT * FROM customers WHERE id = $1', [cu.id])).rows[0];
  });
  res.json(out);
}));

// ---------------------------------------------------------------- alterations
router.get('/alterations', ah(async (req, res) => {
  const { status } = req.query;
  const { rows } = await q(
    `SELECT a.*, i.invoice_no, c.name AS customer_name, c.phone AS customer_phone
       FROM alterations a LEFT JOIN invoices i ON i.id = a.invoice_id LEFT JOIN customers c ON c.id = a.customer_id
      ${status === 'OPEN' ? "WHERE a.status <> 'DELIVERED'" : status ? 'WHERE a.status = $1' : ''}
      ORDER BY (a.status = 'DELIVERED'), a.due_date NULLS LAST, a.id`, status && status !== 'OPEN' ? [status] : []);
  res.json(rows);
}));

router.post('/alterations', ah(async (req, res) => {
  const { invoiceId, invoiceItemId, customerId, itemDesc, notes, dueDate } = req.body;
  if (!itemDesc || !notes) throw bad('Item and alteration notes are required');
  res.json(await one(
    `INSERT INTO alterations (invoice_id, invoice_item_id, customer_id, item_desc, notes, due_date, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [invoiceId || null, invoiceItemId || null, customerId || null, itemDesc, notes, dueDate || null, req.user.id]));
}));

router.put('/alterations/:id', ah(async (req, res) => {
  const { status, notes, dueDate } = req.body;
  if (status && !['PENDING', 'IN_PROGRESS', 'READY', 'DELIVERED'].includes(status)) throw bad('Invalid status');
  res.json(await one(
    `UPDATE alterations SET status = COALESCE($2, status), notes = COALESCE($3, notes), due_date = COALESCE($4, due_date), updated_at = now()
      WHERE id = $1 RETURNING *`, [req.params.id, status || null, notes || null, dueDate || null]));
}));
