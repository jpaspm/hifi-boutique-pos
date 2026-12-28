// Creates the schema and loads sample data for an Indian boutique.
//   npm run db:init            -> schema + catalogue + users + sample customers + 2 weeks of sample bills
//   npm run db:empty           -> schema + settings + users only (start clean for real use)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { pool, tx } from '../src/db.js';
import { makeSku, nextBarcode } from '../src/util.js';
import { moveStock } from '../src/stock.js';
import { createSale, createReturn } from '../src/billing.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const bare = process.argv.includes('--bare');

// [category, name, designCode, hsn, gstRule, fixedRate, fabric, sizes, colours, cost, mrp, selling, unit?]
// Fabric sold by the metre has unit 'MTR': prices are per metre and stock is in metres.
// Rates follow the GST structure effective 22 Sep 2025 — confirm classification with your CA before going live.
const CATALOGUE = [
  ['Saree', 'Kanjeevaram Pure Silk Saree', 'KJ-2201', '5007', 'FIXED', 5, 'Pure Silk', ['Free Size'], ['Maroon Gold', 'Peacock Green'], 9800, 16500, 14999],
  ['Saree', 'Banarasi Katan Silk Saree', 'BN-118', '5007', 'FIXED', 5, 'Katan Silk', ['Free Size'], ['Royal Blue', 'Mustard'], 7200, 12999, 11499],
  ['Saree', 'Chanderi Cotton-Silk Saree', 'CH-305', '5212', 'FIXED', 5, 'Cotton Silk', ['Free Size'], ['Mint', 'Peach'], 1650, 3499, 2999],
  ['Saree', 'Mulmul Printed Cotton Saree', 'MUL-77', '5208', 'FIXED', 5, 'Mulmul Cotton', ['Free Size'], ['Indigo', 'Mustard'], 520, 1299, 1099],
  ['Kurti Set', 'Anarkali Kurti Set with Dupatta', 'AN-101', '6204', 'APPAREL', 5, 'Rayon', ['S', 'M', 'L', 'XL', 'XXL'], ['Rani Pink', 'Teal'], 1150, 2899, 2499],
  ['Kurti', 'Lucknowi Chikankari Straight Kurti', 'CK-220', '6206', 'APPAREL', 5, 'Georgette', ['XS', 'S', 'M', 'L', 'XL'], ['White', 'Powder Blue'], 700, 1799, 1599],
  ['Kurti', 'Jaipuri Block Print Cotton Kurti', 'BP-045', '6206', 'APPAREL', 5, 'Cotton', ['S', 'M', 'L', 'XL', 'XXL'], ['Indigo'], 380, 999, 899],
  ['Kurti Set', 'Designer Silk Kurti Set', 'DS-510', '6204', 'APPAREL', 18, 'Art Silk', ['S', 'M', 'L', 'XL'], ['Emerald'], 2100, 4999, 4499],
  ['Lehenga', 'Bridal Zardozi Lehenga (Semi-stitched)', 'BL-901', '6204', 'APPAREL', 18, 'Velvet', ['Free Size'], ['Red'], 26000, 45000, 42000],
  ['Lehenga', 'Georgette Party Lehenga', 'GL-330', '6204', 'APPAREL', 18, 'Georgette', ['S', 'M', 'L'], ['Wine', 'Navy'], 4200, 8999, 7999],
  ['Kids', 'Kids Lehenga Choli', 'KL-11', '6204', 'APPAREL', 5, 'Silk Blend', ['2-3Y', '4-5Y', '6-7Y'], ['Yellow'], 650, 1699, 1499],
  ['Blouse', 'Readymade Silk Blouse', 'RB-60', '6206', 'APPAREL', 5, 'Silk', ['34', '36', '38', '40'], ['Gold', 'Black'], 480, 1299, 1199],
  ['Dupatta', 'Phulkari Embroidered Dupatta', 'PK-12', '6214', 'APPAREL', 5, 'Chiffon', ['Free Size'], ['Multicolour'], 560, 1499, 1299],
  ['Accessories', 'Handmade Oxidised Jhumkas', 'OX-21', '7117', 'FIXED', 3, null, ['Free Size'], ['Silver'], 180, 599, 499],
  ['Accessories', 'Kundan Choker Set', 'KC-08', '7117', 'FIXED', 3, null, ['Free Size'], ['Gold Green'], 650, 1899, 1699],
  ['Accessories', 'Handcrafted Embroidered Potli Bag', 'PB-14', '4202', 'FIXED', 5, 'Raw Silk', ['Free Size'], ['Gold', 'Pink'], 300, 899, 799],
  ['Accessories', 'Glass Bangles Set (2 dozen)', 'GB-02', '7018', 'FIXED', 0, 'Glass', ['2.4', '2.6', '2.8'], ['Red', 'Green'], 70, 249, 199],
  ['Footwear', 'Handcrafted Leather Jutti', 'JT-15', '6403', 'APPAREL', 5, 'Leather', ['5', '6', '7', '8'], ['Tan'], 550, 1499, 1299],
  ['Fabric', 'Printed Cotton Running Fabric', 'FB-110', '5208', 'FIXED', 5, 'Cotton', [''], ['Indigo Floral', 'Mustard Bandhani'], 110, 249, 220, 'MTR'],
  ['Fabric', 'Silk Cotton Blouse Material', 'FB-205', '5212', 'FIXED', 5, 'Silk Cotton', [''], ['Maroon', 'Bottle Green'], 160, 349, 299, 'MTR'],
];

