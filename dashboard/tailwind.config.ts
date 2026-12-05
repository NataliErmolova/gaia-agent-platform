import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

const c = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    container: { center: true, padding: '1rem' },
    extend: {
      fontFamily: { sans: ['var(--font-sans)', 'var(--font-georgian)', 'system-ui', 'sans-serif'] },
      colors: {
        background: c('background'),
        foreground: c('foreground'),
        card: { DEFAULT: c('card'), foreground: c('foreground') },
        muted: { DEFAULT: c('muted'), foreground: c('muted-foreground') },
        border: c('border'),
        input: c('border'),
        ring: c('primary'),
        primary: { DEFAULT: c('primary'), hover: c('primary-hover'), foreground: c('primary-foreground'), soft: c('primary-soft') },
        accent: { DEFAULT: c('accent'), foreground: c('primary-foreground'), soft: c('accent-soft') },
        success: { DEFAULT: c('success'), soft: c('success-soft') },
        danger: { DEFAULT: c('danger'), soft: c('danger-soft') },
        warning: { DEFAULT: c('warning'), soft: c('warning-soft') },
      },
      borderRadius: { xl: '0.875rem', '2xl': '1.125rem', '3xl': '1.5rem' },
      boxShadow: { card: '0 1px 2px rgb(11 29 46 / 0.04), 0 4px 16px -6px rgb(11 29 46 / 0.08)' },
    },
  },
  plugins: [animate],
} satisfies Config;
