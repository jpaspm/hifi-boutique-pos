// Products, variants, inventory inward & adjustments
import { Router } from 'express';
import { q, one, tx } from '../db.js';
import { requireAdmin } from '../auth.js';
import { moveStock } from '../stock.js';
import { broadcastStock } from '../events.js';
import { ah, audit, bad, makeSku, nextBarcode } from '../util.js';
import { normQty } from '../../../shared/gst.js';

export const router = Router();

const VARIANT_JSON = `COALESCE(json_agg(json_build_object(
  'id', v.id, 'sku', v.sku, 'barcode', v.barcode, 'size', v.size, 'color', v.color, 'fabric', v.fabric,
  'costPrice', v.cost_price, 'mrp', v.mrp, 'sellingPrice', v.selling_price, 'gstRate', v.gst_rate,
  'stock', v.stock, 'lowStockThreshold', v.low_stock_threshold, 'active', v.active) ORDER BY v.id)
  FILTER (WHERE v.id IS NOT NULL), '[]')`;

const hideCost = (req, rows) => {
  if (req.user.role === 'ADMIN') return rows;
  return rows.map((p) => ({ ...p, variants: p.variants.map(({ costPrice, ...v }) => v) }));
};

router.get('/products', ah(async (req, res) => {
  const { q: term, category, includeInactive } = req.query;
  const where = [], vals = [];
  if (!includeInactive) where.push('p.active');
  if (category) { vals.push(category); where.push(`p.category = $${vals.length}`); }
  if (term) {
    vals.push(`%${term}%`);
    where.push(`(p.name ILIKE $${vals.length} OR p.design_code ILIKE $${vals.length} OR EXISTS
      (SELECT 1 FROM variants x WHERE x.product_id = p.id AND (x.sku ILIKE $${vals.length} OR x.barcode ILIKE $${vals.length})))`);
  }
  const { rows } = await q(
    `SELECT p.id, p.name, p.category, p.brand, p.design_code AS "designCode", p.hsn_code AS "hsnCode", p.gst_rule AS "gstRule",
            p.unit, p.description, p.active, ${VARIANT_JSON} AS variants
       FROM products p LEFT JOIN variants v ON v.product_id = p.id AND (v.active OR $${vals.length + 1}::boolean)
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      GROUP BY p.id ORDER BY p.category, p.name`,
    [...vals, !!includeInactive]
  );
  res.json(hideCost(req, rows));
}));

router.get('/categories', ah(async (_req, res) => {
  res.json((await q('SELECT category, count(*)::int AS products FROM products WHERE active GROUP BY category ORDER BY category')).rows);
}));

router.get('/products/:id', ah(async (req, res) => {
  const { rows } = await q(
    `SELECT p.id, p.name, p.category, p.brand, p.design_code AS "designCode", p.hsn_code AS "hsnCode", p.gst_rule AS "gstRule",
            p.unit, p.description, p.active, ${VARIANT_JSON} AS variants
       FROM products p LEFT JOIN variants v ON v.product_id = p.id WHERE p.id = $1 GROUP BY p.id`, [req.params.id]);
  if (!rows[0]) throw bad('Product not found');
  res.json(hideCost(req, rows)[0]);
}));

const VARIANT_ROW = `v.id AS "variantId", v.sku, v.barcode, v.size, v.color, v.fabric, v.mrp, v.selling_price AS "sellingPrice",
  v.gst_rate AS "gstRate", v.stock, v.low_stock_threshold AS "lowStockThreshold", p.id AS "productId", p.name AS "productName",
  p.category, p.design_code AS "designCode", p.hsn_code AS "hsnCode", p.gst_rule AS "gstRule", p.unit`;

/** Exact barcode / SKU lookup — used by the scanner. */
router.get('/variants/scan/:code', ah(async (req, res) => {
  const v = await one(
    `SELECT ${VARIANT_ROW} FROM variants v JOIN products p ON p.id = v.product_id
      WHERE v.active AND p.active AND (v.barcode = $1 OR upper(v.sku) = upper($1)) LIMIT 1`, [req.params.code.trim()]);
  if (!v) return res.status(404).json({ error: `No item with code ${req.params.code}` });
  res.json(v);
}));

/** Predictive search by name, SKU, design code, barcode, colour. */
router.get('/variants/search', ah(async (req, res) => {
  const term = String(req.query.q || '').trim();
  if (!term) return res.json([]);
  const words = term.split(/\s+/).slice(0, 5);
  const conds = words.map((_, i) =>
    `(p.name ILIKE $${i + 1} OR p.design_code ILIKE $${i + 1} OR v.sku ILIKE $${i + 1} OR v.barcode ILIKE $${i + 1}
      OR v.color ILIKE $${i + 1} OR v.size ILIKE $${i + 1} OR p.category ILIKE $${i + 1})`);
  const { rows } = await q(
    `SELECT ${VARIANT_ROW} FROM variants v JOIN products p ON p.id = v.product_id
      WHERE v.active AND p.active AND ${conds.join(' AND ')}
      ORDER BY (lower(v.size) = ANY($${words.length + 1}::text[])) DESC, (v.stock > 0) DESC, p.name, v.id LIMIT 25`,
    [...words.map((w) => `%${w}%`), words.map((w) => w.toLowerCase())]
  );
  res.json(rows);
}));

