import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { beep, fmtQty, inr, useDebounced } from '../lib/util.js';
import { useToast } from './ui.jsx';

/**
 * Scanner-first item input.
 *  - A barcode scanner (HID keyboard wedge) types the code + Enter → exact lookup, beep, onPick(variant, qty).
 *  - Typing a name / SKU / design code shows predictive results; ↑ ↓ Enter to pick.
 *  - Prefix a quantity: "3*" then scan → qty 3.
 */
const VariantSearch = forwardRef(function VariantSearch({ onPick, placeholder = 'Scan barcode or search item…', autoFocus, big, keepFocus }, ref) {
  const [text, setText] = useState('');
  const [results, setResults] = useState([]);
  const [hi, setHi] = useState(0);
  const [open, setOpen] = useState(false);
  const inputRef = useRef();
  const toast = useToast();
  const term = useDebounced(text.replace(/^\d+\*/, ''), 160);

  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus(), clear: () => setText('') }));

  useEffect(() => {
    if (term.trim().length < 2) { setResults([]); return; }
    let alive = true;
    api.get('/variants/search?q=' + encodeURIComponent(term.trim())).then((r) => { if (alive) { setResults(r); setHi(0); setOpen(true); } }).catch(() => {});
    return () => { alive = false; };
  }, [term]);

  // Keep the scan box focused on the POS screen whenever nothing else is
  useEffect(() => {
    if (!keepFocus) return;
    const t = setInterval(() => {
      const a = document.activeElement;
      if ((!a || a === document.body) && !document.querySelector('[data-modal]')) inputRef.current?.focus();
    }, 400);
    return () => clearInterval(t);
  }, [keepFocus]);

  const pick = (v, qty = 1, given = false) => { onPick(v, qty, given); setText(''); setResults([]); setOpen(false); };

  const onKeyDown = async (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, results.length - 1)); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); return; }
    if (e.key === 'Escape') { setOpen(false); setText(''); return; }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const raw = text.trim();
    if (!raw) return;
    const m = raw.match(/^(\d{1,3}(?:\.\d{1,2})?)\*(.+)$/);
    const qty = m ? Number(m[1]) : 1;
    const code = (m ? m[2] : raw).trim();
    if (open && results.length && hi > 0) return pick(results[hi], qty, !!m);
    try {
      const v = await api.get('/variants/scan/' + encodeURIComponent(code));
      beep(true);
      pick(v, qty, !!m);
    } catch {
      if (results.length) return pick(results[hi] || results[0], qty, !!m);
      beep(false);
      toast(`No item found for "${code}"`, 'error');
      setText('');
    }
  };

  return (
    <div className="relative">
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 5v14M7 5v14M11 5v14M14 5v14M18 5v14M21 5v14" /></svg>
        </span>
        <input
          ref={inputRef}
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => { setText(e.target.value); setOpen(true); }}
          onKeyDown={onKeyDown}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onFocus={() => results.length && setOpen(true)}
          placeholder={placeholder}
          className={`input pl-10 ${big ? 'py-3 text-base' : ''}`}
          autoComplete="off"
          spellCheck={false}
          data-scan-input
        />
      </div>
      {open && results.length > 0 && (
        <ul className="absolute z-40 mt-1 max-h-80 w-full overflow-y-auto rounded-lg bg-surface py-1 shadow-xl ring-1 ring-stone-200">
          {results.map((r, i) => (
            <li key={r.variantId}
              onMouseDown={(e) => { e.preventDefault(); pick(r); }}
              onMouseEnter={() => setHi(i)}
              className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm ${i === hi ? 'bg-brand-50' : ''}`}>
              <div className="min-w-0">
                <div className="truncate font-medium text-stone-900">{r.productName}</div>
                <div className="truncate text-xs text-stone-500">{[r.size, r.color].filter(Boolean).join(' · ')} — {r.sku}</div>
              </div>
              <div className="shrink-0 text-right">
                <div className="num font-semibold">{inr(r.sellingPrice)}{r.unit === 'MTR' ? '/m' : ''}</div>
                <div className={`text-xs ${r.stock > 0 ? 'text-emerald-600' : 'text-red-600'}`}>{fmtQty(r.stock, r.unit)} in stock</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});

export default VariantSearch;
