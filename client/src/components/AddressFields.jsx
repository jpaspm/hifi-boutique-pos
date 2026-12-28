import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { stateOptions } from '../lib/util.js';

let districtsCache;
export const useDistricts = () => {
  const [d, setD] = useState(districtsCache || []);
  useEffect(() => { if (!districtsCache) api.get('/places/districts').then((x) => { districtsCache = x; setD(x); }).catch(() => {}); }, []);
  return d;
};

/** Type a village / town or a pincode and pick it: fills district and pincode. Any name can be typed. */
export function PlaceInput({ value, onChange, onPick, placeholder = 'Village / town (type to search)', autoFocus }) {
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const timer = useRef();
  const search = (text) => {
    clearTimeout(timer.current);
    if (text.trim().length < 2) { setList([]); return; }
    timer.current = setTimeout(() => api.get('/places?q=' + encodeURIComponent(text.trim())).then((r) => { setList(r); setHi(0); setOpen(true); }).catch(() => {}), 200);
  };
  const pick = (p) => { onPick(p); setOpen(false); setList([]); };
  return (
    <div className="relative">
      <input className="input" value={value || ''} placeholder={placeholder} autoFocus={autoFocus} autoComplete="off"
        onChange={(e) => { onChange(e.target.value); search(e.target.value); }}
        onFocus={() => list.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!open || !list.length) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, list.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          else if (e.key === 'Enter') { e.preventDefault(); pick(list[hi]); }
          else if (e.key === 'Escape') setOpen(false);
        }} />
      {open && list.length > 0 && (
        <ul className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-lg bg-surface py-1 text-sm shadow-xl ring-1 ring-stone-200">
          {list.map((p, i) => (
            <li key={`${p.name}|${p.district}|${p.pincode}`} onMouseDown={(e) => { e.preventDefault(); pick(p); }}
              className={`flex cursor-pointer items-baseline justify-between gap-2 px-3 py-2 ${i === hi ? 'bg-brand-50' : 'hover:bg-stone-50'}`}>
              <span className="font-medium text-stone-900">{p.name}</span>
              <span className="shrink-0 text-xs text-stone-500">{[p.district, p.pincode].filter(Boolean).join(' · ')}{p.customers ? ` · ${p.customers} cust.` : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Address of a customer.  value: { address, area, district, pincode, stateCode }
 * Tamil Nadu customers pick their village from the list; "Customer from another state" shows a state list instead.
 */
export default function AddressFields({ value, onChange, compact = false }) {
  const { settings } = useAuth();
  const home = settings?.stateCode || '33';
  const districts = useDistricts();
  const v = value || {};
  const [other, setOther] = useState(() => !!v.stateCode && v.stateCode !== home);
  const set = (patch) => onChange({ ...v, ...patch });
  return (
    <div className="space-y-2">
      {!compact && <input className="input" placeholder="Door no / street (optional)" value={v.address || ''} onChange={(e) => set({ address: e.target.value })} />}
      {other
        ? <input className="input" placeholder="Town / city" value={v.area || ''} onChange={(e) => set({ area: e.target.value })} />
        : <PlaceInput value={v.area} onChange={(area) => set({ area })} onPick={(p) => set({ area: p.name, district: p.district || v.district, pincode: p.pincode || v.pincode })} />}
      <div className="grid grid-cols-[1fr_7.5rem] gap-2">
        {other
          ? <input className="input" placeholder="District" value={v.district || ''} onChange={(e) => set({ district: e.target.value })} />
          : <select className="input" value={v.district || ''} onChange={(e) => set({ district: e.target.value })}>
              <option value="">District…</option>
              {(districts.includes(v.district) || !v.district ? districts : [v.district, ...districts]).map((d) => <option key={d}>{d}</option>)}
            </select>}
        <input className="input num" inputMode="numeric" maxLength={6} placeholder="Pincode" value={v.pincode || ''} onChange={(e) => set({ pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
      </div>
      <label className="flex items-center gap-2 text-xs text-stone-600">
        <input type="checkbox" checked={other} onChange={(e) => { setOther(e.target.checked); set(e.target.checked ? { stateCode: '', area: '', district: '', pincode: '' } : { stateCode: home, area: '', district: '', pincode: '' }); }} />
        Customer from another state (IGST bill)
      </label>
      {other && (
        <select className="input" value={v.stateCode || ''} onChange={(e) => set({ stateCode: e.target.value })}>
          <option value="">Select state…</option>
          {stateOptions(home).filter(([c]) => c !== home).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
        </select>
      )}
    </div>
  );
}

/** One-line address for display: "Nallur, Namakkal 637203" */
export const placeLine = (c) => {
  if (!c) return '';
  return [c.area, [c.district, c.pincode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
};
