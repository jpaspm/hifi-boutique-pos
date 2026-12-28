/**
 * Colour themes and light / dark mode.
 * The choice is saved on each device (phone, counter PC), so staff can pick what suits them.
 * Tailwind's `brand`, `stone`, `surface`, `side` and `ink` colours read the CSS variables set here.
 */

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t));
const rgb = (c) => c.join(' ');

const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];

// [key, name, 10 brand shades 50..900, sidebar colour]
export const THEMES = [
  ['maroon', 'Maroon', ['#fdf4f3', '#fbe6e3', '#f6d0cb', '#eeada5', '#e27f74', '#d1564a', '#b93d32', '#9b3128', '#802c25', '#6b2923'], '#1c1917'],
  ['blue', 'Royal blue', ['#eff6ff', '#dbeafe', '#bfdbfe', '#93c5fd', '#60a5fa', '#3b82f6', '#2563eb', '#1d4ed8', '#1e40af', '#1e3a8a'], '#0f1b3d'],
  ['green', 'Emerald', ['#ecfdf5', '#d1fae5', '#a7f3d0', '#6ee7b7', '#34d399', '#10b981', '#059669', '#047857', '#065f46', '#064e3b'], '#052e25'],
  ['purple', 'Purple', ['#faf5ff', '#f3e8ff', '#e9d5ff', '#d8b4fe', '#c084fc', '#a855f7', '#9333ea', '#7e22ce', '#6b21a8', '#581c87'], '#2a0f45'],
  ['pink', 'Rani pink', ['#fdf2f8', '#fce7f3', '#fbcfe8', '#f9a8d4', '#f472b6', '#ec4899', '#db2777', '#be185d', '#9d174d', '#831843'], '#3b0a24'],
  ['teal', 'Peacock', ['#f0fdfa', '#ccfbf1', '#99f6e4', '#5eead4', '#2dd4bf', '#14b8a6', '#0d9488', '#0f766e', '#115e59', '#134e4a'], '#042f2e'],
  ['charcoal', 'Charcoal', ['#f8fafc', '#f1f5f9', '#e2e8f0', '#cbd5e1', '#94a3b8', '#64748b', '#475569', '#334155', '#1e293b', '#0f172a'], '#0f172a'],
];

// Neutral greys. In dark mode the scale is flipped: "stone-900" text becomes light, "stone-50" backgrounds become dark.
const STONE_LIGHT = { 50: '#fafaf9', 100: '#f5f5f4', 200: '#e7e5e4', 300: '#d6d3d1', 400: '#a8a29e', 500: '#78716c', 600: '#57534e', 700: '#44403c', 800: '#292524', 900: '#1c1917' };
const STONE_DARK = { 50: '#24201e', 100: '#141211', 200: '#38322e', 300: '#4b4540', 400: '#8a837d', 500: '#a8a29e', 600: '#c4beb8', 700: '#d6d3d1', 800: '#e7e5e4', 900: '#f5f5f4' };

const KEY = 'pos_theme';
export const DEFAULT_THEME = { color: 'maroon', mode: 'light' };

export function loadTheme() {
  try { return { ...DEFAULT_THEME, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULT_THEME }; }
}

const systemDark = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
export const isDark = (t) => t.mode === 'dark' || (t.mode === 'auto' && systemDark());

function vars(t) {
  const th = THEMES.find((x) => x[0] === t.color) || THEMES[0];
  const dark = isDark(t);
  const stone = dark ? STONE_DARK : STONE_LIGHT;
  const surface = dark ? hex('#1d1a18') : [255, 255, 255];
  const brand = th[2].map(hex);
  const out = {};
  SHADES.forEach((s, i) => {
    let c = brand[i];
    if (dark) {
      // pale tints (selected rows, badges, rings) become dark tints; dark text shades become light
      if (s <= 200) c = mix(surface, brand[8], [0.35, 0.5, 0.65][i]);
      if (s === 800 || s === 900) c = brand[s === 800 ? 3 : 2];
    }
    out[`--brand-${s}`] = rgb(c);
    out[`--stone-${s}`] = rgb(hex(stone[s]));
  });
  out['--surface'] = rgb(surface);
  out['--side'] = rgb(dark ? hex('#0f0d0c') : hex(th[3]));
  out['--ink'] = rgb(hex('#1c1917'));
  return { out, dark, side: th[3] };
}

const lightPrint = () => SHADES.map((s) => `--stone-${s}:${rgb(hex(STONE_LIGHT[s]))} !important;`).join('') + '--surface:255 255 255 !important;';

let mql;
export function applyTheme(t) {
  const { out, dark, side } = vars(t);
  let el = document.getElementById('theme-vars');
  if (!el) { el = document.createElement('style'); el.id = 'theme-vars'; document.head.appendChild(el); }
  // Printouts (receipts, labels, A4) always stay black on white
  el.textContent = `:root{${Object.entries(out).map(([k, v]) => `${k}:${v};`).join('')}}@media print{:root{${lightPrint()}}}`;
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f0d0c' : side);
  // Follow the phone / computer setting live when "Auto" is chosen
  if (mql) mql.onchange = null;
  if (t.mode === 'auto' && window.matchMedia) { mql = window.matchMedia('(prefers-color-scheme: dark)'); mql.onchange = () => applyTheme(t); }
}

export function saveTheme(t) {
  try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* storage unavailable */ }
  applyTheme(t);
}
