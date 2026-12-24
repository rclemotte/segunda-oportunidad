import type { Config } from 'tailwindcss';

// Tokens de marca Pasamanos. Colores sacados de las imágenes de referencia de Ángel (16 dic 2026):
// púrpura saturado #6F1DBE principal, púrpura profundo #33076A en degradados y barra inferior,
// lima neón #C6F30F de acento (siempre con texto oscuro encima), lila claro #F3E8FD en etiquetas y tarjetas,
// fondo #FBF9FE y grafito #241B30 para textos. Cambiar el look = cambiar estos valores.
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        violeta: {
          DEFAULT: '#6F1DBE',
          50: '#FBF7FE',
          100: '#F3E8FD',
          200: '#E6D3FA',
          300: '#CDAAF2',
          400: '#A56BE0',
          500: '#8A3BD8',
          600: '#5A12A3',
          700: '#460C82',
          800: '#33076A',
          900: '#241B30',
        },
        // Lila claro para etiquetas, avisos y tarjetas suaves (sin que domine la página)
        lila: { DEFAULT: '#F3E8FD', 600: '#E6D3FA' },
        // Lima neón: solo acento (botón Vender y llamadas a la acción), con texto oscuro encima
        lima: { DEFAULT: '#C6F30F', 600: '#B4DE00', 50: '#EEF9D9' },
        tinta: '#241B30',
        carbon: { DEFAULT: '#241B30', 500: '#6B6475', 300: '#B3ADBC' },
        lavanda: '#F3E8FD',
        fondo: '#FBF9FE',
        ok: { DEFAULT: '#1F8A4C', bg: '#E5F6EC' },
        alerta: { DEFAULT: '#A65F00', bg: '#FFF3DC' },
        error: { DEFAULT: '#C2302B', bg: '#FDECEB' },
        // Insignias de notificación: rojo = tareas pendientes, naranja = alertas. No usar para otra cosa.
        insignia: { DEFAULT: '#E3242B', alerta: '#D95B00' },
      },
      fontFamily: {
        sans: ['Manrope', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        tarjeta: '20px',
      },
      boxShadow: {
        tarjeta: '0 1px 2px rgba(36,27,48,0.04), 0 6px 20px rgba(111,29,190,0.08)',
        flotante: '0 10px 30px rgba(111,29,190,0.18)',
      },
      backgroundImage: {
        'degrade-lila': 'linear-gradient(110deg, #FBF7FE 0%, #F3E8FD 45%, #E6D3FA 100%)',
        // Banners (Club, Outlet, portada, comunidad): púrpura claro a la izquierda, profundo a la derecha
        'degrade-violeta': 'linear-gradient(115deg, #9A3CE4 0%, #6A17BD 45%, #33076A 100%)',
        // Barra inferior del celular
        'degrade-barra': 'linear-gradient(180deg, #4A1679 0%, #33104F 100%)',
      },
    },
  },
  plugins: [],
};

export default config;
