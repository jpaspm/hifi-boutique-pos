import { useState } from 'react';
import { api, qs } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { usePrint } from '../lib/print.jsx';
import { downloadCSV, fmtDate, fmtDateTime, fmtQty, inr, isoDaysAgo, todayISO, useLoad } from '../lib/util.js';
import { ZReport80 } from '../print/Templates.jsx';
import { Empty, Field, PageHeader, Stat, Tabs, useToast } from '../components/ui.jsx';

export default function Reports() {
  const [tab, setTab] = useState('z');
  return (
    <div>
      <PageHeader title="Reports & day end" />
      <Tabs value={tab} onChange={setTab} tabs={[['z', 'Z-report / day closing'], ['margin', 'Profit margin'], ['dead', 'Slow-moving stock']]} />
      {tab === 'z' && <ZReport />}
      {tab === 'margin' && <Margin />}
      {tab === 'dead' && <DeadStock />}
    </div>
  );
}

const PAY_LABEL = { CASH: 'Cash', UPI: 'UPI', CARD: 'Card', CREDIT_NOTE: 'Credit note', ADVANCE: 'Customer advance', LOYALTY: 'Loyalty points', KHATA: 'Khata (credit)' };

function ZReport() {
  const { settings } = useAuth();
  const print = usePrint();
  const toast = useToast();
  const [date, setDate] = useState(todayISO());
  const [z, reload] = useLoad(() => api.get('/reports/z?date=' + date), [date]);
  const [opening, setOpening] = useState('');
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  if (!z) return <p className="text-stone-500">Loading…</p>;
  const t = z.totals;
  const open = opening === '' ? (z.closing?.opening_cash ?? z.cash.suggestedOpening) : Number(opening);
  const expected = Number(open) + z.cash.sales + z.cash.ledger;
  const diff = counted === '' ? null : Number(counted) - expected;

  const close = async () => {
    try {
      const c = await api.post('/reports/z/close', { date, openingCash: open, countedCash: counted, notes });
      toast('Day closed'); reload();
      print(<ZReport80 z={z} s={settings} closing={c} />, { size: '80mm auto', margin: '0 4mm' });
    } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Business date"><input type="date" className="input w-44" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <button className="btn-ghost" onClick={() => print(<ZReport80 z={z} s={settings} closing={z.closing} />, { size: '80mm auto', margin: '0 4mm' })}>🖨 Print Z-report (80mm)</button>
        <button className="btn-ghost" onClick={() => downloadCSV(`hsn-summary-${date}.csv`, z.hsn)}>⬇ HSN summary CSV</button>
        {z.closing && <span className="text-sm text-emerald-700">✓ Closed {fmtDateTime(z.closing.created_at)}</span>}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Net sales" value={inr(t.net_sales)} sub={`${t.sale_count} bills · qty ${Math.round(t.sold * 100) / 100}`} />
        <Stat label="Returns / exchanges" value={inr(t.returns_net)} sub={`${t.return_count} docs · qty ${Math.round(t.returned * 100) / 100} back`} />
        <Stat label="Discounts given" value={inr(t.discounts)} />
        <Stat label="GST collected" value={inr(t.cgst + t.sgst + t.igst)} sub={`CGST ${inr(t.cgst)} · SGST ${inr(t.sgst)} · IGST ${inr(t.igst)}`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <div className="mb-2 font-semibold">Payment modes</div>
          <table className="w-full text-sm"><tbody className="divide-y divide-stone-100">
            {z.payments.map((p) => <tr key={p.mode}><td className="td">{PAY_LABEL[p.mode]} <span className="text-xs text-stone-500">({p.count})</span></td><td className="td num text-right font-medium">{inr(p.amount)}</td></tr>)}
            {z.ledger.map((l) => <tr key={l.mode + l.entry_type} className="text-stone-600"><td className="td">{l.entry_type.replace(/_/g, ' ').toLowerCase()} · {l.mode}</td><td className="td num text-right">{inr(l.amount)}</td></tr>)}
          </tbody></table>
          {!z.payments.length && <Empty>No sales on this date.</Empty>}
          <div className="mt-3 text-xs text-stone-500">Voided bills: {z.voids.count} ({inr(z.voids.amount)}) · By cashier: {z.byCashier.map((c) => `${c.name} ${inr(c.amount)}`).join(', ') || '—'}</div>
        </div>
        <div className="card p-4">
          <div className="mb-2 font-semibold">Cash drawer reconciliation</div>
          <div className="space-y-2 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Opening float (₹)"><input className="input num" value={opening === '' ? open : opening} onChange={(e) => setOpening(e.target.value)} /></Field>
              <Field label="Counted cash (₹)"><input className="input num" value={counted} onChange={(e) => setCounted(e.target.value)} placeholder={z.closing ? String(z.closing.counted_cash) : ''} /></Field>
            </div>
            <div className="flex justify-between"><span>Cash sales (net of refunds)</span><span className="num">{inr(z.cash.sales)}</span></div>
            <div className="flex justify-between"><span>Cash advances / khata received</span><span className="num">{inr(z.cash.ledger)}</span></div>
            <div className="flex justify-between border-t border-stone-200 pt-1 font-semibold"><span>Expected in drawer</span><span className="num">{inr(expected)}</span></div>
            {diff !== null && <div className={`flex justify-between font-semibold ${Math.abs(diff) < 1 ? 'text-emerald-700' : 'text-red-600'}`}><span>{diff >= 0 ? 'Excess' : 'Short'}</span><span className="num">{inr(Math.abs(diff))}</span></div>}
            <Field label="Notes"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            <button className="btn-primary w-full" disabled={counted === ''} onClick={close}>{z.closing ? 'Re-close day & print' : 'Close day & print Z-report'}</button>
          </div>
        </div>
      </div>
      <div className="card overflow-x-auto p-4">
        <div className="mb-2 font-semibold">HSN-wise summary (for GSTR-1)</div>
        <table className="w-full text-sm">
          <thead className="border-b border-stone-200"><tr><th className="th">HSN</th><th className="th text-right">GST %</th><th className="th text-right">Qty</th><th className="th text-right">Taxable</th><th className="th text-right">CGST</th><th className="th text-right">SGST</th><th className="th text-right">IGST</th><th className="th text-right">Total</th></tr></thead>
          <tbody className="divide-y divide-stone-100">{z.hsn.map((h) => (
            <tr key={h.hsn + h.rate}><td className="td font-mono">{h.hsn}</td><td className="td num text-right">{h.rate}</td><td className="td num text-right">{h.qty}</td><td className="td num text-right">{inr(h.taxable)}</td>
              <td className="td num text-right">{inr(h.cgst)}</td><td className="td num text-right">{inr(h.sgst)}</td><td className="td num text-right">{inr(h.igst)}</td><td className="td num text-right font-medium">{inr(h.total)}</td></tr>))}</tbody>
        </table>
      </div>
    </div>
  );
}

function Margin() {
  const [r, setR] = useState({ from: isoDaysAgo(29), to: todayISO() });
  const [d] = useLoad(() => api.get('/reports/margin' + qs(r)), [r.from, r.to]);
  const tot = (d?.rows || []).reduce((a, x) => ({ revenue: a.revenue + x.revenue, cost: a.cost + x.cost }), { revenue: 0, cost: 0 });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="From"><input type="date" className="input" value={r.from} onChange={(e) => setR({ ...r, from: e.target.value })} /></Field>
        <Field label="To"><input type="date" className="input" value={r.to} onChange={(e) => setR({ ...r, to: e.target.value })} /></Field>
        <button className="btn-ghost" onClick={() => downloadCSV(`margin-${r.from}-to-${r.to}.csv`, d?.rows)}>⬇ CSV</button>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Revenue (ex-GST)" value={inr(tot.revenue)} /><Stat label="Cost of goods" value={inr(tot.cost)} />
        <Stat label="Gross margin" value={inr(tot.revenue - tot.cost)} sub={tot.revenue ? `${((1 - tot.cost / tot.revenue) * 100).toFixed(1)}%` : ''} />
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">Item</th><th className="th text-right">Net qty</th><th className="th text-right">Revenue</th><th className="th text-right">Cost</th><th className="th text-right">Margin</th><th className="th text-right">%</th></tr></thead>
          <tbody className="divide-y divide-stone-100">{(d?.rows || []).map((x) => (
            <tr key={x.variant_id}><td className="td">{x.product_name}<div className="text-xs text-stone-500">{[x.size, x.color].filter(Boolean).join(' / ')} · {x.sku}</div></td>
              <td className="td num text-right">{fmtQty(x.qty, x.unit)}</td><td className="td num text-right">{inr(x.revenue)}</td><td className="td num text-right">{inr(x.cost)}</td>
              <td className="td num text-right font-medium">{inr(x.margin)}</td><td className={`td num text-right ${x.margin_pct < 20 ? 'text-red-600' : ''}`}>{x.margin_pct}%</td></tr>))}</tbody>
        </table>
        {d && !d.rows.length && <Empty>No sales in this period.</Empty>}
      </div>
    </div>
  );
}

