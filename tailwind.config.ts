import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          burgundy: 'rgb(var(--rgb-brand-burgundy) / <alpha-value>)',
          'burgundy-deep': 'rgb(var(--rgb-brand-burgundy-deep) / <alpha-value>)',
          'burgundy-soft': 'rgb(var(--rgb-brand-burgundy-soft) / <alpha-value>)',
          champagne: 'rgb(var(--rgb-brand-champagne) / <alpha-value>)',
          'gold-light': 'rgb(var(--rgb-brand-gold-light) / <alpha-value>)',
        },
        surface: {
          ivory: 'rgb(var(--rgb-surface-ivory) / <alpha-value>)',
          pearl: 'rgb(var(--rgb-surface-pearl) / <alpha-value>)',
          sand: 'rgb(var(--rgb-surface-sand) / <alpha-value>)',
          stone: 'rgb(var(--rgb-surface-stone) / <alpha-value>)',
        },
        ink: {
          primary: 'rgb(var(--rgb-text-primary) / <alpha-value>)',
          secondary: 'rgb(var(--rgb-text-secondary) / <alpha-value>)',
          'on-dark': 'rgb(var(--rgb-text-on-dark) / <alpha-value>)',
        },
        line: {
          subtle: 'rgb(var(--rgb-border-subtle) / <alpha-value>)',
          strong: 'rgb(var(--rgb-border-strong) / <alpha-value>)',
        },
        status: {
          success: 'rgb(var(--rgb-status-success) / <alpha-value>)',
          error: 'rgb(var(--rgb-status-error) / <alpha-value>)',
          warning: 'rgb(var(--rgb-status-warning) / <alpha-value>)',
        },
      },
      fontFamily: {
        serif: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      maxWidth: {
        container: '1200px',
      },
      boxShadow: {
        soft: 'var(--shadow-soft)',
        card: 'var(--shadow-card)',
        'card-hover': 'var(--shadow-card-hover)',
        overlay: 'var(--shadow-overlay)',
      },
      borderRadius: {
        btn: '6px',
        card: '8px',
        drawer: '12px',
      },
      transitionTimingFunction: {
        standard: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
        enter: 'cubic-bezier(0.16, 1, 0.3, 1)',
        exit: 'cubic-bezier(0.4, 0, 1, 1)',
      },
      transitionDuration: {
        fast: '150ms',
        standard: '200ms',
        editorial: '250ms',
        image: '250ms',
      },
    },
  },
  plugins: [],
} satisfies Config;
