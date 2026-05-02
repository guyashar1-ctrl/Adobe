/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/**/*.{html,tsx,ts}'],
  theme: {
    extend: {
      colors: {
        acrobat: {
          50:  '#fff1f0',
          100: '#ffe0de',
          200: '#ffb8b3',
          400: '#ff4136',
          500: '#fa0f00',
          600: '#e60000',
          700: '#b80000',
          800: '#8a0000',
        },
        canvas: '#525659',
        select: {
          100: '#e8f1fb',
          500: '#1473e6',
          600: '#0d66d0',
        },
        surface: {
          0:   '#ffffff',
          50:  '#f8fafc',
          100: '#f1f5f9',
          150: '#e8edf3',
          200: '#e2e8f0',
          300: '#cbd5e1',
          400: '#94a3b8',
          500: '#64748b',
          600: '#475569',
          700: '#334155',
          800: '#1e293b',
          900: '#0f172a',
        },
        primary: { 50: '#fff1f0', 100: '#ffe0de', 500: '#fa0f00', 600: '#e60000', 700: '#b80000' },
      },
      boxShadow: {
        'page': '0 1px 2px rgba(0,0,0,0.08), 0 2px 6px rgba(0,0,0,0.10), 0 10px 24px rgba(0,0,0,0.08)',
        'panel': '0 1px 2px rgba(0,0,0,0.05), 0 1px 3px rgba(0,0,0,0.08)',
        'pop': '0 4px 6px rgba(0,0,0,0.04), 0 12px 24px rgba(0,0,0,0.12)',
      },
      fontFamily: {
        sans: ['Inter', '"Segoe UI"', '"Adobe Clean"', 'system-ui', 'Tahoma', 'Arial', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
