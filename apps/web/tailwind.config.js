/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        ground: 'var(--ground)', surface: 'var(--surface)', sunk: 'var(--sunk)', line: 'var(--line)', ink: 'var(--ink)', dim: 'var(--ink-dim)',
        orange: 'var(--orange)', accent: 'var(--accent)', leaf: 'var(--leaf)', ripe: 'var(--ripe)', rot: 'var(--rot)', crate: 'var(--crate)',
      },
      fontFamily: { sans: ['"Archivo Variable"', 'Archivo', 'system-ui', 'sans-serif'] },
      fontSize: { s14: ['14px', '20px'], s16: ['16px', '24px'], s20: ['20px', '26px'], s28: ['28px', '32px'], s40: ['40px', '42px'], s64: ['64px', '64px'] },
    },
  },
  plugins: [],
};
