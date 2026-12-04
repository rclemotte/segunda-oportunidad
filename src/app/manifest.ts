import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Pasamanos',
    short_name: 'Pasamanos',
    description: 'Ropa, calzados y accesorios nuevos, de outlet y de segunda mano en Paraguay.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F8F5FC',
    theme_color: '#470A7F',
    lang: 'es-PY',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
