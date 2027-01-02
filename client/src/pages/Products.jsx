import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, qs } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtQty, inr, useDebounced, useLoad, useStockStream } from '../lib/util.js';
import { Badge, Empty, PageHeader } from '../components/ui.jsx';
import ImportProducts from '../components/ImportProducts.jsx';

export default function Products() {
  const { isAdmin } = useAuth();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [inactive, setInactive] = useState(false);   // admins can find switched-off products to switch them back on
  const [open, setOpen] = useState({});
  const term = useDebounced(q, 250);
  const [cats] = useLoad(() => api.get('/categories'));
  const [importing, setImporting] = useState(false);
  const [rows, reload] = useLoad(() => api.get('/products' + qs({ q: term, category, includeInactive: inactive ? 1 : undefined })), [term, category, inactive]);
  const [live, setLive] = useState({});
  useStockStream((ch) => setLive((m) => ({ ...m, ...Object.fromEntries(ch.map((c) => [c.variantId, c.stock])) })));

  const toLabels = (p) => nav('/labels', { state: { variantIds: p.variants.map((v) => v.id) } });

  return (
    <div>
      <PageHeader title="Products" sub="Parent products with size / colour variants"
        actions={isAdmin && <>
          <button className="btn-ghost" onClick={() => setImporting(true)}>⬆ Import</button>
          <Link className="btn-primary" to="/products/new">+ New product</Link>
        </>} />
      {importing && <ImportProducts onClose={() => setImporting(false)} onDone={reload} />}
      <div className="mb-3 flex flex-wrap gap-2">
        <input className="input max-w-sm" placeholder="Search name, design code, SKU or barcode" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input sm:w-48" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {(cats || []).map((c) => <option key={c.category} value={c.category}>{c.category} ({c.products})</option>)}
        </select>
        {isAdmin && <label className="flex items-center gap-2 px-1 text-sm text-stone-600"><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> Show inactive</label>}
      </div>
      <div className="card divide-y divide-stone-100">
        {(rows || []).map((p) => {
          const stock = p.variants.reduce((a, v) => a + (live[v.id] ?? v.stock), 0);
          const low = p.variants.some((v) => (live[v.id] ?? v.stock) <= v.lowStockThreshold);
          const prices = [...new Set(p.variants.map((v) => v.sellingPrice))];
          return (
            <div key={p.id}>
              <div className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-3 hover:bg-stone-50" onClick={() => setOpen({ ...open, [p.id]: !open[p.id] })}>
                <span className="w-4 text-stone-400">{open[p.id] ? '▾' : '▸'}</span>
                <div className="min-w-0 flex-1 basis-[75%] sm:basis-0">
                  <div className="font-medium">{p.name} {!p.active && <Badge color="red">Inactive</Badge>}</div>
                  <div className="text-xs text-stone-500">{p.category} · {p.designCode} · HSN {p.hsnCode} · {p.gstRule === 'APPAREL' ? 'GST by price band' : `GST ${p.variants[0]?.gstRate}%`}</div>
                </div>
                <div className="num text-sm">{prices.length > 1 ? `${inr(Math.min(...prices))} – ${inr(Math.max(...prices))}` : inr(prices[0])}{p.unit === 'MTR' ? ' /m' : ''}</div>
                <div className="w-28 text-right text-sm">{p.variants.length} variants<div className={`text-xs ${low ? 'font-semibold text-red-600' : 'text-stone-500'}`}>{p.unit === 'MTR' ? fmtQty(Math.round(stock * 100) / 100, 'MTR') : `${stock} pcs`}{low ? ' · low' : ''}</div></div>
                <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                  <button className="btn-ghost btn-sm" onClick={() => toLabels(p)}>🏷 Labels</button>
                  {isAdmin && <Link className="btn-ghost btn-sm" to={'/products/' + p.id}>Edit</Link>}
                </div>
              </div>
              {open[p.id] && (
                <div className="overflow-x-auto bg-stone-50/60 px-4 pb-3">
                  <table className="w-full text-sm">
                    <thead><tr><th className="th">SKU</th><th className="th">Barcode</th><th className="th">Size</th><th className="th">Colour</th><th className="th">Fabric</th>
                      {isAdmin && <th className="th text-right">Cost</th>}<th className="th text-right">MRP</th><th className="th text-right">Selling</th><th className="th text-right">GST</th><th className="th text-right">Stock</th></tr></thead>
                    <tbody className="divide-y divide-stone-100">{p.variants.map((v) => {
                      const s = live[v.id] ?? v.stock;
                      return (
                        <tr key={v.id}>
                          <td className="td font-mono text-xs">{v.sku}</td><td className="td font-mono text-xs">{v.barcode}</td><td className="td">{v.size}</td><td className="td">{v.color}</td><td className="td">{v.fabric}</td>
                          {isAdmin && <td className="td num text-right">{inr(v.costPrice)}</td>}
                          <td className="td num text-right">{inr(v.mrp)}</td><td className="td num text-right">{inr(v.sellingPrice)}</td>
                          <td className="td num text-right">{p.gstRule === 'APPAREL' ? 'band' : `${v.gstRate}%`}</td>
                          <td className="td text-right">{s <= v.lowStockThreshold ? <Badge color={s <= 0 ? 'red' : 'amber'}>{fmtQty(s, p.unit)}</Badge> : <span className="num">{fmtQty(s, p.unit)}</span>}</td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
        {rows && !rows.length && <Empty>No products found.</Empty>}
      </div>
    </div>
  );
}
