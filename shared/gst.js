// Shared Indian GST billing engine — used by the POS screen (live preview) and the API (authoritative).
// All money is in rupees, rounded to paise. Grand total is rounded to the nearest rupee.

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const STATES = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand',
  '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim',
  '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura',
  '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha',
  '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat', '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala',
  '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman & Nicobar Islands', '36': 'Telangana',
  '37': 'Andhra Pradesh', '38': 'Ladakh',
};

export const GST_SLABS = [0, 3, 5, 12, 18, 28, 40];

/** Units an item is sold in. Metres allow fractions (1.25 m); pieces are whole numbers. */
export const UNITS = {
  PCS: { label: 'pcs', name: 'Pieces', decimals: 0 },
  MTR: { label: 'm', name: 'Metres', decimals: 2 },
};
export const round3 = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
/** Clean a quantity for a unit: whole numbers for pieces, up to 2 decimals for metres. NaN if invalid. */
export function normQty(qty, unit = 'PCS') {
  const n = Number(qty);
  if (!Number.isFinite(n)) return NaN;
  const d = (UNITS[unit] || UNITS.PCS).decimals;
  const f = 10 ** d;
  const r = Math.round(n * f) / f;
  return Math.abs(r - n) > 1e-9 ? NaN : r;
}
export const fmtQty = (qty, unit = 'PCS') => {
  const n = Number(qty);
  return unit === 'MTR' ? `${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })} m` : String(n);
};

/**
 * Resolve the GST rate for one unit.
 * FIXED   -> the variant's own slab.
 * APPAREL -> price-band rule: taxable value per piece <= threshold -> low rate, else high rate
 *            (5% / 18% around ₹2,500 under the rates effective 22 Sep 2025; all configurable in Settings).
 */
export function resolveRate({ gstRule, gstRate }, netUnit, priceMode, s) {
  if (gstRule !== 'APPAREL') return Number(gstRate);
  const T = Number(s.apparelThreshold ?? 2500);
  const lo = Number(s.apparelLowRate ?? 5);
  const hi = Number(s.apparelHighRate ?? 18);
  const taxableUnit = priceMode === 'INCLUSIVE' ? netUnit / (1 + lo / 100) : netUnit;
  return taxableUnit <= T + 0.0001 ? lo : hi;
}

function lineDiscount(gross, type, value) {
  const v = Number(value) || 0;
  if (v <= 0) return 0;
  const d = type === 'PCT' ? (gross * Math.min(v, 100)) / 100 : v;
  return round2(Math.min(d, gross));
}

function splitTax(taxable, rate, interstate) {
  const tax = round2((taxable * rate) / 100);
  if (interstate) return { cgst: 0, sgst: 0, igst: tax, tax };
  const cgst = round2(tax / 2);
  return { cgst, sgst: round2(tax - cgst), igst: 0, tax };
}

/**
 * lines: [{ key, unitPrice, qty, discType: 'PCT'|'FLAT', discValue, gstRule, gstRate, ...anything }]
 * cartDiscount: { type: 'PCT'|'FLAT', value }
 * extraLines: pre-computed lines (e.g. negative return lines in an exchange) added to totals as-is.
 */
export function computeBill({ lines = [], cartDiscount, priceMode = 'INCLUSIVE', interstate = false, settings = {}, extraLines = [] }) {
  const rows = lines.map((l) => {
    const qty = Math.max(0, round3(Number(l.qty) || 0));
    const gross = round2(Number(l.unitPrice) * qty);
    const lineDisc = lineDiscount(gross, l.discType, l.discValue);
    return { ...l, qty, gross, lineDisc, afterLine: round2(gross - lineDisc) };
  });

  // Cart-level discount, spread across lines in proportion to their value (last line takes the remainder)
  const base = round2(rows.reduce((a, r) => a + r.afterLine, 0));
  const cartDisc = cartDiscount ? lineDiscount(base, cartDiscount.type, cartDiscount.value) : 0;
  let remaining = cartDisc;
  rows.forEach((r, i) => {
    const share = i === rows.length - 1 ? remaining : round2(base > 0 ? (cartDisc * r.afterLine) / base : 0);
    r.cartShare = Math.min(share, r.afterLine);
    remaining = round2(remaining - r.cartShare);
  });

  const items = rows.map((r) => {
    const net = round2(r.afterLine - r.cartShare);
    const netUnit = r.qty ? net / r.qty : 0;
    const rate = resolveRate(r, netUnit, priceMode, settings);
    let taxable, t;
    if (priceMode === 'INCLUSIVE') {
      taxable = round2(net / (1 + rate / 100));
      const tax = round2(net - taxable);
      if (interstate) t = { cgst: 0, sgst: 0, igst: tax, tax };
      else { const c = round2(tax / 2); t = { cgst: c, sgst: round2(tax - c), igst: 0, tax }; }
    } else {
      taxable = net;
      t = splitTax(taxable, rate, interstate);
    }
    return {
      ...r,
      discountAmount: round2(r.lineDisc + r.cartShare),
      taxableValue: taxable,
      gstRate: rate,
      cgst: t.cgst, sgst: t.sgst, igst: t.igst,
      lineTotal: round2(taxable + t.tax),
    };
  });

  const all = [...items, ...extraLines];
  const sum = (k) => round2(all.reduce((a, r) => a + Number(r[k] || 0), 0));
  const grossAmount = sum('gross');
  const discountTotal = sum('discountAmount');
  const taxableTotal = sum('taxableValue');
  const cgstTotal = sum('cgst');
  const sgstTotal = sum('sgst');
  const igstTotal = sum('igst');
  const exact = round2(taxableTotal + cgstTotal + sgstTotal + igstTotal);
  const grandTotal = Math.round(exact);
  const roundOff = round2(grandTotal - exact);

  // Highest discount % given anywhere on the bill (for Admin PIN approval)
  const lineMax = items.reduce((m, r) => Math.max(m, r.gross > 0 ? (r.lineDisc / r.gross) * 100 : 0), 0);
  const cartPct = base > 0 ? (cartDisc / base) * 100 : 0;
  const overallPct = grossAmount > 0 && items.length ? (discountTotal / items.reduce((a, r) => a + r.gross, 0)) * 100 : 0;

  return {
    items, extraLines, grossAmount, discountTotal, cartDiscount: cartDisc, taxableTotal,
    cgstTotal, sgstTotal, igstTotal, roundOff, grandTotal,
    maxDiscountPct: round2(Math.max(lineMax, cartPct, overallPct)),
  };
}

