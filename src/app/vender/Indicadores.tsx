import Link from 'next/link';
import { AlarmClock, ArrowDownRight, ArrowUpRight, ChevronRight, Shirt, ShoppingBag, Wallet } from 'lucide-react';
import { gs } from '@/lib/format';

export type PrendaIndicador = { precio_gs: number; stock: number | null; estado: string; vence_en: string | null };
export type PedidoIndicador = { estado: string; subtotal_gs: number; comision_gs: number; creado_en: string; items: number };

export const PERIODOS_PANEL = [
  { valor: '7', nombre: '7 días', dias: 7 },
  { valor: '30', nombre: '30 días', dias: 30 },
  { valor: '90', nombre: '90 días', dias: 90 },
] as const;

const DIA = 86400000;
const SEMANAS = 8;

/** Indicadores del panel del vendedor (pedido de Ángel, 2026-12-08): cuánto tiene en prendas, cuánto le queda
 *  si vende todo, cuánto vendió en el período y qué está por vencer. Cada tarjeta lleva a la lista filtrada. */
export function Indicadores({
  prendas,
  pedidos,
  comisionPct,
  periodo,
  ahora,
}: {
  prendas: PrendaIndicador[];
  pedidos: PedidoIndicador[];
  comisionPct: number;
  periodo: string;
  ahora: number;
}) {
  const p = PERIODOS_PANEL.find((x) => x.valor === periodo) ?? PERIODOS_PANEL[1];

  const activas = prendas.filter((x) => x.estado === 'activa');
  const unidades = activas.reduce((s, x) => s + Math.max(1, x.stock ?? 1), 0);
  const valor = activas.reduce((s, x) => s + x.precio_gs * Math.max(1, x.stock ?? 1), 0);
  const neto = Math.round(valor * (1 - comisionPct / 100));
  const porVencer = activas.filter((x) => x.vence_en && new Date(x.vence_en).getTime() - ahora <= 2 * DIA).length;
  const vencidas = prendas.filter((x) => x.estado === 'vencida');
  const valorVencido = vencidas.reduce((s, x) => s + x.precio_gs * Math.max(1, x.stock ?? 1), 0);

  const ventas = pedidos.filter((x) => x.estado !== 'cancelado' && x.estado !== 'pago_en_revision');
  const enRango = (desde: number, hasta: number) => ventas.filter((x) => {
    const t = new Date(x.creado_en).getTime();
    return t >= desde && t < hasta;
  });
  const actual = enRango(ahora - p.dias * DIA, ahora + DIA);
  const anterior = enRango(ahora - 2 * p.dias * DIA, ahora - p.dias * DIA);
  const monto = actual.reduce((s, x) => s + x.subtotal_gs, 0);
  const montoAnt = anterior.reduce((s, x) => s + x.subtotal_gs, 0);
  const ganado = actual.reduce((s, x) => s + x.subtotal_gs - x.comision_gs, 0);
  const prendasVendidas = actual.reduce((s, x) => s + x.items, 0);
  const cambio = montoAnt > 0 ? Math.round(((monto - montoAnt) / montoAnt) * 100) : null;

  // Barras: lo vendido por semana en las últimas 8 semanas
  const semanas = Array.from({ length: SEMANAS }, (_, i) => {
    const hasta = ahora - (SEMANAS - 1 - i) * 7 * DIA + DIA;
    const filas = enRango(hasta - 7 * DIA, hasta);
    return { monto: filas.reduce((s, x) => s + x.subtotal_gs, 0), cantidad: filas.length };
  });
  const max = Math.max(1, ...semanas.map((s) => s.monto));

  return (
    <section className="mt-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-violeta">Tus números</h2>
        <div className="flex gap-1.5 text-[12px]">
          {PERIODOS_PANEL.map((x) => (
            <Link key={x.valor} href={`/vender?periodo=${x.valor}#numeros`} scroll={false} className={`chip h-8 px-3 ${x.valor === p.valor ? 'chip-activo' : 'bg-white'}`}>
              {x.nombre}
            </Link>
          ))}
        </div>
      </div>

      <div id="numeros" className="grid gap-3 sm:grid-cols-2">
        <Tarjeta href="/vender/prendas?ver=publicadas" icono={<Shirt className="h-5 w-5" />} titulo="Tenés en prendas" valor={gs(valor)}>
          {activas.length} {activas.length === 1 ? 'publicación' : 'publicaciones'}
          {unidades > activas.length ? ` · ${unidades} unidades` : ''}
        </Tarjeta>
        <Tarjeta href="/vender/prendas?ver=publicadas" icono={<Wallet className="h-5 w-5" />} titulo="Si vendés todo, te quedan" valor={gs(neto)} destacado>
          ya descontada la comisión de {comisionPct}%
        </Tarjeta>
        <Tarjeta href="#ventas" icono={<ShoppingBag className="h-5 w-5" />} titulo={`Vendiste en ${p.nombre}`} valor={gs(monto)}>
          {actual.length} {actual.length === 1 ? 'venta' : 'ventas'} · {prendasVendidas} {prendasVendidas === 1 ? 'prenda' : 'prendas'} · para vos {gs(ganado)}
          {cambio !== null && (
            <span className={`ml-1 inline-flex items-center font-bold ${cambio >= 0 ? 'text-ok' : 'text-error'}`}>
              {cambio >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
              {Math.abs(cambio)}% vs. los {p.nombre} anteriores
            </span>
          )}
        </Tarjeta>
        <Tarjeta
          href={porVencer ? '/vender/prendas?ver=por-vencer' : vencidas.length ? '/vender/prendas?ver=vencidas' : '/vender/prendas'}
          icono={<AlarmClock className="h-5 w-5" />}
          titulo="Por vencer o vencidas"
          valor={`${porVencer} · ${vencidas.length}`}
          alerta={porVencer + vencidas.length > 0}
        >
          {porVencer + vencidas.length === 0
            ? 'Todo al día'
            : `${porVencer} vencen en 2 días o menos${vencidas.length ? ` · ${vencidas.length} vencidas (${gs(valorVencido)} sin mostrarse)` : ''}. Republicalas.`}
        </Tarjeta>
      </div>

      <div className="tarjeta mt-3 p-4">
        <p className="text-[12px] font-semibold text-carbon-500">Ventas por semana · últimas 8 semanas</p>
        <div className="mt-3 flex h-24 items-end gap-1.5">
          {semanas.map((s, i) => (
            <div key={i} className="flex h-full flex-1 flex-col justify-end" title={`${gs(s.monto)} · ${s.cantidad} ventas`}>
              <div
                className={`w-full rounded-t-md ${i === SEMANAS - 1 ? 'bg-violeta' : 'bg-violeta/30'}`}
                style={{ height: `${Math.max(s.monto ? 8 : 2, (s.monto / max) * 100)}%` }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-carbon-500">
          <span>hace 8 semanas</span>
          <span>esta semana · {gs(semanas[SEMANAS - 1].monto)}</span>
        </div>
      </div>
    </section>
  );
}

function Tarjeta({
  href,
  icono,
  titulo,
  valor,
  children,
  destacado,
  alerta,
}: {
  href: string;
  icono: React.ReactNode;
  titulo: string;
  valor: string;
  children: React.ReactNode;
  destacado?: boolean;
  alerta?: boolean;
}) {
  return (
    <Link href={href} className={`tarjeta flex items-center gap-3 p-4 transition hover:bg-lavanda/40 ${destacado ? 'ring-2 ring-lima' : ''}`}>
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${alerta ? 'bg-alerta-bg text-alerta' : 'bg-lavanda text-violeta'}`}>{icono}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] font-semibold text-carbon-500">{titulo}</span>
        <span className="block text-xl font-extrabold text-violeta">{valor}</span>
        <span className="block text-[12px] text-carbon-500">{children}</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-violeta" />
    </Link>
  );
}
