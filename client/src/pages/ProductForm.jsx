import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useLoad } from '../lib/util.js';
import { Field, PageHeader, useToast } from '../components/ui.jsx';
import { csvToProducts } from '../lib/csv.js';

const HSN = [
  ['5007', 'Silk sarees / silk fabric'], ['5208', 'Cotton sarees / woven cotton'], ['5212', 'Cotton-blend sarees'], ['5407', 'Synthetic sarees'],
  ['6104', 'Knitted suits, dresses'], ['6106', 'Knitted blouses, tops'], ['6204', "Women's suits, ensembles, lehengas, dresses"],
  ['6206', "Women's blouses, kurtis, tops"], ['6209', "Babies' garments"], ['6211', 'Other garments'], ['6214', 'Dupattas, stoles, shawls'],
  ['6217', 'Clothing accessories'], ['4202', 'Handbags, potlis, clutches'], ['6403', 'Leather footwear (juttis)'], ['6404', 'Textile footwear'],
  ['7117', 'Imitation jewellery'], ['7018', 'Glass bangles'], ['9615', 'Hair accessories'],
];
// One-click size lists for an Indian dress shop (the list can still be edited after clicking)
const SIZE_PRESETS = [
  ['XS–XXL', 'XS, S, M, L, XL, XXL'], ['S–XL', 'S, M, L, XL'], ['S–3XL', 'S, M, L, XL, XXL, 3XL'], ['Free Size', 'Free Size'],
  ['Shirt 38–46', '38, 40, 42, 44, 46'], ['Waist 28–40', '28, 30, 32, 34, 36, 38, 40'],
  ['Inner 75–110', '75, 80, 85, 90, 95, 100, 105, 110'], ['Bra 30–40', '30, 32, 34, 36, 38, 40'], ['Nighty L–3XL', 'L, XL, XXL, 3XL'],
  ['Blouse 32–42', '32, 34, 36, 38, 40, 42'], ['Dhoti', 'Single (2m), Double (4m)'],
  ['Kids age', '1-2Y, 2-3Y, 3-4Y, 4-5Y, 6-7Y, 8-9Y, 10-11Y, 12-13Y'], ['Kids 16–34', '16, 18, 20, 22, 24, 26, 28, 30, 32, 34'],
  ['Baby', '0-3M, 3-6M, 6-12M, 12-18M'], ['Footwear', '4, 5, 6, 7, 8, 9, 10'],
];
const SLABS = [0, 3, 5, 12, 18, 28, 40];

const blank = { name: '', category: '', brand: '', designCode: '', hsnCode: '', gstRule: 'APPAREL', unit: 'PCS', description: '', active: true, variants: [] };