/** Value of returning `qty` units of a previously billed item (negative amounts). */
export function returnLine(orig, qty) {
  const f = qty / Number(orig.qty);
  const neg = (v) => -round2(Number(v) * f);
  return {
    origItemId: orig.id, variantId: orig.variant_id, qty: -qty,
    productName: orig.product_name, sku: orig.sku, barcode: orig.barcode, hsnCode: orig.hsn_code,
    size: orig.size, color: orig.color, unit: orig.unit || 'PCS', mrp: Number(orig.mrp), unitPrice: Number(orig.unit_price),
    costPrice: Number(orig.cost_price), gstRate: Number(orig.gst_rate),
    gross: neg(Number(orig.unit_price) * Number(orig.qty)),
    discountAmount: neg(orig.discount_amount),
    taxableValue: neg(orig.taxable_value), cgst: neg(orig.cgst), sgst: neg(orig.sgst), igst: neg(orig.igst),
    lineTotal: neg(orig.line_total),
  };
}

/** HSN-wise summary for invoices and GST returns. */
export function hsnSummary(items) {
  const map = new Map();
  for (const it of items) {
    const hsn = it.hsnCode ?? it.hsn_code;
    const rate = Number(it.gstRate ?? it.gst_rate);
    const k = `${hsn}|${rate}`;
    const e = map.get(k) || { hsn, rate, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    e.qty = round3(e.qty + Number(it.qty));
    e.taxable = round2(e.taxable + Number(it.taxableValue ?? it.taxable_value));
    e.cgst = round2(e.cgst + Number(it.cgst));
    e.sgst = round2(e.sgst + Number(it.sgst));
    e.igst = round2(e.igst + Number(it.igst));
    map.set(k, e);
  }
  return [...map.values()].sort((a, b) => String(a.hsn).localeCompare(String(b.hsn)) || a.rate - b.rate);
}

/** EAN-13 check digit for a 12-digit string. */
export function ean13Check(d12) {
  let s = 0;
  for (let i = 0; i < 12; i++) s += Number(d12[i]) * (i % 2 ? 3 : 1);
  return String((10 - (s % 10)) % 10);
}

export const inr = (n) => {
  const v = Number(n || 0);
  return (v < 0 ? '−₹' : '₹') + Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

/** Indian-format amount in words, used on A4 invoices. */
export function amountInWords(num) {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
    'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (n) => (n < 20 ? a[n] : b[Math.floor(n / 10)] + (n % 10 ? ' ' + a[n % 10] : ''));
  const three = (n) => (n >= 100 ? a[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + two(n % 100) : '') : two(n));
  let n = Math.round(Math.abs(Number(num) || 0));
  if (n === 0) return 'Rupees Zero Only';
  const parts = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1e3); n %= 1e3;
  if (crore) parts.push(three(crore) + ' Crore');
  if (lakh) parts.push(two(lakh) + ' Lakh');
  if (thousand) parts.push(two(thousand) + ' Thousand');
  if (n) parts.push(three(n));
  return 'Rupees ' + parts.join(' ') + ' Only';
}

/**
 * Short all-digit barcode for a bill, so it prints with wide bars on a thermal receipt and scans reliably.
 * INV/26-27/00001 (sale) -> 1262700001; a return or exchange SR/26-27/00007 -> 2262700007.
 * Format: type digit (1 sale, 2 return/exchange) + financial year digits + serial.
 */
export function billBarcode(invoiceNo, docType) {
  const m = /\/(\d{2})-(\d{2})\/(\d+)$/.exec(String(invoiceNo || ''));
  if (!m) return String(invoiceNo || '').replace(/\//g, '-');
  return `${docType === 'SALE' ? 1 : 2}${m[1]}${m[2]}${m[3]}`;
}
export function parseBillBarcode(code) {
  const m = /^([12])(\d{2})(\d{2})(\d{5,})$/.exec(String(code || '').trim());
  return m ? { sale: m[1] === '1', fy: `${m[2]}-${m[3]}`, serial: m[4] } : null;
}

/**
 * Short all-digit barcode for a credit note: CN-26-27-00001 -> 3262700001 (3 = credit note, year, serial).
 * cnFromScan turns a scanned 3262700001 back into CN-26-27-00001; any other text is returned unchanged.
 */
export function cnBarcode(code) {
  const m = /^CN-(\d{2})-(\d{2})-(\d+)$/i.exec(String(code || '').trim());
  return m ? `3${m[1]}${m[2]}${m[3]}` : String(code || '');
}
export function cnFromScan(code) {
  const t = String(code || '').trim();
  const m = /^3(\d{2})(\d{2})(\d{5,})$/.exec(t);
  return m ? `CN-${m[1]}-${m[2]}-${m[3]}` : t;
}
