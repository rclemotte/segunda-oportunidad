import Link from 'next/link';
import { Camera, ChevronRight, Plus, RefreshCw, Share2, Tag, type LucideIcon } from 'lucide-react';
import { gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import type { VentaPanel } from '@/lib/panelVendedor';
import { VentasSemanales, type Semana } from '@/components/vendedor/VentasSemanales';

const DIA = 86400000;
const SEMANAS = 8;

const diaMes = (t: number) => {
  const [, mes, dia] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion' }).format(new Date(t)).split('-');
  return `${Number(dia)}/${Number(mes)}`;
};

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
  const inicio = ahora - SEMANAS * 7 * DIA;
  const recientes = ventas.filter((v) => new Date(v.creado_en).getTime() >= inicio);

  const semanas: Semana[] = Array.from({ length: SEMANAS }, (_, i) => {
    const desde = inicio + i * 7 * DIA;
    const filas = recientes.filter((v) => {
      const k = Math.min(SEMANAS - 1, Math.floor((new Date(v.creado_en).getTime() - inicio) / (7 * DIA)));
      return k === i;
    });
    // Se nombran con el primer y el último día completo de esa semana
    return { monto: filas.reduce((s, v) => s + v.subtotal_gs, 0), ventas: filas.length, desde: diaMes(desde + DIA), hasta: diaMes(desde + 7 * DIA) };
  });

  const porPrenda = new Map<string, { id: string; titulo: string; foto: string | null; unidades: number; monto: number }>();
  for (const v of recientes) {
    // precio_gs es el precio antes de los descuentos: lo cobrado se reparte según el peso de cada prenda en la venta
    const publicado = v.pedido_items.reduce((s, x) => s + x.precio_gs, 0);
    for (const item of v.pedido_items) {
      const x = porPrenda.get(item.prenda_id) ?? { id: item.prenda_id, titulo: item.titulo, foto: item.foto, unidades: 0, monto: 0 };
      x.unidades += 1;
      x.monto += publicado ? Math.round((v.subtotal_gs * item.precio_gs) / publicado) : 0;
      porPrenda.set(item.prenda_id, x);
    }
  }
  const top = Array.from(porPrenda.values()).sort((a, b) => b.unidades - a.unidades || b.monto - a.monto).slice(0, 3);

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
          <div className="tarjeta p-4">
            <h3 className="mb-2 text-[14px] font-extrabold text-tinta">Productos más vendidos</h3>
            <ol className="space-y-2.5">
              {top.map((x, i) => (
                <li key={x.id}>
                  <Link href={`/prenda/${x.id}`} className="flex items-center gap-2.5">
                    <span className="w-3 text-center text-[13px] font-extrabold text-carbon-500">{i + 1}</span>
                    <img src={urlFoto(x.foto)} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-bold text-tinta">{x.titulo}</span>
                      <span className="block text-[11.5px] text-carbon-500">{x.unidades} {x.unidades === 1 ? 'vendida' : 'vendidas'} · {gs(x.monto)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>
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
