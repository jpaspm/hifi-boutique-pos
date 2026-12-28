// Z-report / day closing, inventory reports, margin report, dashboard
import { Router } from 'express';
import { q, one, tx, TZ } from '../db.js';
import { requireAdmin } from '../auth.js';
import { round2 } from '../../../shared/gst.js';
import { ah, audit, bad, todayISO } from '../util.js';

export const router = Router();
const DAY = (col) => `(${col} AT TIME ZONE '${TZ}')::date`;

async function zReport(date) {
  const totals = await one(
    `SELECT count(*) FILTER (WHERE doc_type = 'SALE')::int AS sale_count,
            count(*) FILTER (WHERE doc_type <> 'SALE')::int AS return_count,
            COALESCE(sum(grand_total) FILTER (WHERE doc_type = 'SALE'), 0) AS gross_sales,
            COALESCE(sum(grand_total) FILTER (WHERE doc_type <> 'SALE'), 0) AS returns_net,
            COALESCE(sum(grand_total), 0) AS net_sales,
            COALESCE(sum(discount_total), 0) AS discounts,
            COALESCE(sum(taxable_total), 0) AS taxable,
            COALESCE(sum(cgst_total), 0) AS cgst, COALESCE(sum(sgst_total), 0) AS sgst, COALESCE(sum(igst_total), 0) AS igst,
            COALESCE(sum(round_off), 0) AS round_off
       FROM invoices WHERE status = 'COMPLETED' AND ${DAY('created_at')} = $1`, [date]);
  const units = await one(
    `SELECT COALESCE(sum(ii.qty) FILTER (WHERE ii.qty > 0), 0) AS sold, COALESCE(-sum(ii.qty) FILTER (WHERE ii.qty < 0), 0) AS returned
       FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE i.status = 'COMPLETED' AND ${DAY('i.created_at')} = $1`, [date]);
  const hsn = (await q(
    `SELECT ii.hsn_code AS hsn, ii.gst_rate AS rate, sum(ii.qty) AS qty, sum(ii.taxable_value) AS taxable,
            sum(ii.cgst) AS cgst, sum(ii.sgst) AS sgst, sum(ii.igst) AS igst, sum(ii.line_total) AS total
       FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
      WHERE i.status = 'COMPLETED' AND ${DAY('i.created_at')} = $1
      GROUP BY ii.hsn_code, ii.gst_rate ORDER BY ii.hsn_code, ii.gst_rate`, [date])).rows;
  const payments = (await q(
    `SELECT p.mode, sum(p.amount) AS amount, count(*)::int AS count FROM payments p JOIN invoices i ON i.id = p.invoice_id
      WHERE i.status = 'COMPLETED' AND ${DAY('i.created_at')} = $1 GROUP BY p.mode ORDER BY p.mode`, [date])).rows;
  const ledger = (await q(
    `SELECT pay_mode AS mode, entry_type, sum(amount) AS amount, count(*)::int AS count FROM customer_ledger
      WHERE pay_mode IS NOT NULL AND ${DAY('created_at')} = $1 GROUP BY pay_mode, entry_type ORDER BY 1, 2`, [date])).rows;
  const voids = await one(
    `SELECT count(*)::int AS count, COALESCE(sum(grand_total), 0) AS amount FROM invoices WHERE status = 'VOIDED' AND ${DAY('voided_at')} = $1`, [date]);
  const byCashier = (await q(
    `SELECT u.name, count(*)::int AS bills, sum(i.grand_total) AS amount FROM invoices i JOIN users u ON u.id = i.cashier_id
      WHERE i.status = 'COMPLETED' AND ${DAY('i.created_at')} = $1 GROUP BY u.name ORDER BY 3 DESC`, [date])).rows;
  const closing = await one('SELECT * FROM day_closings WHERE business_date = $1', [date]);
  const prev = await one('SELECT counted_cash FROM day_closings WHERE business_date < $1 ORDER BY business_date DESC LIMIT 1', [date]);

  const cashSales = round2(payments.filter((p) => p.mode === 'CASH').reduce((a, p) => a + p.amount, 0));
  const cashLedger = round2(ledger.filter((l) => l.mode === 'CASH').reduce((a, l) => a + l.amount, 0));
  return {
    date, totals: { ...totals, ...units }, hsn, payments, ledger, voids, byCashier, closing,
    cash: { sales: cashSales, ledger: cashLedger, suggestedOpening: prev?.counted_cash ?? 0 },
  };
}

router.get('/reports/z', requireAdmin, ah(async (req, res) => res.json(await zReport(req.query.date || todayISO()))));

