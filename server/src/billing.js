// Core billing logic: sales, returns/exchanges and voids. All totals are recomputed here —
// the client's numbers are only a preview.
import { cnFromScan, computeBill, fmtQty, normQty, returnLine, round2 } from '../../shared/gst.js';
import { getSettings } from './db.js';
import { checkAdminPin } from './auth.js';
import { moveStock } from './stock.js';
import { audit, bad, HttpError, nextDocNo, todayISO } from './util.js';

const PAY_MODES = ['CASH', 'UPI', 'CARD', 'CREDIT_NOTE', 'ADVANCE', 'LOYALTY', 'KHATA'];

async function loadVariants(client, ids) {
  const { rows } = await client.query(
    `SELECT v.*, p.name AS product_name, p.hsn_code, p.gst_rule, p.unit, p.active AS product_active
       FROM variants v JOIN products p ON p.id = v.product_id
      WHERE v.id = ANY($1::int[]) FOR UPDATE OF v`,
    [ids]
  );
  return new Map(rows.map((r) => [r.id, r]));
}

function toEngineLines(lines, vmap) {
  return lines.map((l, i) => {
    const v = vmap.get(Number(l.variantId));
    if (!v) throw bad(`Item ${l.variantId} not found`);
    if (!v.active || !v.product_active) throw bad(`${v.sku} is inactive`);
    const qty = normQty(l.qty, v.unit);
    if (!(qty > 0)) throw bad(v.unit === 'MTR' ? `Enter the length in metres for ${v.sku} (up to 2 decimals, e.g. 1.25)` : `Invalid quantity for ${v.sku}`);
    return {
      key: i, variantId: v.id, qty, unitPrice: Number(v.selling_price),
      discType: l.discType === 'FLAT' ? 'FLAT' : 'PCT', discValue: Number(l.discValue) || 0,
      gstRule: v.gst_rule, gstRate: Number(v.gst_rate),
      productName: v.product_name, sku: v.sku, barcode: v.barcode, hsnCode: v.hsn_code,
      size: v.size, color: v.color, unit: v.unit, mrp: Number(v.mrp), costPrice: Number(v.cost_price),
      alteration: l.alteration,
    };
  });
}

async function approveDiscount(user, bill, s, pin) {
  if (bill.maxDiscountPct <= Number(s.discountPinPct) + 0.001) return null;
  if (user.role === 'ADMIN') return user.id;
  const approver = await checkAdminPin(pin);
  if (!approver) throw new HttpError(403, `Discount of ${bill.maxDiscountPct}% needs Admin PIN approval (limit ${s.discountPinPct}%)`);
  return approver;
}

