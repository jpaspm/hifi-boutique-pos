import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { computeBill, returnLine } from '@shared/gst.js';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { beep, fmtDateTime, fmtQty, inr, normQty } from '../lib/util.js';
import VariantSearch from '../components/VariantSearch.jsx';
import PaymentModal from '../components/PaymentModal.jsx';
import BillView from '../components/BillView.jsx';
import { Badge, Empty, Field, PageHeader, useToast } from '../components/ui.jsx';

const REFUND_MODES = [
  ['CREDIT_NOTE', 'Store credit note'], ['GIFT_VOUCHER', 'Gift voucher'], ['ADVANCE', 'Add to customer account'],
  ['CASH', 'Cash refund'], ['UPI', 'UPI refund'], ['CARD', 'Card reversal'],
];

export default function Returns() {
  const { settings, isAdmin } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [term, setTerm] = useState('');
  const [found, setFound] = useState(null);
  const [bill, setBill] = useState(null);
  const [retQty, setRetQty] = useState({});
  const [newLines, setNewLines] = useState([]);
  const [refundMode, setRefundMode] = useState('CREDIT_NOTE');
  const [expiry, setExpiry] = useState(new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [paying, setPaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [doneId, setDoneId] = useState(null);

  const loadBill = async (id) => {
    const b = await api.get('/sales/' + id);
    setBill(b); setRetQty({}); setNewLines([]); setFound(null);
    setParams({ bill: id }, { replace: true });
  };
  useEffect(() => { if (params.get('bill')) loadBill(params.get('bill')).catch(() => {}); /* eslint-disable-next-line */ }, []);

  const lookup = async (e) => {
    e?.preventDefault();
    const q = term.trim();
    if (!q) return;
    const rows = await api.get('/sales/lookup?q=' + encodeURIComponent(q));
    if (rows.length === 1) { beep(true); loadBill(rows[0].id); } else { if (!rows.length) beep(false); setFound(rows); }
    setTerm('');
  };

  const returnable = (bill?.items || []).filter((i) => i.qty > 0);
  const retLines = returnable.filter((i) => normQty(retQty[i.id], i.unit) > 0).map((i) => returnLine(i, normQty(retQty[i.id], i.unit)));
  const calc = useMemo(() => computeBill({
    lines: newLines, priceMode: settings.priceMode, interstate: !!bill?.is_interstate, settings, extraLines: retLines,
  }), [newLines, retLines, settings, bill]); // eslint-disable-line
  const retValue = -retLines.reduce((a, r) => a + r.lineTotal, 0);
  const newValue = calc.items.reduce((a, r) => a + r.lineTotal, 0);
  const net = calc.grandTotal;

  const addNew = (v, qty = 1) => setNewLines((ls) => {
    const i = v.unit === 'MTR' ? -1 : ls.findIndex((l) => l.variantId === v.variantId);
    if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, qty: l.qty + qty } : l));
    return [...ls, { variantId: v.variantId, productName: v.productName, sku: v.sku, size: v.size, color: v.color, unitPrice: Number(v.sellingPrice), qty, unit: v.unit || 'PCS', gstRule: v.gstRule, gstRate: Number(v.gstRate), hsnCode: v.hsnCode, stock: v.stock }];
  });

  const submit = async (payload = {}) => {
    setBusy(true);
    try {
      const r = await api.post('/returns', {
        originalInvoiceId: bill.id, notes,
        returnItems: Object.entries(retQty).filter(([, q]) => Number(q) > 0).map(([itemId, qty]) => ({ itemId: Number(itemId), qty: Number(qty) })),
        newLines: newLines.map((l) => ({ variantId: l.variantId, qty: normQty(l.qty, l.unit) })),
        refundMode, voucherExpiry: ['CREDIT_NOTE', 'GIFT_VOUCHER'].includes(refundMode) ? expiry : null,
        ...payload,
      });
      setPaying(false); setBill(null); setParams({}); setDoneId(r.invoiceId);
      toast(r.creditNote ? `Credit note ${r.creditNote.code} issued` : 'Return saved');
    } catch (e) { if (payload.payments) throw e; toast(e.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title="Returns & Exchanges" sub="Scan the receipt barcode, or type the bill number / customer mobile" />
      <form onSubmit={lookup} className="card mb-4 flex gap-2 p-3">
        <input autoFocus className="input py-3 text-base" placeholder="Scan receipt barcode · INV/26-27/00012 · 98765 43210" value={term} onChange={(e) => setTerm(e.target.value)} />
        <button className="btn-primary whitespace-nowrap px-6">Find bill</button>
      </form>

      {found && (
        <div className="card mb-4">
          {!found.length ? <Empty>No bills found.</Empty> : (
            <ul className="divide-y divide-stone-100">{found.map((r) => (
              <li key={r.id} className="flex cursor-pointer items-center justify-between px-4 py-2.5 hover:bg-stone-50" onClick={() => loadBill(r.id)}>
                <span><b>{r.invoice_no}</b> <span className="text-sm text-stone-500">{fmtDateTime(r.created_at)} · {r.customer_name || 'Walk-in'}</span> {r.status === 'VOIDED' && <Badge color="red">VOID</Badge>}</span>
                <span className="num font-semibold">{inr(r.grand_total)}</span>
              </li>))}
            </ul>
          )}
        </div>
      )}

      {bill && (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className="space-y-4">
            <div className="card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
                <div><b>{bill.invoice_no}</b> <span className="text-sm text-stone-500">· {fmtDateTime(bill.created_at)} · {bill.customer_name || 'Walk-in'} {bill.customer_phone}</span></div>
                {bill.status === 'VOIDED' && <Badge color="red">Voided — cannot return</Badge>}
              </div>
              <table className="w-full text-sm">
                <thead className="bg-stone-50"><tr><th className="th">Item</th><th className="th text-right">Paid / pc</th><th className="th text-center">Sold</th><th className="th text-center">Return qty</th></tr></thead>
                <tbody className="divide-y divide-stone-100">{returnable.map((i) => {
                  const left = Math.round((i.qty - i.returned_qty) * 1000) / 1000;
                  const metres = i.unit === 'MTR';
                  return (
                    <tr key={i.id}>
                      <td className="td">{i.product_name}<div className="text-xs text-stone-500">{[i.size, i.color].filter(Boolean).join(' / ')} · {i.sku}</div></td>
                      <td className="td num text-right">{inr(i.line_total / i.qty)}{metres ? '/m' : ''}</td>
                      <td className="td text-center">{fmtQty(i.qty, i.unit)}{i.returned_qty > 0 && <div className="text-[10px] text-amber-700">{fmtQty(i.returned_qty, i.unit)} already returned</div>}</td>
                      <td className="td text-center">
                        <input type="number" min={0} max={left} disabled={!left || bill.status !== 'COMPLETED'} className="input mx-auto w-20 text-center"
                          step={metres ? 0.05 : 1} value={retQty[i.id] || ''} placeholder={metres ? '0.00' : '0'} onChange={(e) => setRetQty({ ...retQty, [i.id]: Math.min(left, Math.max(0, (metres ? parseFloat : parseInt)(e.target.value || '0', 10))) })} />
                      </td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>

            <div className="card p-4">
              <div className="mb-2 font-semibold">Exchange — new items <span className="text-sm font-normal text-stone-500">(optional: e.g. same kurti in size L)</span></div>
              <VariantSearch onPick={addNew} placeholder="Scan the replacement item…" />
              {newLines.length > 0 && (
                <table className="mt-3 w-full text-sm"><tbody className="divide-y divide-stone-100">{newLines.map((l, k) => (
                  <tr key={l.variantId}>
                    <td className="td">{l.productName}<div className="text-xs text-stone-500">{[l.size, l.color].filter(Boolean).join(' / ')} · {l.sku}</div></td>
                    <td className="td text-center">{l.unit === 'MTR'
                      ? <span className="inline-flex items-center gap-1"><input className="input num w-20 py-1 text-center" inputMode="decimal" value={l.qty}
                          onChange={(e) => setNewLines(newLines.map((x, j) => (j === k ? { ...x, qty: e.target.value.replace(/[^\d.]/g, '') } : x)))} /> m</span>
                      : `× ${l.qty}`}</td>
                    <td className="td num text-right">{inr(calc.items[k]?.lineTotal)}</td>
                    <td className="td text-right"><button className="text-stone-400 hover:text-red-600" onClick={() => setNewLines(newLines.filter((_, j) => j !== k))}>✕</button></td>
                  </tr>))}</tbody></table>
              )}
            </div>
          </div>

          <div className="card h-fit space-y-3 p-4">
            <div className="space-y-1 text-sm">
              <div className="flex justify-between"><span>Return credit</span><span className="num text-emerald-700">{inr(retValue)}</span></div>
              <div className="flex justify-between"><span>New items</span><span className="num">{inr(newValue)}</span></div>
              <div className="flex items-baseline justify-between border-t border-stone-200 pt-2">
                <span className="font-semibold">{net > 0 ? 'Customer pays' : net < 0 ? 'Refund due' : 'Even exchange'}</span>
                <span className={`num text-2xl font-bold ${net < 0 ? 'text-emerald-700' : ''}`}>{inr(Math.abs(net))}</span>
              </div>
            </div>
            {net < 0 && <>
              <Field label="Refund as">
                <select className="input" value={refundMode} onChange={(e) => setRefundMode(e.target.value)}>
                  {REFUND_MODES.filter(([m]) => m !== 'ADVANCE' || bill.customer_id).map(([m, l]) => <option key={m} value={m}>{l}</option>)}
                </select>
              </Field>
              {['CREDIT_NOTE', 'GIFT_VOUCHER'].includes(refundMode) && <Field label="Valid till"><input type="date" className="input" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></Field>}
            </>}
            <Field label="Reason / note"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Size exchange, colour not liked" /></Field>
            <button className="btn-accent w-full py-3" disabled={!retLines.length || busy || bill.status !== 'COMPLETED'}
              onClick={() => (net > 0 ? setPaying(true) : submit())}>
              {net > 0 ? `Collect ${inr(net)}` : net < 0 ? `Refund ${inr(-net)}` : 'Complete exchange'}
            </button>
            {!isAdmin && <p className="text-xs text-stone-500">Returns are recorded against your login in the audit log.</p>}
          </div>
        </div>
      )}

      {paying && <PaymentModal title="Exchange — collect difference" due={net} customer={bill.customer} settings={settings} needsPin={false}
        onClose={() => setPaying(false)} onSubmit={({ payments }) => submit({ payments })} />}
      {doneId && <BillView id={doneId} done onNew={() => setDoneId(null)} />}
    </div>
  );
}
