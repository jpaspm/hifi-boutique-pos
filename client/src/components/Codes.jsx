import { useLayoutEffect, useRef, useState, useEffect } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';

/** SVG barcode. Falls back to Code128 if the value isn't valid for the requested format. */
export function Barcode({ value, format = 'CODE128', height = 40, width = 1.6, fontSize = 12, displayValue = true, margin = 0, className }) {
  const ref = useRef();
  useLayoutEffect(() => {
    if (!ref.current || !value) return;
    const opts = { height, width, fontSize, displayValue, margin, textMargin: 1, background: '#ffffff', lineColor: '#000000', font: 'Arial', fontOptions: 'bold' };
    try {
      JsBarcode(ref.current, String(value), { ...opts, format: format === 'EAN13' && /^\d{13}$/.test(value) ? 'EAN13' : 'CODE128' });
    } catch {
      JsBarcode(ref.current, String(value), { ...opts, format: 'CODE128' });
    }
  }, [value, format, height, width, fontSize, displayValue, margin]);
  return <svg ref={ref} className={className} />;
}

export function QR({ text, size = 180 }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    if (!text) return setSrc(null);
    QRCode.toDataURL(text, { width: size, margin: 1 }).then(setSrc).catch(() => setSrc(null));
  }, [text, size]);
  return src ? <img src={src} width={size} height={size} alt="UPI QR code" /> : null;
}
