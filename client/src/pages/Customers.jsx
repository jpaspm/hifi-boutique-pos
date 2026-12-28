import { useState } from 'react';
import { api } from '../lib/api.js';
import { fmtDate, fmtDateTime, inr, STATES, useDebounced, useLoad } from '../lib/util.js';
import { useAuth } from '../lib/auth.jsx';
import AddressFields, { placeLine } from '../components/AddressFields.jsx';
import BillView from '../components/BillView.jsx';
import { Badge, Empty, Field, Modal, PageHeader, Tabs, useToast } from '../components/ui.jsx';

export default function Customers() {
  const [q, setQ] = useState('');
  const term = useDebounced(q, 250);
  const [rows, reload] = useLoad(() => api.get('/customers?q=' + encodeURIComponent(term)), [term]);
  const [openId, setOpenId] = useState(null);
  const [edit, setEdit] = useState(null);
  return (
    <div>
      <PageHeader title="Customers & Khata" sub="Purchase history, sizes, loyalty, advances and pending dues"
        actions={<button className="btn-primary" onClick={() => setEdit({ phone: '', name: '', stateCode: '' })}>+ New customer</button>} />
      <input className="input mb-3 max-w-md" placeholder="Search by name, mobile, village or pincode" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="card overflow-x-auto">
        <ul className="divide-y divide-stone-100 md:hidden">
          {(rows || []).map((c) => (
            <li key={c.id} className="flex items-center gap-3 p-3 active:bg-stone-50" onClick={() => setOpenId(c.id)}>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{c.name}</div>
                <div className="text-xs text-stone-500">{c.phone}{c.area ? ` · ${c.area}` : ''}{c.preferred_sizes ? ` · size ${c.preferred_sizes}` : ''} · {c.bills} bill{Number(c.bills) === 1 ? '' : 's'}</div>
              </div>
              <div className="text-right text-xs">
                <div className="num text-sm font-semibold">{inr(c.lifetime_value)}</div>
                {Number(c.due_balance) > 0 && <div className="num font-semibold text-red-700">Due {inr(c.due_balance)}</div>}
                {Number(c.advance_balance) > 0 && <div className="num text-emerald-700">Adv {inr(c.advance_balance)}</div>}
              </div>
            </li>
          ))}
        </ul>
        <table className="hidden w-full text-sm md:table">
          <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">Customer</th><th className="th">Sizes</th><th className="th text-right">Bills</th><th className="th text-right">Lifetime</th><th className="th text-right">Points</th><th className="th text-right">Advance</th><th className="th text-right">Khata due</th><th className="th">Last visit</th></tr></thead>
          <tbody className="divide-y divide-stone-100">{(rows || []).map((c) => (
            <tr key={c.id} className="cursor-pointer hover:bg-stone-50" onClick={() => setOpenId(c.id)}>
              <td className="td"><div className="font-medium">{c.name}</div><div className="text-xs text-stone-500">{c.phone}{c.area ? ` · ${[c.area, c.district].filter(Boolean).join(', ')}` : ''}</div></td>
              <td className="td">{c.preferred_sizes}</td>
              <td className="td num text-right">{c.bills}</td>
              <td className="td num text-right">{inr(c.lifetime_value)}</td>
              <td className="td num text-right">{c.loyalty_points}</td>
              <td className="td num text-right text-emerald-700">{Number(c.advance_balance) ? inr(c.advance_balance) : '—'}</td>
              <td className="td num text-right font-semibold text-red-700">{Number(c.due_balance) ? inr(c.due_balance) : '—'}</td>
              <td className="td text-stone-500">{fmtDate(c.last_visit)}</td>
            </tr>))}
          </tbody>
        </table>
        {rows && !rows.length && <Empty>No customers yet.</Empty>}
      </div>
      {openId && <CustomerDetail id={openId} onClose={() => { setOpenId(null); reload(); }} onEdit={(c) => setEdit(c)} />}
      {edit && <CustomerForm c={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function CustomerForm({ c, onClose, onSaved }) {
  const toast = useToast();
  const { settings } = useAuth();
  const [f, setF] = useState({ phone: c.phone, name: c.name, email: c.email || '', stateCode: c.state_code || c.stateCode || settings?.stateCode || '', gstin: c.gstin || '', preferredSizes: c.preferred_sizes || '', notes: c.notes || '',
    address: c.address || '', area: c.area || '', district: c.district || '', pincode: c.pincode || '' });
  const save = async () => {
    try { c.id ? await api.put('/customers/' + c.id, f) : await api.post('/customers', f); toast('Saved'); onSaved(); }
    catch (e) { toast(e.message, 'error'); }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title={c.id ? 'Edit customer' : 'New customer'} onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>Save</button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mobile"><input className="input" inputMode="numeric" maxLength={10} value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Name"><input className="input" value={f.name} onChange={set('name')} /></Field>
        <div className="col-span-2"><span className="label">Address</span><AddressFields value={f} onChange={setF} /></div>
        <Field label="GSTIN (B2B)"><input className="input" value={f.gstin} onChange={set('gstin')} /></Field>
        <Field label="Email"><input className="input" value={f.email} onChange={set('email')} /></Field>
        <Field label="Preferred sizes"><input className="input" value={f.preferredSizes} onChange={set('preferredSizes')} placeholder="e.g. M kurti, 36 blouse" /></Field>
        <Field label="Notes" className="col-span-2"><textarea className="input" rows={2} value={f.notes} onChange={set('notes')} /></Field>
      </div>
    </Modal>
  );
}

const ENTRY_LABEL = {
  ADVANCE_IN: 'Advance received', ADVANCE_USED: 'Advance used on bill', ADVANCE_REFUND: 'Advance refunded', ADVANCE_CREDIT: 'Refund credited to account',
  KHATA_SALE: 'Credit sale (khata)', KHATA_PAYMENT: 'Khata payment received', LOYALTY_EARN: 'Points earned', LOYALTY_REDEEM: 'Points redeemed',
  LOYALTY_REVERSE: 'Points reversed (return)', VOID: 'Bill voided',
};

function CustomerDetail({ id, onClose, onEdit }) {
  const [c, reload] = useLoad(() => api.get('/customers/' + id), [id]);
  const [tab, setTab] = useState('bills');
  const [entry, setEntry] = useState(null);
  const [bill, setBill] = useState(null);
  const toast = useToast();
  if (!c) return null;
  const record = async () => {
    try { await api.post(`/customers/${id}/ledger`, entry); toast('Recorded'); setEntry(null); reload(); }
    catch (e) { toast(e.message, 'error'); }
  };
  return (
    <>
      <Modal title={c.name} onClose={onClose} size="xl" footer={<button className="btn-ghost" onClick={() => onEdit(c)}>Edit details</button>}>
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-stone-600">
          <span>📱 {c.phone}</span>{(c.address || c.area) && <span>📍 {[c.address, placeLine(c)].filter(Boolean).join(', ')}</span>}{c.state_code && c.state_code !== '33' && <span>{STATES[c.state_code]}</span>}{c.gstin && <span>GSTIN {c.gstin}</span>}
          {c.preferred_sizes && <span>Prefers: <b>{c.preferred_sizes}</b></span>}
          {c.sizeHistory.length > 0 && <span>Bought sizes: {c.sizeHistory.map((s) => `${s.size} (${s.qty})`).join(', ')}</span>}
        </div>
        <div className="mb-4 grid grid-cols-3 gap-3">
          <div className="rounded-xl bg-stone-50 p-3"><div className="label">Loyalty points</div><div className="num text-xl font-bold">{c.loyalty_points}</div></div>
          <div className="rounded-xl bg-emerald-50 p-3"><div className="label">Advance / credit</div><div className="num text-xl font-bold text-emerald-700">{inr(c.advance_balance)}</div>
            <div className="mt-1 flex gap-2 text-xs"><button className="text-emerald-800 underline" onClick={() => setEntry({ type: 'ADVANCE_IN', amount: '', payMode: 'CASH', note: '' })}>+ Receive advance</button>
              {Number(c.advance_balance) > 0 && <button className="text-stone-600 underline" onClick={() => setEntry({ type: 'ADVANCE_REFUND', amount: c.advance_balance, payMode: 'CASH', note: '' })}>Refund</button>}</div></div>
          <div className="rounded-xl bg-red-50 p-3"><div className="label">Khata due</div><div className="num text-xl font-bold text-red-700">{inr(c.due_balance)}</div>
            {Number(c.due_balance) > 0 && <button className="mt-1 text-xs text-red-800 underline" onClick={() => setEntry({ type: 'KHATA_PAYMENT', amount: c.due_balance, payMode: 'CASH', note: '' })}>Receive payment</button>}</div>
        </div>
        <Tabs value={tab} onChange={setTab} tabs={[['bills', `Bills (${c.bills.length})`], ['ledger', 'Ledger'], ['alt', `Alterations (${c.alterations.length})`], ['cn', `Credit notes (${c.creditNotes.length})`]]} />
        {tab === 'bills' && <table className="w-full text-sm"><tbody className="divide-y divide-stone-100">{c.bills.map((b) => (
          <tr key={b.id} className="cursor-pointer hover:bg-stone-50" onClick={() => setBill(b.id)}>
            <td className="td font-medium">{b.invoice_no} {b.doc_type !== 'SALE' && <Badge color="amber">{b.doc_type}</Badge>} {b.status === 'VOIDED' && <Badge color="red">VOID</Badge>}</td>
            <td className="td text-stone-500">{fmtDateTime(b.created_at)}</td><td className="td num text-right">{inr(b.grand_total)}</td></tr>))}</tbody></table>}
        {tab === 'ledger' && <table className="w-full text-sm"><tbody className="divide-y divide-stone-100">{c.ledger.map((l) => (
          <tr key={l.id}><td className="td text-stone-500">{fmtDateTime(l.created_at)}</td><td className="td">{ENTRY_LABEL[l.entry_type] || l.entry_type}{l.invoice_no && <span className="text-xs text-stone-500"> · {l.invoice_no}</span>}{l.note && <div className="text-xs text-stone-500">{l.note}</div>}</td>
            <td className="td text-xs">{l.pay_mode}</td><td className="td num text-right">{Number(l.amount) ? inr(l.amount) : ''}</td><td className="td num text-right text-xs">{Number(l.points) ? `${l.points} pts` : ''}</td></tr>))}</tbody></table>}
        {tab === 'alt' && <ul className="space-y-2 text-sm">{c.alterations.map((a) => <li key={a.id}>✂ <b>{a.item_desc}</b> — {a.notes} <Badge>{a.status}</Badge> <span className="text-stone-500">due {fmtDate(a.due_date)}</span></li>)}</ul>}
        {tab === 'cn' && <ul className="space-y-2 text-sm">{c.creditNotes.map((n) => <li key={n.id}><b>{n.code}</b> · {n.kind} · balance {inr(n.balance)} of {inr(n.amount)} <Badge color={n.status === 'ACTIVE' ? 'green' : 'stone'}>{n.status}</Badge>{n.expires_on && <span className="text-stone-500"> · till {fmtDate(n.expires_on)}</span>}</li>)}</ul>}
      </Modal>
      {entry && (
        <Modal title={ENTRY_LABEL[entry.type]} onClose={() => setEntry(null)} footer={<><button className="btn-ghost" onClick={() => setEntry(null)}>Cancel</button><button className="btn-primary" onClick={record}>Record</button></>}>
          <div className="space-y-3">
            <Field label="Amount (₹)"><input autoFocus className="input num" inputMode="decimal" value={entry.amount} onChange={(e) => setEntry({ ...entry, amount: e.target.value })} /></Field>
            <Field label="Paid by"><select className="input" value={entry.payMode} onChange={(e) => setEntry({ ...entry, payMode: e.target.value })}><option>CASH</option><option>UPI</option><option>CARD</option></select></Field>
            <Field label="Note"><input className="input" value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.target.value })} placeholder="e.g. Advance for custom lehenga" /></Field>
          </div>
        </Modal>
      )}
      {bill && <BillView id={bill} onClose={() => setBill(null)} />}
    </>
  );
}
