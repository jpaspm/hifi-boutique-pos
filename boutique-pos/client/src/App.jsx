import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import POS from './pages/POS.jsx';
import Bills from './pages/Bills.jsx';
import Returns from './pages/Returns.jsx';
import Customers from './pages/Customers.jsx';
import Alterations from './pages/Alterations.jsx';
import Products from './pages/Products.jsx';
import ProductForm from './pages/ProductForm.jsx';
import Inventory from './pages/Inventory.jsx';
import Labels from './pages/Labels.jsx';
import Reports from './pages/Reports.jsx';
import Audit from './pages/Audit.jsx';
import Settings from './pages/Settings.jsx';

export default function App() {
  const { user, isAdmin, settings } = useAuth();
  if (!user) return <Login />;
  if (!settings) return <div className="grid h-screen place-items-center text-stone-500">Loading…</div>;
  const admin = (el) => (isAdmin ? el : <Navigate to="/" replace />);
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="pos" element={<POS />} />
        <Route path="bills" element={<Bills />} />
        <Route path="returns" element={<Returns />} />
        <Route path="customers" element={<Customers />} />
        <Route path="alterations" element={<Alterations />} />
        <Route path="products" element={<Products />} />
        <Route path="products/new" element={admin(<ProductForm />)} />
        <Route path="products/:id" element={admin(<ProductForm />)} />
        <Route path="inventory" element={admin(<Inventory />)} />
        <Route path="labels" element={<Labels />} />
        <Route path="reports" element={admin(<Reports />)} />
        <Route path="audit" element={admin(<Audit />)} />
        <Route path="settings" element={admin(<Settings />)} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
