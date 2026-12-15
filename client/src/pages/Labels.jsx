import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { usePrint } from '../lib/print.jsx';
import { inr } from '../lib/util.js';
import VariantSearch from '../components/VariantSearch.jsx';
import { LabelSheet, Tag } from '../print/Templates.jsx';
import { Empty, Field, PageHeader, useToast } from '../components/ui.jsx';

const PRESETS = [['50 × 25 mm · 1-up', 50, 25, 1, 0], ['50 × 25 mm · 2-up', 50, 25, 2, 2], ['38 × 25 mm · 2-up', 38, 25, 2, 2], ['40 × 30 mm · 1-up', 40, 30, 1, 0], ['50 × 38 mm · 1-up', 50, 38, 1, 0]];

export default function Labels() {
  const { settings, isAdmin, refreshSettings } = useAuth();
  const print = usePrint();
  const toast = useToast();
  const loc = useLocation();
  const [queue, setQueue] = useState([]);
  const [cfg, setCfg] = useState({ labelWidthMm: settings.labelWidthMm, labelHeightMm: settings.labelHeightMm, labelColumns: settings.labelColumns, labelGapMm: settings.labelGapMm, barcodeFormat: settings.barcodeFormat });

  const toRow = (v) => ({ variantId: v.variantId, productName: v.productName, size: v.size, color: v.color, barcode: v.barcode, mrp: v.mrp, sku: v.sku, stock: v.stock, copies: 1 });

  useEffect(() => {
    const ids = loc.state?.variantIds;
    if (ids?.length) api.get('/variants?ids=' + ids.join(',')).then((vs) => setQueue(vs.map(toRow)));
  }, [loc.state]);

  const add = (v, qty = 1) => setQueue((q) => {
    const i = q.findIndex((x) => x.variantId === v.variantId);
    return i >= 0 ? q.map((x, j) => (j === i ? { ...x, copies: Number(x.copies) + qty } : x)) : [...q, { ...toRow(v), copies: qty }];
  });
  const s = { ...settings, ...cfg };
  const count = queue.reduce((a, q) => a + (Number(q.copies) || 0), 0);
  const pageW = Number(cfg.labelColumns) * Number(cfg.labelWidthMm) + (Number(cfg.labelColumns) - 1) * Number(cfg.labelGapMm);

  const doPrint = () => print(<LabelSheet items={queue} s={s} />, { size: `${pageW}mm ${cfg.labelHeightMm}mm`, margin: '0' });
  const saveDefault = async () => { await api.put('/settings', cfg); await refreshSettings(); toast('Label size saved as default'); };

  return (
    <div>
      <PageHeader title="Barcode label studio" sub="Queue items, set copies, and print tags sized exactly to your label roll"
        actions={<button className="btn-primary" disabled={!count} onClick={doPrint}>🖨 Print {count} labels</button>} />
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
                    <td className="td font-mono text-xs">{q.barcode}</td><td className="td num text-right">{inr(q.mrp)}</td><td className="td num text-right">{q.stock}</td>
                    <td className="td"><input className="input num w-20 py-1" value={q.copies} onChange={(e) => setQueue(queue.map((x, j) => (j === i ? { ...x, copies: e.target.value.replace(/\D/g, '') } : x)))} /></td>
                    <td className="td"><button className="text-stone-400 hover:text-red-600" onClick={() => setQueue(queue.filter((_, j) => j !== i))}>✕</button></td>
                  </tr>))}</tbody>
              </table>
            )}
            {queue.length > 0 && <div className="flex gap-2 border-t border-stone-100 p-3">
              <button className="btn-ghost btn-sm" onClick={() => setQueue(queue.map((q) => ({ ...q, copies: Math.max(0, q.stock) })))}>Copies = stock in hand</button>
              <button className="btn-ghost btn-sm" onClick={() => setQueue(queue.map((q) => ({ ...q, copies: 1 })))}>1 each</button>
              <button className="btn-ghost btn-sm ml-auto text-red-600" onClick={() => setQueue([])}>Clear queue</button>
            </div>}
          </div>
        </div>
        <div className="space-y-3">
          <div className="card space-y-3 p-4">
            <div className="font-semibold">Label stock</div>
            <div className="flex flex-wrap gap-1">{PRESETS.map(([l, w, h, c, g]) => (
              <button key={l} className="btn-ghost btn-sm" onClick={() => setCfg({ ...cfg, labelWidthMm: w, labelHeightMm: h, labelColumns: c, labelGapMm: g })}>{l}</button>))}</div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Width mm"><input className="input num" value={cfg.labelWidthMm} onChange={(e) => setCfg({ ...cfg, labelWidthMm: e.target.value })} /></Field>
              <Field label="Height mm"><input className="input num" value={cfg.labelHeightMm} onChange={(e) => setCfg({ ...cfg, labelHeightMm: e.target.value })} /></Field>
              <Field label="Labels across"><select className="input" value={cfg.labelColumns} onChange={(e) => setCfg({ ...cfg, labelColumns: Number(e.target.value) })}><option value={1}>1-up</option><option value={2}>2-up</option><option value={3}>3-up</option></select></Field>
              <Field label="Gap mm"><input className="input num" value={cfg.labelGapMm} onChange={(e) => setCfg({ ...cfg, labelGapMm: e.target.value })} /></Field>
              <Field label="Barcode" className="col-span-2"><select className="input" value={cfg.barcodeFormat} onChange={(e) => setCfg({ ...cfg, barcodeFormat: e.target.value })}><option value="CODE128">Code 128 (recommended)</option><option value="EAN13">EAN-13</option></select></Field>
            </div>
            <p className="text-xs text-stone-500">Page size sent to the printer: <b>{pageW} × {cfg.labelHeightMm} mm</b>. Select the same paper size in the print dialog and set margins to None.</p>
            {isAdmin && <button className="btn-ghost btn-sm" onClick={saveDefault}>Save as default</button>}
          </div>
          <div className="card p-4">
            <div className="mb-2 font-semibold">Preview (actual size)</div>
            <div className="overflow-x-auto rounded-lg bg-stone-100 p-3">
              <div className="flex bg-white shadow-sm ring-1 ring-stone-300" style={{ width: `${pageW}mm`, gap: `${cfg.labelGapMm}mm` }}>
                {Array.from({ length: Number(cfg.labelColumns) }).map((_, k) => (
                  <div key={k} className="ring-1 ring-dashed ring-stone-300">
                    <Tag t={queue[k] || queue[0] || { productName: 'Anarkali Kurti Set', size: 'M', color: 'Rani Pink', barcode: '2900000010109', mrp: 2899 }} s={s}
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
