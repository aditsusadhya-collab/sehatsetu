import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        canvas: '#F8FAFC',
        surface: '#FFFFFF',
        primary: '#2563EB',
        'primary-dark': '#1E3A8A',
        'primary-soft': '#E0F2FE',
        ink: '#1F2937',
        muted: '#4B5563',
        border: '#CBD5E1',
        'gov-saffron': '#EA580C',
        'gov-green': '#15803D',
        'status-ok': '#15803D',
        'status-ok-bg': '#DCFCE7',
        'status-warn': '#B45309',
        'status-warn-bg': '#FEF3C7',
        'status-urgent': '#B91C1C',
        'status-urgent-bg': '#FEE2E2',
      },
      fontFamily: {
        sans: ['var(--font-source-sans)', 'var(--font-devanagari)', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
