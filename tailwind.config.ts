import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        canvas: '#FBF8F0',
        surface: '#FFFFFF',
        primary: '#4F5E22',
        'primary-dark': '#3C4818',
        'primary-soft': '#EBF0DA',
        ink: '#26231B',
        muted: '#625B4A',
        border: '#E1DAC4',
        'border-strong': '#8F866F',
        'gov-saffron': '#D9730D',
        'gov-green': '#3C7A2B',
        'status-ok': '#2E6120',
        'status-ok-bg': '#E8F2E2',
        'status-warn': '#7D5200',
        'status-warn-bg': '#FDF3DC',
        'status-urgent': '#B3261E',
        'status-urgent-bg': '#FBE9E7',
        info: '#6B5A3A',
        'info-bg': '#F3EFE4',
      },
      fontFamily: {
        sans: ['var(--font-body)', 'Noto Sans Devanagari', 'sans-serif'],
        serif: [
          'var(--font-serif)',
          'var(--font-serif-hi)',
          'Noto Sans Devanagari',
          'var(--font-body)',
          'serif',
        ],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
