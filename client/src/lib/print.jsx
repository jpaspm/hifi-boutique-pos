import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Print anything at an exact paper size.
 *   const print = usePrint();
 *   print(<Receipt80 bill={b} />, { size: '80mm auto' })
 *   print(<LabelSheet ... />,      { size: '50mm 25mm' })
 *   print(<InvoiceA4 ... />,       { size: 'A4', margin: '10mm' })
 */
const PrintCtx = createContext(() => {});

export function PrintProvider({ children }) {
  const [job, setJob] = useState(null);

  const print = useCallback((node, { size = '80mm auto', margin = '0' } = {}) => setJob({ node, size, margin, id: Date.now() }), []);

  useEffect(() => {
    if (!job) return;
    const style = document.createElement('style');
    style.id = 'page-size';
    style.textContent = `@page { size: ${job.size}; margin: ${job.margin}; }`;
    document.getElementById('page-size')?.remove();
    document.head.appendChild(style);
    const done = () => setJob(null);
    window.addEventListener('afterprint', done, { once: true });
    // Let barcodes / QR codes render, and the bill font load, before the dialog opens
    let t, cancelled = false;
    const fonts = document.fonts
      ? Promise.race([Promise.all(['400', '700', '900'].map((w) => document.fonts.load(`${w} 12px "Roboto Condensed"`, 'Rs ₹ 0123456789'))), new Promise((r) => setTimeout(r, 1500))])
      : Promise.resolve();
    fonts.catch(() => {}).then(() => { if (!cancelled) t = setTimeout(() => window.print(), 250); });
    return () => { cancelled = true; clearTimeout(t); window.removeEventListener('afterprint', done); };
  }, [job]);

  return (
    <PrintCtx.Provider value={print}>
      {children}
      {job && createPortal(<div key={job.id}>{job.node}</div>, document.getElementById('print-root'))}
    </PrintCtx.Provider>
  );
}

export const usePrint = () => useContext(PrintCtx);
