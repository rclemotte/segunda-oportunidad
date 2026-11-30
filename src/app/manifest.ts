import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Pasamanos',
    short_name: 'Pasamanos',
    description: 'Moda y accesorios de segunda mano en Paraguay. Todo merece otra oportunidad.',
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
