import type { Config } from 'tailwindcss';

// Tokens de marca Pasamanos (nov 2026): violetas del logo + lima como acento. Cambiar la marca = cambiar estos valores.
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        violeta: { DEFAULT: '#470A7F', 600: '#6B01C5', 400: '#A677F9', 100: '#F1E9FB' },
        lima: { DEFAULT: '#D9FF00', 600: '#C2E600' },
        carbon: { DEFAULT: '#2B2B2B', 500: '#6B6B76', 300: '#B9B6C2' },
        lavanda: '#F1E9FB',
        fondo: '#F8F5FC',
        ok: { DEFAULT: '#1F8A4C', bg: '#E3F5EA' },
        alerta: { DEFAULT: '#B26A00', bg: '#FFF2D9' },
        error: { DEFAULT: '#C2302B', bg: '#FCE6E5' },
      },
      fontFamily: {
        sans: ['Manrope', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        tarjeta: '20px',
      },
      boxShadow: {
        tarjeta: '0 1px 2px rgba(71,10,127,0.06), 0 4px 16px rgba(71,10,127,0.06)',
      },
    },
  },
  plugins: [],
};

export default config;
