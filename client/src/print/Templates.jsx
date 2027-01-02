import { amountInWords, billBarcode, cnBarcode, fmtQty, hsnSummary, inr, STATES } from '@shared/gst.js';
import { Barcode } from '../components/Codes.jsx';
import { fmtDateTime, fmtDate } from '../lib/util.js';

const n2 = (v) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const docTitle = (b) => (b.doc_type === 'SALE' ? 'TAX INVOICE' : b.doc_type === 'EXCHANGE' ? 'EXCHANGE NOTE' : 'SALES RETURN / CREDIT NOTE');
const PAY_LABEL = { CASH: 'Cash', UPI: 'UPI', CARD: 'Card', CREDIT_NOTE: 'Credit Note', ADVANCE: 'Advance', LOYALTY: 'Loyalty', KHATA: 'Khata (Due)' };

// ------------------------------------------------------------------------ 80mm thermal receipt
/** Darkness, size and width of 80mm bills from Settings → Printing */
export const receiptProps = (s = {}) => ({
  className: `receipt w-${s.receiptFontWeight || 'BOLD'} f-${s.receiptFontFace || 'CONDENSED'}`,
  style: { width: `${Number(s.receiptWidthMm) || 67}mm`, marginLeft: `${Number(s.receiptLeftMm ?? 1)}mm`, fontSize: `${Number(s.receiptFontSize) || 12.5}px` },
});
/** Page for bills = the printable width the printer reports (80mm roll → 72 mm, 58mm roll → 48 mm) */
export const receiptPage = (s = {}) => ({ size: `${Number(s.receiptPaperMm) || 72}mm auto`, margin: '0' });

