/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        ground: 'var(--ground)', surface: 'var(--surface)', sunk: 'var(--sunk)', line: 'var(--line)', ink: 'var(--ink)', dim: 'var(--ink-dim)',
        edge: 'var(--control)', rule: 'var(--line-strong)', orange: 'var(--accent)', accent: 'var(--accent-ink)', leaf: 'var(--leaf)', ripe: 'var(--ripe)', rot: 'var(--rot)',
      },
      fontFamily: { sans: ['var(--font-ui)'], display: ['var(--font-display)'] },
      // The design system's scale: labels 500, titles 600, figures 700. Nothing heavier.
      fontWeight: { semibold: '600', bold: '600', extrabold: '700' },
      borderRadius: { md: '6px', lg: '10px', xl: '14px', '2xl': '16px', panel: '22px', sheet: '26px', stage: '32px' },
      boxShadow: { 1: 'var(--shadow-1)', 2: 'var(--shadow-2)', 3: 'var(--shadow-3)' },
      fontSize: { s14: ['14px', '20px'], s16: ['16px', '24px'], s20: ['20px', '26px'], s28: ['28px', '32px'], s40: ['40px', '42px'], s64: ['64px', '64px'] },
    },
  },
  plugins: [],
};
