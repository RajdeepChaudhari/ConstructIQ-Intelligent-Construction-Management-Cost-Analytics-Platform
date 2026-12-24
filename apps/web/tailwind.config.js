/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: { extend: { colors: { construct: { 50: '#eff7f2', 600: '#276c53', 700: '#205c46' } } } },
  plugins: [],
};
