import { forwardRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { inr, STATES } from '../lib/util.js';
import { useToast } from './ui.jsx';

/** Quick customer lookup / create by 10-digit mobile number. */
const CustomerBox = forwardRef(function CustomerBox({ customer, onChange }, ref) {
  const { settings } = useAuth();
  const [phone, setPhone] = useState('');
  const [creating, setCreating] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const lookup = async (p) => {
    if (!/^[6-9]\d{9}$/.test(p)) return;
    try { onChange(await api.get('/customers/phone/' + p)); setPhone(''); }
    catch { setCreating({ phone: p, name: '', stateCode: settings?.stateCode || '' }); }
  };

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { onChange(await api.post('/customers', creating)); setCreating(null); setPhone(''); toast('Customer added'); }
    catch (ex) { toast(ex.message, 'error'); } finally { setBusy(false); }
  };

  if (customer) {
    return (
      <div className="rounded-xl bg-brand-50 p-3 ring-1 ring-brand-100">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-semibold text-stone-900">{customer.name}</div>
            <div className="text-xs text-stone-600">{customer.phone}{customer.state_code && customer.state_code !== settings?.stateCode ? ` · ${STATES[customer.state_code]}` : ''}{customer.preferred_sizes ? ` · Size ${customer.preferred_sizes}` : ''}</div>
          </div>
          <button className="text-xs text-brand-700 underline" onClick={() => onChange(null)}>Change</button>
        </div>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <span>⭐ {customer.loyalty_points} pts</span>
          {Number(customer.advance_balance) > 0 && <span className="text-emerald-700">Advance {inr(customer.advance_balance)}</span>}
          {Number(customer.due_balance) > 0 && <span className="font-semibold text-red-700">Khata due {inr(customer.due_balance)}</span>}
        </div>
        {customer.notes && <div className="mt-1 text-xs italic text-stone-500">{customer.notes}</div>}
      </div>
    );
  }

  if (creating) {
    return (
      <form onSubmit={create} className="space-y-2 rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200">
        <div className="text-xs font-semibold text-amber-800">New customer · {creating.phone}</div>
        <input autoFocus className="input" placeholder="Customer name" value={creating.name} onChange={(e) => setCreating({ ...creating, name: e.target.value })} />
        <select className="input" value={creating.stateCode} onChange={(e) => setCreating({ ...creating, stateCode: e.target.value })}>
          {Object.entries(STATES).map(([c, n]) => <option key={c} value={c}>{c} — {n}</option>)}
        </select>
        <div className="flex gap-2">
          <button className="btn-primary btn-sm" disabled={busy || !creating.name.trim()}>Save</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => setCreating(null)}>Cancel</button>
        </div>
      </form>
    );
  }

  return (
    <input ref={ref} className="input" inputMode="numeric" maxLength={10} placeholder="Customer mobile (10 digits)"
      value={phone}
      onChange={(e) => { const p = e.target.value.replace(/\D/g, '').slice(0, 10); setPhone(p); if (p.length === 10) lookup(p); }}
      onKeyDown={(e) => e.key === 'Enter' && lookup(phone)} />
  );
});

export default CustomerBox;
