import Link from 'next/link';
import { AlarmClock, ChevronDown, ChevronRight, Coins, Eye, Shirt, ShoppingBag, TrendingUp, Wallet, type LucideIcon } from 'lucide-react';
import { gs } from '@/lib/format';
import type { VentaPanel } from '@/lib/panelVendedor';

export type PrendaIndicador = { precio_gs: number; stock: number | null; estado: string; vence_en: string | null };

export const PERIODOS_PANEL = [
  { valor: '7', nombre: '7 días', dias: 7 },
  { valor: '30', nombre: '30 días', dias: 30 },
  { valor: '90', nombre: '90 días', dias: 90 },
] as const;

const DIA = 86400000;

/** «Tus números»: lo vendido, las visitas y la conversión del período; inventario y rentabilidad van plegados abajo. */
export function Indicadores({
  prendas,
  ventas,
  comisionPct,
  periodo,
  ahora,
  visitas,
  titulo = 'Tus números',
}: {
  prendas: PrendaIndicador[];
  /** Ventas con pago aprobado, sin las canceladas */
  ventas: VentaPanel[];
  comisionPct: number;
  periodo: string;
  ahora: number;
  /** Del período elegido, igual que en Estadísticas; null si no se pudo consultar */
  visitas: { visitas: number; vendidos: number } | null;
  titulo?: string;
}) {
  const p = PERIODOS_PANEL.find((x) => x.valor === periodo) ?? PERIODOS_PANEL[1];

  const activas = prendas.filter((x) => x.estado === 'activa');
  const vencidas = prendas.filter((x) => x.estado === 'vencida').length;
  const porVencer = activas.filter((x) => x.vence_en && new Date(x.vence_en).getTime() - ahora <= 2 * DIA).length;
  const valor = activas.reduce((s, x) => s + x.precio_gs * Math.max(1, x.stock ?? 1), 0);

  const enRango = (desde: number, hasta: number) =>
    ventas.filter((x) => {
      const t = new Date(x.creado_en).getTime();
      return t >= desde && t < hasta;
    });
  const actual = enRango(ahora - p.dias * DIA, Infinity);
  const monto = actual.reduce((s, x) => s + x.subtotal_gs, 0);
  const montoAnterior = enRango(ahora - 2 * p.dias * DIA, ahora - p.dias * DIA).reduce((s, x) => s + x.subtotal_gs, 0);
  const ganado = actual.reduce((s, x) => s + x.subtotal_gs - x.comision_gs, 0);
  const vendidas = actual.reduce((s, x) => s + x.pedido_items.length, 0);
  const cambio = montoAnterior > 0 ? Math.round(((monto - montoAnterior) / montoAnterior) * 100) : null;
  const conversion = visitas && visitas.visitas > 0 ? (visitas.vendidos / visitas.visitas) * 100 : null;

  const datos: { titulo: string; valor: string; icono: LucideIcon; href: string }[] = [
    { titulo: 'Ventas', valor: gs(monto), icono: ShoppingBag, href: '/vender/pedidos' },
    { titulo: 'Prendas vendidas', valor: String(vendidas), icono: Shirt, href: '/vender/prendas?ver=vendidas' },
    { titulo: 'Visitas', valor: visitas ? visitas.visitas.toLocaleString('es-PY').replace(/,/g, '.') : '—', icono: Eye, href: `/vender/estadisticas?ver=pasamanos&dias=${p.dias}` },
    {
      titulo: 'Conversión',
      valor: conversion === null ? '—' : `${conversion.toLocaleString('es-PY', { maximumFractionDigits: 1 })}%`,
      icono: TrendingUp,
      href: `/vender/estadisticas?ver=pasamanos&dias=${p.dias}`,
    },
  ];

  return (
    <section id="numeros" className="mt-5 scroll-mt-20" aria-labelledby="numeros-titulo">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="numeros-titulo" className="whitespace-nowrap text-[clamp(16px,4.6vw,18px)] font-extrabold text-tinta">{titulo}</h2>
        <div className="flex gap-1">
          {PERIODOS_PANEL.map((x) => (
            <Link
              key={x.valor}
              href={`/vender?periodo=${x.valor}`}
              scroll={false}
              aria-current={x.valor === p.valor ? 'true' : undefined}
              className={`chip whitespace-nowrap px-[clamp(8px,2.6vw,12px)] text-[12px] ${x.valor === p.valor ? 'chip-activo' : ''}`}
            >
              {x.nombre}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 min-[375px]:grid-cols-[1.75fr_1fr_1fr_1.08fr] md:grid-cols-4 md:gap-3">
        {datos.map(({ titulo: nombre, valor: v, icono: Icono, href }) => (
          <Link key={nombre} href={href} className="tarjeta flex min-w-0 flex-col rounded-2xl px-2 py-2.5 transition min-[375px]:px-1.5 min-[375px]:text-center hover:bg-violeta-50 md:p-4 md:text-left">
            <Icono className="h-[18px] w-[18px] text-violeta min-[375px]:mx-auto md:mx-0" aria-hidden />
            <span className="mt-1 text-[10.5px] font-semibold leading-tight text-carbon-500 md:text-[12px]">{nombre}</span>
            <span className="mt-auto whitespace-nowrap pt-0.5 text-[clamp(12.5px,3.35vw,14.5px)] font-extrabold text-tinta md:text-lg">{v}</span>
          </Link>
        ))}
      </div>

      <details className="tarjeta group mt-2.5 rounded-2xl">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 px-3.5 text-[13px] font-bold text-violeta [&::-webkit-details-marker]:hidden">
          <span className="flex-1">Inventario y rentabilidad</span>
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <ul className="divide-y divide-violeta-100 border-t border-violeta-100 px-3.5">
          <Fila icono={Shirt} titulo="Tenés en prendas" nota={`${activas.length} ${activas.length === 1 ? 'publicación' : 'publicaciones'}`} valor={gs(valor)} href="/vender/prendas?ver=publicadas" />
          <Fila icono={Wallet} titulo="Si vendés todo, te quedan" nota={`ya descontada la comisión de ${comisionPct}%`} valor={gs(Math.round(valor * (1 - comisionPct / 100)))} href="/vender/prendas?ver=publicadas" />
          <Fila
            icono={Coins}
            titulo={`Te quedó en ${p.nombre}`}
            nota={cambio === null ? 'ventas menos comisión' : `vendiste ${cambio >= 0 ? `${cambio}% más` : `${-cambio}% menos`} que los ${p.nombre} anteriores`}
            valor={gs(ganado)}
            href="/vender/cobros"
          />
          <Fila
            icono={AlarmClock}
            titulo="Por vencer · vencidas"
            nota={porVencer + vencidas === 0 ? 'Todo al día' : 'Republicalas para que se sigan viendo'}
            valor={`${porVencer} · ${vencidas}`}
            href={porVencer ? '/vender/prendas?ver=por-vencer' : vencidas ? '/vender/prendas?ver=vencidas' : '/vender/prendas'}
          />
        </ul>
      </details>
    </section>
  );
}

function Fila({ icono: Icono, titulo, nota, valor, href }: { icono: LucideIcon; titulo: string; nota: string; valor: string; href: string }) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 py-2.5">
        <Icono className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-bold leading-tight text-tinta">{titulo}</span>
          <span className="block text-[11.5px] leading-tight text-carbon-500">{nota}</span>
        </span>
        <b className="shrink-0 text-[14px] text-tinta">{valor}</b>
        <ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
      </Link>
    </li>
  );
}
