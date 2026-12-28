import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './lib/auth.jsx';
import { PrintProvider } from './lib/print.jsx';
import { ToastProvider } from './components/ui.jsx';
// Bill font, bundled so every computer and phone prints the same (Roboto Condensed, SIL Open Font Licence)
import '@fontsource/roboto-condensed/400.css';
import '@fontsource/roboto-condensed/700.css';
import '@fontsource/roboto-condensed/900.css';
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
