import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { usePrint } from '../lib/print.jsx';
import { fmtQty, inr } from '../lib/util.js';
import VariantSearch from '../components/VariantSearch.jsx';
import { LabelSheet, Tag } from '../print/Templates.jsx';
import { Empty, Field, PageHeader, useToast } from '../components/ui.jsx';

// [label, width, height, across, gap, layout, sideways]
const PRESETS = [
  ['Garment 50 × 25 · 1-up', 50, 25, 1, 0, 'GARMENT', false], ['Garment 50 × 25 · 2-up', 50, 25, 2, 2, 'GARMENT', false],
  ['Garment 38 × 25 · 2-up', 38, 25, 2, 2, 'GARMENT', false], ['Garment 50 × 38 · 1-up', 50, 38, 1, 0, 'GARMENT', false],
  ['Jewellery 30 × 15', 30, 15, 1, 0, 'JEWELLERY', false], ['Jewellery 25 × 12', 25, 12, 1, 0, 'JEWELLERY', false],
  ['Jewellery 30 × 15 · 2-up', 30, 15, 2, 2, 'JEWELLERY', false], ['Jewellery tall 15 × 30 (sideways)', 15, 30, 1, 0, 'JEWELLERY', true],
  ['Hang card 38 × 25', 38, 25, 1, 0, 'JEWELLERY', false],
];

