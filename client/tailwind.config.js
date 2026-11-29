/** ISA-101 palette: neutral dark grays for everything that is "normal"; saturated colour is reserved for
 *  running equipment, flow, and abnormal conditions (amber = warning, red = critical/fault). */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        hmi: {
          bg: '#14171c',
          panel: '#1a1e25',
          raised: '#232832',
          line: '#2f3745',
          text: '#cfd5df',
          dim: '#8792a3',
          faint: '#566072',
          pipe: '#4a5361',
          run: '#33c27c',
          flow: '#3bb4d6',
          warn: '#e3a62a',
          crit: '#e5484d',
          sel: '#6d92dc',
        },
      },
      fontFamily: {
        sans: ['"Segoe UI"', 'system-ui', '-apple-system', 'Roboto', '"Helvetica Neue"', 'Arial', 'sans-serif'],
        mono: ['ui-monospace', '"Cascadia Mono"', 'Consolas', '"SF Mono"', 'Menlo', 'monospace'],
      },
    },
  },
  plugins: [],
};
