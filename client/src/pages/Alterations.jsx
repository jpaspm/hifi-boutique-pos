import { useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate, todayISO, useLoad } from '../lib/util.js';
import { Badge, Empty, Field, Modal, PageHeader, useToast } from '../components/ui.jsx';

const STATUSES = [['PENDING', 'Pending', 'amber'], ['IN_PROGRESS', 'In progress', 'blue'], ['READY', 'Ready for pickup', 'green'], ['DELIVERED', 'Delivered', 'stone']];

export default function Alterations() {
  const { settings } = useAuth();
  const [filter, setFilter] = useState('OPEN');
  const [rows, reload] = useLoad(() => api.get('/alterations?status=' + filter), [filter]);
  const [adding, setAdding] = useState(false);
  const toast = useToast();
  const setStatus = async (a, status) => {
    await api.put('/alterations/' + a.id, { status });
    toast(`Marked ${STATUSES.find((s) => s[0] === status)[1].toLowerCase()}`);
    reload();
  };
  const today = todayISO();
  const waReady = (a) => `https://wa.me/91${a.customer_phone}?text=${encodeURIComponent(`Hello ${a.customer_name}, your ${a.item_desc} alteration is ready for pickup at ${settings.storeName}. Bill: ${a.invoice_no || '-'}. Thank you!`)}`;
  return (
    <div>
      <PageHeader title="Alteration & custom orders" sub="Tailoring jobs tagged on bills — track until delivery"
        actions={<button className="btn-primary" onClick={() => setAdding(true)}>+ New job</button>} />
      <div className="mb-3 inline-flex flex-wrap gap-1 rounded-xl bg-stone-200/70 p-1">
        {[['OPEN', 'Open'], ...STATUSES.map(([k, l]) => [k, l])].map(([k, l]) => <button key={k} className={`tab ${filter === k ? 'tab-active' : ''}`} onClick={() => setFilter(k)}>{l}</button>)}
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">Due</th><th className="th">Item & work</th><th className="th">Customer</th><th className="th">Bill</th><th className="th">Status</th><th className="th" /></tr></thead>
          <tbody className="divide-y divide-stone-100">{(rows || []).map((a) => {
            const late = a.status !== 'DELIVERED' && a.due_date && a.due_date < today;
            const st = STATUSES.find((s) => s[0] === a.status);
            return (
              <tr key={a.id}>
                <td className={`td whitespace-nowrap ${late ? 'font-semibold text-red-600' : ''}`}>{fmtDate(a.due_date) || '—'}{late && <div className="text-[10px]">OVERDUE</div>}</td>
                <td className="td"><div className="font-medium">{a.item_desc}</div><div className="text-xs text-stone-600">{a.notes}</div></td>
                <td className="td">{a.customer_name || '—'}<div className="text-xs text-stone-500">{a.customer_phone}</div></td>
                <td className="td text-xs">{a.invoice_no}</td>
                <td className="td"><Badge color={st[2]}>{st[1]}</Badge></td>
                <td className="td whitespace-nowrap text-right">
                  <select className="input inline-block w-auto py-1 text-xs" value={a.status} onChange={(e) => setStatus(a, e.target.value)}>
                    {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  {a.status === 'READY' && a.customer_phone && <a className="btn-ghost btn-sm ml-2" href={waReady(a)} target="_blank" rel="noreferrer">💬 Notify</a>}
                </td>
              </tr>
            );
          })}</tbody>
        </table>
        {rows && !rows.length && <Empty>No alteration jobs here.</Empty>}
      </div>
      {adding && <NewJob onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />}
    </div>
  );
}

function NewJob({ onClose, onSaved }) {
  const [f, setF] = useState({ phone: '', itemDesc: '', notes: '', dueDate: '' });
  const toast = useToast();
  const save = async () => {
    try {
      let customerId = null;
      if (f.phone) customerId = (await api.get('/customers/phone/' + f.phone)).id;
      await api.post('/alterations', { ...f, customerId });
      onSaved();
    } catch (e) { toast(e.status === 404 ? 'Customer not found — add them in Customers first' : e.message, 'error'); }
  };
  return (
    <Modal title="New alteration / custom order" onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!f.itemDesc || !f.notes} onClick={save}>Save</button></>}>
      <div className="space-y-3">
        <Field label="Customer mobile"><input className="input" maxLength={10} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Item"><input className="input" value={f.itemDesc} onChange={(e) => setF({ ...f, itemDesc: e.target.value })} placeholder="e.g. Customer's own saree — blouse stitching" /></Field>
        <Field label="Work / measurements"><textarea className="input" rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <Field label="Ready by"><input type="date" className="input" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></Field>
        <p className="text-xs text-stone-500">To take an advance for this job, open the customer and use “Receive advance”.</p>
      </div>
    </Modal>
  );
}
