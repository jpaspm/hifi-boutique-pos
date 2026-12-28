import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { inr, useLoad } from '../lib/util.js';
import { PageHeader, Stat } from '../components/ui.jsx';

export default function Dashboard() {
  const { user } = useAuth();
  const [d] = useLoad(() => api.get('/reports/dashboard'));
  const max = Math.max(1, ...(d?.week || []).map((w) => w.sales));
  return (
    <div>
      <PageHeader title={`Namaste, ${user.name.split(' ')[0]} 🙏`} sub={new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        actions={<Link to="/pos" className="btn-primary px-5 py-2.5 text-base">🛒 Start billing</Link>} />
      {d && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Today's sales" value={inr(d.today.sales).replace('.00', '')} sub={`${d.today.bills} bills`} />
          <Stat label="Low-stock items" value={d.lowStock} tone={d.lowStock ? 'red' : undefined} sub={<Link className="underline" to="/inventory">View inventory</Link>} />
          <Stat label="Open alterations" value={d.alterations.open} sub={`${d.alterations.due} due today or overdue`} tone={d.alterations.due ? 'red' : undefined} />
          <Stat label="Parked bills" value={d.holds} sub="Resume from Billing (F7)" />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <div className="card p-4 lg:col-span-2">
            <div className="mb-3 text-sm font-semibold">Sales — last 7 days</div>
            <div className="flex h-44 items-end gap-3">
              {d.week.map((w) => (
                <div key={w.day} className="flex flex-1 flex-col items-center gap-1">
                  <div className="num text-[11px] text-stone-500">{w.sales ? '₹' + Math.round(w.sales / 1000) + 'k' : ''}</div>
                  <div className="w-full rounded-t-md bg-brand-600/85" style={{ height: `${(w.sales / max) * 130}px`, minHeight: 2 }} title={inr(w.sales)} />
                  <div className="text-[11px] text-stone-500">{new Date(w.day + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short' })}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="card p-4">
            <div className="mb-3 text-sm font-semibold">Top sellers — 30 days</div>
            <ol className="space-y-2 text-sm">
              {d.top.map((t, i) => <li key={t.product_name} className="flex justify-between gap-2"><span className="truncate">{i + 1}. {t.product_name}</span><span className="num text-stone-500">{Math.round(t.qty * 100) / 100} sold</span></li>)}
            </ol>
          </div>
        </div>
      </>}
      <div className="card mt-4 hidden p-4 text-sm text-stone-600 lg:block">
        <div className="mb-2 font-semibold text-stone-800">Billing shortcuts</div>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {[['F2', 'Scan / search'], ['F3', 'Customer'], ['F6', 'Hold bill'], ['F7', 'Recall bill'], ['F8', 'Bill discount'], ['F9', 'Pay'], ['+ / −', 'Qty of selected line'], ['Del', 'Remove line'], ['3*', 'then scan = qty 3']].map(([k, l]) => <span key={k}><span className="kbd">{k}</span> {l}</span>)}
        </div>
      </div>
    </div>
  );
}