const CUSTOMERS = [ // phone, name, state, size, notes, village / town, district, pincode
  ['9876543210', 'Priya Sharma', '33', 'M', 'Prefers pastel colours', 'Kandampalayam', 'Namakkal', '637203'],
  ['9845012345', 'Ananya Rao', '33', 'S', null, 'Paramathi', 'Namakkal', '637207'],
  ['9123456780', 'Fatima Khan', '29', 'L', 'Bengaluru — ships orders (inter-state)', 'Bengaluru', 'Bengaluru Urban', '560001'],
  ['9988776655', 'Lakshmi Iyer', '33', 'XL', 'Bridal order — blouse stitching', 'Velur', 'Namakkal', '638182'],
  ['9741122334', 'Divya Menon', '32', 'M', null, null, null, null],
];

const daysAgo = (d, h = 12, m = 0) => { const t = new Date(); t.setDate(t.getDate() - d); t.setHours(h, m, 0, 0); return t; };

async function main() {
  const schema = fs.readFileSync(path.join(here, 'schema.sql'), 'utf8');
  await pool.query(schema);
  console.log('✓ schema created');

  await tx(async (c) => {
    await c.query(
      `INSERT INTO settings (id, store_name, legal_name, address, city, state_code, gstin, phone, email, upi_vpa, upi_payee_name, receipt_footer)
       VALUES (1, 'Hi-Fi Boutique', 'Hi-Fi Boutique', 'Nallur Kandampalayam, Paramathi Velur Main Road', 'Namakkal DT. 637203', '33',
               '33AAAAA0000A1Z5', NULL, NULL, 'hifiboutique@upi', 'Hi-Fi Boutique',
               'Exchange within 7 days with bill & tags intact. No cash refunds on sale items.')`
    );
    const hash = (p) => bcrypt.hash(p, 10);
    await c.query(`INSERT INTO users (name, username, password_hash, pin_hash, role) VALUES
      ('Meera (Owner)', 'admin', $1, $2, 'ADMIN'), ('Ravi', 'cashier', $3, NULL, 'CASHIER')`,
      [await hash('admin123'), await hash('1234'), await hash('cashier123')]);
  });
  console.log('✓ settings & users (admin/admin123, PIN 1234 · cashier/cashier123)');
  if (bare) return;

  // Catalogue with opening stock, back-dated 4 months so the slow-moving report has history
  const opening = daysAgo(120, 10);
  let seed = 7;
  const rnd = (n) => { seed = (seed * 9301 + 49297) % 233280; return Math.floor((seed / 233280) * n); };
  await tx(async (c) => {
    for (const [category, name, design, hsn, rule, rate, fabric, sizes, colours, cost, mrp, sp, unit = 'PCS'] of CATALOGUE) {
      const p = (await c.query(
        `INSERT INTO products (name, category, design_code, hsn_code, gst_rule, unit, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [name, category, design, hsn, rule, unit, opening])).rows[0];
      for (const colour of colours) for (const size of sizes) {
        const v = { size: size || null, color: colour };
        const sku = await makeSku(c, p, v);
        const barcode = await nextBarcode(c);
        const id = (await c.query(
          `INSERT INTO variants (product_id, sku, barcode, size, color, fabric, cost_price, mrp, selling_price, gst_rate, low_stock_threshold, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
          [p.id, sku, barcode, size || null, colour, fabric, cost, mrp, sp, rate, unit === 'MTR' ? 5 : mrp > 10000 ? 1 : 2, opening])).rows[0].id;
        const qty = unit === 'MTR' ? 40 + rnd(20) / 2 : mrp > 20000 ? 2 : 1 + rnd(10);
        await moveStock(c, { variantId: id, change: qty, type: 'OPENING', note: 'Opening stock', userId: 1, at: opening });
      }
    }
    for (const [phone, name, state, size, notes, area, district, pincode] of CUSTOMERS) {
      await c.query('INSERT INTO customers (phone, name, state_code, preferred_sizes, notes, area, district, pincode, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [phone, name, state, size, notes, area, district, pincode, daysAgo(90)]);
    }
    // An advance taken for a custom bridal order
    await c.query('UPDATE customers SET advance_balance = 5000 WHERE phone = $1', ['9988776655']);
    await c.query(`INSERT INTO customer_ledger (customer_id, entry_type, amount, pay_mode, note, user_id, created_at)
                   SELECT id, 'ADVANCE_IN', 5000, 'UPI', 'Advance for bridal blouse stitching', 1, $2 FROM customers WHERE phone = $1`,
      ['9988776655', daysAgo(3, 16)]);
  });
  console.log('✓ catalogue, opening stock & customers');

  // Two weeks of sample bills, created through the real billing engine
  const variants = (await pool.query(
    `SELECT v.id, v.sku, p.category, v.selling_price FROM variants v JOIN products p ON p.id = v.product_id
      WHERE p.design_code NOT IN ('BL-901', 'KC-08', 'GB-02') ORDER BY v.id`)).rows; // leave a few items unsold for the slow-moving report
  const customers = (await pool.query('SELECT id FROM customers ORDER BY id')).rows.map((r) => r.id);
  const admin = { id: 1, role: 'ADMIN' }, cashier = { id: 2, role: 'CASHIER' };
  let first = null;
  for (let d = 13; d >= 0; d--) {
    const bills = 1 + rnd(3);
    for (let b = 0; b < bills; b++) {
      const lines = [];
      const n = 1 + rnd(3);
      for (let k = 0; k < n; k++) {
        const v = variants[rnd(variants.length)];
        if (!lines.find((l) => l.variantId === v.id)) lines.push({ variantId: v.id, qty: 1, discType: 'PCT', discValue: rnd(4) === 0 ? 5 : 0 });
      }
      const customerId = rnd(3) === 0 ? null : customers[rnd(customers.length)];
      const modes = ['CASH', 'UPI', 'UPI', 'CARD'];
      const mode = modes[rnd(modes.length)];
      try {
        const out = await tx(async (c) => {
          // Price the cart first so the tender matches exactly
          const { computeBill } = await import('../../shared/gst.js');
          const s = (await c.query('SELECT * FROM settings')).rows[0];
          const vs = (await c.query(`SELECT v.*, p.gst_rule FROM variants v JOIN products p ON p.id=v.product_id WHERE v.id = ANY($1::int[])`, [lines.map((l) => l.variantId)])).rows;
          const bill = computeBill({
            lines: lines.map((l) => { const v = vs.find((x) => x.id === l.variantId); return { ...l, unitPrice: v.selling_price, gstRule: v.gst_rule, gstRate: v.gst_rate }; }),
            priceMode: s.price_mode, interstate: false,
            settings: { apparelThreshold: s.apparel_threshold, apparelLowRate: s.apparel_low_rate, apparelHighRate: s.apparel_high_rate },
          });
          const custState = customerId ? (await c.query('SELECT state_code FROM customers WHERE id=$1', [customerId])).rows[0].state_code : null;
          if (custState && custState !== '33') return null; // keep the simple pre-pricing to intra-state bills
          const tender = mode === 'CASH' ? Math.ceil(bill.grandTotal / 100) * 100 : bill.grandTotal;
          return createSale(c, b % 2 ? cashier : admin, {
            lines, customerId, payments: [{ mode, amount: tender, reference: mode === 'UPI' ? 'UTR' + (400000 + rnd(99999)) : null }],
          }, { at: daysAgo(d, 11 + b * 2 + rnd(2), rnd(59)) });
        });
        if (out && !first && d < 10) first = out;
      } catch (e) { if (!/stock/i.test(e.message)) throw e; }
    }
  }
  console.log('✓ sample bills');

  // One exchange (size swap), one alteration and one khata sale for demo purposes
  if (first) {
    await tx(async (c) => {
      const item = (await c.query('SELECT * FROM invoice_items WHERE invoice_id = $1 ORDER BY id LIMIT 1', [first.invoiceId])).rows[0];
      await createReturn(c, admin, { originalInvoiceId: first.invoiceId, returnItems: [{ itemId: item.id, qty: 1 }], refundMode: 'CREDIT_NOTE', notes: 'Size did not fit' });
    });
  }
  await tx(async (c) => {
    const blouse = (await c.query(`SELECT v.id FROM variants v JOIN products p ON p.id=v.product_id WHERE p.design_code='RB-60' AND v.size='36' AND v.color='Gold'`)).rows[0];
    const lakshmi = (await c.query(`SELECT id FROM customers WHERE phone='9988776655'`)).rows[0].id;
    const r = await createSale(c, admin, {
      customerId: lakshmi,
      lines: [{ variantId: blouse.id, qty: 1, alteration: { notes: 'Sleeve length 11", deepen back neck by 1"', dueDate: daysAgo(-2).toISOString().slice(0, 10) } }],
      payments: [{ mode: 'ADVANCE', amount: 1199 }],
    }, { at: daysAgo(1, 17) });
    const priya = (await c.query(`SELECT id FROM customers WHERE phone='9876543210'`)).rows[0].id;
    const jutti = (await c.query(`SELECT v.id FROM variants v JOIN products p ON p.id=v.product_id WHERE p.design_code='JT-15' AND v.size='6'`)).rows[0];
    await createSale(c, cashier, { customerId: priya, lines: [{ variantId: jutti.id, qty: 1 }], payments: [{ mode: 'KHATA', amount: 1299 }] }, { at: daysAgo(0, 12, 30) });
    // Fabric cut to length: 2.25 m at ₹220/m = ₹495
    const fabric = (await c.query(`SELECT v.id FROM variants v JOIN products p ON p.id=v.product_id WHERE p.design_code='FB-110' ORDER BY v.id LIMIT 1`)).rows[0];
    await createSale(c, cashier, { lines: [{ variantId: fabric.id, qty: 2.25 }], payments: [{ mode: 'UPI', amount: 495 }] }, { at: daysAgo(0, 13, 10) });
    return r;
  });
  console.log('✓ demo exchange, alteration & khata bill');
}

main().then(() => pool.end()).catch((e) => { console.error(e); pool.end(); process.exit(1); });