router.post('/reports/z/close', requireAdmin, ah(async (req, res) => {
  const { date = todayISO(), openingCash = 0, countedCash, notes } = req.body;
  if (countedCash === undefined || countedCash === '' || isNaN(Number(countedCash))) throw bad('Enter the cash counted in the drawer');
  const z = await zReport(date);
  const expected = round2(Number(openingCash) + z.cash.sales + z.cash.ledger);
  const diff = round2(Number(countedCash) - expected);
  const row = await tx(async (c) => {
    const r = (await c.query(
      `INSERT INTO day_closings (business_date, opening_cash, expected_cash, counted_cash, difference, summary, notes, user_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (business_date) DO UPDATE SET opening_cash = EXCLUDED.opening_cash, expected_cash = EXCLUDED.expected_cash,
         counted_cash = EXCLUDED.counted_cash, difference = EXCLUDED.difference, summary = EXCLUDED.summary,
         notes = EXCLUDED.notes, user_id = EXCLUDED.user_id, created_at = now()
       RETURNING *`,
      [date, Number(openingCash), expected, Number(countedCash), diff, JSON.stringify(z.totals), notes || null, req.user.id])).rows[0];
    await audit(c, req.user.id, 'DAY_CLOSE', 'day_closing', r.id, { date, expected, counted: Number(countedCash), difference: diff });
    return r;
  });
  res.json(row);
}));

router.get('/reports/low-stock', ah(async (_req, res) => {
  res.json((await q(
    `SELECT v.id, v.sku, v.barcode, v.size, v.color, v.stock, v.low_stock_threshold, v.selling_price, p.name AS product_name, p.category, p.unit
       FROM variants v JOIN products p ON p.id = v.product_id
      WHERE v.active AND p.active AND v.stock <= v.low_stock_threshold ORDER BY v.stock, p.name`)).rows);
}));

router.get('/reports/dead-stock', requireAdmin, ah(async (req, res) => {
  const days = Math.max(7, Number(req.query.days) || 60);
  res.json((await q(
    `SELECT v.id, v.sku, v.size, v.color, v.stock, v.cost_price, v.selling_price, p.name AS product_name, p.category, p.unit,
            round(v.stock * v.cost_price, 2) AS stock_value, ls.last_sold,
            (now()::date - COALESCE(ls.last_sold, v.created_at)::date) AS days_idle
       FROM variants v JOIN products p ON p.id = v.product_id
       LEFT JOIN LATERAL (SELECT max(created_at) AS last_sold FROM stock_movements m WHERE m.variant_id = v.id AND m.move_type = 'SALE') ls ON true
      WHERE v.active AND v.stock > 0 AND COALESCE(ls.last_sold, v.created_at) < now() - make_interval(days => $1)
      ORDER BY stock_value DESC`, [days])).rows);
}));

router.get('/reports/margin', requireAdmin, ah(async (req, res) => {
  const from = req.query.from || todayISO(), to = req.query.to || todayISO();
  const rows = (await q(
    `SELECT ii.variant_id, ii.product_name, ii.sku, ii.size, ii.color, ii.hsn_code, max(ii.unit) AS unit,
            sum(ii.qty) AS qty, sum(ii.taxable_value) AS revenue, sum(ii.cost_price * ii.qty) AS cost,
            sum(ii.taxable_value) - sum(ii.cost_price * ii.qty) AS margin
       FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
      WHERE i.status = 'COMPLETED' AND ${DAY('i.created_at')} BETWEEN $1 AND $2
      GROUP BY ii.variant_id, ii.product_name, ii.sku, ii.size, ii.color, ii.hsn_code
      HAVING sum(ii.qty) <> 0 ORDER BY margin DESC`, [from, to])).rows;
  rows.forEach((r) => (r.margin_pct = r.revenue ? round2((r.margin / r.revenue) * 100) : 0));
  res.json({ from, to, rows });
}));

router.get('/reports/dashboard', ah(async (_req, res) => {
  const today = todayISO();
  const [t, week, lowStock, alt, holds, top] = await Promise.all([
    one(`SELECT COALESCE(sum(grand_total),0) AS sales, count(*) FILTER (WHERE doc_type='SALE')::int AS bills
           FROM invoices WHERE status='COMPLETED' AND ${DAY('created_at')} = $1`, [today]),
    q(`SELECT d::date AS day, COALESCE(sum(i.grand_total),0) AS sales
         FROM generate_series($1::date - 6, $1::date, '1 day') d
         LEFT JOIN invoices i ON ${DAY('i.created_at')} = d::date AND i.status='COMPLETED'
        GROUP BY d ORDER BY d`, [today]),
    one('SELECT count(*)::int AS n FROM variants v JOIN products p ON p.id=v.product_id WHERE v.active AND p.active AND v.stock <= v.low_stock_threshold'),
    one(`SELECT count(*) FILTER (WHERE status <> 'DELIVERED')::int AS open,
                count(*) FILTER (WHERE status <> 'DELIVERED' AND due_date <= $1)::int AS due FROM alterations`, [today]),
    one('SELECT count(*)::int AS n FROM held_bills'),
    q(`SELECT ii.product_name, sum(ii.qty) AS qty FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id
        WHERE i.status='COMPLETED' AND i.created_at > now() - interval '30 days' GROUP BY 1 HAVING sum(ii.qty) > 0 ORDER BY 2 DESC LIMIT 5`),
  ]);
  res.json({ today: t, week: week.rows.map((r) => ({ ...r, day: String(r.day).slice(0, 10) })), lowStock: lowStock.n, alterations: alt, holds: holds.n, top: top.rows });
}));
