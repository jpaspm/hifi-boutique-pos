/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // set by src/lib/theme.js (colour theme + light / dark)
        brand: { 50: 'rgb(var(--brand-50) / <alpha-value>)', 100: 'rgb(var(--brand-100) / <alpha-value>)', 200: 'rgb(var(--brand-200) / <alpha-value>)', 300: 'rgb(var(--brand-300) / <alpha-value>)', 400: 'rgb(var(--brand-400) / <alpha-value>)', 500: 'rgb(var(--brand-500) / <alpha-value>)', 600: 'rgb(var(--brand-600) / <alpha-value>)', 700: 'rgb(var(--brand-700) / <alpha-value>)', 800: 'rgb(var(--brand-800) / <alpha-value>)', 900: 'rgb(var(--brand-900) / <alpha-value>)' },
        stone: { 50: 'rgb(var(--stone-50) / <alpha-value>)', 100: 'rgb(var(--stone-100) / <alpha-value>)', 200: 'rgb(var(--stone-200) / <alpha-value>)', 300: 'rgb(var(--stone-300) / <alpha-value>)', 400: 'rgb(var(--stone-400) / <alpha-value>)', 500: 'rgb(var(--stone-500) / <alpha-value>)', 600: 'rgb(var(--stone-600) / <alpha-value>)', 700: 'rgb(var(--stone-700) / <alpha-value>)', 800: 'rgb(var(--stone-800) / <alpha-value>)', 900: 'rgb(var(--stone-900) / <alpha-value>)' },
        surface: 'rgb(var(--surface) / <alpha-value>)',
        side: 'rgb(var(--side) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        kesar: { 400: '#f2b33d', 500: '#e8981a', 600: '#cc7612' },
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'] },
    },
  },
  plugins: [],
};
