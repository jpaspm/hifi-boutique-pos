import { useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { STATES, fmtDate, stateOptions, useLoad } from '../lib/util.js';
import { useDistricts } from '../components/AddressFields.jsx';
import { usePrint } from '../lib/print.jsx';
import { ReceiptTest, receiptPage, receiptProps } from '../print/Templates.jsx';
import { Badge, Field, Modal, PageHeader, Tabs, useToast } from '../components/ui.jsx';

export default function Settings() {
  const { settings, refreshSettings } = useAuth();
  const toast = useToast();
  const districts = useDistricts();
  const print = usePrint();
  const [tab, setTab] = useState('store');
  const [f, setF] = useState(settings);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    try { await api.put('/settings', f); await refreshSettings(); toast('Settings saved'); } catch (e) { toast(e.message, 'error'); }
  };
  const Save = <button className="btn-primary" onClick={save}>Save settings</button>;
  return (
    <div className="max-w-4xl">
      <PageHeader title="Settings" actions={tab !== 'users' && Save} />
      <Tabs value={tab} onChange={setTab} tabs={[['store', 'Store & GSTIN'], ['tax', 'GST & pricing'], ['loyalty', 'Discounts & loyalty'], ['print', 'Printing'], ['users', 'Staff & PINs']]} />
      {tab === 'store' && (
        <div className="card grid gap-4 p-4 md:grid-cols-2">
          <Field label="Store name (on receipts & labels)"><input className="input" value={f.storeName || ''} onChange={set('storeName')} /></Field>
          <Field label="Legal / registered name"><input className="input" value={f.legalName || ''} onChange={set('legalName')} /></Field>
          <Field label="Address" className="md:col-span-2"><input className="input" value={f.address || ''} onChange={set('address')} /></Field>
          <Field label="City & PIN"><input className="input" value={f.city || ''} onChange={set('city')} /></Field>
          <Field label="State (decides CGST+SGST vs IGST)" hint={`GST state code ${f.stateCode} — the first two digits of your GSTIN`}><select className="input" value={f.stateCode} onChange={set('stateCode')}>{stateOptions(f.stateCode).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></Field>
          <Field label="Shop's district" hint="Villages of this district are listed first when adding a customer"><select className="input" value={f.storeDistrict || ''} onChange={set('storeDistrict')}>{districts.map((d) => <option key={d}>{d}</option>)}</select></Field>
          <Field label="GSTIN" hint="15 characters; first two digits must match the state code"><input className="input font-mono uppercase" value={f.gstin || ''} onChange={set('gstin')} /></Field>
          <Field label="Phone"><input className="input" value={f.phone || ''} onChange={set('phone')} /></Field>
          <Field label="UPI ID (for payment QR)"><input className="input" value={f.upiVpa || ''} onChange={set('upiVpa')} placeholder="yourstore@okhdfcbank" /></Field>
          <Field label="UPI payee name"><input className="input" value={f.upiPayeeName || ''} onChange={set('upiPayeeName')} /></Field>
        </div>
      )}
      {tab === 'tax' && (
        <div className="card grid gap-4 p-4 md:grid-cols-2">
          <Field label="Selling prices are" hint="Indian retail usually prints GST-inclusive prices (MRP incl. of all taxes)">
            <select className="input" value={f.priceMode} onChange={set('priceMode')}><option value="INCLUSIVE">Inclusive of GST</option><option value="EXCLUSIVE">Exclusive of GST (tax added on top)</option></select></Field>
          <div />
          <Field label="Apparel price threshold per piece (₹)"><input className="input num" value={f.apparelThreshold} onChange={set('apparelThreshold')} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Rate up to threshold %"><input className="input num" value={f.apparelLowRate} onChange={set('apparelLowRate')} /></Field>
            <Field label="Rate above %"><input className="input num" value={f.apparelHighRate} onChange={set('apparelHighRate')} /></Field>
          </div>
          <p className="text-xs text-stone-500 md:col-span-2">Defaults follow the GST rates effective 22 September 2025 (ready-made garments and footwear: 5% up to ₹2,500 per piece, 18% above). Sarees and fabric use a fixed 5% slab set on the product. If rates change again, update them here — no code change needed. Confirm classifications with your CA.</p>
          <Field label="Invoice series prefix" hint="Numbers reset every financial year: INV/26-27/00001"><input className="input font-mono" value={f.invoicePrefix} onChange={set('invoicePrefix')} /></Field>
          <Field label="Return / exchange series prefix"><input className="input font-mono" value={f.returnPrefix} onChange={set('returnPrefix')} /></Field>
        </div>
      )}
      {tab === 'loyalty' && (
        <div className="card grid gap-4 p-4 md:grid-cols-3">
          <Field label="Max discount without Admin PIN (%)"><input className="input num" value={f.discountPinPct} onChange={set('discountPinPct')} /></Field>
          <Field label="Loyalty points per ₹100"><input className="input num" value={f.loyaltyEarnPer100} onChange={set('loyaltyEarnPer100')} /></Field>
          <Field label="Value of 1 point (₹)"><input className="input num" value={f.loyaltyPointValue} onChange={set('loyaltyPointValue')} /></Field>
        </div>
      )}
      {tab === 'print' && (
        <div className="card grid gap-4 p-4 md:grid-cols-2">
          <Field label="Default bill print"><select className="input" value={f.receiptFormat} onChange={set('receiptFormat')}><option value="80MM">80mm thermal receipt</option><option value="A4">A4 tax invoice</option></select></Field>
          <Field label="Barcode type on labels"><select className="input" value={f.barcodeFormat} onChange={set('barcodeFormat')}><option value="CODE128">Code 128</option><option value="EAN13">EAN-13</option></select></Field>
          <Field label="Receipt footer / terms" className="md:col-span-2"><textarea className="input" rows={2} value={f.receiptFooter || ''} onChange={set('receiptFooter')} /></Field>

          <div className="rounded-xl bg-stone-50 p-3 md:col-span-2">
            <div className="mb-2 font-semibold text-stone-800">80mm bill print</div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <Field label="Paper width" hint="As shown in the printer's paper size">
                <select className="input" value={String(Number(f.receiptPaperMm) || 72)} onChange={set('receiptPaperMm')}>
                  <option value="72">72 mm (80mm roll)</option><option value="48">48 mm (58mm roll)</option><option value="80">80 mm</option>
                </select></Field>
              <Field label="Font">
                <select className="input" value={f.receiptFontFace || 'CONDENSED'} onChange={set('receiptFontFace')}>
                  <option value="CONDENSED">Condensed (recommended)</option><option value="ARIAL">Arial</option><option value="MONO">Typewriter</option>
                </select></Field>
                            <Field label="Text darkness">
                <select className="input" value={f.receiptFontWeight || 'BOLD'} onChange={set('receiptFontWeight')}>
                  <option value="NORMAL">Normal</option><option value="BOLD">Bold (recommended)</option><option value="EXTRA">Extra bold</option>
                </select></Field>
              <Field label="Text size">
                <select className="input" value={String(Number(f.receiptFontSize) || 12.5)} onChange={set('receiptFontSize')}>
                  {[[10.5, '10.5'], [11, '11'], [11.5, '11.5'], [12, '12'], [12.5, '12.5 (normal)'], [13, '13'], [13.5, '13.5'], [14, '14']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select></Field>
              <Field label="Print width mm" hint="Lower it if the right side is cut off">
                <input className="input num" type="number" step="1" min="40" max="80" value={f.receiptWidthMm ?? 67} onChange={set('receiptWidthMm')} /></Field>
              <Field label="Space on left mm" hint="Raise it if the left side is cut off">
                <input className="input num" type="number" step="0.5" min="0" max="12" value={f.receiptLeftMm ?? 1} onChange={set('receiptLeftMm')} /></Field>
            </div>
            <div className="mt-3 flex flex-wrap items-start gap-4">
              <div className="rounded bg-white p-2 shadow-inner ring-1 ring-stone-200" style={{ width: `${Number(f.receiptPaperMm) || 72}mm`, boxSizing: 'content-box', padding: 0 }} title="Preview: the white box is the printable width">
                <div {...receiptProps(f)}><div style={{ textAlign: 'center' }}>{f.storeName}</div><table><tbody><tr><td>Anarkali Kurti Set M</td><td className="r">2,499.00</td></tr><tr><td>TOTAL</td><td className="r big">₹2,499.00</td></tr></tbody></table><div className="edge"><span>|&lt;-</span><span>-&gt;|</span></div></div>
              </div>
              <div className="max-w-sm text-xs text-stone-600">
                <button className="btn-ghost mb-2" onClick={() => print(<ReceiptTest s={f} />, receiptPage(f))}>🧾 Test print</button>
                <p>The test shows arrows at both edges. If the right arrow is cut, lower the width; if the left arrow is cut, increase the space on left (or lower it if the bill sits too far right), test again, then <b>Save settings</b>.</p>
                <p className="mt-1">In the print dialog keep the printer's own paper size (for example <b>72mm × 3276mm</b>), and choose <b>Scale: Default (100)</b>, not “Fit to page”, and <b>Margins: None</b>.</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3 md:col-span-2">
            <Field label="Label width mm"><input className="input num" value={f.labelWidthMm} onChange={set('labelWidthMm')} /></Field>
            <Field label="Label height mm"><input className="input num" value={f.labelHeightMm} onChange={set('labelHeightMm')} /></Field>
            <Field label="Labels across"><input className="input num" value={f.labelColumns} onChange={set('labelColumns')} /></Field>
            <Field label="Gap mm"><input className="input num" value={f.labelGapMm} onChange={set('labelGapMm')} /></Field>
          </div>
        </div>
      )}
      {tab === 'users' && <Users />}
    </div>
  );
}

function Users() {
  const [rows, reload] = useLoad(() => api.get('/users'));
  const [edit, setEdit] = useState(null);
  const toast = useToast();
  const save = async () => {
    try {
      if (edit.id) await api.put('/users/' + edit.id, edit); else await api.post('/users', edit);
      toast('Saved'); setEdit(null); reload();
    } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <div className="card">
      <div className="flex justify-between border-b border-stone-200 p-3"><span className="font-semibold">Staff</span><button className="btn-primary btn-sm" onClick={() => setEdit({ name: '', username: '', password: '', role: 'CASHIER', pin: '' })}>+ Add staff</button></div>
      <table className="w-full text-sm"><tbody className="divide-y divide-stone-100">{(rows || []).map((u) => (
        <tr key={u.id}><td className="td font-medium">{u.name}</td><td className="td font-mono text-xs">{u.username}</td>
          <td className="td"><Badge color={u.role === 'ADMIN' ? 'brand' : 'blue'}>{u.role}</Badge> {u.has_pin && <Badge>PIN set</Badge>} {!u.active && <Badge color="red">Disabled</Badge>}</td>
          <td className="td text-stone-500">since {fmtDate(u.created_at)}</td>
          <td className="td text-right"><button className="btn-ghost btn-sm" onClick={() => setEdit({ ...u, password: '', pin: '' })}>Edit</button></td></tr>))}</tbody></table>
      {edit && (
        <Modal title={edit.id ? `Edit ${edit.name}` : 'Add staff'} onClose={() => setEdit(null)} footer={<><button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn-primary" onClick={save}>Save</button></>}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Username"><input className="input" disabled={!!edit.id} value={edit.username} onChange={(e) => setEdit({ ...edit, username: e.target.value })} /></Field>
            <Field label={edit.id ? 'New password (leave blank to keep)' : 'Password'}><input type="password" className="input" value={edit.password} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /></Field>
            <Field label="Role"><select className="input" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}><option value="CASHIER">Cashier</option><option value="ADMIN">Admin</option></select></Field>
            {edit.role === 'ADMIN' && <Field label="Approval PIN (4–6 digits)" hint="Used to approve high discounts at the counter"><input type="password" inputMode="numeric" className="input" value={edit.pin} onChange={(e) => setEdit({ ...edit, pin: e.target.value.replace(/\D/g, '').slice(0, 6) })} /></Field>}
            {edit.id && <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Active</label>}
          </div>
        </Modal>
      )}
    </div>
  );
}
