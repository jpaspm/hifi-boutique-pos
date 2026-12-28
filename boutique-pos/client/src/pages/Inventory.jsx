import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { fmtDate, fmtDateTime, fmtQty, inr, todayISO, useLoad } from '../lib/util.js';
import VariantSearch from '../components/VariantSearch.jsx';
import { Badge, Empty, Field, PageHeader, Tabs, useToast } from '../components/ui.jsx';

export default function Inventory() {
  const [tab, setTab] = useState('low');
  return (
    <div>
      <PageHeader title="Inventory" sub="Stock inward, adjustments with reasons, and full movement history" />
      <Tabs value={tab} onChange={setTab} tabs={[['low', 'Low stock'], ['inward', 'Stock inward'], ['adjust', 'Adjust stock'], ['moves', 'Movements'], ['purchases', 'Purchase log']]} />
      {tab === 'low' && <LowStock />}
      {tab === 'inward' && <Inward onDone={() => setTab('purchases')} />}
      {tab === 'adjust' && <Adjust />}
      {tab === 'moves' && <Movements />}
      {tab === 'purchases' && <Purchases />}
    </div>
  );
}

function LowStock() {
  const [rows] = useLoad(() => api.get('/reports/low-stock'));
  const nav = useNavigate();
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">Item</th><th className="th">SKU</th><th className="th text-right">Alert at</th><th className="th text-right">In stock</th></tr></thead>
        <tbody className="divide-y divide-stone-100">{(rows || []).map((r) => (
          <tr key={r.id}><td className="td">{r.product_name}<div className="text-xs text-stone-500">{r.category} · {[r.size, r.color].filter(Boolean).join(' / ')}</div></td>
            <td className="td font-mono text-xs">{r.sku}</td><td className="td num text-right">{r.low_stock_threshold}</td>
            <td className="td text-right"><Badge color={r.stock <= 0 ? 'red' : 'amber'}>{fmtQty(r.stock, r.unit)}</Badge></td></tr>))}</tbody>
      </table>
      {rows && !rows.length && <Empty>Everything is above its alert level. 🎉</Empty>}
      {rows?.length > 0 && <div className="border-t border-stone-100 p-3"><button className="btn-ghost btn-sm" onClick={() => nav('/labels', { state: { variantIds: rows.map((r) => r.id) } })}>🏷 Open these in label printing</button></div>}
    </div>
  );
}

function Inward({ onDone }) {
  const toast = useToast();
  const nav = useNavigate();
  const [printLabels, setPrintLabels] = useState(true);
  const [head, setHead] = useState({ supplier: '', billNo: '', billDate: todayISO(), notes: '' });
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const add = (v, qty = 1) => setItems((xs) => {
    const i = xs.findIndex((x) => x.variantId === v.variantId);
    if (i >= 0) return xs.map((x, j) => (j === i ? { ...x, qty: Number(x.qty) + qty } : x));
    return [...xs, { variantId: v.variantId, label: `${v.productName} — ${[v.size, v.color].filter(Boolean).join(' / ')}`, sku: v.sku, stock: v.stock, unit: v.unit || 'PCS', qty, costPrice: '' }];
  });
  const total = items.reduce((a, i) => a + Number(i.qty || 0) * Number(i.costPrice || 0), 0);
  const save = async () => {
    setBusy(true);
    try {
      await api.post('/inventory/inward', { ...head, items });
      toast(`Stock added — ${items.length} item${items.length > 1 ? 's' : ''}`);
      if (printLabels) {
        // One label per piece received (a fabric roll gets one label)
        const copies = Object.fromEntries(items.map((it) => [it.variantId, it.unit === 'MTR' ? 1 : Math.max(0, Math.round(Number(it.qty) || 0))]));
        nav('/labels', { state: { variantIds: items.map((it) => it.variantId), copies } });
        return;
      }
      setItems([]); onDone();
    }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <div className="card grid gap-3 p-4 md:grid-cols-4">
        <Field label="Supplier"><input className="input" value={head.supplier} onChange={(e) => setHead({ ...head, supplier: e.target.value })} /></Field>
        <Field label="Supplier bill no"><input className="input" value={head.billNo} onChange={(e) => setHead({ ...head, billNo: e.target.value })} /></Field>
        <Field label="Bill date"><input type="date" className="input" value={head.billDate} onChange={(e) => setHead({ ...head, billDate: e.target.value })} /></Field>
        <Field label="Notes"><input className="input" value={head.notes} onChange={(e) => setHead({ ...head, notes: e.target.value })} /></Field>
      </div>
      <div className="card p-4">
        <VariantSearch onPick={add} placeholder="Scan each piece, or search and pick a variant (repeat scans add quantity)" />
        {items.length > 0 && (
          <table className="mt-3 w-full text-sm">
            <thead><tr><th className="th">Item</th><th className="th text-right">Now</th><th className="th">Qty in</th><th className="th">Cost / pc</th><th className="th text-right">Value</th><th className="th" /></tr></thead>
            <tbody className="divide-y divide-stone-100">{items.map((it, i) => (
              <tr key={it.variantId}>
                <td className="td">{it.label}<div className="font-mono text-xs text-stone-500">{it.sku}</div></td>
                <td className="td num text-right text-stone-500">{fmtQty(it.stock, it.unit)}</td>
                <td className="td"><input className="input num w-20 py-1" value={it.qty} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, qty: e.target.value.replace(it.unit === 'MTR' ? /[^\d.]/g : /\D/g, '') } : x)))} />{it.unit === 'MTR' && <span className="ml-1 text-xs text-stone-500">m</span>}</td>
                <td className="td"><input className="input num w-24 py-1" placeholder="keep" value={it.costPrice} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, costPrice: e.target.value } : x)))} /></td>
                <td className="td num text-right">{inr(Number(it.qty) * Number(it.costPrice || 0))}</td>
                <td className="td"><button className="text-stone-400 hover:text-red-600" onClick={() => setItems(items.filter((_, j) => j !== i))}>✕</button></td>
              </tr>))}</tbody>
          </table>
        )}
        <div className="mt-3 flex items-center justify-end gap-4">
          <label className="mr-auto flex items-center gap-2 text-sm"><input type="checkbox" checked={printLabels} onChange={(e) => setPrintLabels(e.target.checked)} /> Print labels for the pieces received</label>
          <span className="text-sm">Purchase value <b className="num">{inr(total)}</b></span>
          <button className="btn-primary" disabled={!items.length || busy} onClick={save}>Save inward entry</button>
        </div>
        <p className="mt-2 text-xs text-stone-500">Entering a cost updates the variant's cost price (used for margin reports). With “Print labels” ticked, the label screen opens with one label per piece received, so you print exactly what you need.</p>
      </div>
    </div>
  );
}

