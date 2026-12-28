import { useState } from 'react';
import { Modal } from './ui.jsx';
import { THEMES, loadTheme, saveTheme } from '../lib/theme.js';

/** Colour theme + light / dark. Saved on this device only. */
export default function ThemePicker({ onClose }) {
  const [t, setT] = useState(loadTheme);
  const pick = (patch) => { const n = { ...t, ...patch }; setT(n); saveTheme(n); };
  return (
    <Modal title="Theme" onClose={onClose} footer={<button className="btn-primary" onClick={onClose}>Done</button>}>
      <div className="label">Colour</div>
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {THEMES.map(([key, name, shades, side]) => (
          <button key={key} onClick={() => pick({ color: key })}
            className={`flex flex-col items-center gap-1.5 rounded-xl p-2 text-xs ring-1 transition ${t.color === key ? 'bg-brand-50 font-semibold ring-2 ring-brand-600' : 'ring-stone-200 hover:bg-stone-50'}`}>
            <span className="flex h-9 w-full overflow-hidden rounded-lg">
              <span className="w-1/3" style={{ background: side }} />
              <span className="w-1/3" style={{ background: shades[7] }} />
              <span className="w-1/3" style={{ background: shades[1] }} />
            </span>
            {name}
          </button>
        ))}
      </div>
      <div className="label">Mode</div>
      <div className="grid grid-cols-3 gap-2">
        {[['light', '☀️ Light'], ['dark', '🌙 Dark'], ['auto', '⚙️ Auto']].map(([m, l]) => (
          <button key={m} onClick={() => pick({ mode: m })}
            className={`rounded-xl px-3 py-2.5 text-sm ring-1 ${t.mode === m ? 'bg-brand-50 font-semibold ring-2 ring-brand-600' : 'ring-stone-200 hover:bg-stone-50'}`}>{l}</button>
        ))}
      </div>
      <p className="mt-3 text-xs text-stone-500">“Auto” follows the phone or computer setting. The theme is saved on this device only, so each phone and PC can have its own. Printed bills and labels are always black on white.</p>
    </Modal>
  );
}
