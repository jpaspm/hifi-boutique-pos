import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import ThemePicker from './ThemePicker.jsx';

const NAV = [
  ['/', 'Dashboard', '◧'],
  ['/pos', 'Billing (POS)', '🛒'],
  ['/bills', 'Bills', '🧾'],
  ['/returns', 'Returns & Exchange', '↩'],
  ['/customers', 'Customers & Khata', '👥'],
  ['/alterations', 'Alterations', '✂'],
  ['/products', 'Products', '👗'],
  ['/inventory', 'Inventory', '📦', true],
  ['/labels', 'Barcode Labels', '🏷'],
  ['/reports', 'Reports & Day End', '📊', true],
  ['/audit', 'Audit Log', '🛡', true],
  ['/settings', 'Settings', '⚙', true],
];

// Quick buttons along the bottom of the screen on phones
const TABS = [['/', 'Home', '◧'], ['/pos', 'Billing', '🛒'], ['/bills', 'Bills', '🧾'], ['/products', 'Products', '👗']];

export default function Layout() {
  const { user, isAdmin, settings, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState(false);
  const loc = useLocation();
  const title = NAV.find(([to]) => (to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(to)))?.[1];

  return (
    <div className="flex min-h-screen">
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 transform flex-col bg-side text-white/75 transition lg:sticky lg:top-0 lg:z-40 lg:h-screen lg:w-56 lg:translate-x-0 ${open ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}`}>
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-white/10 px-4">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-kesar-500 text-lg">🧵</span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-white">{settings?.storeName || 'Boutique POS'}</div>
            <div className="text-[11px] text-white/50">Point of Sale</div>
          </div>
          <button className="rounded p-1 text-white/60 hover:text-white lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">✕</button>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
          {NAV.filter((n) => !n[3] || isAdmin).map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)}
              className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm lg:py-2 ${isActive ? 'bg-white/15 font-medium text-white' : 'hover:bg-white/5 hover:text-white'}`}>
              <span className="w-5 text-center">{icon}</span>{label}
            </NavLink>
          ))}
        </nav>
        <div className="shrink-0 border-t border-white/10 p-3 pb-safe text-xs">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-white">{user.name}</div>
              <div className="text-white/50">{user.role === 'ADMIN' ? 'Admin' : 'Cashier'}</div>
            </div>
            <button className="rounded-lg px-2 py-1 text-white/70 ring-1 ring-white/15 hover:bg-white/10 hover:text-white" onClick={() => { setTheme(true); setOpen(false); }}>🎨 Theme</button>
          </div>
          <button className="mt-2 text-kesar-400 hover:underline" onClick={logout}>Sign out</button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}

      <div className="min-w-0 flex-1">
        {/* phone / tablet top bar */}
        <div className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-stone-200 bg-surface/95 px-2 backdrop-blur lg:hidden">
          <button className="grid h-9 w-9 place-items-center rounded-lg text-lg hover:bg-stone-100" onClick={() => setOpen(true)} aria-label="Menu">☰</button>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-sm font-semibold text-stone-900">{title || settings?.storeName}</div>
            <div className="truncate text-[11px] text-stone-500">{settings?.storeName}</div>
          </div>
          <button className="grid h-9 w-9 place-items-center rounded-lg hover:bg-stone-100" onClick={() => setTheme(true)} aria-label="Theme">🎨</button>
        </div>

        <main className="p-3 pb-24 sm:p-4 sm:pb-24 lg:p-6"><Outlet /></main>

        {/* phone / tablet bottom tabs */}
        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-stone-200 bg-surface pb-safe lg:hidden">
          {TABS.map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === '/'}
              className={({ isActive }) => `flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${isActive ? 'font-semibold text-brand-700' : 'text-stone-500'}`}>
              <span className="text-lg leading-none">{icon}</span>{label}
            </NavLink>
          ))}
          <button className="flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] text-stone-500" onClick={() => setOpen(true)}>
            <span className="text-lg leading-none">☰</span>More
          </button>
        </nav>
      </div>
      {theme && <ThemePicker onClose={() => setTheme(false)} />}
    </div>
  );
}