/** Test print for Settings: shows whether both edges and the darkness are right */
export function ReceiptTest({ s }) {
  return (
    <div {...receiptProps(s)}>
      <div className="edge"><span>|&lt;- LEFT</span><span>RIGHT -&gt;|</span></div>
      <hr />
      <div className="c big">{s.storeName}</div>
      <div className="c">Test print · {new Date().toLocaleString('en-IN')}</div>
      <hr />
      <table><tbody>
        <tr><td>Anarkali Kurti Set M</td><td className="r">2,499.00</td></tr>
        <tr><td>Fabric 1.25 m x 220.00/m</td><td className="r">275.00</td></tr>
        <tr className="b"><td>TOTAL</td><td className="r big">₹2,774.00</td></tr>
      </tbody></table>
      <hr />
      <div className="c">GSTIN · HSN 6204 · CGST 2.5% · SGST 2.5%</div>
      <div className="edge"><span>|&lt;-</span><span>-&gt;|</span></div>
      <div className="c">Both arrows should print fully.</div>
    </div>
  );
}
export function Receipt80({ bill, s }) {
  const hsn = hsnSummary(bill.items);
  const inter = bill.is_interstate;
  return (
    <div {...receiptProps(s)}>
      <div className="c big">{s.storeName}</div>
      <div className="c">{s.address}{s.city ? `, ${s.city}` : ''}</div>
      {s.phone && <div className="c">Ph: {s.phone}</div>}
      {s.gstin && <div className="c b">GSTIN: {s.gstin}</div>}
      <hr />
      <div className="c b">{docTitle(bill)}{bill.status === 'VOIDED' ? ' — VOID' : ''}</div>
      <table><tbody>
        <tr><td>No: <b>{bill.invoice_no}</b></td><td className="r">{fmtDateTime(bill.created_at)}</td></tr>
        {bill.ref_invoice_no && <tr><td colSpan={2}>Against bill: {bill.ref_invoice_no}</td></tr>}
        {bill.customer_name && <tr><td colSpan={2}>Customer: {bill.customer_name} {bill.customer_phone ? `(${bill.customer_phone})` : ''}</td></tr>}
        {bill.customer_gstin && <tr><td colSpan={2}>Cust. GSTIN: {bill.customer_gstin}</td></tr>}
        <tr><td colSpan={2}>Place of supply: {bill.place_of_supply}-{STATES[bill.place_of_supply]}</td></tr>
        <tr><td colSpan={2}>Cashier: {bill.cashier_name}</td></tr>
      </tbody></table>
      <hr />
      <table>
        <thead><tr><th style={{ textAlign: 'left' }}>Item</th><th className="r">Amount</th></tr></thead>
        <tbody>
          {bill.items.map((i) => (
            <FragmentRows key={i.id} i={i} />
          ))}
        </tbody>
      </table>
      <hr />
      <table><tbody>
        <Row l="Gross amount" r={n2(bill.gross_amount)} />
        {Number(bill.discount_total) !== 0 && <Row l="Discount" r={'-' + n2(bill.discount_total)} />}
        <Row l="Taxable value" r={n2(bill.taxable_total)} />
        {inter ? <Row l="IGST" r={n2(bill.igst_total)} /> : <><Row l="CGST" r={n2(bill.cgst_total)} /><Row l="SGST" r={n2(bill.sgst_total)} /></>}
        {Number(bill.round_off) !== 0 && <Row l="Round off" r={n2(bill.round_off)} />}
      </tbody></table>
      <hr />
      <table><tbody><tr><td className="big">{Number(bill.grand_total) < 0 ? 'REFUND' : 'TOTAL'}</td><td className="r big">{inr(Math.abs(bill.grand_total))}</td></tr></tbody></table>
      <hr />
      <div className="b">HSN summary</div>
      <table>
        <thead><tr><th style={{ textAlign: 'left' }}>HSN</th><th className="r">GST%</th><th className="r">Taxable</th><th className="r">{inter ? 'IGST' : 'C+SGST'}</th></tr></thead>
        <tbody>{hsn.map((h) => (
          <tr key={h.hsn + h.rate}><td>{h.hsn}</td><td className="r">{h.rate}</td><td className="r">{n2(h.taxable)}</td><td className="r">{n2(inter ? h.igst : h.cgst + h.sgst)}</td></tr>
        ))}</tbody>
      </table>
      <hr />
      <table><tbody>
        {bill.payments.map((p) => <Row key={p.id} l={`${Number(p.amount) < 0 ? 'Refund' : 'Paid'} — ${PAY_LABEL[p.mode]}${p.reference ? ` (${p.reference})` : ''}`} r={n2(Math.abs(p.amount))} />)}
        {bill.cash_tendered && <Row l="Cash tendered" r={n2(bill.cash_tendered)} />}
        {Number(bill.change_given) > 0 && <Row l="Change returned" r={n2(bill.change_given)} />}
        {Number(bill.loyalty_earned) > 0 && <Row l="Loyalty points earned" r={bill.loyalty_earned} />}
      </tbody></table>
      {bill.creditNote && (
        <><hr /><div className="c b">CREDIT NOTE: {bill.creditNote.code}</div><div className="c">Value {inr(bill.creditNote.amount)}{bill.creditNote.expires_on ? ` · valid till ${fmtDate(bill.creditNote.expires_on)}` : ''}</div>
          <div className="c"><Barcode value={cnBarcode(bill.creditNote.code)} height={48} width={2.5} displayValue={false} /></div><div className="c" style={{ fontSize: '0.9em' }}>{bill.creditNote.code}</div></>
      )}
      {bill.alterations?.length > 0 && (
        <><hr /><div className="b">Alterations</div>{bill.alterations.map((a) => <div key={a.id}>• {a.item_desc}: {a.notes}{a.due_date ? ` — ready by ${fmtDate(a.due_date)}` : ''}</div>)}</>
      )}
      <hr />
      {/* short all-digit code with wide bars: thermal printers print it cleanly and scanners read it first time */}
      <div className="c"><Barcode value={billBarcode(bill.invoice_no, bill.doc_type)} height={48} width={2.5} displayValue={false} /></div>
      <div className="c" style={{ fontSize: '0.9em' }}>{bill.invoice_no}</div>
      {s.receiptFooter && <div className="c" style={{ marginTop: 4 }}>{s.receiptFooter}</div>}
      <div className="c" style={{ marginTop: 4 }}>Thank you! Visit again</div>
    </div>
  );
}
const Row = ({ l, r }) => <tr><td>{l}</td><td className="r">{r}</td></tr>;
function FragmentRows({ i }) {
  return (
    <>
      <tr><td colSpan={2} className="b">{i.qty < 0 ? '[RETURN] ' : ''}{i.product_name}{i.size || i.color ? ` (${[i.size, i.color].filter(Boolean).join('/')})` : ''}</td></tr>
      <tr><td>{fmtQty(i.qty, i.unit)} x {n2(i.unit_price)}{i.unit === 'MTR' ? '/m' : ''}{Number(i.discount_amount) ? ` - disc ${n2(i.discount_amount)}` : ''}</td><td className="r">{n2(i.line_total)}</td></tr>
      <tr><td colSpan={2} style={{ fontSize: 10, paddingBottom: 2 }}>HSN {i.hsn_code} · GST {i.gst_rate}%</td></tr>
    </>
  );
}