export default function Labels() {
  const { settings, isAdmin, refreshSettings } = useAuth();
  const print = usePrint();
  const toast = useToast();
  const loc = useLocation();
  const [queue, setQueue] = useState([]);
  const [cfg, setCfg] = useState({ labelWidthMm: settings.labelWidthMm, labelHeightMm: settings.labelHeightMm, labelColumns: settings.labelColumns, labelGapMm: settings.labelGapMm, barcodeFormat: settings.barcodeFormat, labelStyle: settings.labelStyle || 'GARMENT', labelRotate: !!settings.labelRotate });
  // Printer fine-tuning is kept on this computer only (it depends on the printer plugged in here)
  const [calib, setCalibState] = useState(() => {
    try { return { labelRowGapMm: 0, labelOffsetMm: 0, ...JSON.parse(localStorage.getItem('pos_label_calib') || '{}') }; }
    catch { return { labelRowGapMm: 0, labelOffsetMm: 0 }; }
  });
  const setCalib = (c) => { setCalibState(c); try { localStorage.setItem('pos_label_calib', JSON.stringify(c)); } catch { /* storage unavailable */ } };

  const toRow = (v) => ({ variantId: v.variantId, productName: v.productName, designCode: v.designCode, size: v.size, color: v.color, barcode: v.barcode, mrp: v.mrp, sku: v.sku, stock: v.stock, unit: v.unit || 'PCS', copies: 1 });

  useEffect(() => {
    const ids = loc.state?.variantIds;
    const copies = loc.state?.copies || {};
    if (ids?.length) api.get('/variants?ids=' + ids.join(',')).then((vs) => setQueue(vs.map((v) => ({ ...toRow(v), copies: copies[v.variantId] ?? 1 })).filter((r) => Number(r.copies) > 0)));
  }, [loc.state]);

  const add = (v, qty = 1) => setQueue((q) => {
    const i = q.findIndex((x) => x.variantId === v.variantId);
    return i >= 0 ? q.map((x, j) => (j === i ? { ...x, copies: Number(x.copies) + qty } : x)) : [...q, { ...toRow(v), copies: qty }];
  });
  const s = { ...settings, ...cfg, ...calib };
  const pageH = Number(cfg.labelHeightMm) + (Number(calib.labelRowGapMm) || 0);
  const count = queue.reduce((a, q) => a + (Number(q.copies) || 0), 0);
  const pageW = Number(cfg.labelColumns) * Number(cfg.labelWidthMm) + (Number(cfg.labelColumns) - 1) * Number(cfg.labelGapMm);

  const [skip, setSkip] = useState(0);        // blank labels at the start (half-used row on a 2-up roll)
  const [outline, setOutline] = useState(false);
  const cols = Number(cfg.labelColumns) || 1;
  const skipN = Math.min(cols - 1, Number(skip) || 0);
  const rows = Math.ceil((count + skipN) / cols);
  const emptyAtEnd = count ? rows * cols - (count + skipN) : 0;
  const pageOpts = { size: `${pageW}mm ${pageH}mm`, margin: '0' };
  const sample = { productName: 'Anarkali Kurti Set', designCode: 'AN-101', size: 'M', color: 'Rani Pink', barcode: '2900000010109', mrp: 2899 };

  const doPrint = () => {
    if (count > 40 && !window.confirm(`Print ${count} labels (${rows} rows)?\n\nTip: do a Test print first if you changed the label roll or the printer.`)) return;
    print(<LabelSheet items={queue} s={s} skip={skipN} outline={outline} />, pageOpts);
    if (skipN) setSkip(0);
  };
  // One row only, with the label border drawn: check alignment on plain receipt paper before using real labels
  const testPrint = () => print(<LabelSheet items={[{ ...(queue[0] || sample), copies: cols }]} s={s} outline />, pageOpts);
  // Top up the last item so the last row of a 2-up / 3-up roll isn't left half empty
  const fillRow = () => setQueue(queue.map((q, i) => (i === queue.length - 1 ? { ...q, copies: Number(q.copies) + emptyAtEnd } : q)));
  const saveDefault = async () => { await api.put('/settings', cfg); await refreshSettings(); toast('Label size saved as default'); };

  return (
    <div>
      <PageHeader title="Barcode label studio" sub="Queue items, set copies, and print tags sized exactly to your label roll"
        actions={<>
          <button className="btn-ghost" onClick={testPrint} title="Prints one row with the label border, to check alignment">🧪 Test print (1 row)</button>
          <button className="btn-primary" disabled={!count} onClick={doPrint}>🖨 Print {count} label{count === 1 ? '' : 's'}{cols > 1 && count ? ` · ${rows} rows` : ''}</button>
        </>} />
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-3">
          <div className="card p-3"><VariantSearch onPick={add} placeholder="Scan or search items to add to the print queue" /></div>
          <div className="card overflow-x-auto">
            {!queue.length ? <Empty>Queue is empty. Add items above, or use “🏷 Labels” on the Products page.</Empty> : (
              <table className="w-full text-sm">
                <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">Item</th><th className="th">Barcode</th><th className="th text-right">MRP</th><th className="th text-right">Stock</th><th className="th">Copies</th><th className="th" /></tr></thead>
                <tbody className="divide-y divide-stone-100">{queue.map((q, i) => (
                  <tr key={q.variantId}>
                    <td className="td">{q.productName}<div className="text-xs text-stone-500">{[q.size, q.color].filter(Boolean).join(' / ')}</div></td>
                    <td className="td font-mono text-xs">{q.barcode}</td><td className="td num text-right">{inr(q.mrp)}</td><td className="td num text-right">{fmtQty(q.stock, q.unit)}</td>
                    <td className="td"><input className="input num w-20 py-1" value={q.copies} onChange={(e) => setQueue(queue.map((x, j) => (j === i ? { ...x, copies: e.target.value.replace(/\D/g, '') } : x)))} /></td>
                    <td className="td"><button className="text-stone-400 hover:text-red-600" onClick={() => setQueue(queue.filter((_, j) => j !== i))}>✕</button></td>
                  </tr>))}</tbody>
              </table>
            )}
            {queue.length > 0 && <div className="flex gap-2 border-t border-stone-100 p-3">
              <button className="btn-ghost btn-sm" onClick={() => setQueue(queue.map((q) => ({ ...q, copies: q.unit === 'MTR' ? 1 : Math.max(0, Math.round(q.stock)) })))}>Copies = stock in hand</button>
              <button className="btn-ghost btn-sm" onClick={() => setQueue(queue.map((q) => ({ ...q, copies: 1 })))}>1 each</button>
              <button className="btn-ghost btn-sm ml-auto text-red-600" onClick={() => setQueue([])}>Clear queue</button>
            </div>}
            {emptyAtEnd > 0 && <div className="flex items-center gap-2 border-t border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              The last row will have {emptyAtEnd} empty label{emptyAtEnd > 1 ? 's' : ''}. Next time, set “Skip labels at start” to use {emptyAtEnd > 1 ? 'them' : 'it'}, or
              <button className="btn-ghost btn-sm" onClick={fillRow}>add {emptyAtEnd} more cop{emptyAtEnd > 1 ? 'ies' : 'y'} of the last item</button>
            </div>}
          </div>
        </div>
        <div className="space-y-3">
          <div className="card space-y-3 p-4">
            <div className="font-semibold">Label stock</div>
            <div className="flex flex-wrap gap-1">{PRESETS.map(([l, w, h, c, g, st, rot]) => (
              <button key={l} className="btn-ghost btn-sm" onClick={() => setCfg({ ...cfg, labelWidthMm: w, labelHeightMm: h, labelColumns: c, labelGapMm: g, labelStyle: st, labelRotate: rot })}>{l}</button>))}</div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Width mm"><input className="input num" value={cfg.labelWidthMm} onChange={(e) => setCfg({ ...cfg, labelWidthMm: e.target.value })} /></Field>
              <Field label="Height mm"><input className="input num" value={cfg.labelHeightMm} onChange={(e) => setCfg({ ...cfg, labelHeightMm: e.target.value })} /></Field>
              <Field label="Labels across"><select className="input" value={cfg.labelColumns} onChange={(e) => setCfg({ ...cfg, labelColumns: Number(e.target.value) })}><option value={1}>1-up</option><option value={2}>2-up</option><option value={3}>3-up</option></select></Field>
              <Field label="Gap across mm"><input className="input num" value={cfg.labelGapMm} onChange={(e) => setCfg({ ...cfg, labelGapMm: e.target.value })} /></Field>
              <Field label="Tag layout"><select className="input" value={cfg.labelStyle} onChange={(e) => setCfg({ ...cfg, labelStyle: e.target.value })}><option value="GARMENT">Garment (name, size, colour)</option><option value="JEWELLERY">Jewellery / small (code, MRP)</option></select></Field>
              <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={cfg.labelRotate} onChange={(e) => setCfg({ ...cfg, labelRotate: e.target.checked })} /> Print sideways</label>
              <Field label="Barcode" className="col-span-2"><select className="input" value={cfg.barcodeFormat} onChange={(e) => setCfg({ ...cfg, barcodeFormat: e.target.value })}><option value="CODE128">Code 128 (recommended)</option><option value="EAN13">EAN-13</option></select></Field>
            </div>
            <div className="rounded-lg bg-stone-50 p-3">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">Fine-tune for this printer</div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Gap between labels mm" hint="Only for printers that can't sense gaps (receipt / 2-in-1). Measure with a ruler."><input className="input num" value={calib.labelRowGapMm} onChange={(e) => setCalib({ ...calib, labelRowGapMm: e.target.value.replace(/[^\d.]/g, '') })} /></Field>
                <Field label="Move print down mm" hint="Use a minus value to move up, e.g. -1.5"><input className="input num" value={calib.labelOffsetMm} onChange={(e) => setCalib({ ...calib, labelOffsetMm: e.target.value.replace(/[^\d.-]/g, '') })} /></Field>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {cols > 1 && <Field label="Skip labels at start" hint="Labels already used in the first row of the roll">
                <select className="input" value={skipN} onChange={(e) => setSkip(Number(e.target.value))}>{Array.from({ length: cols }).map((_, k) => <option key={k} value={k}>{k === 0 ? 'None' : `${k} (start at label ${k + 1})`}</option>)}</select></Field>}
              <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={outline} onChange={(e) => setOutline(e.target.checked)} /> Print label border (for testing on plain paper)</label>
            </div>
            <p className="text-xs text-stone-500">Page size sent to the printer: <b>{pageW} × {pageH} mm</b>. Create the same paper size in the printer driver, select it in the print dialog, and set margins to None.</p>
            {isAdmin && <button className="btn-ghost btn-sm" onClick={saveDefault}>Save as default</button>}
          </div>
          <details className="card p-4 text-sm">
            <summary className="cursor-pointer font-semibold">How to avoid wasting labels</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-stone-600">
              <li>After changing the roll, press <b>Test print</b> with plain receipt paper loaded first. Fix the gap and position, then load the labels.</li>
              <li>Print only what you need: open labels from <b>Stock inward</b> (one per piece received) instead of “Copies = stock”.</li>
              <li>Queue all items and print once. Every separate print job can feed an extra blank label.</li>
              <li>On a 2-up roll, use <b>Skip labels at start</b> when the last job left one label unused.</li>
              <li>In the Windows printer settings: paper size = this page size, cut = none, feed after print = 0.</li>
            </ol>
          </details>
          <div className="card p-4">
            <div className="mb-2 font-semibold">Preview (actual size)</div>
            <div className="overflow-x-auto rounded-lg bg-stone-100 p-3">
              <div className="flex bg-white shadow-sm ring-1 ring-stone-300" style={{ width: `${pageW}mm`, gap: `${cfg.labelGapMm}mm` }}>
                {Array.from({ length: Number(cfg.labelColumns) }).map((_, k) => (
                  <div key={k} className="ring-1 ring-dashed ring-stone-300">
                    <Tag t={queue[k] || queue[0] || sample} s={s}
                      w={Number(cfg.labelWidthMm)} h={Number(cfg.labelHeightMm)} barH={Math.max(18, (Number(cfg.labelHeightMm) - 15) * 3.4)} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
