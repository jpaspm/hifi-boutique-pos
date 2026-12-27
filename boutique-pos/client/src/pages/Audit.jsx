import { useState } from 'react';
import { api, qs } from '../lib/api.js';
import { fmtDateTime, isoDaysAgo, todayISO, useLoad } from '../lib/util.js';
import { Badge, Empty, Field, PageHeader } from '../components/ui.jsx';

const ACTIONS = ['DISCOUNT', 'VOID', 'RETURN', 'STOCK_ADJUST', 'STOCK_INWARD', 'PRICE_CHANGE', 'PRODUCT_CREATE', 'PRODUCT_EDIT', 'KHATA', 'DAY_CLOSE', 'SETTINGS', 'USER_CREATE', 'USER_EDIT', 'LOGIN'];
const COLOR = { VOID: 'red', DISCOUNT: 'amber', STOCK_ADJUST: 'red', PRICE_CHANGE: 'amber', RETURN: 'blue', LOGIN: 'stone' };

function describe(a) {
  const d = a.details || {};
  switch (a.action) {
    case 'DISCOUNT': return `${d.invoiceNo}: ₹${d.discountTotal} off (max ${d.maxPct}%)${d.approvedBy ? ` · approved by user #${d.approvedBy}` : ''}`;
    case 'VOID': return `${d.invoiceNo} (₹${d.amount}) — ${d.reason}`;
    case 'RETURN': return `${d.invoiceNo} against ${d.originalInvoice}, net ₹${d.net}${d.creditNote ? ` · ${d.creditNote}` : ''}`;
    case 'STOCK_ADJUST': return `Variant #${a.entity_id}: ${d.change > 0 ? '+' : ''}${d.change} (${d.reason}) → ${d.stockAfter}${d.note ? ` — ${d.note}` : ''}`;
    case 'STOCK_INWARD': return `${d.supplier || 'Supplier'} ${d.billNo || ''}: ${d.lines} lines, ₹${d.total}`;
    case 'PRICE_CHANGE': return `Variant #${a.entity_id}: MRP ${d.before?.mrp}→${d.after?.mrp}, SP ${d.before?.selling_price}→${d.after?.sellingPrice}, cost ${d.before?.cost_price}→${d.after?.costPrice}`;
    case 'DAY_CLOSE': return `${d.date}: expected ₹${d.expected}, counted ₹${d.counted}, diff ₹${d.difference}`;
    case 'KHATA': return `${d.type} ₹${d.amount} via ${d.payMode}${d.note ? ` — ${d.note}` : ''}`;
    default: return d && Object.keys(d).length ? JSON.stringify(d).slice(0, 160) : '';
  }
}

export default function Audit() {
  const [f, setF] = useState({ action: '', from: isoDaysAgo(6), to: todayISO() });
  const [rows] = useLoad(() => api.get('/audit' + qs(f)), [f.action, f.from, f.to]);
  return (
    <div>
      <PageHeader title="Audit log" sub="Every void, discount, return, stock edit and price change — with who and when" />
      <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
        <Field label="Action"><select className="input w-48" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })}><option value="">All</option>{ACTIONS.map((a) => <option key={a}>{a}</option>)}</select></Field>
        <Field label="From"><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
        <Field label="To"><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">When</th><th className="th">Staff</th><th className="th">Action</th><th className="th">Details</th></tr></thead>
          <tbody className="divide-y divide-stone-100">{(rows || []).map((a) => (
            <tr key={a.id}><td className="td whitespace-nowrap text-stone-500">{fmtDateTime(a.created_at)}</td><td className="td">{a.user_name} <span className="text-xs text-stone-400">#{a.user_id}</span></td>
              <td className="td"><Badge color={COLOR[a.action] || 'stone'}>{a.action}</Badge></td><td className="td text-xs">{describe(a)}</td></tr>))}</tbody>
        </table>
        {rows && !rows.length && <Empty>No entries.</Empty>}
      </div>
    </div>
  );
}
