import { useState } from 'react';
import { api } from '../lib/api.js';
import { csvToProducts } from '../lib/csv.js';
import { Badge, Modal } from './ui.jsx';

/** Import products from a spreadsheet saved as CSV: one row per product, sizes and colours as lists. */
export default function ImportProducts({ onClose, onDone }) {
  const [file, setFile] = useState(null);
  const [parsed, setParsed] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const pick = async (f) => {
    setError(''); setResult(null); setFile(f);
    if (!f) { setParsed(null); return; }
    const p = csvToProducts(await f.text());
    if (!p.rows.length) setError('No product rows found. Save the sheet as CSV (Comma delimited) and try again.');
    setParsed(p);
  };
  const rows = parsed?.rows || [];
  const priced = rows.filter((r) => r.name && Number(String(r.mrp || '').replace(/[₹,\s]/g, '')) > 0);
  const listLen = (v) => Math.max(1, String(v || '').split(/[,;|]/).filter((x) => x.trim()).length);
  const variants = priced.reduce((n, r) => n + listLen(r.sizes) * listLen(r.colours), 0);

  const run = async () => {
    setBusy(true); setError('');
    try { const r = await api.post('/products/import', { rows }); setResult(r); onDone?.(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  return (
    <Modal title="Import products from a spreadsheet" onClose={onClose} wide
      footer={result
        ? <button className="btn-primary" onClick={onClose}>Done</button>
        : <><button className="btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn-primary" disabled={!priced.length || busy} onClick={run}>{busy ? 'Importing…' : `Import ${priced.length} product${priced.length === 1 ? '' : 's'}`}</button></>}>
      {!result && <>
        <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-stone-600">
          <li>Download the <a className="font-medium text-brand-700 underline" href="/starter-catalogue.csv" download>starter catalogue</a> (120 common items: gents, ladies, girls, boys, baby, inners, nightwear, dhotis and sets) and open it in Excel or Google Sheets.</li>
          <li>Fill in <b>MRP</b> (and Cost, Selling price, Opening stock) for the items you sell. Edit sizes, colours and names, and delete rows you don't need. Rows without an MRP are skipped.</li>
          <li>Save as <b>CSV</b> and choose the file below. Items whose design code already exists are skipped, so you can import the same file again after pricing more rows.</li>
        </ol>
        <input type="file" accept=".csv,text/csv" className="input" onChange={(e) => pick(e.target.files?.[0] || null)} />
        {parsed && rows.length > 0 && (
          <div className="mt-3 rounded-lg bg-stone-50 p-3 text-sm">
            <b>{file?.name}</b>: {rows.length} rows · <b>{priced.length}</b> with an MRP will be imported as <b>{variants}</b> size/colour rows · {rows.length - priced.length} without an MRP will be skipped.
            {parsed.unknown.length > 0 && <div className="mt-1 text-xs text-amber-700">Columns not used: {parsed.unknown.join(', ')}</div>}
          </div>
        )}
      </>}
      {error && <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {result && (
        <div className="text-sm">
          <div className="mb-3 flex flex-wrap gap-2">
            <Badge color="green">{result.created} created</Badge>
            <Badge color="amber">{result.skipped} skipped</Badge>
            {result.errors > 0 && <Badge color="red">{result.errors} error{result.errors === 1 ? "" : "s"}</Badge>}
          </div>
          <div className="max-h-80 overflow-y-auto rounded-lg ring-1 ring-stone-200">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-stone-50 text-left"><tr><th className="p-2">Row</th><th className="p-2">Product</th><th className="p-2">Result</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {result.results.filter((r) => r.status !== 'skipped' || r.message !== 'No MRP yet').map((r) => (
                  <tr key={r.row}><td className="p-2 num">{r.row}</td><td className="p-2">{r.name || '—'}</td>
                    <td className={`p-2 ${r.status === 'error' ? 'text-red-700' : r.status === 'created' ? 'text-emerald-700' : 'text-stone-500'}`}>{r.status}: {r.message}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-stone-500">Rows skipped for “No MRP yet” aren't listed. Next: print labels from each product's 🏷 Labels button, or add stock with Inventory → Stock inward.</p>
        </div>
      )}
    </Modal>
  );
}
