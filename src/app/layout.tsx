import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { Analytics } from '@vercel/analytics/next';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import './globals.css';
import { TiendaProvider } from '@/components/TiendaProvider';
import { Encabezado } from '@/components/Encabezado';
import { BarraInferior } from '@/components/BarraInferior';
import { BarraCarrito } from '@/components/BarraCarrito';
import { Pie } from '@/components/Pie';
import { AvisoInstalarApp } from '@/components/InstalarApp';
import { obtenerSesion } from '@/lib/sesion';
import { MarcarVisita } from '@/components/MarcarEmbudo';

export const metadata: Metadata = {
  title: { default: 'Pasamanos · Ropa nueva, outlet y de segunda mano en Paraguay', template: '%s · Pasamanos' },
  description: 'Comprá y vendé ropa, calzados y accesorios nuevos, de outlet y de segunda mano, con pago protegido. Comprar. Vender. Encontrar nuevas oportunidades.',
  applicationName: 'Pasamanos',
  appleWebApp: { capable: true, title: 'Pasamanos', statusBarStyle: 'default' },
  icons: {
    icon: [{ url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' }, { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: '/icons/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#6F1DBE',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let usuarioId: string | null = null;
  let logueado = false;
  let esAdmin = false;
  let esLogistica = false;
  let esTransportadora = false;
  let avisos = 0;
  let mensajes = 0;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
    const { supabase, user, perfil } = await obtenerSesion();
    usuarioId = user?.id ?? null;
    logueado = !!user;
    esAdmin = perfil?.rol === 'admin';
    esLogistica = perfil?.rol === 'logistica' || esAdmin;
    if (user) {
      // Avisos sin leer (0037). Si la tabla no existe todavía, queda en 0.
      const { count } = await supabase.from('notificaciones').select('id', { count: 'exact', head: true }).eq('usuario_id', user.id).is('leida_en', null);
      avisos = count ?? 0;
      // Mensajes sin leer del chat (0086). Si la migración no corrió, queda en 0.
      const { data: nm } = await supabase.rpc('mensajes_no_leidos');
      mensajes = typeof nm === 'number' ? nm : 0;
      // Personas de una transportadora (0039): ven el link a su panel
      const { data: tr } = await supabase.from('transportadora_usuarios').select('perfil_id').eq('perfil_id', user.id).eq('activo', true).maybeSingle();
      esTransportadora = !!tr;
    }
  }

  return (
    <html lang="es">
      <body className="min-h-screen">
        <TiendaProvider usuarioId={usuarioId}>
          <Suspense>
            <Encabezado logueado={logueado} esAdmin={esAdmin} esLogistica={esLogistica} esTransportadora={esTransportadora} avisos={avisos} mensajes={mensajes} />
          </Suspense>
          <main className="pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-12">{children}</main>
          <Pie />
          <BarraCarrito />
          <BarraInferior />
          <AvisoInstalarApp />
          <MarcarVisita />
        </TiendaProvider>
        <Analytics />
      </body>
    </html>
  );
}
