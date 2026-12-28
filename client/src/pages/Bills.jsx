import { useState } from 'react';
import { api, qs } from '../lib/api.js';
import { fmtDateTime, inr, isoDaysAgo, todayISO, useDebounced, useLoad } from '../lib/util.js';
import BillView from '../components/BillView.jsx';
import { Badge, Empty, PageHeader } from '../components/ui.jsx';

export default function Bills() {
  const [f, setF] = useState({ from: isoDaysAgo(6), to: todayISO(), q: '', type: '' });
  const term = useDebounced(f.q, 250);
  const [rows] = useLoad(() => api.get('/sales' + qs({ ...f, q: term })), [f.from, f.to, f.type, term]);
  const [open, setOpen] = useState(null);
  const total = (rows || []).filter((r) => r.status === 'COMPLETED').reduce((a, r) => a + Number(r.grand_total), 0);
  return (
    <div>
      <PageHeader title="Bills" sub="Search, reprint, share on WhatsApp, void or return" />
      <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
        <label className="w-[calc(50%-0.375rem)] sm:w-40"><span className="label">From</span><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
        <label className="w-[calc(50%-0.375rem)] sm:w-40"><span className="label">To</span><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
        <label className="w-[calc(50%-0.375rem)] sm:w-40"><span className="label">Type</span>
          <select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            <option value="">All</option><option value="SALE">Sales</option><option value="RETURN">Returns</option><option value="EXCHANGE">Exchanges</option>
          </select></label>
        <label className="min-w-[220px] flex-1"><span className="label">Search</span><input className="input" placeholder="Bill no, customer name or mobile" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></label>
        <div className="ml-auto text-right text-sm"><div className="text-stone-500">Net total</div><div className="num text-lg font-bold">{inr(total)}</div></div>
      </div>
      <div className="card overflow-x-auto">
        <ul className="divide-y divide-stone-100 md:hidden">
          {(rows || []).map((r) => (
            <li key={r.id} className="flex items-center gap-3 p-3 active:bg-stone-50" onClick={() => setOpen(r.id)}>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{r.invoice_no} {r.doc_type !== 'SALE' && <Badge color="amber">{r.doc_type}</Badge>} {r.status === 'VOIDED' && <Badge color="red">VOID</Badge>}</div>
                <div className="truncate text-xs text-stone-500">{r.customer_name || 'Walk-in'}{r.customer_phone ? ` · ${r.customer_phone}` : ''}</div>
                <div className="text-xs text-stone-400">{fmtDateTime(r.created_at)} · {r.modes}</div>
              </div>
              <div className={`num text-right font-semibold ${r.status === 'VOIDED' ? 'text-stone-400 line-through' : ''}`}>{inr(r.grand_total)}</div>
            </li>
          ))}
        </ul>
        <table className="hidden w-full text-sm md:table">
          <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">Bill no</th><th className="th">Date</th><th className="th">Customer</th><th className="th">Payment</th><th className="th">Cashier</th><th className="th text-right">Amount</th></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {(rows || []).map((r) => (
              <tr key={r.id} className="cursor-pointer hover:bg-stone-50" onClick={() => setOpen(r.id)}>
                <td className="td font-medium">{r.invoice_no} {r.doc_type !== 'SALE' && <Badge color="amber">{r.doc_type}</Badge>} {r.status === 'VOIDED' && <Badge color="red">VOID</Badge>}</td>
                <td className="td text-stone-600">{fmtDateTime(r.created_at)}</td>
                <td className="td">{r.customer_name || <span className="text-stone-400">Walk-in</span>} <span className="text-xs text-stone-500">{r.customer_phone}</span></td>
                <td className="td text-xs">{r.modes}</td>
                <td className="td text-stone-600">{r.cashier}</td>
                <td className={`td num text-right font-semibold ${r.status === 'VOIDED' ? 'text-stone-400 line-through' : ''}`}>{inr(r.grand_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows && !rows.length && <Empty>No bills match.</Empty>}
      </div>
      {open && <BillView id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
