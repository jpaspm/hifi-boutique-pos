import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export function Modal({ open = true, title, onClose, children, footer, wide, size }) {
  const ref = useRef();
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose?.(); } };
    window.addEventListener('keydown', onKey, true);
    const first = ref.current?.querySelector('[autofocus], input:not([type=hidden]), select, textarea, button.btn-primary');
    setTimeout(() => first?.focus(), 30);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);
  if (!open) return null;
  const w = size === 'xl' ? 'max-w-5xl' : wide ? 'max-w-3xl' : 'max-w-lg';
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-stone-900/50 p-4 pt-[6vh]" data-modal onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={ref} className={`card w-full ${w} shadow-xl`}>
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3">
          <h3 className="text-base font-semibold text-stone-900">{title}</h3>
          {onClose && <button className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700" onClick={onClose} aria-label="Close">✕</button>}
        </div>
        <div className="max-h-[75vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3 rounded-b-xl">{footer}</div>}
      </div>
    </div>
  );
}

export const Field = ({ label, children, className = '', hint }) => (
  <label className={`block ${className}`}>
    {label && <span className="label">{label}</span>}
    {children}
    {hint && <span className="mt-1 block text-xs text-stone-500">{hint}</span>}
  </label>
);

const BADGE = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200', red: 'bg-red-50 text-red-700 ring-red-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200', blue: 'bg-sky-50 text-sky-700 ring-sky-200',
  stone: 'bg-stone-100 text-stone-600 ring-stone-200', brand: 'bg-brand-50 text-brand-800 ring-brand-200',
};
export const Badge = ({ color = 'stone', children, className = '' }) => (
  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${BADGE[color]} ${className}`}>{children}</span>
);

export const PageHeader = ({ title, sub, actions }) => (
  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="text-xl font-bold text-stone-900">{title}</h1>
      {sub && <p className="text-sm text-stone-500">{sub}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </div>
);

export const Empty = ({ children }) => <div className="px-4 py-10 text-center text-sm text-stone-500">{children}</div>;

export const Stat = ({ label, value, sub, tone }) => (
  <div className="card p-4">
    <div className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</div>
    <div className={`num mt-1 text-2xl font-bold ${tone === 'red' ? 'text-red-600' : 'text-stone-900'}`}>{value}</div>
    {sub && <div className="mt-0.5 text-xs text-stone-500">{sub}</div>}
  </div>
);

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="mb-4 inline-flex flex-wrap gap-1 rounded-xl bg-stone-200/70 p-1">
      {tabs.map(([k, l]) => (
        <button key={k} className={`tab ${value === k ? 'tab-active' : ''}`} onClick={() => onChange(k)}>{l}</button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- toasts
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((msg, tone = 'ok') => {
    const id = Math.random();
    setItems((x) => [...x, { id, msg, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), tone === 'error' ? 5000 : 2800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} className={`pointer-events-auto max-w-sm rounded-lg px-4 py-2.5 text-sm font-medium shadow-lg ${t.tone === 'error' ? 'bg-red-600 text-white' : 'bg-stone-900 text-white'}`}>{t.msg}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/** Small confirm-with-reason / PIN prompt. */
export function PromptModal({ title, label, type = 'text', placeholder, confirmText = 'OK', danger, onSubmit, onClose }) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => { e?.preventDefault(); setBusy(true); try { await onSubmit(v); } finally { setBusy(false); } };
  return (
    <Modal title={title} onClose={onClose} footer={<>
      <button className="btn-ghost" onClick={onClose}>Cancel</button>
      <button className={danger ? 'btn-danger' : 'btn-primary'} disabled={busy || !v} onClick={submit}>{confirmText}</button>
    </>}>
      <form onSubmit={submit}>
        <Field label={label}><input autoFocus className="input" type={type} placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value)} /></Field>
      </form>
    </Modal>
  );
}
