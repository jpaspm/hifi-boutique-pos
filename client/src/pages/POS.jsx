import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computeBill } from '@shared/gst.js';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { beep, fmtDateTime, fmtQty, inr, normQty, stateOptions, STATES, useStockStream } from '../lib/util.js';
import VariantSearch from '../components/VariantSearch.jsx';
import CustomerBox from '../components/CustomerBox.jsx';
import PaymentModal from '../components/PaymentModal.jsx';
import BillView from '../components/BillView.jsx';
import { Badge, Empty, Field, Modal, useToast } from '../components/ui.jsx';

let keySeq = 1;

export default function POS() {
  const { settings, isAdmin } = useAuth();
  const toast = useToast();
  const [lines, setLines] = useState([]);
  const [sel, setSel] = useState(-1);
  const [cartDiscount, setCartDiscount] = useState(null);
  const [customer, setCustomer] = useState(null);
  const [posOverride, setPosOverride] = useState('');
  const [modal, setModal] = useState(null); // {type:'pay'|'disc'|'alt'|'holds'|'hold', idx}
  const [doneId, setDoneId] = useState(null);
  const scanRef = useRef();
  const custRef = useRef();

  const placeOfSupply = posOverride || customer?.state_code || settings.stateCode;
  const interstate = placeOfSupply !== settings.stateCode;
  const [editPos, setEditPos] = useState(false);

  const bill = useMemo(() => computeBill({ lines, cartDiscount, priceMode: settings.priceMode, interstate, settings }), [lines, cartDiscount, settings, interstate]);
  const needsPin = !isAdmin && bill.maxDiscountPct > Number(settings.discountPinPct);

  useStockStream((changes) => setLines((ls) => ls.map((l) => {
    const c = changes.find((x) => x.variantId === l.variantId);
    return c ? { ...l, stock: c.stock } : l;
  })));

  const linesRef = useRef(lines);
  linesRef.current = lines;
  const addVariant = useCallback((v, qty = 1, given = false) => {
    const metres = v.unit === 'MTR';
    // Fabric is cut to length: ask how many metres unless typed before the scan (e.g. 1.25*code)
    if (metres && !given) { setModal({ type: 'len', variant: v }); return; }
    qty = normQty(qty, v.unit);
    if (!(qty > 0)) { beep(false); toast(metres ? 'Enter the length in metres, e.g. 1.25' : 'Quantity must be a whole number', 'error'); return; }
    const ls = linesRef.current;
    const i = metres ? -1 : ls.findIndex((l) => l.variantId === v.variantId && !l.discValue && !l.alteration);
    const next = i >= 0 ? ls.map((l, j) => (j === i ? { ...l, qty: l.qty + qty } : l))
      : [...ls, { key: keySeq++, variantId: v.variantId, productName: v.productName, sku: v.sku, barcode: v.barcode, size: v.size, color: v.color,
          mrp: Number(v.mrp), unitPrice: Number(v.sellingPrice), qty, discType: 'PCT', discValue: 0, gstRule: v.gstRule, gstRate: Number(v.gstRate),
          hsnCode: v.hsnCode, stock: Number(v.stock), unit: v.unit || 'PCS', alteration: null }];
    const idx = i >= 0 ? i : next.length - 1;
    linesRef.current = next;
    setLines(next);
    setSel(idx);
    if (next[idx].qty > next[idx].stock) { beep(false); toast(`Only ${fmtQty(next[idx].stock, v.unit)} of ${v.sku} in stock`, 'error'); }
  }, [toast]);

  const step = (l) => (l.unit === 'MTR' ? 0.25 : 1);
  const setQty = (i, q) => setLines((ls) => ls.map((l, j) => {
    if (j !== i) return l;
    const n = l.unit === 'MTR' ? Math.round(Number(q) * 100) / 100 : Math.trunc(Number(q));
    return { ...l, qty: Math.max(l.unit === 'MTR' ? 0.05 : 1, n || 0) };
  }));
  const remove = (i) => { setLines((ls) => ls.filter((_, j) => j !== i)); setSel((s) => Math.min(s, lines.length - 2)); };
  const clear = () => { setLines([]); setSel(-1); setCartDiscount(null); setCustomer(null); setPosOverride(''); };

  const hold = async (label) => {
    try {
      await api.post('/holds', { label, customerId: customer?.id, cart: { lines, cartDiscount, customer, posOverride } });
      toast('Bill parked'); clear(); setModal(null);
    } catch (e) { toast(e.message, 'error'); }
  };

  const recall = async (h) => {
    if (lines.length && !confirm('Replace the current cart with this parked bill?')) return;
    await api.del('/holds/' + h.id);
    setLines(h.cart.lines.map((l) => ({ ...l, key: keySeq++ })));
    setCartDiscount(h.cart.cartDiscount || null);
    setCustomer(h.cart.customer || null);
    setPosOverride(h.cart.posOverride || '');
    setSel(0); setModal(null);
    toast('Parked bill resumed');
  };

  const pay = async ({ payments, adminPin }) => {
    const r = await api.post('/sales', {
      customerId: customer?.id, placeOfSupply, adminPin, payments, cartDiscount,
      lines: lines.map((l) => ({ variantId: l.variantId, qty: l.qty, discType: l.discType, discValue: l.discValue, alteration: l.alteration })),
    });
    setModal(null); clear(); setDoneId(r.invoiceId);
  };

  // ---------------------------------------------------------------- keyboard shortcuts
  useEffect(() => {
    const onKey = (e) => {
      if (document.querySelector('[data-modal]')) return;
      const inScan = document.activeElement?.hasAttribute('data-scan-input');
      const scanEmpty = !inScan || !document.activeElement.value;
      const keys = {
        F2: () => scanRef.current?.focus(),
        F3: () => custRef.current?.focus(),
        F6: () => lines.length && setModal({ type: 'hold' }),
        F7: () => setModal({ type: 'holds' }),
        F8: () => lines.length && setModal({ type: 'disc', idx: 'cart' }),
        F9: () => lines.length && setModal({ type: 'pay' }),
      };
      if (keys[e.key]) { e.preventDefault(); keys[e.key](); return; }
      if (!scanEmpty || sel < 0 || !lines[sel]) return;
      if (e.key === '+' || e.key === '=') { e.preventDefault(); setQty(sel, lines[sel].qty + step(lines[sel])); }
      else if (e.key === '-') { e.preventDefault(); setQty(sel, lines[sel].qty - step(lines[sel])); }
      else if (e.key === 'Delete') { e.preventDefault(); remove(sel); }
      else if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
      else if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(lines.length - 1, s + 1)); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Enter on the "bill saved" screen prints; Esc starts the next bill
  useEffect(() => { if (!doneId) setTimeout(() => scanRef.current?.focus(), 50); }, [doneId]);

  const items = bill.items;
  return (
    <div className="-m-3 grid grid-cols-1 pb-20 sm:-m-4 lg:-m-6 lg:h-screen lg:grid-cols-[1fr_360px] lg:pb-0">
      {/* ---------------------------------------------------------- cart */}
      <section className="flex min-h-0 flex-col p-3 sm:p-4">
        <div className="mb-3 flex items-center gap-2">
          <div className="flex-1"><VariantSearch ref={scanRef} onPick={addVariant} autoFocus big keepFocus placeholder="Scan garment tag or type name / SKU / design code…  (F2)" /></div>
          <button className="btn-ghost" onClick={() => setModal({ type: 'holds' })}>Recall <span className="kbd">F7</span></button>
        </div>
        <div className="card min-h-[30vh] flex-1 overflow-y-auto lg:min-h-0">
          {!lines.length ? (
            <Empty>
              <div className="mb-2 text-4xl">🛍️</div>
              Scan a tag to start the bill. Type <span className="kbd">3*</span> before a scan to add 3 pieces.
            </Empty>
          ) : (
            <>
            {/* phones: one card per line */}
            <ul className="divide-y divide-stone-100 md:hidden">
              {lines.map((l, i) => {
                const it = items[i];
                return (
                  <li key={l.key} className={`p-3 ${i === sel ? 'bg-brand-50' : ''}`} onClick={() => setSel(i)}>
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-stone-900">{l.productName}</div>
                        <div className="text-xs text-stone-500">{[l.size, l.color].filter(Boolean).join(' · ')} · {inr(l.unitPrice)}{l.unit === 'MTR' ? '/m' : ''} · GST {it?.gstRate}%</div>
                        {(l.qty > l.stock || l.alteration) && <div className="mt-1 flex gap-1">
                          {l.qty > l.stock && <Badge color="red">Stock {fmtQty(l.stock, l.unit)}</Badge>}
                          {l.alteration && <Badge color="amber">✂ Alteration</Badge>}</div>}
                      </div>
                      <div className="num text-right font-semibold">{inr(it?.lineTotal)}</div>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <button className="h-9 w-9 rounded-lg bg-stone-100 text-lg" onClick={(e) => { e.stopPropagation(); setQty(i, l.qty - step(l)); }}>−</button>
                      {l.unit === 'MTR'
                        ? <button className="num h-9 min-w-[4rem] rounded-lg border border-stone-200 px-2 font-semibold" onClick={(e) => { e.stopPropagation(); setModal({ type: 'len', idx: i }); }}>{fmtQty(l.qty, 'MTR')}</button>
                        : <span className="num w-8 text-center font-semibold">{l.qty}</span>}
                      <button className="h-9 w-9 rounded-lg bg-stone-100 text-lg" onClick={(e) => { e.stopPropagation(); setQty(i, l.qty + step(l)); }}>+</button>
                      <button className="btn-ghost btn-sm ml-auto" onClick={(e) => { e.stopPropagation(); setModal({ type: 'disc', idx: i }); }}>
                        {l.discValue ? (l.discType === 'PCT' ? `${l.discValue}% off` : `${inr(l.discValue)} off`) : '+ Disc'}</button>
                      <button className={`btn-ghost btn-sm ${l.alteration ? 'text-amber-600' : ''}`} onClick={(e) => { e.stopPropagation(); setModal({ type: 'alt', idx: i }); }}>✂</button>
                      <button className="btn-ghost btn-sm text-red-600" onClick={(e) => { e.stopPropagation(); remove(i); }}>✕</button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <table className="hidden w-full text-sm md:table">
              <thead className="sticky top-0 z-10 border-b border-stone-200 bg-stone-50">
                <tr><th className="th w-8">#</th><th className="th">Item</th><th className="th text-right">Price</th><th className="th text-center">Qty</th><th className="th text-right">Disc.</th><th className="th text-right">GST</th><th className="th text-right">Amount</th><th className="th w-20" /></tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {lines.map((l, i) => {
                  const it = items[i];
                  return (
                    <tr key={l.key} onClick={() => setSel(i)} className={`cursor-pointer ${i === sel ? 'bg-brand-50' : 'hover:bg-stone-50'}`}>
                      <td className="td text-stone-400">{i + 1}</td>
                      <td className="td">
                        <div className="font-medium text-stone-900">{l.productName}</div>
                        <div className="text-xs text-stone-500">{[l.size, l.color].filter(Boolean).join(' · ')} · {l.sku}
                          {l.qty > l.stock && <Badge color="red" className="ml-2">Stock {fmtQty(l.stock, l.unit)}</Badge>}
                          {l.alteration && <Badge color="amber" className="ml-2">✂ Alteration</Badge>}
                        </div>
                      </td>
                      <td className="td num text-right">{inr(l.unitPrice)}{l.unit === 'MTR' ? '/m' : ''}{l.mrp > l.unitPrice && <div className="text-[11px] text-stone-400 line-through">{inr(l.mrp)}</div>}</td>
                      <td className="td">
                        <div className="flex items-center justify-center gap-1">
                          <button className="h-7 w-7 rounded-md bg-stone-100 hover:bg-stone-200" onClick={(e) => { e.stopPropagation(); setQty(i, l.qty - step(l)); }}>−</button>
                          {l.unit === 'MTR'
                            ? <button className="num min-w-[3.5rem] rounded-md border border-stone-200 px-1 py-1 text-center font-semibold" title="Change length"
                                onClick={(e) => { e.stopPropagation(); setModal({ type: 'len', idx: i }); }}>{fmtQty(l.qty, 'MTR')}</button>
                            : <input className="num w-10 rounded-md border border-stone-200 py-1 text-center" value={l.qty} onClick={(e) => e.stopPropagation()}
                                onChange={(e) => setQty(i, parseInt(e.target.value || '1', 10) || 1)} />}
                          <button className="h-7 w-7 rounded-md bg-stone-100 hover:bg-stone-200" onClick={(e) => { e.stopPropagation(); setQty(i, l.qty + step(l)); }}>+</button>
                        </div>
                      </td>
                      <td className="td text-right">
                        <button className="num rounded px-1.5 py-0.5 text-xs hover:bg-stone-200" onClick={(e) => { e.stopPropagation(); setModal({ type: 'disc', idx: i }); }}>
                          {l.discValue ? (l.discType === 'PCT' ? `${l.discValue}%` : inr(l.discValue)) : <span className="text-stone-400">+ disc</span>}
                        </button>
                      </td>
                      <td className="td num text-right text-xs">{it?.gstRate}%</td>
                      <td className="td num text-right font-semibold">{inr(it?.lineTotal)}</td>
                      <td className="td">
                        <div className="flex justify-end gap-1">
                          <button title="Alteration" className={`rounded p-1 hover:bg-stone-200 ${l.alteration ? 'text-amber-600' : 'text-stone-400'}`} onClick={(e) => { e.stopPropagation(); setModal({ type: 'alt', idx: i }); }}>✂</button>
                          <button title="Remove (Del)" className="rounded p-1 text-stone-400 hover:bg-red-50 hover:text-red-600" onClick={(e) => { e.stopPropagation(); remove(i); }}>✕</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </>
          )}
        </div>
        <div className="mt-2 hidden flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500 lg:flex">
          {[['F2', 'Scan'], ['F3', 'Customer'], ['F6', 'Hold'], ['F7', 'Recall'], ['F8', 'Bill discount'], ['F9', 'Pay'], ['+/−', 'Qty'], ['Del', 'Remove'], ['Alt ↑↓', 'Select line']].map(([k, l]) => <span key={k}><span className="kbd">{k}</span> {l}</span>)}
        </div>
      </section>

      {/* ---------------------------------------------------------- side panel */}
      <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto border-stone-200 bg-surface p-3 sm:p-4 lg:border-l">
        <div>
          <div className="label">Customer <span className="kbd">F3</span></div>
          <CustomerBox ref={custRef} customer={customer} onChange={(c) => { setCustomer(c); setPosOverride(''); }} />
        </div>
        {/* Place of supply decides CGST + SGST (same state) or IGST (other state). Usually the shop's own state. */}
        <div className={`rounded-lg px-3 py-2 text-xs ${interstate ? 'bg-amber-50 text-amber-900 ring-1 ring-amber-200' : 'bg-stone-50 text-stone-600'}`}>
          <div className="flex items-center gap-2">
            <span className="flex-1">
              {interstate ? <>Sale to <b>{STATES[placeOfSupply]}</b> · IGST</> : <><b>{STATES[placeOfSupply]}</b> · local sale (CGST + SGST)</>}
              {' · '}prices {settings.priceMode === 'INCLUSIVE' ? 'include' : 'exclude'} GST
            </span>
            {!editPos && <button className="shrink-0 underline" onClick={() => setEditPos(true)}>Change</button>}
          </div>
          {editPos && (
            <select autoFocus className="input mt-2" value={placeOfSupply} onChange={(e) => { setPosOverride(e.target.value); setEditPos(false); }} onBlur={() => setEditPos(false)}>
              {stateOptions(settings.stateCode).map(([c, n]) => <option key={c} value={c}>{n}{c === settings.stateCode ? ' (this shop)' : ''}</option>)}
            </select>
          )}
        </div>

        <div className="space-y-1 rounded-xl bg-stone-50 p-3 text-sm">
          <Row l={`Items (${[lines.filter((l) => l.unit !== 'MTR').reduce((a, l) => a + l.qty, 0) + ' pcs',
            ...(lines.some((l) => l.unit === 'MTR') ? [fmtQty(lines.filter((l) => l.unit === 'MTR').reduce((a, l) => a + l.qty, 0), 'MTR')] : [])].join(' + ')})`} r={inr(bill.grossAmount)} />
          {bill.discountTotal > 0 && <Row l="Discount" r={'− ' + inr(bill.discountTotal)} tone="text-emerald-700" />}
          <Row l="Taxable value" r={inr(bill.taxableTotal)} />
          {interstate ? <Row l="IGST" r={inr(bill.igstTotal)} /> : <><Row l="CGST" r={inr(bill.cgstTotal)} /><Row l="SGST" r={inr(bill.sgstTotal)} /></>}
          {bill.roundOff !== 0 && <Row l="Round off" r={inr(bill.roundOff)} />}
          <div className="flex items-baseline justify-between border-t border-stone-200 pt-2">
            <span className="font-semibold">Total</span><span className="num text-3xl font-bold text-stone-900">{inr(bill.grandTotal)}</span>
          </div>
          {needsPin && <p className="text-xs text-amber-700">Discount {bill.maxDiscountPct}% is above {settings.discountPinPct}% — Admin PIN needed at payment.</p>}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button className="btn-ghost" disabled={!lines.length} onClick={() => setModal({ type: 'disc', idx: 'cart' })}>Bill discount <span className="kbd">F8</span></button>
          <button className="btn-ghost" disabled={!lines.length} onClick={() => setModal({ type: 'hold' })}>Hold <span className="kbd">F6</span></button>
          <button className="btn-ghost col-span-2 text-red-600" disabled={!lines.length} onClick={() => confirm('Clear this bill?') && clear()}>Clear bill</button>
        </div>
        <button className="btn-accent mt-auto hidden py-4 text-lg lg:flex" disabled={!lines.length || bill.grandTotal <= 0} onClick={() => setModal({ type: 'pay' })}>
          Pay {inr(bill.grandTotal)} <span className="kbd">F9</span>
        </button>
      </aside>

      {/* phones: total and Pay always visible, just above the bottom tabs */}
      <div className="fixed inset-x-0 z-20 flex items-center gap-3 border-t border-stone-200 bg-surface px-3 py-2 shadow-[0_-4px_12px_rgba(0,0,0,.08)] lg:hidden"
        style={{ bottom: 'calc(3.5rem + env(safe-area-inset-bottom))' }}>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[11px] text-stone-500">{lines.length} item{lines.length === 1 ? '' : 's'}{bill.discountTotal > 0 ? ` · saved ${inr(bill.discountTotal)}` : ''}</div>
          <div className="num text-xl font-bold text-stone-900">{inr(bill.grandTotal)}</div>
        </div>
        <button className="btn-accent px-6 py-3 text-base" disabled={!lines.length || bill.grandTotal <= 0} onClick={() => setModal({ type: 'pay' })}>Pay</button>
      </div>

      {/* ---------------------------------------------------------- modals */}
      {modal?.type === 'pay' && <PaymentModal due={bill.grandTotal} customer={customer} settings={settings} needsPin={needsPin} onSubmit={pay} onClose={() => setModal(null)} />}
      {modal?.type === 'disc' && (
        <DiscountModal
          initial={modal.idx === 'cart' ? cartDiscount : { type: lines[modal.idx].discType, value: lines[modal.idx].discValue }}
          title={modal.idx === 'cart' ? 'Bill discount' : `Discount — ${lines[modal.idx].productName}`}
          limit={settings.discountPinPct}
          onClose={() => setModal(null)}
          onApply={(d) => {
            if (modal.idx === 'cart') setCartDiscount(d.value ? d : null);
            else setLines((ls) => ls.map((l, j) => (j === modal.idx ? { ...l, discType: d.type, discValue: d.value } : l)));
            setModal(null);
          }} />
      )}
      {modal?.type === 'alt' && (
        <AlterationModal line={lines[modal.idx]} onClose={() => setModal(null)}
          onSave={(a) => { setLines((ls) => ls.map((l, j) => (j === modal.idx ? { ...l, alteration: a } : l))); setModal(null); }} />
      )}
      {modal?.type === 'len' && (
        <LengthModal
          name={modal.variant ? modal.variant.productName : lines[modal.idx].productName}
          detail={modal.variant ? [modal.variant.color, `${inr(modal.variant.sellingPrice)}/m`, `${fmtQty(modal.variant.stock, 'MTR')} on the roll`].filter(Boolean).join(' · ')
            : `${inr(lines[modal.idx].unitPrice)}/m`}
          price={modal.variant ? Number(modal.variant.sellingPrice) : lines[modal.idx].unitPrice}
          initial={modal.variant ? '' : String(lines[modal.idx].qty)}
          onClose={() => setModal(null)}
          onSave={(m) => {
            if (modal.variant) { setModal(null); addVariant(modal.variant, m, true); }
            else { setQty(modal.idx, m); setModal(null); }
          }} />
      )}
      {modal?.type === 'hold' && <HoldModal onClose={() => setModal(null)} onHold={hold} customer={customer} />}
      {modal?.type === 'holds' && <HoldsModal onClose={() => setModal(null)} onPick={recall} />}
      {doneId && <DoneView id={doneId} onNew={() => setDoneId(null)} />}
    </div>
  );
}

const Row = ({ l, r, tone = '' }) => <div className={`flex justify-between ${tone}`}><span className="text-stone-600">{l}</span><span className="num">{r}</span></div>;

function DoneView({ id, onNew }) {
  // Enter = print receipt (focused button); Esc = next bill
  return <BillView id={id} done onNew={onNew} />;
}

function DiscountModal({ initial, title, limit, onApply, onClose }) {
  const [type, setType] = useState(initial?.type || 'PCT');
  const [value, setValue] = useState(initial?.value ? String(initial.value) : '');
  const submit = (e) => { e?.preventDefault(); onApply({ type, value: Number(value) || 0 }); };
  return (
    <Modal title={title} onClose={onClose} footer={<>
      <button className="btn-ghost" onClick={() => onApply({ type, value: 0 })}>Remove discount</button>
      <button className="btn-primary" onClick={submit}>Apply</button>
    </>}>
      <form onSubmit={submit} className="space-y-3">
        <div className="inline-flex rounded-lg bg-stone-100 p-1">
          {[['PCT', '% off'], ['FLAT', '₹ off']].map(([k, l]) => (
            <button type="button" key={k} className={`tab ${type === k ? 'tab-active' : ''}`} onClick={() => setType(k)}>{l}</button>
          ))}
        </div>
        <input autoFocus className="input num text-lg" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ''))} placeholder={type === 'PCT' ? 'e.g. 10' : 'e.g. 200'} />
        <div className="flex flex-wrap gap-1.5">
          {(type === 'PCT' ? [5, 10, 15, 20] : [50, 100, 200, 500]).map((v) => <button type="button" key={v} className="btn-ghost btn-sm" onClick={() => setValue(String(v))}>{type === 'PCT' ? `${v}%` : `₹${v}`}</button>)}
        </div>
        <p className="text-xs text-stone-500">Discounts above {limit}% need an Admin PIN. Every discount is recorded in the audit log.</p>
      </form>
    </Modal>
  );
}

function AlterationModal({ line, onSave, onClose }) {
  const [notes, setNotes] = useState(line.alteration?.notes || '');
  const [dueDate, setDueDate] = useState(line.alteration?.dueDate || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  return (
    <Modal title={`Alteration — ${line.productName}`} onClose={onClose} footer={<>
      {line.alteration && <button className="btn-ghost mr-auto text-red-600" onClick={() => onSave(null)}>Remove</button>}
      <button className="btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={!notes.trim()} onClick={() => onSave({ notes, dueDate })}>Save</button>
    </>}>
      <div className="space-y-3">
        <Field label="What needs to be done"><textarea autoFocus rows={3} className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder='e.g. Shorten sleeves to 11", take in waist by 1"' /></Field>
        <div className="flex flex-wrap gap-1.5">
          {['Sleeve length', 'Waist fitting', 'Length (hem)', 'Blouse stitching', 'Fall & pico', 'Add lining'].map((t) => (
            <button key={t} type="button" className="btn-ghost btn-sm" onClick={() => setNotes((n) => (n ? n + ', ' : '') + t + ': ')}>{t}</button>
          ))}
        </div>
        <Field label="Ready by"><input type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

const LENGTHS = [0.5, 1, 1.25, 1.5, 2, 2.25, 2.5, 3, 4, 5];
function LengthModal({ name, detail, price, initial, onSave, onClose }) {
  const [v, setV] = useState(initial || '');
  const m = normQty(v, 'MTR');
  const ok = m > 0;
  const save = (e) => { e?.preventDefault(); if (ok) onSave(m); };
  return (
    <Modal title={`Length — ${name}`} onClose={onClose} footer={<>
      <button className="btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={!ok} onClick={save}>Add {ok ? fmtQty(m, 'MTR') : ''}</button>
    </>}>
      <form onSubmit={save} className="space-y-3">
        <p className="text-sm text-stone-500">{detail}</p>
        <div className="flex items-center gap-2">
          <input autoFocus className="input num text-2xl font-semibold" inputMode="decimal" placeholder="e.g. 1.25" value={v}
            onChange={(e) => setV(e.target.value.replace(/[^\d.]/g, ''))} />
          <span className="text-lg font-semibold text-stone-600">metres</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {LENGTHS.map((l) => <button type="button" key={l} className="btn-ghost btn-sm" onClick={() => onSave(l)}>{l} m</button>)}
        </div>
        {ok && <p className="text-sm">Amount: <b className="num">{inr(Math.round(m * price * 100) / 100)}</b> <span className="text-stone-500">(before discount)</span></p>}
        {v && !ok && <p className="text-sm text-red-600">Use metres with up to 2 decimals, e.g. 1.25</p>}
        <p className="text-xs text-stone-500">Tip: type the length before scanning, e.g. <span className="kbd">1.25*</span> then scan, to skip this box.</p>
      </form>
    </Modal>
  );
}

function HoldModal({ onHold, onClose, customer }) {
  const [label, setLabel] = useState(customer?.name || '');
  return (
    <Modal title="Park this bill" onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={() => onHold(label)}>Hold bill</button></>}>
      <form onSubmit={(e) => { e.preventDefault(); onHold(label); }}>
        <Field label="Label (optional)" hint="e.g. 'Lady in green saree — trying lehenga'"><input autoFocus className="input" value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
      </form>
    </Modal>
  );
}

function HoldsModal({ onPick, onClose }) {
  const [holds, setHolds] = useState(null);
  useEffect(() => { api.get('/holds').then(setHolds); }, []);
  return (
    <Modal title="Parked bills" onClose={onClose} wide>
      {!holds ? 'Loading…' : !holds.length ? <Empty>No parked bills.</Empty> : (
        <ul className="divide-y divide-stone-100">
          {holds.map((h) => {
            const total = h.cart.lines.reduce((a, l) => a + l.unitPrice * l.qty, 0);
            return (
              <li key={h.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <div className="font-medium">{h.label || h.customer_name || 'Walk-in'} <span className="text-xs text-stone-500">· {h.cart.lines.length} items · ~{inr(total)}</span></div>
                  <div className="text-xs text-stone-500">{fmtDateTime(h.created_at)} by {h.user_name}</div>
                </div>
                <div className="flex gap-2">
                  <button className="btn-ghost btn-sm text-red-600" onClick={async () => { await api.del('/holds/' + h.id); setHolds(holds.filter((x) => x.id !== h.id)); }}>Discard</button>
                  <button className="btn-primary btn-sm" onClick={() => onPick(h)}>Resume</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
