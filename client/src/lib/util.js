import { useEffect, useRef, useState } from 'react';
import { getToken } from './api.js';

export { inr, round2, STATES, fmtQty, normQty, UNITS } from '@shared/gst.js';
import { fmtQty } from '@shared/gst.js';

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
export const todayISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const isoDaysAgo = (n) => new Date(Date.now() - n * 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** Settings returned camelCased; the engine expects these keys. */
export const engineSettings = (s) => s || {};

// --------------------------------------------------------------- audio feedback (Web Audio, no files)
let ctx;
export function beep(ok = true) {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = ok ? 1650 : 220;
    g.gain.value = 0.06;
    o.connect(g); g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + (ok ? 0.08 : 0.35));
  } catch { /* audio unavailable */ }
}

// --------------------------------------------------------------- hooks
export function useDebounced(value, ms = 180) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/**
 * Live stock updates. Uses Server-Sent Events where the server supports them (shop laptop).
 * On Vercel the server answers 204, the stream closes, and this falls back to asking for
 * changes every 10 seconds.
 */
export function useStockStream(onChange) {
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    let timer = null;
    let since = null;
    let stopped = false;
    const poll = async () => {
      try {
        const r = await fetch('/api/stock/changes' + (since ? '?since=' + encodeURIComponent(since) : ''), {
          headers: { Authorization: 'Bearer ' + (getToken() || '') },
        });
        if (r.ok) {
          const d = await r.json();
          if (since && d.changes.length) cb.current(d.changes);
          since = d.now;
        }
      } catch { /* offline: try again next time */ }
      if (!stopped) timer = setTimeout(poll, 10000);
    };
    const es = new EventSource('/api/events?token=' + encodeURIComponent(getToken() || ''));
    es.addEventListener('stock', (e) => { try { cb.current(JSON.parse(e.data)); } catch { /* ignore */ } });
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED && !timer && !stopped) { es.close(); poll(); }
    };
    return () => { stopped = true; es.close(); clearTimeout(timer); };
  }, []);
}

/** Generic loader: const [data, reload, loading, error] = useLoad(() => api.get(...), [deps]) */
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    fn().then((data) => alive && setState({ data, loading: false, error: null }))
      .catch((error) => alive && setState({ data: null, loading: false, error }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return [state.data, () => setN((x) => x + 1), state.loading, state.error];
}

export function downloadCSV(filename, rows) {
  if (!rows?.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
  a.download = filename;
  a.click();
}

/** Bill summary for WhatsApp (wa.me link). */
export function whatsappLink(bill, settings) {
  const lines = [
    `*${settings?.storeName || 'Our Store'}*`,
    `${bill.doc_type === 'SALE' ? 'Invoice' : 'Return/Exchange'}: ${bill.invoice_no}`,
    `Date: ${fmtDateTime(bill.created_at)}`,
    '',
    ...bill.items.map((i) => `• ${i.product_name}${i.size || i.color ? ` (${[i.size, i.color].filter(Boolean).join('/')})` : ''} × ${fmtQty(i.qty, i.unit)} — ₹${Number(i.line_total).toLocaleString('en-IN')}`),
    '',
    Number(bill.discount_total) > 0 ? `Discount: ₹${Number(bill.discount_total).toLocaleString('en-IN')}` : null,
    `GST: ₹${(Number(bill.cgst_total) + Number(bill.sgst_total) + Number(bill.igst_total)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
    `*Total: ₹${Number(bill.grand_total).toLocaleString('en-IN')}*`,
    `Paid: ${bill.payments.map((p) => `${p.mode} ₹${Number(p.amount).toLocaleString('en-IN')}`).join(', ')}`,
    bill.creditNote ? `Credit note: ${bill.creditNote.code} (₹${bill.creditNote.balance})` : null,
    Number(bill.loyalty_earned) > 0 ? `Loyalty points earned: ${bill.loyalty_earned}` : null,
    '',
    'Thank you for shopping with us! 🙏',
  ].filter((l) => l !== null);
  const phone = String(bill.customer_phone || '').replace(/\D/g, '');
  return `https://wa.me/${phone.length === 10 ? '91' + phone : ''}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function upiLink(settings, amount, note) {
  if (!settings?.upiVpa) return null;
  const p = new URLSearchParams({ pa: settings.upiVpa, pn: settings.upiPayeeName || settings.storeName, am: Number(amount).toFixed(2), cu: 'INR', tn: note || 'Bill payment' });
  return 'upi://pay?' + p.toString().replace(/\+/g, '%20');
}

/** States for a dropdown: names only, the shop's state first, the rest A–Z. */
import { STATES as _ST } from '@shared/gst.js';
export const stateOptions = (home) => [
  ...(home && _ST[home] ? [[home, _ST[home]]] : []),
  ...Object.entries(_ST).filter(([c]) => c !== home).sort((a, b) => a[1].localeCompare(b[1])),
];