async function loadCustomer(client, id) {
  if (!id) return null;
  const c = (await client.query('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [id])).rows[0];
  if (!c) throw bad('Customer not found');
  return c;
}

/** Validate & apply tender. Returns { rows, cashTendered, change, redeemedValue }. */
async function applyPayments(client, { payments, due, customer, s, user, at }) {
  const pays = (payments || [])
    .map((p) => ({ mode: String(p.mode).toUpperCase(), amount: round2(p.amount), reference: p.reference ? String(p.reference).trim() : null }))
    .filter((p) => p.amount > 0);
  for (const p of pays) if (!PAY_MODES.includes(p.mode)) throw bad(`Unknown payment mode ${p.mode}`);
  const total = round2(pays.reduce((a, p) => a + p.amount, 0));
  const nonCash = round2(pays.filter((p) => p.mode !== 'CASH').reduce((a, p) => a + p.amount, 0));
  if (nonCash > due + 0.001) throw bad('Non-cash payments are more than the bill amount');
  if (total < due - 0.001) throw bad(`Payment short by ₹${round2(due - total)}`);
  const change = round2(total - due);
  const cashTendered = round2(pays.filter((p) => p.mode === 'CASH').reduce((a, p) => a + p.amount, 0));

  const rows = [];
  let redeemedValue = 0;
  for (const p of pays) {
    const amt = p.mode === 'CASH' ? round2(p.amount - change) : p.amount;
    if (amt <= 0) continue;
    if (['ADVANCE', 'LOYALTY', 'KHATA'].includes(p.mode) && !customer) throw bad(`${p.mode} payment needs a customer on the bill`);
    if (p.mode === 'ADVANCE') {
      if (Number(customer.advance_balance) < amt - 0.001) throw bad(`Advance balance is only ₹${customer.advance_balance}`);
      customer.advance_balance = round2(customer.advance_balance - amt);
      await client.query('UPDATE customers SET advance_balance = $2 WHERE id = $1', [customer.id, customer.advance_balance]);
      p.ledger = { entry_type: 'ADVANCE_USED', amount: -amt };
      redeemedValue += amt;
    } else if (p.mode === 'LOYALTY') {
      const pts = round2(amt / Number(s.loyaltyPointValue || 1));
      if (Number(customer.loyalty_points) < pts - 0.001) throw bad(`Only ${customer.loyalty_points} loyalty points available`);
      customer.loyalty_points = round2(customer.loyalty_points - pts);
      await client.query('UPDATE customers SET loyalty_points = $2 WHERE id = $1', [customer.id, customer.loyalty_points]);
      p.ledger = { entry_type: 'LOYALTY_REDEEM', amount: -amt, points: -pts };
      redeemedValue += amt;
    } else if (p.mode === 'KHATA') {
      customer.due_balance = round2(Number(customer.due_balance) + amt);
      await client.query('UPDATE customers SET due_balance = $2 WHERE id = $1', [customer.id, customer.due_balance]);
      p.ledger = { entry_type: 'KHATA_SALE', amount: amt };
    } else if (p.mode === 'CREDIT_NOTE') {
      if (!p.reference) throw bad('Enter the credit note / voucher code');
      p.reference = cnFromScan(p.reference); // a scanned 3262700001 = CN-26-27-00001
      const cn = (await client.query('SELECT * FROM credit_notes WHERE upper(code) = upper($1) FOR UPDATE', [p.reference])).rows[0];
      if (!cn || cn.status !== 'ACTIVE') throw bad(`Credit note ${p.reference} is not valid`);
      if (cn.expires_on && cn.expires_on < todayISO()) throw bad(`Credit note ${cn.code} expired on ${cn.expires_on}`);
      if (Number(cn.balance) < amt - 0.001) throw bad(`Credit note ${cn.code} has only ₹${cn.balance} left`);
      const bal = round2(cn.balance - amt);
      await client.query('UPDATE credit_notes SET balance = $2, status = $3 WHERE id = $1', [cn.id, bal, bal <= 0 ? 'USED' : 'ACTIVE']);
      p.reference = cn.code;
      redeemedValue += amt;
    }
    rows.push({ ...p, amount: amt });
  }
  return { rows, cashTendered: cashTendered || null, change: cashTendered ? change : null, redeemedValue };
}

async function insertInvoice(client, inv) {
  const cols = Object.keys(inv);
  const r = await client.query(
    `INSERT INTO invoices (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`,
    cols.map((c) => inv[c])
  );
  return r.rows[0].id;
}

async function insertItem(client, invoiceId, it) {
  const r = await client.query(
    `INSERT INTO invoice_items (invoice_id, variant_id, orig_item_id, product_name, sku, barcode, hsn_code, size, color, qty, mrp,
        unit_price, discount_amount, taxable_value, gst_rate, cgst, sgst, igst, line_total, cost_price, unit)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING id`,
    [invoiceId, it.variantId, it.origItemId ?? null, it.productName, it.sku, it.barcode, it.hsnCode, it.size, it.color, it.qty,
      it.mrp, it.unitPrice, it.discountAmount, it.taxableValue, it.gstRate, it.cgst, it.sgst, it.igst, it.lineTotal, it.costPrice, it.unit || 'PCS']
  );
  return r.rows[0].id;
}

async function insertPayments(client, invoiceId, rows, customer, user, at) {
  for (const p of rows) {
    await client.query('INSERT INTO payments (invoice_id, mode, amount, reference, created_at) VALUES ($1,$2,$3,$4, COALESCE($5, now()))',
      [invoiceId, p.mode, p.amount, p.reference, at ?? null]);
    if (p.ledger && customer) {
      await client.query(
        `INSERT INTO customer_ledger (customer_id, entry_type, amount, points, invoice_id, user_id, created_at)
         VALUES ($1,$2,$3,$4,$5,$6, COALESCE($7, now()))`,
        [customer.id, p.ledger.entry_type, p.ledger.amount, p.ledger.points || 0, invoiceId, user.id, at ?? null]
      );
    }
  }
}

function placeOfSupply(body, customer, s) {
  const pos = String(body.placeOfSupply || customer?.state_code || s.stateCode).padStart(2, '0');
  return { pos, interstate: pos !== String(s.stateCode) };
}

// ------------------------------------------------------------------------------------------- SALE
export async function createSale(client, user, body, { at } = {}) {
  const s = await getSettings(client);
  const lines = body.lines || [];
  if (!lines.length) throw bad('Cart is empty');
  const vmap = await loadVariants(client, lines.map((l) => Number(l.variantId)));
  const customer = await loadCustomer(client, body.customerId);
  const { pos, interstate } = placeOfSupply(body, customer, s);

  const bill = computeBill({ lines: toEngineLines(lines, vmap), cartDiscount: body.cartDiscount, priceMode: s.priceMode, interstate, settings: s });
  const approvedBy = await approveDiscount(user, bill, s, body.adminPin);
  const pay = await applyPayments(client, { payments: body.payments, due: bill.grandTotal, customer, s, user, at });

  // Loyalty points on what was actually paid (not on redeemed credit)
  let loyaltyEarned = 0;
  if (customer) {
    loyaltyEarned = round2(Math.floor((bill.grandTotal - pay.redeemedValue) / 100) * Number(s.loyaltyEarnPer100));
    if (loyaltyEarned > 0) {
      await client.query('UPDATE customers SET loyalty_points = loyalty_points + $2 WHERE id = $1', [customer.id, loyaltyEarned]);
    }
  }

  const invoiceNo = await nextDocNo(client, s.invoicePrefix);
  const invoiceId = await insertInvoice(client, {
    invoice_no: invoiceNo, doc_type: 'SALE', created_at: at ?? new Date(),
    customer_id: customer?.id ?? null, customer_name: customer?.name ?? body.customerName ?? null,
    customer_phone: customer?.phone ?? null, customer_gstin: customer?.gstin ?? null,
    place_of_supply: pos, is_interstate: interstate, price_mode: s.priceMode,
    gross_amount: bill.grossAmount, discount_total: bill.discountTotal, taxable_total: bill.taxableTotal,
    cgst_total: bill.cgstTotal, sgst_total: bill.sgstTotal, igst_total: bill.igstTotal,
    round_off: bill.roundOff, grand_total: bill.grandTotal,
    cash_tendered: pay.cashTendered, change_given: pay.change, loyalty_earned: loyaltyEarned,
    notes: body.notes || null, cashier_id: user.id, discount_approved_by: approvedBy,
  });

  const stockChanges = [];
  for (const it of bill.items) {
    const itemId = await insertItem(client, invoiceId, it);
    const stock = await moveStock(client, { variantId: it.variantId, change: -it.qty, type: 'SALE', refType: 'INVOICE', refId: invoiceId, userId: user.id, at });
    stockChanges.push({ variantId: it.variantId, stock });
    const alt = it.alteration;
    if (alt && String(alt.notes || '').trim()) {
      await client.query(
        `INSERT INTO alterations (invoice_id, invoice_item_id, customer_id, item_desc, notes, due_date, status, created_by, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8, COALESCE($9, now()))`,
        [invoiceId, itemId, customer?.id ?? null, `${it.productName} (${[it.size, it.color].filter(Boolean).join(' / ')})`,
          String(alt.notes).trim(), alt.dueDate || null, alt.status || 'PENDING', user.id, at ?? null]
      );
    }
  }
  await insertPayments(client, invoiceId, pay.rows, customer, user, at);
  if (loyaltyEarned > 0) {
    await client.query(
      `INSERT INTO customer_ledger (customer_id, entry_type, points, invoice_id, user_id, created_at) VALUES ($1,'LOYALTY_EARN',$2,$3,$4, COALESCE($5, now()))`,
      [customer.id, loyaltyEarned, invoiceId, user.id, at ?? null]
    );
  }
  if (body.holdId) await client.query('DELETE FROM held_bills WHERE id = $1', [body.holdId]);
  if (bill.discountTotal > 0) {
    await audit(client, user.id, 'DISCOUNT', 'invoice', invoiceId, {
      invoiceNo, discountTotal: bill.discountTotal, maxPct: bill.maxDiscountPct, approvedBy,
    });
  }
  return { invoiceId, invoiceNo, stockChanges, grandTotal: bill.grandTotal, change: pay.change };
}

// ------------------------------------------------------------------------------------------- RETURN / EXCHANGE
export async function createReturn(client, user, body) {
  const s = await getSettings(client);
  const orig = (await client.query('SELECT * FROM invoices WHERE id = $1 FOR UPDATE', [body.originalInvoiceId])).rows[0];
  if (!orig) throw bad('Original bill not found');
  if (orig.status !== 'COMPLETED') throw bad('This bill was voided');

  const origItems = new Map((await client.query('SELECT * FROM invoice_items WHERE invoice_id = $1 AND qty > 0', [orig.id])).rows.map((r) => [r.id, r]));
  const retLines = [];
  for (const r of body.returnItems || []) {
    const oi = origItems.get(Number(r.itemId));
    if (!oi) throw bad('Returned item is not on this bill');
    const q = normQty(r.qty, oi.unit);
    if (Number.isNaN(q)) throw bad(`Invalid return quantity for ${oi.sku}`);
    if (!(q > 0)) continue;
    const left = round2(oi.qty - oi.returned_qty);
    if (q > left + 0.0001) throw bad(`Only ${fmtQty(left, oi.unit)} of ${oi.sku} can be returned`);
    retLines.push(returnLine(oi, q));
  }
  if (!retLines.length) throw bad('Select at least one item to return');

  const customer = await loadCustomer(client, orig.customer_id || body.customerId);
  const interstate = orig.is_interstate;
  const newLines = body.newLines || [];
  const vmap = newLines.length ? await loadVariants(client, newLines.map((l) => Number(l.variantId))) : new Map();
  const bill = computeBill({
    lines: toEngineLines(newLines, vmap), cartDiscount: body.cartDiscount, priceMode: s.priceMode,
    interstate, settings: s, extraLines: retLines,
  });
  const approvedBy = newLines.length ? await approveDiscount(user, bill, s, body.adminPin) : null;

  const series = s.returnPrefix;
  const invoiceNo = await nextDocNo(client, series);
  let pay = { rows: [], cashTendered: null, change: null };
  let creditNote = null;

  if (bill.grandTotal > 0) {
    pay = await applyPayments(client, { payments: body.payments, due: bill.grandTotal, customer, s, user });
  } else if (bill.grandTotal < 0) {
    const refund = -bill.grandTotal;
    const mode = String(body.refundMode || 'CREDIT_NOTE').toUpperCase();
    if (['CASH', 'UPI', 'CARD'].includes(mode)) {
      pay.rows.push({ mode, amount: -refund, reference: body.refundReference || null });
    } else if (mode === 'ADVANCE') {
      if (!customer) throw bad('Add a customer to credit the refund to their account');
      await client.query('UPDATE customers SET advance_balance = advance_balance + $2 WHERE id = $1', [customer.id, refund]);
      pay.rows.push({ mode: 'ADVANCE', amount: -refund, reference: null, ledger: { entry_type: 'ADVANCE_CREDIT', amount: refund } });
    } else if (mode === 'CREDIT_NOTE' || mode === 'GIFT_VOUCHER') {
      const code = (await nextDocNo(client, 'CN')).replace(/\//g, '-');
      const expires = body.voucherExpiry || null;
      creditNote = (await client.query(
        `INSERT INTO credit_notes (code, kind, customer_id, amount, balance, status, expires_on)
         VALUES ($1,$2,$3,$4,$4,'ACTIVE',$5) RETURNING *`,
        [code, mode, customer?.id ?? null, refund, expires]
      )).rows[0];
      pay.rows.push({ mode: 'CREDIT_NOTE', amount: -refund, reference: code });
    } else throw bad('Choose how to refund the balance');
  }

  const invoiceId = await insertInvoice(client, {
    invoice_no: invoiceNo, doc_type: newLines.length ? 'EXCHANGE' : 'RETURN',
    customer_id: customer?.id ?? null, customer_name: customer?.name ?? orig.customer_name,
    customer_phone: customer?.phone ?? orig.customer_phone, customer_gstin: customer?.gstin ?? orig.customer_gstin,
    place_of_supply: orig.place_of_supply, is_interstate: interstate, price_mode: s.priceMode,
    gross_amount: bill.grossAmount, discount_total: bill.discountTotal, taxable_total: bill.taxableTotal,
    cgst_total: bill.cgstTotal, sgst_total: bill.sgstTotal, igst_total: bill.igstTotal,
    round_off: bill.roundOff, grand_total: bill.grandTotal,
    cash_tendered: pay.cashTendered, change_given: pay.change,
    ref_invoice_id: orig.id, notes: body.notes || null, cashier_id: user.id, discount_approved_by: approvedBy,
  });
  if (creditNote) await client.query('UPDATE credit_notes SET source_invoice_id = $2 WHERE id = $1', [creditNote.id, invoiceId]);

  const stockChanges = [];
  for (const rl of retLines) {
    await insertItem(client, invoiceId, rl);
    await client.query('UPDATE invoice_items SET returned_qty = returned_qty + $2 WHERE id = $1', [rl.origItemId, -rl.qty]);
    const stock = await moveStock(client, { variantId: rl.variantId, change: -rl.qty, type: 'RETURN', refType: 'INVOICE', refId: invoiceId, userId: user.id });
    stockChanges.push({ variantId: rl.variantId, stock });
  }
  for (const it of bill.items) {
    await insertItem(client, invoiceId, it);
    const stock = await moveStock(client, { variantId: it.variantId, change: -it.qty, type: 'SALE', refType: 'INVOICE', refId: invoiceId, userId: user.id });
    stockChanges.push({ variantId: it.variantId, stock });
  }
  await insertPayments(client, invoiceId, pay.rows, customer, user);

  // Take back loyalty points earned on the returned value
  if (customer && Number(orig.loyalty_earned) > 0 && Number(orig.grand_total) > 0) {
    const retValue = -retLines.reduce((a, r) => a + r.lineTotal, 0);
    const pts = Math.min(Math.round((Number(orig.loyalty_earned) * retValue) / Number(orig.grand_total)), Number(customer.loyalty_points));
    if (pts > 0) {
      await client.query('UPDATE customers SET loyalty_points = loyalty_points - $2 WHERE id = $1', [customer.id, pts]);
      await client.query(`INSERT INTO customer_ledger (customer_id, entry_type, points, invoice_id, user_id) VALUES ($1,'LOYALTY_REVERSE',$2,$3,$4)`,
        [customer.id, -pts, invoiceId, user.id]);
    }
  }
  await audit(client, user.id, 'RETURN', 'invoice', invoiceId, {
    invoiceNo, originalInvoice: orig.invoice_no, net: bill.grandTotal, creditNote: creditNote?.code,
  });
  return { invoiceId, invoiceNo, stockChanges, grandTotal: bill.grandTotal, creditNote };
}

// ------------------------------------------------------------------------------------------- VOID
export async function voidInvoice(client, user, id, reason) {
  if (!String(reason || '').trim()) throw bad('Give a reason for voiding');
  const inv = (await client.query('SELECT * FROM invoices WHERE id = $1 FOR UPDATE', [id])).rows[0];
  if (!inv) throw bad('Bill not found');
  if (inv.status === 'VOIDED') throw bad('Already voided');
  if (inv.doc_type !== 'SALE') throw bad('Only sale bills can be voided. For returns, create a new sale instead.');
  const items = (await client.query('SELECT * FROM invoice_items WHERE invoice_id = $1', [id])).rows;
  if (items.some((i) => i.returned_qty > 0)) throw bad('Items on this bill were already returned — it cannot be voided');
  const s = await getSettings(client);

  const stockChanges = [];
  for (const it of items) {
    const stock = await moveStock(client, { variantId: it.variant_id, change: it.qty, type: 'VOID', refType: 'INVOICE', refId: id, userId: user.id, note: reason });
    stockChanges.push({ variantId: it.variant_id, stock });
  }
  const pays = (await client.query('SELECT * FROM payments WHERE invoice_id = $1', [id])).rows;
  for (const p of pays) {
    const amt = Number(p.amount);
    if (p.mode === 'CREDIT_NOTE') {
      await client.query(`UPDATE credit_notes SET balance = balance + $2, status = 'ACTIVE' WHERE code = $1`, [p.reference, amt]);
    } else if (inv.customer_id && p.mode === 'ADVANCE') {
      await client.query('UPDATE customers SET advance_balance = advance_balance + $2 WHERE id = $1', [inv.customer_id, amt]);
    } else if (inv.customer_id && p.mode === 'LOYALTY') {
      await client.query('UPDATE customers SET loyalty_points = loyalty_points + $2 WHERE id = $1', [inv.customer_id, round2(amt / Number(s.loyaltyPointValue || 1))]);
    } else if (inv.customer_id && p.mode === 'KHATA') {
      await client.query('UPDATE customers SET due_balance = due_balance - $2 WHERE id = $1', [inv.customer_id, amt]);
    }
  }
  if (inv.customer_id && Number(inv.loyalty_earned) > 0) {
    await client.query('UPDATE customers SET loyalty_points = GREATEST(loyalty_points - $2, 0) WHERE id = $1', [inv.customer_id, inv.loyalty_earned]);
  }
  if (inv.customer_id) {
    await client.query(`INSERT INTO customer_ledger (customer_id, entry_type, invoice_id, note, user_id) VALUES ($1,'VOID',$2,$3,$4)`,
      [inv.customer_id, id, `Bill ${inv.invoice_no} voided — balances reversed`, user.id]);
  }
  await client.query('DELETE FROM alterations WHERE invoice_id = $1', [id]);
  await client.query(`UPDATE invoices SET status = 'VOIDED', voided_at = now(), voided_by = $2, void_reason = $3 WHERE id = $1`, [id, user.id, reason]);
  await audit(client, user.id, 'VOID', 'invoice', id, { invoiceNo: inv.invoice_no, amount: inv.grand_total, reason });
  return { stockChanges };
}
