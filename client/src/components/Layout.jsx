import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';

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

export default function Layout() {
  const { user, isAdmin, settings, logout } = useAuth();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-screen">
      <aside className={`fixed inset-y-0 left-0 z-40 w-56 shrink-0 transform bg-stone-900 text-stone-300 transition lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex h-14 items-center gap-2 border-b border-white/10 px-4">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-kesar-500 text-lg">🧵</span>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-white">{settings?.storeName || 'Boutique POS'}</div>
            <div className="text-[11px] text-stone-400">Point of Sale</div>
          </div>
        </div>
        <nav className="space-y-0.5 p-2">
          {NAV.filter((n) => !n[3] || isAdmin).map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)}
              className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-white/10 font-medium text-white' : 'hover:bg-white/5 hover:text-white'}`}>
              <span className="w-5 text-center">{icon}</span>{label}
            </NavLink>
          ))}
        </nav>
        <div className="absolute inset-x-0 bottom-0 border-t border-white/10 p-3 text-xs">
          <div className="text-white">{user.name}</div>
          <div className="mb-2 text-stone-400">{user.role === 'ADMIN' ? 'Admin' : 'Cashier'}</div>
          <button className="text-kesar-400 hover:underline" onClick={logout}>Sign out</button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="min-w-0 flex-1">
        <div className="sticky top-0 z-20 flex h-12 items-center gap-3 border-b border-stone-200 bg-white px-3 lg:hidden">
          <button className="btn-ghost btn-sm" onClick={() => setOpen(true)} aria-label="Menu">☰</button>
          <span className="font-semibold">{settings?.storeName}</span>
        </div>
        <main className="p-4 lg:p-6"><Outlet /></main>
      </div>
    </div>
  );
}