function Adjust() {
  const toast = useToast();
  const [v, setV] = useState(null);
  const [f, setF] = useState({ qtyChange: '', reason: 'DAMAGED', note: '' });
  const save = async () => {
    try {
      const r = await api.post('/inventory/adjust', { variantId: v.variantId, ...f });
      toast(`Stock for ${v.sku} is now ${fmtQty(r.stock, v.unit)}`); setV(null); setF({ qtyChange: '', reason: 'DAMAGED', note: '' });
    } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <div className="card max-w-2xl space-y-3 p-4">
      <VariantSearch onPick={setV} placeholder="Scan or search the item to adjust" />
      {v && <>
        <div className="rounded-lg bg-stone-50 p-3 text-sm"><b>{v.productName}</b> — {[v.size, v.color].filter(Boolean).join(' / ')} · {v.sku} · <b>{fmtQty(v.stock, v.unit)}</b> in stock</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Change (+ / −)" hint="e.g. -1 for a damaged piece"><input autoFocus className="input num" value={f.qtyChange} onChange={(e) => setF({ ...f, qtyChange: e.target.value })} /></Field>
          <Field label="Reason"><select className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })}>
            <option value="DAMAGED">Damaged</option><option value="MISPLACED">Misplaced / lost</option><option value="AUDIT_CORRECTION">Audit correction</option><option value="FOUND">Found</option><option value="OTHER">Other</option>
          </select></Field>
          <Field label="Note"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        </div>
        <button className="btn-primary" disabled={!Number(f.qtyChange)} onClick={save}>Save adjustment</button>
      </>}
    </div>
  );
}

const MOVE_COLOR = { SALE: 'blue', RETURN: 'amber', INWARD: 'green', OPENING: 'stone', ADJUSTMENT: 'red', VOID: 'brand' };
function Movements() {
  const [type, setType] = useState('');
  const [rows] = useLoad(() => api.get('/inventory/movements' + (type ? '?type=' + type : '')), [type]);
  return (
    <div>
      <select className="input mb-3 w-48" value={type} onChange={(e) => setType(e.target.value)}>
        <option value="">All movements</option>{Object.keys(MOVE_COLOR).map((t) => <option key={t}>{t}</option>)}
      </select>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">When</th><th className="th">Item</th><th className="th">Type</th><th className="th text-right">Change</th><th className="th text-right">After</th><th className="th">Reason / note</th><th className="th">By</th></tr></thead>
          <tbody className="divide-y divide-stone-100">{(rows || []).map((m) => (
            <tr key={m.id}><td className="td whitespace-nowrap text-stone-500">{fmtDateTime(m.created_at)}</td>
              <td className="td">{m.product_name}<div className="text-xs text-stone-500">{[m.size, m.color].filter(Boolean).join(' / ')} · {m.sku}</div></td>
              <td className="td"><Badge color={MOVE_COLOR[m.move_type]}>{m.move_type}</Badge></td>
              <td className={`td num text-right font-semibold ${m.qty_change < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{m.qty_change > 0 ? '+' : ''}{fmtQty(m.qty_change, m.unit)}</td>
              <td className="td num text-right">{fmtQty(m.stock_after, m.unit)}</td><td className="td text-xs">{[m.reason, m.note].filter(Boolean).join(' — ')}</td><td className="td text-xs">{m.user_name}</td></tr>))}</tbody>
        </table>
      </div>
    </div>
  );
}

function Purchases() {
  const [rows] = useLoad(() => api.get('/inventory/purchases'));
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">Entered</th><th className="th">Supplier</th><th className="th">Bill no</th><th className="th">Bill date</th><th className="th text-right">Units</th><th className="th text-right">Value</th><th className="th">By</th></tr></thead>
        <tbody className="divide-y divide-stone-100">{(rows || []).map((p) => (
          <tr key={p.id}><td className="td text-stone-500">{fmtDateTime(p.created_at)}</td><td className="td">{p.supplier}</td><td className="td">{p.bill_no}</td><td className="td">{fmtDate(p.bill_date)}</td>
            <td className="td num text-right">{p.units}</td><td className="td num text-right">{inr(p.total_cost)}</td><td className="td text-xs">{p.user_name}</td></tr>))}</tbody>
      </table>
      {rows && !rows.length && <Empty>No inward entries yet.</Empty>}
    </div>
  );
}
