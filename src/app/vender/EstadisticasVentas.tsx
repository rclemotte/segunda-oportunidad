import Link from 'next/link';
import { Camera, ChevronRight, Plus, RefreshCw, Share2, Tag, type LucideIcon } from 'lucide-react';
import type { VentaPanel } from '@/lib/panelVendedor';
import { porSemanas } from '@/lib/semanas';
import { MasVendidos } from '@/components/panel/MasVendidos';
import { VentasSemanales } from '@/components/vendedor/VentasSemanales';

/** Gráfico de las últimas 8 semanas y productos más vendidos; sin ventas, qué hacer para conseguir la primera. */
export function EstadisticasVentas({
  ventas,
  ahora,
  publicadas,
  vencidas,
  sinDescuentos,
  tienda,
}: {
  ventas: VentaPanel[];
  ahora: number;
  publicadas: number;
  vencidas: number;
  sinDescuentos: boolean;
  /** Dirección de la tienda pública, si el plan la muestra */
  tienda: string | null;
}) {
  const { recientes, semanas } = porSemanas(ventas, ahora, (v) => v.creado_en, (v) => v.subtotal_gs);

  const consejos: { icono: LucideIcon; texto: string; href: string }[] = [
    ...(publicadas === 0 ? [{ icono: Plus, texto: 'Publicá tu primera prenda: lleva pocos minutos', href: '/vender/publicar' }] : []),
    ...(vencidas > 0 ? [{ icono: RefreshCw, texto: 'Republicá tus prendas vencidas para que se vuelvan a ver', href: '/vender/prendas?ver=vencidas' }] : []),
    ...(publicadas > 0 ? [{ icono: Camera, texto: 'Revisá tus fotos: con luz natural y varias tomas se vende mejor', href: '/vender/prendas' }] : []),
    ...(tienda && publicadas > 0 ? [{ icono: Share2, texto: 'Compartí tu tienda en WhatsApp e Instagram', href: `/tienda/${tienda}` }] : []),
    ...(sinDescuentos ? [{ icono: Tag, texto: 'Ofrecé un descuento por llevar más de una prenda', href: '/vender/multiplica' }] : []),
  ].slice(0, 3);

  return (
    <section className="mt-6" aria-labelledby="ventas-semana-titulo">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="ventas-semana-titulo" className="text-[clamp(16px,4.6vw,18px)] font-extrabold leading-tight text-tinta">
          Ventas por semana <span className="block text-[12px] font-semibold text-carbon-500">Últimas 8 semanas</span>
        </h2>
        <Link href="/vender/estadisticas?ver=pasamanos" className="-mr-2 flex h-10 shrink-0 items-center gap-1 px-2 text-[13px] font-bold text-violeta">
          Ver más <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>

      {recientes.length ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1.5fr_1fr]">
          <VentasSemanales semanas={semanas} />
          <MasVendidos ventas={recientes} />
        </div>
      ) : (
        <div className="tarjeta p-4">
          <p className="text-[15px] font-extrabold text-tinta">{ventas.length ? 'Sin ventas en las últimas 8 semanas' : 'Vamos por tu primera venta'}</p>
          <p className="mt-0.5 text-[13px] text-carbon-500">Acá vas a ver cómo vienen tus ventas. Mientras tanto, esto ayuda:</p>
          <ul className="mt-3 space-y-2">
            {consejos.map(({ icono: Icono, texto, href }) => (
              <li key={texto}>
                <Link href={href} className="flex min-h-[48px] items-center gap-3 rounded-2xl bg-lavanda/60 px-3 py-2 text-[13px] font-semibold text-violeta-700">
                  <Icono className="h-5 w-5 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">{texto}</span>
                  <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