// ------------------------------------------------------------------------ A4 GST tax invoice
export function InvoiceA4({ bill, s }) {
  const inter = bill.is_interstate;
  const hsn = hsnSummary(bill.items);
  return (
    <div className="a4">
      <table className="nob"><tbody><tr>
        <td style={{ width: '60%' }}>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{s.storeName}</div>
          {s.legalName && <div>{s.legalName}</div>}
          <div>{s.address}{s.city ? `, ${s.city}` : ''}</div>
          <div>State: {s.stateCode}-{STATES[s.stateCode]} {s.phone ? ` · Ph: ${s.phone}` : ''}</div>
          {s.gstin && <div><b>GSTIN: {s.gstin}</b></div>}
        </td>
        <td className="r" style={{ verticalAlign: 'top' }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{docTitle(bill)}</div>
          <div>Original for Recipient</div>
          <div style={{ marginTop: 6 }}>No: <b>{bill.invoice_no}</b></div>
          <div>Date: {fmtDateTime(bill.created_at)}</div>
          {bill.ref_invoice_no && <div>Against invoice: {bill.ref_invoice_no}</div>}
          {bill.status === 'VOIDED' && <div style={{ color: '#b00', fontWeight: 700 }}>VOIDED</div>}
        </td>
      </tr></tbody></table>
      <table style={{ marginTop: 8 }}><tbody><tr>
        <td style={{ width: '50%' }}><b>Bill to:</b> {bill.customer_name || 'Walk-in customer'}<br />{(bill.customer?.address || bill.customer?.area) && <>{[bill.customer.address, bill.customer.area, [bill.customer.district, bill.customer.pincode].filter(Boolean).join(' ')].filter(Boolean).join(', ')}<br /></>}{bill.customer_phone && <>Mobile: {bill.customer_phone}<br /></>}{bill.customer_gstin && <>GSTIN: {bill.customer_gstin}</>}</td>
        <td><b>Place of supply:</b> {bill.place_of_supply}-{STATES[bill.place_of_supply]}<br />Supply type: {inter ? 'Inter-state (IGST)' : 'Intra-state (CGST + SGST)'}<br />Prices: {bill.price_mode === 'INCLUSIVE' ? 'inclusive of GST' : 'exclusive of GST'}</td>
      </tr></tbody></table>
      <table style={{ marginTop: 8 }}>
        <thead><tr>
          <th>#</th><th style={{ textAlign: 'left' }}>Description</th><th>HSN</th><th>Qty</th><th>Rate</th><th>Disc.</th><th>Taxable</th><th>GST %</th>
          {inter ? <th>IGST</th> : <><th>CGST</th><th>SGST</th></>}<th>Amount</th>
        </tr></thead>
        <tbody>{bill.items.map((i, k) => (
          <tr key={i.id}>
            <td className="c">{k + 1}</td>
            <td>{i.qty < 0 && <b>[Returned] </b>}{i.product_name}<br /><span style={{ color: '#555' }}>{[i.size, i.color].filter(Boolean).join(' / ')} · {i.sku}</span></td>
            <td className="c">{i.hsn_code}</td><td className="r">{fmtQty(i.qty, i.unit)}</td><td className="r">{n2(i.unit_price)}</td><td className="r">{n2(i.discount_amount)}</td>
            <td className="r">{n2(i.taxable_value)}</td><td className="c">{i.gst_rate}</td>
            {inter ? <td className="r">{n2(i.igst)}</td> : <><td className="r">{n2(i.cgst)}</td><td className="r">{n2(i.sgst)}</td></>}
            <td className="r">{n2(i.line_total)}</td>
          </tr>
        ))}</tbody>
        <tfoot><tr>
          <td colSpan={5} className="r"><b>Totals</b></td><td className="r">{n2(bill.discount_total)}</td><td className="r"><b>{n2(bill.taxable_total)}</b></td><td />
          {inter ? <td className="r">{n2(bill.igst_total)}</td> : <><td className="r">{n2(bill.cgst_total)}</td><td className="r">{n2(bill.sgst_total)}</td></>}
          <td className="r"><b>{n2(Number(bill.grand_total) - Number(bill.round_off))}</b></td>
        </tr></tfoot>
      </table>
      <table className="nob" style={{ marginTop: 8 }}><tbody><tr>
        <td style={{ width: '58%', verticalAlign: 'top', paddingRight: 12 }}>
          <table>
            <thead><tr><th>HSN</th><th>GST %</th><th>Taxable</th>{inter ? <th>IGST</th> : <><th>CGST</th><th>SGST</th></>}<th>Total tax</th></tr></thead>
            <tbody>{hsn.map((h) => (
              <tr key={h.hsn + h.rate}><td>{h.hsn}</td><td className="c">{h.rate}</td><td className="r">{n2(h.taxable)}</td>
                {inter ? <td className="r">{n2(h.igst)}</td> : <><td className="r">{n2(h.cgst)}</td><td className="r">{n2(h.sgst)}</td></>}
                <td className="r">{n2(h.cgst + h.sgst + h.igst)}</td></tr>
            ))}</tbody>
          </table>
          <p style={{ marginTop: 6 }}><b>Amount in words:</b> {Number(bill.grand_total) < 0 ? '(Refund) ' : ''}{amountInWords(bill.grand_total)}</p>
          <p><b>Payment:</b> {bill.payments.map((p) => `${PAY_LABEL[p.mode]} ${n2(p.amount)}${p.reference ? ` (${p.reference})` : ''}`).join(', ') || '—'}</p>
        </td>
        <td style={{ verticalAlign: 'top' }}>
          <table><tbody>
            <tr><td>Taxable value</td><td className="r">{n2(bill.taxable_total)}</td></tr>
            {inter ? <tr><td>IGST</td><td className="r">{n2(bill.igst_total)}</td></tr> : <><tr><td>CGST</td><td className="r">{n2(bill.cgst_total)}</td></tr><tr><td>SGST</td><td className="r">{n2(bill.sgst_total)}</td></tr></>}
            <tr><td>Round off</td><td className="r">{n2(bill.round_off)}</td></tr>
            <tr><td><b>{Number(bill.grand_total) < 0 ? 'Refund' : 'Grand total'}</b></td><td className="r"><b>{inr(Math.abs(bill.grand_total))}</b></td></tr>
          </tbody></table>
          <div style={{ marginTop: 28, textAlign: 'right' }}>For {s.legalName || s.storeName}<br /><br /><br />Authorised Signatory</div>
        </td>
      </tr></tbody></table>
      {s.receiptFooter && <p style={{ marginTop: 10, color: '#444' }}>Terms: {s.receiptFooter}</p>}
      <p style={{ color: '#777' }}>This is a computer-generated invoice.</p>
    </div>
  );
}

// ------------------------------------------------------------------------ barcode labels
/**
 * items: [{ productName, size, color, barcode, mrp, copies }]
 * skip:    leave this many labels blank at the start (use up a half-used row on a 2-up / 3-up roll)
 * outline: draw the label border (for a test print on plain receipt paper)
 */
export function LabelSheet({ items, s, skip = 0, outline = false }) {
  const w = Number(s.labelWidthMm || 50), h = Number(s.labelHeightMm || 25), cols = Number(s.labelColumns || 1), gap = Number(s.labelGapMm || 0);
  // For printers without a gap sensor (most receipt printers): each page = one label + the gap below it,
  // and the print can be nudged up/down to sit centred on the label.
  const rowGap = Number(s.labelRowGapMm || 0), offset = Number(s.labelOffsetMm || 0);
  const tags = items.flatMap((it) => Array.from({ length: Math.max(0, Number(it.copies) || 0) }, () => it));
  const cells = [...Array.from({ length: Math.max(0, Math.min(cols - 1, Number(skip) || 0)) }, () => null), ...tags];
  const rows = [];
  for (let i = 0; i < cells.length; i += cols) rows.push(cells.slice(i, i + cols));
  const barH = Math.max(18, (h - 15) * 3.4); // px, leaves room for text lines
  // 0.3 mm shorter than the page so rounding never spills onto an extra (wasted) blank label
  const rowH = `calc(${h + rowGap}mm - 0.3mm)`;
  return (
    <div>
      {rows.map((row, r) => (
        <div key={r} className="label-row" style={{ width: `${cols * w + (cols - 1) * gap}mm`, height: rowH, gap: `${gap}mm` }}>
          {row.map((t, k) => (
            <div key={k} className={outline ? 'label-outline' : ''} style={{ marginTop: `${offset}mm`, width: `${w}mm`, height: `${h}mm`, flex: 'none' }}>
              {t && <Tag t={t} s={s} w={w} h={h} barH={barH} />}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function Tag({ t, s, w = 50, h = 25, barH = 34 }) {
  if (s.labelStyle === 'JEWELLERY') return <JewelleryTag t={t} s={s} w={w} h={h} />;
  return (
    <div className="tag" style={{ width: `${w}mm`, height: `${h}mm` }}>
      <div className="store">{s.storeName}</div>
      <div className="pname">{t.productName}</div>
      <div className="meta">{[t.size && `Size: ${t.size}`, t.color].filter(Boolean).join(' · ')}</div>
      <Barcode value={t.barcode} format={s.barcodeFormat} height={barH} width={w < 45 ? 1.1 : 1.3} fontSize={9} />
      <div className="mrp">MRP {inr(t.mrp).replace('.00', '')}{t.unit === 'MTR' ? ' per metre' : ''} <small>(Incl. of all taxes)</small></div>
    </div>
  );
}

/**
 * Small tag for jewellery and accessories (e.g. 30 × 15 mm, 25 × 12 mm, 38 × 25 mm hang cards):
 * design code, barcode, number and MRP. "Print sideways" turns the content 90° for long narrow tags.
 */
export function JewelleryTag({ t, s, w = 30, h = 15 }) {
  const rotate = !!s.labelRotate;
  const W = rotate ? h : w, H = rotate ? w : h;   // the area the content is laid out in
  const showStore = H >= 20;
  const barH = Math.max(10, (H - (showStore ? 11 : 8)) * 3.4);
  const code = t.designCode || t.sku || t.productName;
  const sub = [t.size, t.color].filter(Boolean).join(' · ');
  const inner = (
    <div className="jtag" style={{ width: `${W}mm`, height: `${H}mm` }}>
      {showStore && <div className="jstore">{s.storeName}</div>}
      <div className="jcode">{code}{sub && H >= 14 ? <span className="jsub"> {sub}</span> : null}</div>
      <Barcode value={t.barcode} format={s.barcodeFormat} height={barH} width={1} fontSize={8} displayValue={false} />
      <div className="jnum">{t.barcode}</div>
      <div className="jmrp">MRP {inr(t.mrp).replace('.00', '')}</div>
    </div>
  );
  return (
    <div style={{ width: `${w}mm`, height: `${h}mm`, position: 'relative', overflow: 'hidden' }}>
      {rotate
        ? <div style={{ position: 'absolute', top: 0, left: `${w}mm`, transformOrigin: 'top left', transform: 'rotate(90deg)' }}>{inner}</div>
        : inner}
    </div>
  );
}

// ------------------------------------------------------------------------ Z report (80mm)
export function ZReport80({ z, s, closing }) {
  const t = z.totals;
  return (
    <div {...receiptProps(s)}>
      <div className="c big">{s.storeName}</div>
      <div className="c b">Z-REPORT · DAY END</div>
      <div className="c">{fmtDate(z.date)} · printed {fmtDateTime(new Date())}</div>
      <hr />
      <table><tbody>
        <Row l="Sale bills" r={t.sale_count} /><Row l="Return/exchange docs" r={t.return_count} />
        <Row l="Units sold / returned" r={`${t.sold} / ${t.returned}`} />
        <Row l="Gross sales" r={n2(t.gross_sales)} /><Row l="Returns (net)" r={n2(t.returns_net)} />
        <Row l="Discounts" r={n2(t.discounts)} />
        <tr><td className="b">NET SALES</td><td className="r b">{n2(t.net_sales)}</td></tr>
      </tbody></table>
      <hr /><div className="b">GST collected</div>
      <table><tbody><Row l="Taxable" r={n2(t.taxable)} /><Row l="CGST" r={n2(t.cgst)} /><Row l="SGST" r={n2(t.sgst)} /><Row l="IGST" r={n2(t.igst)} /></tbody></table>
      <hr /><div className="b">HSN-wise</div>
      <table><tbody>{z.hsn.map((h) => <tr key={h.hsn + h.rate}><td>{h.hsn} @{h.rate}%</td><td className="r">{h.qty}</td><td className="r">{n2(h.taxable)}</td><td className="r">{n2(h.cgst + h.sgst + h.igst)}</td></tr>)}</tbody></table>
      <hr /><div className="b">Payment modes</div>
      <table><tbody>{z.payments.map((p) => <Row key={p.mode} l={`${PAY_LABEL[p.mode]} (${p.count})`} r={n2(p.amount)} />)}
        {z.ledger.map((l) => <Row key={l.mode + l.entry_type} l={`${l.entry_type.replace('_', ' ').toLowerCase()} — ${l.mode}`} r={n2(l.amount)} />)}</tbody></table>
      <hr /><div className="b">Cash drawer</div>
      <table><tbody>
        {closing ? <>
          <Row l="Opening float" r={n2(closing.opening_cash)} /><Row l="Expected cash" r={n2(closing.expected_cash)} />
          <Row l="Counted cash" r={n2(closing.counted_cash)} /><tr><td className="b">Difference</td><td className="r b">{n2(closing.difference)}</td></tr>
        </> : <Row l="Cash sales + khata cash" r={n2(z.cash.sales + z.cash.ledger)} />}
      </tbody></table>
      <hr /><table><tbody><Row l="Voided bills" r={`${z.voids.count} (${n2(z.voids.amount)})`} /></tbody></table>
      <div className="c" style={{ marginTop: 10 }}>Signature: ________________</div>
    </div>
  );
}

export function CreditNoteSlip({ cn, s }) {
  return (
    <div {...receiptProps(s)}>
      <div className="c big">{s.storeName}</div>
      <div className="c b">{cn.kind === 'GIFT_VOUCHER' ? 'GIFT VOUCHER' : 'STORE CREDIT NOTE'}</div>
      <hr />
      <div className="c big">{inr(cn.balance ?? cn.amount)}</div>
      <div className="c">Code: <b>{cn.code}</b></div>
      <div className="c"><Barcode value={cnBarcode(cn.code)} height={48} width={2.5} displayValue={false} /></div><div className="c" style={{ fontSize: '0.9em' }}>{cn.code}</div>
      <div className="c">Issued {fmtDate(cn.created_at)}{cn.expires_on ? ` · Valid till ${fmtDate(cn.expires_on)}` : ''}</div>
      <hr />
      <div className="c">Redeemable against purchases at this store. Not exchangeable for cash.</div>
    </div>
  );
}
