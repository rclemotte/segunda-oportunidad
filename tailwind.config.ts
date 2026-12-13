import type { Config } from 'tailwindcss';

// Tokens de marca Pasamanos. Look "lila suave" (dic 2026, mockups estilo 25 Store):
// violeta medio para botones y precios, lilas suaves para fondos, tinta violeta oscura para títulos.
// El lima queda solo como acento chico (botón Vender del menú del celular). Cambiar el look = cambiar estos valores.
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        violeta: {
          DEFAULT: '#7442C8',
          50: '#FAF6FF',
          100: '#F3EBFD',
          200: '#E6D6FC',
          300: '#C8ABF7',
          400: '#A677F9',
          500: '#8F5FD6',
          600: '#5E2DAF',
          700: '#470A7F',
          900: '#251A3D',
        },
        // Lila suave: reemplaza al lima en etiquetas, avisos y acentos
        lila: { DEFAULT: '#E9DCFD', 600: '#DCC8FB' },
        lima: { DEFAULT: '#D9FF00', 600: '#C2E600' },
        tinta: '#251A3D',
        carbon: { DEFAULT: '#2A2236', 500: '#6F6880', 300: '#B7B0C4' },
        lavanda: '#F3EBFD',
        fondo: '#FBF8FF',
        ok: { DEFAULT: '#1F8A4C', bg: '#E5F6EC' },
        alerta: { DEFAULT: '#A65F00', bg: '#FFF3DC' },
        error: { DEFAULT: '#C2302B', bg: '#FDECEB' },
      },
      fontFamily: {
        sans: ['Manrope', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        tarjeta: '20px',
      },
      boxShadow: {
        tarjeta: '0 1px 2px rgba(76,35,140,0.04), 0 6px 20px rgba(76,35,140,0.07)',
        flotante: '0 10px 30px rgba(76,35,140,0.14)',
      },
      backgroundImage: {
        'degrade-lila': 'linear-gradient(110deg, #F6EFFE 0%, #EEE3FD 45%, #E2D0FB 100%)',
        'degrade-violeta': 'linear-gradient(110deg, #8F5FD6 0%, #7442C8 55%, #5E2DAF 100%)',
      },
    },
  },
  plugins: [],
};

export default config;
