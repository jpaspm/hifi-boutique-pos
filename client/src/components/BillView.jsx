import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { usePrint } from '../lib/print.jsx';
import { fmtDateTime, fmtQty, inr, useLoad, whatsappLink } from '../lib/util.js';
import { CreditNoteSlip, InvoiceA4, Receipt80 } from '../print/Templates.jsx';
import { Badge, Modal, PromptModal, useToast } from './ui.jsx';

export function useBillPrinter() {
  const print = usePrint();
  const { settings } = useAuth();
  return {
    receipt: (bill) => print(<Receipt80 bill={bill} s={settings} />, { size: '80mm auto', margin: '0 4mm' }),
    a4: (bill) => print(<InvoiceA4 bill={bill} s={settings} />, { size: 'A4', margin: '10mm' }),
    creditNote: (cn) => print(<CreditNoteSlip cn={cn} s={settings} />, { size: '80mm auto', margin: '0 4mm' }),
    auto: (bill) => (settings.receiptFormat === 'A4'
      ? print(<InvoiceA4 bill={bill} s={settings} />, { size: 'A4', margin: '10mm' })
      : print(<Receipt80 bill={bill} s={settings} />, { size: '80mm auto', margin: '0 4mm' })),
  };
}

/** Full bill view with reprint, WhatsApp share, void and return actions. */
export default function BillView({ id, onClose, done, onNew }) {
  const [bill, reload] = useLoad(() => api.get('/sales/' + id), [id]);
  const { isAdmin, settings } = useAuth();
  const printer = useBillPrinter();
  const nav = useNavigate();
  const toast = useToast();
  const [voiding, setVoiding] = useState(false);

  const footer = bill && <>
    <button className={done ? 'btn-primary' : 'btn-ghost'} onClick={() => printer.receipt(bill)}>🧾 80mm receipt{done && <span className="kbd !border-white/40 !bg-white/10 !text-white">Enter</span>}</button>
    <button className="btn-ghost" onClick={() => printer.a4(bill)}>📄 A4 invoice</button>
    {bill.creditNote && <button className="btn-ghost" onClick={() => printer.creditNote(bill.creditNote)}>🎟 Credit note</button>}
    <a className="btn-ghost" href={whatsappLink(bill, settings)} target="_blank" rel="noreferrer">💬 WhatsApp</a>
    {!done && bill.status === 'COMPLETED' && bill.doc_type === 'SALE' && <button className="btn-ghost" onClick={() => nav('/returns?bill=' + bill.id)}>↩ Return / exchange</button>}
    {!done && isAdmin && bill.status === 'COMPLETED' && bill.doc_type === 'SALE' && <button className="btn-danger" onClick={() => setVoiding(true)}>Void</button>}
    {done && <button className="btn-ghost" onClick={onNew}>New bill <span className="kbd">Esc</span></button>}
  </>;

  return (
    <>
      <Modal title={done ? '✅ Bill saved' : 'Bill details'} onClose={done ? onNew : onClose} wide footer={footer}>
        {!bill ? <p className="text-sm text-stone-500">Loading…</p> : (
          <div className="space-y-4 text-sm">
            {done && Number(bill.change_given) > 0 && (
              <div className="rounded-xl bg-emerald-600 px-4 py-3 text-center text-white">
                <div className="text-sm opacity-90">Return change</div><div className="num text-4xl font-bold">{inr(bill.change_given)}</div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-bold">{bill.invoice_no}</span>
              <Badge color={bill.doc_type === 'SALE' ? 'blue' : 'amber'}>{bill.doc_type}</Badge>
              {bill.status === 'VOIDED' && <Badge color="red">VOIDED</Badge>}
              {bill.is_interstate && <Badge color="brand">IGST</Badge>}
              <span className="ml-auto text-stone-500">{fmtDateTime(bill.created_at)} · {bill.cashier_name}</span>
            </div>
            {bill.ref_invoice_no && <p className="text-stone-600">Against bill {bill.ref_invoice_no}</p>}
            {bill.status === 'VOIDED' && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700">Voided by {bill.voided_by_name} on {fmtDateTime(bill.voided_at)} — {bill.void_reason}</p>}
            {bill.customer_name && <p><b>{bill.customer_name}</b> {bill.customer_phone}</p>}
            <table className="w-full">
              <thead className="border-b border-stone-200"><tr><th className="th">Item</th><th className="th text-right">Qty</th><th className="th text-right">Price</th><th className="th text-right">Disc</th><th className="th text-right">GST</th><th className="th text-right">Total</th></tr></thead>
              <tbody className="divide-y divide-stone-100">{bill.items.map((i) => (
                <tr key={i.id} className={i.qty < 0 ? 'bg-amber-50/60' : ''}>
                  <td className="td">{i.qty < 0 && <Badge color="amber" className="mr-1">Return</Badge>}{i.product_name}<div className="text-xs text-stone-500">{[i.size, i.color].filter(Boolean).join(' / ')} · {i.sku} · HSN {i.hsn_code}</div></td>
                  <td className="td num text-right">{fmtQty(i.qty, i.unit)}{i.returned_qty > 0 && <div className="text-[10px] text-amber-700">{fmtQty(i.returned_qty, i.unit)} returned</div>}</td>
                  <td className="td num text-right">{inr(i.unit_price)}</td><td className="td num text-right">{Number(i.discount_amount) ? inr(i.discount_amount) : '—'}</td>
                  <td className="td num text-right">{i.gst_rate}%</td><td className="td num text-right font-medium">{inr(i.line_total)}</td>
                </tr>))}
              </tbody>
            </table>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <div className="font-semibold">Payments</div>
                {bill.payments.length ? bill.payments.map((p) => <div key={p.id} className="flex justify-between"><span>{p.mode}{p.reference ? ` · ${p.reference}` : ''}</span><span className="num">{inr(p.amount)}</span></div>) : <div className="text-stone-500">—</div>}
                {bill.creditNote && <div className="text-emerald-700">Credit note {bill.creditNote.code}: {inr(bill.creditNote.balance)} left</div>}
                {bill.alterations.map((a) => <div key={a.id} className="text-stone-600">✂ {a.item_desc}: {a.notes} <Badge>{a.status}</Badge></div>)}
              </div>
              <div className="space-y-1 rounded-lg bg-stone-50 p-3">
                <div className="flex justify-between"><span>Taxable</span><span className="num">{inr(bill.taxable_total)}</span></div>
                {bill.is_interstate ? <div className="flex justify-between"><span>IGST</span><span className="num">{inr(bill.igst_total)}</span></div> : <>
                  <div className="flex justify-between"><span>CGST</span><span className="num">{inr(bill.cgst_total)}</span></div>
                  <div className="flex justify-between"><span>SGST</span><span className="num">{inr(bill.sgst_total)}</span></div></>}
                <div className="flex justify-between"><span>Round off</span><span className="num">{inr(bill.round_off)}</span></div>
                <div className="flex justify-between border-t border-stone-200 pt-1 text-base font-bold"><span>Total</span><span className="num">{inr(bill.grand_total)}</span></div>
              </div>
            </div>
          </div>
        )}
      </Modal>
      {voiding && <PromptModal title={`Void ${bill.invoice_no}?`} label="Reason (recorded in the audit log)" confirmText="Void bill" danger
        onClose={() => setVoiding(false)}
        onSubmit={async (reason) => {
          try { await api.post(`/sales/${bill.id}/void`, { reason }); toast('Bill voided — stock restored'); setVoiding(false); reload(); }
          catch (e) { toast(e.message, 'error'); }
        }} />}
    </>
  );
}
