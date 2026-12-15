import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';

const AuthCtx = createContext(null);

function decode(token) {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return null; }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const t = getToken();
    const p = t && decode(t);
    return p && p.exp * 1000 > Date.now() ? p : null;
  });
  const [settings, setSettings] = useState(null);

  const refreshSettings = useCallback(async () => setSettings(await api.get('/settings')), []);

  useEffect(() => { if (user) refreshSettings().catch(() => {}); }, [user, refreshSettings]);
  useEffect(() => {
    const out = () => setUser(null);
    window.addEventListener('pos:logout', out);
    return () => window.removeEventListener('pos:logout', out);
  }, []);

  const login = async (username, password) => {
    const r = await api.post('/auth/login', { username, password });
    setToken(r.token);
    setUser(decode(r.token));
  };
  const logout = () => { setToken(null); setUser(null); setSettings(null); };

  return (
    <AuthCtx.Provider value={{ user, isAdmin: user?.role === 'ADMIN', settings, refreshSettings, login, logout }}>
      {children}
    </AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);