router.get('/variants', ah(async (req, res) => {
  const ids = String(req.query.ids || '').split(',').map(Number).filter(Boolean);
  const { rows } = await q(`SELECT ${VARIANT_ROW} FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ANY($1::int[])`, [ids]);
  res.json(rows);
}));

function validateVariant(v) {
  const mrp = Number(v.mrp), sp = Number(v.sellingPrice ?? v.mrp);
  if (!(mrp > 0)) throw bad('MRP is required for every variant');
  if (sp > mrp) throw bad(`Selling price cannot exceed MRP (${v.size || ''} ${v.color || ''})`);
  if (![0, 3, 5, 12, 18, 28, 40].includes(Number(v.gstRate ?? 5))) throw bad('Invalid GST slab');
}

async function upsertVariants(c, userId, product, variants) {
  const changes = [];
  for (const v of variants) {
    validateVariant(v);
    const vals = [v.size || null, v.color || null, v.fabric || null, Number(v.costPrice) || 0, Number(v.mrp),
      Number(v.sellingPrice ?? v.mrp), Number(v.gstRate ?? 5), Number(v.lowStockThreshold ?? 2), v.active !== false];
    if (v.id) {
      const old = (await c.query('SELECT mrp, selling_price, cost_price FROM variants WHERE id = $1 AND product_id = $2', [v.id, product.id])).rows[0];
      if (!old) throw bad('Variant does not belong to this product');
      await c.query(
        `UPDATE variants SET size=$2, color=$3, fabric=$4, cost_price=$5, mrp=$6, selling_price=$7, gst_rate=$8,
                low_stock_threshold=$9, active=$10 WHERE id = $1`, [v.id, ...vals]);
      if (old.mrp !== Number(v.mrp) || old.selling_price !== Number(v.sellingPrice ?? v.mrp) || old.cost_price !== (Number(v.costPrice) || 0)) {
        await audit(c, userId, 'PRICE_CHANGE', 'variant', v.id, { before: old, after: { mrp: v.mrp, sellingPrice: v.sellingPrice, costPrice: v.costPrice } });
      }
    } else {
      const sku = v.sku?.trim() || (await makeSku(c, product, v));
      const barcode = v.barcode?.trim() || (await nextBarcode(c));
      const r = await c.query(
        `INSERT INTO variants (product_id, sku, barcode, size, color, fabric, cost_price, mrp, selling_price, gst_rate, low_stock_threshold, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`, [product.id, sku, barcode, ...vals]);
      const opening = normQty(Number(v.openingStock ?? v.stock) || 0, product.unit);
      if (Number.isNaN(opening)) throw bad(product.unit === 'MTR' ? 'Opening stock: up to 2 decimals of a metre' : 'Opening stock must be a whole number');
      if (opening > 0) {
        const stock = await moveStock(c, { variantId: r.rows[0].id, change: opening, type: 'OPENING', note: 'Opening stock', userId });
        changes.push({ variantId: r.rows[0].id, stock });
      }
    }
  }
  return changes;
}

