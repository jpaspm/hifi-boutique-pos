/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: { 50: '#fdf4f3', 100: '#fbe6e3', 200: '#f6d0cb', 300: '#eeada5', 400: '#e27f74', 500: '#d1564a', 600: '#b93d32', 700: '#9b3128', 800: '#802c25', 900: '#6b2923' },
        kesar: { 400: '#f2b33d', 500: '#e8981a', 600: '#cc7612' },
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'] },
    },
  },
  plugins: [],
};