export default function ProductForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { settings } = useAuth();
  const [p, setP] = useState(id ? null : blank);
  const [gen, setGen] = useState({ sizes: 'S, M, L, XL', colors: '', fabric: '', costPrice: '', mrp: '', sellingPrice: '', gstRate: 5, lowStockThreshold: 2, openingStock: 0 });
  const [busy, setBusy] = useState(false);
  const [cats] = useLoad(() => api.get('/categories'));
  // Ready-made product types (the starter catalogue): picking one fills category, code, HSN, GST and sizes
  const [templates] = useLoad(() => (id ? Promise.resolve([]) : fetch('/starter-catalogue.csv').then((r) => (r.ok ? r.text() : '')).then((t) => csvToProducts(t).rows.filter((x) => x.name))), [id]);
  const [tpl, setTpl] = useState('');

  useEffect(() => { if (id) api.get('/products/' + id).then(setP); }, [id]);
  if (!p) return <p className="text-stone-500">Loading…</p>;

  const set = (k) => (e) => setP({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setV = (i, k, v) => setP({ ...p, variants: p.variants.map((x, j) => (j === i ? { ...x, [k]: v } : x)) });

  const generate = () => {
    const sizes = gen.sizes.split(',').map((s) => s.trim()).filter(Boolean);
    const colors = gen.colors.split(',').map((s) => s.trim()).filter(Boolean);
    const combos = (colors.length ? colors : ['']).flatMap((c) => (sizes.length ? sizes : ['']).map((s) => ({ size: s, color: c })));
    const existing = new Set(p.variants.map((v) => `${v.size}|${v.color}`));
    const add = combos.filter((c) => !existing.has(`${c.size}|${c.color}`)).map((c) => ({
      ...c, fabric: gen.fabric, costPrice: gen.costPrice, mrp: gen.mrp, sellingPrice: gen.sellingPrice || gen.mrp, gstRate: gen.gstRate,
      lowStockThreshold: gen.lowStockThreshold, openingStock: gen.openingStock, active: true,
    }));
    if (!add.length) return toast('All those size/colour combinations already exist', 'error');
    setP({ ...p, variants: [...p.variants, ...add] });
  };

  // Next design code with the template's prefix that no product uses yet, e.g. GR-1709 → GR-1710 if taken
  const freeCode = async (code) => {
    const m = /^(.*?)(\d+)$/.exec(code || '');
    if (!m) return code || '';
    const taken = new Set((await api.get('/products?includeInactive=1&q=' + encodeURIComponent(m[1]))).map((x) => String(x.designCode || '').toUpperCase()));
    let n = Number(m[2]);
    if (!taken.has(code.toUpperCase())) return code;
    // taken: also step over codes that belong to other catalogue items
    (templates || []).forEach((t) => taken.add(String(t.designCode || '').toUpperCase()));
    while (taken.has(`${m[1]}${n}`.toUpperCase())) n++;
    return `${m[1]}${String(n).padStart(m[2].length, '0')}`;
  };
  const applyTemplate = async (i) => {
    setTpl(i);
    const t = templates?.[Number(i)];
    if (!t) return;
    const g = String(t.gst || 'BAND').toUpperCase().replace('%', '');
    const band = g === 'BAND';
    const unit = String(t.unit || 'PCS').toUpperCase().startsWith('M') ? 'MTR' : 'PCS';
    setP((cur) => ({ ...cur, name: t.name, category: t.category, hsnCode: t.hsnCode, gstRule: band ? 'APPAREL' : 'FIXED', unit,
      description: t.notes || cur.description, brand: t.brand || cur.brand }));
    setGen((cur) => ({ ...cur, sizes: t.sizes || '', colors: t.colours || '', gstRate: band ? 5 : Number(g) || 5 }));
    const code = await freeCode(t.designCode);
    setP((cur) => ({ ...cur, designCode: code }));
    toast(`Filled from “${t.name}”. Add prices, check sizes and colours, then click + Add variants`);
  };
  const groups = (templates || []).reduce((m, t, i) => { (m[t.category] ||= []).push([i, t]); return m; }, {});

  const save = async () => {
    setBusy(true);
    try {
      if (id) await api.put('/products/' + id, p); else await api.post('/products', p);
      toast('Product saved'); nav('/products');
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };

  const apparel = p.gstRule === 'APPAREL';
  return (
    <div className="max-w-6xl">
      <PageHeader title={id ? `Edit — ${p.name}` : 'New product'} actions={<>
        <button className="btn-ghost" onClick={() => nav('/products')}>Cancel</button>
        <button className="btn-primary" disabled={busy} onClick={save}>Save product</button>
      </>} />
      {!id && templates?.length > 0 && (
        <div className="card mb-4 flex flex-wrap items-end gap-3 bg-brand-50/40 p-4">
          <Field label="Start from a template (optional)" className="min-w-[16rem] flex-1" hint="Fills category, design code, HSN, GST and sizes for common items; you add the prices">
            <select className="input" value={tpl} onChange={(e) => applyTemplate(e.target.value)}>
              <option value="">Choose a product type… (gents, ladies, girls, boys, baby, inners, nightwear, dhoti)</option>
              {Object.entries(groups).map(([cat, list]) => (
                <optgroup key={cat} label={cat}>{list.map(([i, t]) => <option key={i} value={i}>{t.name}</option>)}</optgroup>
              ))}
            </select>
          </Field>
        </div>
      )}
      <div className="card grid gap-4 p-4 md:grid-cols-3">
        <Field label="Product name" className="md:col-span-2"><input className="input" value={p.name} onChange={set('name')} placeholder="e.g. Anarkali Kurti Set with Dupatta" /></Field>
        <Field label="Category"><input className="input" list="cats" value={p.category} onChange={set('category')} placeholder="Kurti, Saree, Lehenga…" />
          <datalist id="cats">{(cats || []).map((c) => <option key={c.category} value={c.category} />)}</datalist></Field>
        <Field label="Design / style code"><input className="input" value={p.designCode || ''} onChange={set('designCode')} placeholder="AN-101" /></Field>
        <Field label="Brand / supplier"><input className="input" value={p.brand || ''} onChange={set('brand')} /></Field>
        <Field label="HSN code"><input className="input" list="hsn" value={p.hsnCode} onChange={set('hsnCode')} />
          <datalist id="hsn">{HSN.map(([c, d]) => <option key={c} value={c}>{d}</option>)}</datalist></Field>
        <Field label="GST method" className="md:col-span-2" hint={apparel
          ? `Ready-made apparel & footwear: ${settings.apparelLowRate}% when the price per piece is up to ₹${settings.apparelThreshold}, ${settings.apparelHighRate}% above — worked out per item after discount.`
          : 'Fixed slab per variant (sarees / fabric 5%, imitation jewellery 3%, etc.).'}>
          <select className="input" value={p.gstRule} onChange={set('gstRule')}>
            <option value="APPAREL" disabled={p.unit === 'MTR'}>Apparel / footwear — rate by price band</option>
            <option value="FIXED">Fixed GST slab</option>
          </select>
        </Field>
        <Field label="Sold by" hint={p.unit === 'MTR' ? 'Fabric cut from a roll: prices are per metre and stock is in metres (e.g. 1.25 m).' : 'Each piece is sold whole.'}>
          <select className="input" value={p.unit || 'PCS'} onChange={(e) => {
            const unit = e.target.value;
            setP({ ...p, unit, gstRule: unit === 'MTR' ? 'FIXED' : p.gstRule });
            if (unit === 'MTR' && !p.variants.length) setGen({ ...gen, sizes: '', gstRate: 5, lowStockThreshold: 5 });
          }}>
            <option value="PCS">Pieces</option><option value="MTR">Metres (fabric)</option>
          </select>
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={p.active} onChange={set('active')} /> Active (visible in billing)</label>
      </div>

      <div className="card mt-4 p-4">
        <div className="mb-3 font-semibold">Generate variants</div>
        <div className="grid gap-3 md:grid-cols-4">
          <Field label={p.unit === 'MTR' ? 'Sizes (leave empty for fabric)' : 'Sizes (comma separated)'} className="md:col-span-2" hint={<span className="flex flex-wrap gap-1">{SIZE_PRESETS.map(([l, v]) => <button key={l} type="button" className="btn-ghost btn-sm" onClick={() => setGen({ ...gen, sizes: v })}>{l}</button>)}</span>}>
            <input className="input" value={gen.sizes} onChange={(e) => setGen({ ...gen, sizes: e.target.value })} /></Field>
          <Field label="Colours" className="md:col-span-2"><input className="input" value={gen.colors} onChange={(e) => setGen({ ...gen, colors: e.target.value })} placeholder="Rani Pink, Teal" /></Field>
          <Field label="Fabric"><input className="input" value={gen.fabric} onChange={(e) => setGen({ ...gen, fabric: e.target.value })} /></Field>
          <Field label={p.unit === 'MTR' ? 'Cost per metre' : 'Cost price'}><input className="input num" value={gen.costPrice} onChange={(e) => setGen({ ...gen, costPrice: e.target.value })} /></Field>
          <Field label={p.unit === 'MTR' ? 'MRP per metre' : 'MRP'}><input className="input num" value={gen.mrp} onChange={(e) => setGen({ ...gen, mrp: e.target.value })} /></Field>
          <Field label={p.unit === 'MTR' ? 'Selling price per metre' : 'Selling price'}><input className="input num" value={gen.sellingPrice} onChange={(e) => setGen({ ...gen, sellingPrice: e.target.value })} placeholder="= MRP" /></Field>
          {!apparel && <Field label="GST slab %"><select className="input" value={gen.gstRate} onChange={(e) => setGen({ ...gen, gstRate: Number(e.target.value) })}>{SLABS.map((s) => <option key={s}>{s}</option>)}</select></Field>}
          <Field label={p.unit === 'MTR' ? 'Low-stock alert at (m)' : 'Low-stock alert at'}><input className="input num" value={gen.lowStockThreshold} onChange={(e) => setGen({ ...gen, lowStockThreshold: e.target.value })} /></Field>
          <Field label={p.unit === 'MTR' ? 'Metres on each roll' : 'Opening stock each'}><input className="input num" value={gen.openingStock} onChange={(e) => setGen({ ...gen, openingStock: e.target.value })} /></Field>
          <div className="flex items-end"><button className="btn-accent w-full" onClick={generate}>+ Add variants</button></div>
        </div>
      </div>

      <div className="card mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-stone-200 bg-stone-50"><tr>
            <th className="th">Size</th><th className="th">Colour</th><th className="th">Fabric</th><th className="th">Cost</th><th className="th">MRP</th><th className="th">Selling</th>
            {!apparel && <th className="th">GST %</th>}<th className="th">Low at</th><th className="th">Stock</th><th className="th">SKU / Barcode</th><th className="th">Active</th><th className="th" />
          </tr></thead>
          <tbody className="divide-y divide-stone-100">{p.variants.map((v, i) => (
            <tr key={v.id || 'n' + i}>
              {['size', 'color', 'fabric'].map((k) => <td key={k} className="td"><input className="input py-1" value={v[k] || ''} onChange={(e) => setV(i, k, e.target.value)} /></td>)}
              {['costPrice', 'mrp', 'sellingPrice'].map((k) => <td key={k} className="td"><input className="input num w-24 py-1" value={v[k] ?? ''} onChange={(e) => setV(i, k, e.target.value)} /></td>)}
              {!apparel && <td className="td"><select className="input w-20 py-1" value={v.gstRate} onChange={(e) => setV(i, 'gstRate', Number(e.target.value))}>{SLABS.map((s) => <option key={s}>{s}</option>)}</select></td>}
              <td className="td"><input className="input num w-16 py-1" value={v.lowStockThreshold ?? 2} onChange={(e) => setV(i, 'lowStockThreshold', e.target.value)} /></td>
              <td className="td">{v.id ? <span className="num" title="Change stock from Inventory">{v.stock}</span> : <input className="input num w-16 py-1" value={v.openingStock ?? 0} onChange={(e) => setV(i, 'openingStock', e.target.value)} />}</td>
              <td className="td font-mono text-[11px] text-stone-500">{v.id ? <>{v.sku}<br />{v.barcode}</> : 'auto'}</td>
              <td className="td text-center"><input type="checkbox" checked={v.active !== false} onChange={(e) => setV(i, 'active', e.target.checked)} /></td>
              <td className="td">{!v.id && <button className="text-stone-400 hover:text-red-600" onClick={() => setP({ ...p, variants: p.variants.filter((_, j) => j !== i) })}>✕</button>}</td>
            </tr>
          ))}</tbody>
        </table>
        {!p.variants.length && <p className="p-6 text-center text-sm text-stone-500">Use “Generate variants” above to create size × colour combinations.</p>}
      </div>
      {apparel && p.variants.length > 0 && <p className="mt-2 text-xs text-stone-500">GST for apparel is decided at billing from the actual price per piece, so a discount can move an item into the lower slab.</p>}
    </div>
  );
}
