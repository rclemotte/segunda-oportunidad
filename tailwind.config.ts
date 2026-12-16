import type { Config } from 'tailwindcss';

// Tokens de marca Pasamanos. Paleta de Ángel (dic 2026, rediseño 2.0):
// púrpura #7543B5 principal, lila #A18AC1 secundario, lima oliva #9DBB36 de acento,
// blanco humo #F7F5F8 de fondo y grafito #292333 para textos. Cambiar el look = cambiar estos valores.
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        violeta: {
          DEFAULT: '#7543B5',
          50: '#F8F5FC',
          100: '#EFE9F7',
          200: '#DED2EE',
          300: '#C2B0DC',
          400: '#A18AC1',
          500: '#8458C2',
          600: '#5F3497',
          700: '#4A2878',
          900: '#292333',
        },
        // Lila suave para etiquetas, avisos y acentos (sin que domine la página)
        lila: { DEFAULT: '#E8E0F3', 600: '#DACEEC' },
        // Lima oliva: solo acento (botón Vender y llamadas a la acción)
        lima: { DEFAULT: '#9DBB36', 600: '#8AA52C' },
        tinta: '#292333',
        carbon: { DEFAULT: '#292333', 500: '#6B6475', 300: '#B3ADBC' },
        lavanda: '#EFE9F7',
        fondo: '#F7F5F8',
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
        tarjeta: '0 1px 2px rgba(41,35,51,0.04), 0 6px 20px rgba(117,67,181,0.08)',
        flotante: '0 10px 30px rgba(117,67,181,0.16)',
      },
      backgroundImage: {
        'degrade-lila': 'linear-gradient(110deg, #F8F5FC 0%, #EFE9F7 45%, #E2D8F0 100%)',
        'degrade-violeta': 'linear-gradient(110deg, #8458C2 0%, #7543B5 55%, #5F3497 100%)',
      },
    },
  },
  plugins: [],
};

export default config;
