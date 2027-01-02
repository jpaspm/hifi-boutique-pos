/** Reads CSV text (as saved by Excel or Google Sheets) into rows of strings. Handles quotes, commas and line breaks in cells. */
export function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  const t = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',' || ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

// Spreadsheet headings -> import fields (case and spaces ignored)
const HEAD = {
  productname: 'name', name: 'name', category: 'category', designcode: 'designCode', code: 'designCode', brand: 'brand', supplier: 'brand',
  hsn: 'hsnCode', hsncode: 'hsnCode', gst: 'gst', gstmethod: 'gst', soldby: 'unit', unit: 'unit', sizes: 'sizes', size: 'sizes',
  colours: 'colours', colors: 'colours', colour: 'colours', costprice: 'costPrice', cost: 'costPrice', mrp: 'mrp',
  sellingprice: 'sellingPrice', selling: 'sellingPrice', openingstockeach: 'openingStock', openingstock: 'openingStock', stock: 'openingStock',
  lowstockalert: 'lowStock', lowstock: 'lowStock', notes: 'notes', description: 'notes',
};
export function csvToProducts(text) {
  const [head, ...body] = parseCSV(text);
  if (!head) return { rows: [], unknown: [] };
  const keys = head.map((h) => HEAD[h.toLowerCase().replace(/[^a-z]/g, '')] || null);
  const unknown = head.filter((h, i) => !keys[i] && h.trim());
  const rows = body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()]).filter(([k]) => k)));
  return { rows, unknown };
}