router.post('/products', requireAdmin, ah(async (req, res) => {
  const b = req.body;
  if (!b.name || !b.category || !b.hsnCode) throw bad('Name, category and HSN code are required');
  if (!b.variants?.length) throw bad('Add at least one variant');
  const { id, changes } = await tx(async (c) => {
    const p = (await c.query(
      `INSERT INTO products (name, category, brand, design_code, hsn_code, gst_rule, unit, description)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [b.name, b.category, b.brand || null, b.designCode || null, String(b.hsnCode).trim(), b.gstRule === 'APPAREL' ? 'APPAREL' : 'FIXED',
        b.unit === 'MTR' ? 'MTR' : 'PCS', b.description || null]
    )).rows[0];
    const changes = await upsertVariants(c, req.user.id, p, b.variants);
    await audit(c, req.user.id, 'PRODUCT_CREATE', 'product', p.id, { name: p.name, variants: b.variants.length });
    return { id: p.id, changes };
  });
  broadcastStock(changes);
  res.json({ id });
}));

// ---------------------------------------------------------------- import from a spreadsheet (CSV)
// One row per product; sizes and colours are lists, expanded into one variant per size and colour.
// Rows without an MRP are skipped, and a design code that already exists is skipped, so the same file
// can be priced and imported in batches.
const list = (v) => String(v ?? '').split(/[,;|]/).map((x) => x.trim()).filter(Boolean);
const num = (v) => (String(v ?? '').trim() === '' ? null : Number(String(v).replace(/[₹,\s]/g, '')));

router.post('/products/import', requireAdmin, ah(async (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  if (!rows.length) throw bad('The file has no product rows');
  if (rows.length > 1000) throw bad('Import at most 1,000 rows at a time');
  const existing = new Set((await q("SELECT lower(design_code) AS d FROM products WHERE design_code IS NOT NULL")).rows.map((r) => r.d));
  const results = [];
  const allChanges = [];
  for (const [i, r] of rows.entries()) {
    const row = i + 2; // spreadsheet row number (row 1 = headings)
    const name = String(r.name || '').trim();
    const code = String(r.designCode || '').trim();
    try {
      if (!name) { results.push({ row, status: 'skipped', message: 'No product name' }); continue; }
      const mrp = num(r.mrp);
      if (!(mrp > 0)) { results.push({ row, name, status: 'skipped', message: 'No MRP yet' }); continue; }
      if (code && existing.has(code.toLowerCase())) { results.push({ row, name, status: 'skipped', message: `Design code ${code} already exists` }); continue; }
      if (!r.category || !r.hsnCode) throw bad('Category and HSN code are required');
      const method = String(r.gst || 'BAND').trim().toUpperCase().replace('%', '');
      const band = method === 'BAND' || method === 'APPAREL';
      const gstRate = band ? 5 : Number(method);
      if (!band && ![0, 3, 5, 12, 18, 28, 40].includes(gstRate)) throw bad(`GST must be BAND or one of 0, 3, 5, 18 (got "${r.gst}")`);
      const unit = String(r.unit || 'PCS').trim().toUpperCase().startsWith('M') ? 'MTR' : 'PCS';
      const sizes = unit === 'MTR' ? [null] : (list(r.sizes).length ? list(r.sizes) : [null]);
      const colours = list(r.colours).length ? list(r.colours) : [null];
      const sp = num(r.sellingPrice);
      const variants = [];
      for (const color of colours) for (const size of sizes) {
        variants.push({ size, color, costPrice: num(r.costPrice) || 0, mrp, sellingPrice: sp ?? mrp, gstRate,
          openingStock: num(r.openingStock) || 0, lowStockThreshold: num(r.lowStock) ?? 2 });
      }
      const { changes } = await tx(async (c) => {
        const p = (await c.query(
          `INSERT INTO products (name, category, brand, design_code, hsn_code, gst_rule, unit, description)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
          [name, String(r.category).trim(), String(r.brand || '').trim() || null, code || null, String(r.hsnCode).trim(),
            band ? 'APPAREL' : 'FIXED', unit, String(r.notes || '').trim() || null])).rows[0];
        const changes = await upsertVariants(c, req.user.id, p, variants);
        await audit(c, req.user.id, 'PRODUCT_IMPORT', 'product', p.id, { name, variants: variants.length, row });
        return { changes };
      });
      if (code) existing.add(code.toLowerCase());
      allChanges.push(...changes);
      results.push({ row, name, status: 'created', message: `${variants.length} size/colour row${variants.length === 1 ? '' : 's'}` });
    } catch (e) {
      results.push({ row, name, status: 'error', message: e.message });
    }
  }
  if (allChanges.length) broadcastStock(allChanges);
  const count = (s) => results.filter((x) => x.status === s).length;
  res.json({ created: count('created'), skipped: count('skipped'), errors: count('error'), results });
}));

