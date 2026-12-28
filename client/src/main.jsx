import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './lib/auth.jsx';
import { PrintProvider } from './lib/print.jsx';
import { ToastProvider } from './components/ui.jsx';
import './index.css';
import { applyTheme, loadTheme } from './lib/theme.js';

applyTheme(loadTheme());

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <PrintProvider>
            <App />
          </PrintProvider>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
