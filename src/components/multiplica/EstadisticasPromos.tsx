import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, Coins, PiggyBank, ShoppingBag, Ticket, type LucideIcon } from 'lucide-react';
import { gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { DIAS_PERIODO, type Estadisticas } from '@/lib/multiplica';
import { IconoLila, TituloSeccion } from './Piezas';

/** Resultados de las promociones en los últimos 30 días, comparados con los 30 anteriores. */
export function EstadisticasPromos({ e }: { e: Estadisticas }) {
  const datos: { icono: LucideIcon; nombre: string; valor: string; hoy: number; antes: number }[] = [
    { icono: ShoppingBag, nombre: 'Ventas con descuento', valor: String(e.actual.ventas), hoy: e.actual.ventas, antes: e.anterior.ventas },
    { icono: Ticket, nombre: 'Cupones utilizados', valor: String(e.actual.cupones), hoy: e.actual.cupones, antes: e.anterior.cupones },
    { icono: PiggyBank, nombre: 'Ahorro para tus compradores', valor: gs(e.actual.ahorro), hoy: e.actual.ahorro, antes: e.anterior.ahorro },
    { icono: Coins, nombre: 'Vendido con promociones', valor: gs(e.actual.vendido), hoy: e.actual.vendido, antes: e.anterior.vendido },
  ];
  return (
    <section id="estadisticas" className="mt-7 scroll-mt-20" aria-labelledby="estadisticas-titulo">
      <TituloSeccion id="estadisticas-titulo">Estadísticas</TituloSeccion>
      <div className="tarjeta p-3.5">
        <p className="mb-3 text-[13px] leading-snug text-carbon-500">Últimos {DIAS_PERIODO} días, comparados con los {DIAS_PERIODO} anteriores.</p>
        <dl className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          {datos.map((d) => (
            <div key={d.nombre} className="flex min-w-0 flex-col rounded-2xl border border-violeta-100 bg-violeta-50 p-3">
              <div className="flex items-start justify-between gap-1">
                <IconoLila icono={d.icono} chico />
                <Variacion hoy={d.hoy} antes={d.antes} />
              </div>
              <dd className="mt-2 whitespace-nowrap text-[clamp(15px,4.6vw,19px)] font-extrabold leading-tight text-violeta">{d.valor}</dd>
              <dt className="mt-0.5 text-[12.5px] leading-tight text-carbon-500">{d.nombre}</dt>
            </div>
          ))}
        </dl>

        <h3 className="mb-1 mt-5 text-[15.5px] font-extrabold text-tinta">Lo que mejor funciona en promoción</h3>
        {e.mejores.length ? (
          <ol className="divide-y divide-violeta-100">
            {e.mejores.map((p, k) => (
              <li key={p.id}>
                <Link href={`/prenda/${p.id}`} className="flex min-h-14 items-center gap-3 py-2">
                  <span className="w-4 shrink-0 text-center text-[13px] font-extrabold text-violeta-400">{k + 1}</span>
                  <img src={urlFoto(p.foto)} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-xl bg-lavanda object-cover" />
                  <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-tinta">{p.titulo}</span>
                  <span className="shrink-0 text-right text-[12px] leading-tight text-carbon-500">
                    <b className="block text-[13.5px] text-tinta">{gs(p.monto)}</b>
                    {p.vendidas === 1 ? '1 vendida' : `${p.vendidas} vendidas`}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-[13.5px] leading-snug text-carbon-500">Todavía no hubo ventas con promociones en este período. Cuando vendas con un descuento, acá vas a ver qué prendas funcionan mejor.</p>
        )}
        <p className="mt-3 border-t border-violeta-100 pt-3 text-[12px] leading-snug text-carbon-500">
          Cuentan las ventas con el pago aprobado que usaron alguna de tus cuatro promociones. Los montos no incluyen el envío.
        </p>
      </div>
    </section>
  );
}

function Variacion({ hoy, antes }: { hoy: number; antes: number }) {
  if (hoy === antes) return null;
  const sube = hoy > antes;
  const Icono = sube ? ArrowUpRight : ArrowDownRight;
  // Sin ventas en el período anterior no hay contra qué calcular un %
  const texto = antes ? `${sube ? '+' : '−'}${Math.round((Math.abs(hoy - antes) / antes) * 100)}%` : 'Nuevo';
  return (
    <span className={`inline-flex h-6 items-center gap-0.5 rounded-full px-1.5 text-[11.5px] font-bold ${sube ? 'bg-lima-50 text-[#3F6B00]' : 'bg-alerta-bg text-alerta'}`}>
      <Icono className="h-3.5 w-3.5 max-[359px]:hidden" strokeWidth={2.6} aria-hidden /> {texto}
    </span>
  );
}