router.put('/products/:id', requireAdmin, ah(async (req, res) => {
  const b = req.body;
  const changes = await tx(async (c) => {
    const p = (await c.query(
      `UPDATE products SET name=$2, category=$3, brand=$4, design_code=$5, hsn_code=$6, gst_rule=$7, description=$8, active=$9, unit=$10
        WHERE id = $1 RETURNING *`,
      [req.params.id, b.name, b.category, b.brand || null, b.designCode || null, String(b.hsnCode).trim(),
        b.gstRule === 'APPAREL' ? 'APPAREL' : 'FIXED', b.description || null, b.active !== false, b.unit === 'MTR' ? 'MTR' : 'PCS']
    )).rows[0];
    if (!p) throw bad('Product not found');
    const changes = await upsertVariants(c, req.user.id, p, b.variants || []);
    await audit(c, req.user.id, 'PRODUCT_EDIT', 'product', p.id, { name: p.name });
    return changes;
  });
  broadcastStock(changes);
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- inventory
const REASONS = ['DAMAGED', 'MISPLACED', 'AUDIT_CORRECTION', 'FOUND', 'OTHER'];

router.post('/inventory/inward', requireAdmin, ah(async (req, res) => {
  const { supplier, billNo, billDate, notes, items, updateCost } = req.body;
  const rows = (items || []).filter((i) => Number(i.qty) > 0);
  const units = new Map((await q('SELECT v.id, p.unit FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ANY($1::int[])',
    [rows.map((i) => Number(i.variantId))])).rows.map((r) => [r.id, r.unit]));
  for (const i of rows) {
    i.qty = normQty(i.qty, units.get(Number(i.variantId)));
    if (!(i.qty > 0)) throw bad('Quantities must be whole pieces, or metres with up to 2 decimals');
  }
  if (!rows.length) throw bad('Add at least one item with quantity');
  const { purchaseId, changes } = await tx(async (c) => {
    const total = rows.reduce((a, i) => a + Number(i.qty) * Number(i.costPrice || 0), 0);
    const pid = (await c.query(
      'INSERT INTO purchases (supplier, bill_no, bill_date, total_cost, notes, user_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      [supplier || null, billNo || null, billDate || null, total, notes || null, req.user.id]
    )).rows[0].id;
    const changes = [];
    for (const i of rows) {
      const cost = Number(i.costPrice) || 0;
      await c.query('INSERT INTO purchase_items (purchase_id, variant_id, qty, cost_price) VALUES ($1,$2,$3,$4)', [pid, i.variantId, i.qty, cost]);
      if (updateCost !== false && cost > 0) await c.query('UPDATE variants SET cost_price = $2 WHERE id = $1', [i.variantId, cost]);
      const stock = await moveStock(c, { variantId: i.variantId, change: i.qty, type: 'INWARD', refType: 'PURCHASE', refId: pid, userId: req.user.id, note: supplier });
      changes.push({ variantId: Number(i.variantId), stock });
    }
    await audit(c, req.user.id, 'STOCK_INWARD', 'purchase', pid, { supplier, billNo, lines: rows.length, total });
    return { purchaseId: pid, changes };
  });
  broadcastStock(changes);
  res.json({ purchaseId });
}));

router.get('/inventory/purchases', requireAdmin, ah(async (_req, res) => {
  res.json((await q(
    `SELECT pu.*, u.name AS user_name, (SELECT sum(qty) FROM purchase_items WHERE purchase_id = pu.id) AS units
       FROM purchases pu JOIN users u ON u.id = pu.user_id ORDER BY pu.created_at DESC LIMIT 200`)).rows);
}));

router.post('/inventory/adjust', requireAdmin, ah(async (req, res) => {
  const { variantId, qtyChange, reason, note } = req.body;
  const unit = (await one('SELECT p.unit FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = $1', [variantId]))?.unit;
  const change = normQty(qtyChange, unit);
  if (!change || Number.isNaN(change)) throw bad(unit === 'MTR' ? 'Enter metres, e.g. -1.5' : 'Enter a whole, non-zero quantity');
  if (!REASONS.includes(reason)) throw bad('Choose a reason');
  const stock = await tx(async (c) => {
    const stock = await moveStock(c, { variantId, change, type: 'ADJUSTMENT', reason, note, userId: req.user.id });
    await audit(c, req.user.id, 'STOCK_ADJUST', 'variant', Number(variantId), { change, reason, note, stockAfter: stock });
    return stock;
  });
  broadcastStock([{ variantId: Number(variantId), stock }]);
  res.json({ stock });
}));

router.get('/inventory/movements', ah(async (req, res) => {
  const vals = [], where = [];
  if (req.query.variantId) { vals.push(req.query.variantId); where.push(`m.variant_id = $${vals.length}`); }
  if (req.query.type) { vals.push(req.query.type); where.push(`m.move_type = $${vals.length}`); }
  res.json((await q(
    `SELECT m.*, v.sku, p.name AS product_name, p.unit, v.size, v.color, u.name AS user_name
       FROM stock_movements m JOIN variants v ON v.id = m.variant_id JOIN products p ON p.id = v.product_id
       LEFT JOIN users u ON u.id = m.user_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY m.created_at DESC, m.id DESC LIMIT 300`, vals)).rows);
}));

/** Stock levels changed since a point in time: the polling fallback for live stock on Vercel. */
router.get('/stock/changes', ah(async (req, res) => {
  const since = req.query.since && !isNaN(Date.parse(req.query.since)) ? req.query.since : null;
  const now = (await q('SELECT now() AS now')).rows[0].now;
  if (!since) return res.json({ now, changes: [] });
  const { rows } = await q(
    `SELECT DISTINCT v.id AS "variantId", v.stock FROM stock_movements m JOIN variants v ON v.id = m.variant_id
      WHERE m.created_at > $1::timestamptz`, [since]);
  res.json({ now, changes: rows });
}));
