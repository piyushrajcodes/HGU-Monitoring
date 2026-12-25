/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#07131f',
        panel: '#0d1b29',
        panelRaised: '#122334',
        line: '#203447',
        muted: '#8da2b6',
        teal: '#48d6c5',
      },
      boxShadow: {
        panel: '0 18px 50px rgba(0, 0, 0, 0.16)',
      },
    },
  },
  plugins: [],
};
