import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { inr, round2, upiLink } from '../lib/util.js';
import { QR } from './Codes.jsx';
import { Field, Modal } from './ui.jsx';

const MODES = [
  ['CASH', 'Cash', 'F1'], ['UPI', 'UPI', 'F2'], ['CARD', 'Card', 'F3'], ['CREDIT_NOTE', 'Credit note / Voucher', 'F4'],
  ['ADVANCE', 'Customer advance', ''], ['LOYALTY', 'Loyalty points', ''], ['KHATA', 'Khata (pay later)', ''],
];

/**
 * Split-tender payment dialog. Starts with Cash = amount due (type the tendered amount, Enter to finish).
 * onSubmit({ payments, adminPin }) -> Promise
 */
export default function PaymentModal({ due, customer, settings, needsPin, onSubmit, onClose, title = 'Payment' }) {
  const [rows, setRows] = useState([{ mode: 'CASH', amount: String(due), reference: '' }]);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [cnInfo, setCnInfo] = useState({});
  const firstAmt = useRef();

  useEffect(() => { setTimeout(() => firstAmt.current?.select(), 50); }, []);

  const paid = round2(rows.reduce((a, r) => a + (Number(r.amount) || 0), 0));
  const nonCash = round2(rows.filter((r) => r.mode !== 'CASH').reduce((a, r) => a + (Number(r.amount) || 0), 0));
  const remaining = round2(due - paid);
  const change = paid > due ? round2(paid - due) : 0;
  const ok = remaining <= 0.001 && nonCash <= due + 0.001 && (!needsPin || pin.length >= 4);

  const addMode = (mode) => {
    setErr('');
    setRows((rs) => {
      const rest = round2(due - rs.reduce((a, r) => a + (Number(r.amount) || 0), 0));
      // If a single default cash row covers everything, switching mode replaces it
      if (rs.length === 1 && rs[0].mode === 'CASH' && Number(rs[0].amount) === due) return [{ mode, amount: String(due), reference: '' }];
      const existing = rs.findIndex((r) => r.mode === mode && mode !== 'CREDIT_NOTE');
      if (existing >= 0) return rs;
      let amt = Math.max(0, rest);
      if (mode === 'ADVANCE' && customer) amt = Math.min(amt, Number(customer.advance_balance));
      if (mode === 'LOYALTY' && customer) amt = Math.min(amt, Math.floor(Number(customer.loyalty_points) * Number(settings.loyaltyPointValue || 1)));
      return [...rs, { mode, amount: String(amt), reference: '' }];
    });
  };

  useEffect(() => {
    const onKey = (e) => {
      const m = { F1: 'CASH', F2: 'UPI', F3: 'CARD', F4: 'CREDIT_NOTE' }[e.key];
      if (m) { e.preventDefault(); addMode(m); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const upd = (i, k, v) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const del = (i) => setRows((rs) => rs.filter((_, j) => j !== i));

  const checkCN = async (code) => {
    if (!code) return;
    try { const cn = await api.get('/credit-notes/' + encodeURIComponent(code)); setCnInfo((x) => ({ ...x, [code]: cn })); }
    catch { setCnInfo((x) => ({ ...x, [code]: { error: true } })); }
  };

  const submit = async (e) => {
    e?.preventDefault();
    if (!ok || busy) return;
    setBusy(true); setErr('');
    try {
      await onSubmit({ payments: rows.map((r) => ({ ...r, amount: Number(r.amount) || 0 })), adminPin: pin || undefined });
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };

  const upiAmount = useMemo(() => Number(rows.find((r) => r.mode === 'UPI')?.amount || 0), [rows]);
  const needCustomer = (m) => ['ADVANCE', 'LOYALTY', 'KHATA'].includes(m) && !customer;

  return (
    <Modal title={title} onClose={onClose} wide footer={<>
      <span className="mr-auto self-center text-xs text-stone-500"><span className="kbd">F1</span> Cash <span className="kbd">F2</span> UPI <span className="kbd">F3</span> Card <span className="kbd">F4</span> Credit note · <span className="kbd">Enter</span> complete</span>
      <button className="btn-ghost" onClick={onClose}>Back</button>
      <button className="btn-primary px-6" disabled={!ok || busy} onClick={submit}>{busy ? 'Saving…' : 'Complete bill'}</button>
    </>}>
      <form onSubmit={submit} className="grid gap-5 md:grid-cols-[1fr_220px]">
        <div>
          <div className="mb-4 flex items-baseline justify-between rounded-xl bg-stone-900 px-4 py-3 text-white">
            <span className="text-sm text-stone-300">Amount due</span>
            <span className="num text-3xl font-bold">{inr(due)}</span>
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {MODES.map(([m, l, k]) => (
              <button type="button" key={m} disabled={needCustomer(m)} title={needCustomer(m) ? 'Add a customer first' : ''}
                className="btn-ghost btn-sm" onClick={() => addMode(m)}>{l}{k && <span className="kbd">{k}</span>}</button>
            ))}
          </div>
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={i} className="rounded-lg border border-stone-200 p-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-36 shrink-0 text-sm font-semibold">{MODES.find((m) => m[0] === r.mode)[1]}</span>
                  <input ref={i === 0 ? firstAmt : undefined} className="input num text-right text-lg font-semibold" inputMode="decimal"
                    value={r.amount} onChange={(e) => upd(i, 'amount', e.target.value.replace(/[^\d.]/g, ''))} onFocus={(e) => e.target.select()} />
                  {rows.length > 1 && <button type="button" className="px-1 text-stone-400 hover:text-red-600" onClick={() => del(i)} aria-label="Remove">✕</button>}
                </div>
                {['UPI', 'CARD'].includes(r.mode) && (
                  <input className="input mt-2" placeholder={r.mode === 'UPI' ? 'UPI ref / UTR (optional)' : 'Card last 4 / approval code (optional)'} value={r.reference} onChange={(e) => upd(i, 'reference', e.target.value)} />
                )}
                {r.mode === 'CREDIT_NOTE' && (
                  <div className="mt-2">
                    <input className="input" placeholder="Scan or type credit note / voucher code" value={r.reference}
                      onChange={(e) => upd(i, 'reference', e.target.value)} onBlur={(e) => checkCN(e.target.value.trim())}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); checkCN(r.reference.trim()); } }} />
                    {cnInfo[r.reference]?.error && <p className="mt-1 text-xs text-red-600">Code not found</p>}
                    {cnInfo[r.reference]?.balance !== undefined && (
                      <p className="mt-1 text-xs text-stone-600">Balance {inr(cnInfo[r.reference].balance)} · {cnInfo[r.reference].status}
                        <button type="button" className="ml-2 text-brand-700 underline" onClick={() => upd(i, 'amount', String(Math.min(cnInfo[r.reference].balance, round2(Number(r.amount) + remaining))))}>use balance</button></p>
                    )}
                  </div>
                )}
                {r.mode === 'ADVANCE' && customer && <p className="mt-1 text-xs text-stone-500">Available advance: {inr(customer.advance_balance)}</p>}
                {r.mode === 'LOYALTY' && customer && <p className="mt-1 text-xs text-stone-500">{customer.loyalty_points} points = {inr(customer.loyalty_points * (settings.loyaltyPointValue || 1))}</p>}
                {r.mode === 'KHATA' && customer && <p className="mt-1 text-xs text-amber-700">Will be added to {customer.name}'s khata (current due {inr(customer.due_balance)})</p>}
              </div>
            ))}
          </div>
          {needsPin && (
            <Field label="Admin PIN — discount above limit" className="mt-4">
              <input className="input" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Ask the manager to enter PIN" />
            </Field>
          )}
          {err && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
          <button type="submit" className="hidden" />
        </div>
        <div className="space-y-3">
          <div className="rounded-xl bg-stone-50 p-3 text-sm">
            <div className="flex justify-between"><span>Received</span><span className="num font-semibold">{inr(paid)}</span></div>
            {remaining > 0.001 && <div className="flex justify-between text-red-600"><span>Remaining</span><span className="num font-semibold">{inr(remaining)}</span></div>}
            {change > 0 && <div className="mt-1 flex justify-between text-lg text-emerald-700"><span>Change</span><span className="num font-bold">{inr(change)}</span></div>}
            {nonCash > due + 0.001 && <p className="mt-1 text-xs text-red-600">Only cash can exceed the bill amount.</p>}
          </div>
          {upiAmount > 0 && (
            settings.upiVpa ? (
              <div className="rounded-xl border border-stone-200 p-3 text-center">
                <QR text={upiLink(settings, upiAmount, `${settings.storeName} bill`)} size={180} />
                <div className="mt-1 text-xs text-stone-500">Scan to pay {inr(upiAmount)}<br />{settings.upiVpa}</div>
              </div>
            ) : <p className="text-xs text-stone-500">Add a UPI ID in Settings to show a payment QR here.</p>
          )}
        </div>
      </form>
    </Modal>
  );
}
