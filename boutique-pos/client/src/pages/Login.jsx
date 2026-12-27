import { useState } from 'react';
import { useAuth } from '../lib/auth.jsx';

export default function Login() {
  const { login } = useAuth();
  const [f, setF] = useState({ username: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await login(f.username, f.password); } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  return (
    <div className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-900 via-brand-800 to-stone-900 p-4">
      <form onSubmit={submit} className="card w-full max-w-sm p-7">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-kesar-500 text-3xl">🧵</div>
          <h1 className="text-xl font-bold">Boutique POS</h1>
          <p className="text-sm text-stone-500">Sign in to start billing</p>
        </div>
        <label className="label">Username</label>
        <input autoFocus className="input mb-3" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoComplete="username" />
        <label className="label">Password</label>
        <input type="password" className="input mb-4" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="current-password" />
        {err && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        <button className="btn-primary w-full py-2.5" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="mt-4 text-center text-xs text-stone-400">Sample logins: admin / admin123 · cashier / cashier123</p>
      </form>
    </div>
  );
}