function DeadStock() {
  const [days, setDays] = useState(60);
  const [rows] = useLoad(() => api.get('/reports/dead-stock?days=' + days), [days]);
  const value = (rows || []).reduce((a, r) => a + Number(r.stock_value), 0);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Not sold in the last"><select className="input w-40" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[30, 60, 90, 180].map((d) => <option key={d} value={d}>{d} days</option>)}</select></Field>
        <button className="btn-ghost" onClick={() => downloadCSV(`slow-moving-${days}d.csv`, rows)}>⬇ CSV</button>
        <div className="ml-auto text-right text-sm"><div className="text-stone-500">Stock value at cost</div><div className="num text-lg font-bold">{inr(value)}</div></div>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">Item</th><th className="th text-right">Stock</th><th className="th text-right">Value (cost)</th><th className="th">Last sold</th><th className="th text-right">Days idle</th></tr></thead>
          <tbody className="divide-y divide-stone-100">{(rows || []).map((r) => (
            <tr key={r.id}><td className="td">{r.product_name}<div className="text-xs text-stone-500">{r.category} · {[r.size, r.color].filter(Boolean).join(' / ')} · {r.sku}</div></td>
              <td className="td num text-right">{fmtQty(r.stock, r.unit)}</td><td className="td num text-right">{inr(r.stock_value)}</td><td className="td">{r.last_sold ? fmtDate(r.last_sold) : <span className="text-stone-400">never</span>}</td>
              <td className="td num text-right font-medium">{r.days_idle}</td></tr>))}</tbody>
        </table>
        {rows && !rows.length && <Empty>Nothing slow-moving. 👏</Empty>}
      </div>
    </div>
  );
}
