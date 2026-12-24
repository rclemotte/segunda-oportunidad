'use client';

import Link from 'next/link';
import { useState } from 'react';
import { BarChart3, CalendarDays, ChevronDown, Loader2, MoreHorizontal, Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { gs } from '@/lib/format';
import type { Promo, Resultado } from '@/lib/multiplica';
import { alternarCuponTienda, alternarPromoTienda, borrarCuponTienda, cambiarCampana } from '@/app/vender/actions';
import { Hoja, useAccion } from './Controles';
import { EstadoPill, IconoLila, ICONOS } from './Piezas';

const INICIALES = 3;
const BOTON = 'flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-1.5 text-[clamp(12px,3.4vw,14px)] font-bold transition active:scale-[0.98] disabled:opacity-50';
const BORDE: Partial<Record<Promo['estado'], string>> = { activa: 'before:bg-violeta', programada: 'before:bg-violeta-300', agotada: 'before:bg-alerta' };

export const alternar = (p: Pick<Promo, 'id' | 'clase' | 'encendida'>) =>
  p.clase === 'cantidad' || p.clase === 'monto'
    ? alternarPromoTienda(p.clase, !p.encendida)
    : p.clase === 'cupon'
      ? alternarCuponTienda(p.id, !p.encendida)
      : cambiarCampana(p.id, p.encendida ? 'pausar' : 'activar');

/** Las promociones del vendedor con sus botones: editar, pausar o activar, estadísticas, compartir y eliminar. */
export function ListaPromos({ promos, todas = false }: { promos: Promo[]; todas?: boolean }) {
  const [abierta, setAbierta] = useState(todas);
  const visibles = abierta ? promos : promos.slice(0, INICIALES);
  return (
    <>
      <ul className="grid gap-3 md:grid-cols-2">
        {visibles.map((p) => <TarjetaPromo key={p.id} p={p} />)}
      </ul>
      {!todas && promos.length > INICIALES && (
        <button type="button" onClick={() => setAbierta(!abierta)} aria-expanded={abierta} className="mx-auto mt-2 flex h-11 items-center gap-1 px-4 text-[14px] font-bold text-violeta">
          {abierta ? 'Ver menos' : `Ver todas (${promos.length})`}
          <ChevronDown className={`h-4 w-4 transition-transform ${abierta ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      )}
    </>
  );
}

function TarjetaPromo({ p }: { p: Promo }) {
  const [hoja, setHoja] = useState<'estadisticas' | 'mas' | null>(null);
  const a = useAccion();
  const borrar = () => a.correr(() => (p.clase === 'cupon' ? borrarCuponTienda(p.id) : cambiarCampana(p.id, 'borrar')), '', () => setHoja(null));

  return (
    <li className={`tarjeta relative min-w-0 overflow-hidden p-3.5 pl-[18px] before:absolute before:inset-y-0 before:left-0 before:w-1 ${BORDE[p.estado] ?? 'before:bg-carbon/15'}`} aria-busy={a.pendiente}>
      <div className="flex items-start gap-3">
        <IconoLila icono={ICONOS[p.herramienta]} chico />
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-[15.5px] font-extrabold leading-tight text-tinta">{p.nombre}</h3>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-carbon-500">
            <EstadoPill estado={p.estado} /> {p.tipo}
          </p>
        </div>
        <button type="button" onClick={() => setHoja('mas')} aria-label={`Más opciones de ${p.nombre}`} className="-mr-1.5 -mt-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-full text-tinta hover:bg-violeta-50">
          <MoreHorizontal className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <p className="mt-2 break-words text-[14px] font-bold leading-snug text-violeta">{p.descuento}</p>
      <p className="break-words text-[12.5px] leading-snug text-carbon-500">{p.detalle}</p>

      <dl className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-carbon">
        {([['Desde', p.desde], ['Hasta', p.hasta]] as const).map(([nombre, valor]) => (
          <div key={nombre} className="flex items-center gap-1.5">
            <CalendarDays className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
            <dt className="text-carbon-500">{nombre}:</dt>
            <dd className="font-semibold">{valor}</dd>
          </div>
        ))}
      </dl>

      {a.error && !hoja && <div className="mt-3"><Aviso tipo="error">{a.error}</Aviso></div>}

      <div className="mt-3 flex gap-2">
        <Link href={p.editar} className={`${BOTON} bg-lila text-violeta-700`}>
          <Pencil className="h-4 w-4 shrink-0" aria-hidden /> Editar
        </Link>
        {/* Una terminada se vuelve a usar cambiándole la fecha, no con el botón */}
        {p.estado !== 'terminada' && (
          <button type="button" disabled={a.pendiente} onClick={() => a.correr(() => alternar(p))} className={`${BOTON} bg-lila text-violeta-700`}>
            {a.pendiente ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : p.encendida ? <Pause className="h-4 w-4 shrink-0" aria-hidden /> : <Play className="h-4 w-4 shrink-0" aria-hidden />}
            {p.encendida ? 'Pausar' : 'Activar'}
          </button>
        )}
        <button type="button" onClick={() => setHoja('estadisticas')} className={`${BOTON} !flex-[1.25] bg-violeta text-white`}>
          <BarChart3 className="h-4 w-4 shrink-0 max-[359px]:hidden" aria-hidden /> Estadísticas
        </button>
      </div>

      {hoja === 'estadisticas' && (
        <Hoja titulo={p.nombre} onCerrar={() => setHoja(null)}>
          <Resultados titulo="Últimos 30 días" r={p.mes} />
          <Resultados titulo="Desde el principio" r={p.total} />
          {p.usos && (
            <p className="mt-3 text-[13px] text-carbon-500">
              Canjes del cupón: <b className="text-tinta">{p.usos.hechos}</b>{p.usos.max ? ` de ${p.usos.max}` : ''} (incluye compras con el pago en revisión).
            </p>
          )}
          <p className="mt-3 text-[12.5px] leading-snug text-carbon-500">Cuentan las ventas con el pago aprobado, sin el envío. Si una compra usó varias promociones, aparece en cada una.</p>
        </Hoja>
      )}
      {hoja === 'mas' && (
        <Hoja titulo={p.nombre} onCerrar={() => setHoja(null)}>
          <div className="space-y-2.5">
            {a.error && <Aviso tipo="error">{a.error}</Aviso>}
            {p.compartir && (p.estado === 'activa' || p.estado === 'programada') && (
              <a href={p.compartir} target="_blank" rel="noreferrer" className="btn-secundario w-full">Compartir por WhatsApp</a>
            )}
            {p.sinBorrar ? (
              <p className="rounded-2xl bg-violeta-50 px-4 py-3 text-[13px] leading-snug text-carbon-500">{p.sinBorrar}</p>
            ) : (
              <>
                <p className="text-[13.5px] leading-snug text-carbon-500">Al eliminarla deja de aplicarse enseguida y no se puede recuperar. Si solo querés frenarla un tiempo, pausala.</p>
                <button type="button" className="btn-peligro w-full" disabled={a.pendiente} onClick={borrar}>
                  {a.pendiente ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Trash2 className="h-5 w-5" aria-hidden />} Eliminar promoción
                </button>
              </>
            )}
          </div>
        </Hoja>
      )}
    </li>
  );
}

function Resultados({ titulo, r }: { titulo: string; r: Resultado }) {
  return (
    <section className="mt-3 first-of-type:mt-0">
      <h3 className="mb-1.5 text-[13px] font-bold text-carbon-500">{titulo}</h3>
      <dl className="grid grid-cols-2 gap-2">
        {[['Ventas', String(r.ventas)], ['Prendas', String(r.prendas)], ['Vendido', gs(r.vendido)], ['Ahorro de compradores', gs(r.ahorro)]].map(([nombre, valor]) => (
          <div key={nombre} className="flex min-w-0 flex-col-reverse justify-end rounded-2xl bg-violeta-50 px-3 py-2.5">
            <dt className="text-[12px] leading-tight text-carbon-500">{nombre}</dt>
            <dd className="text-[clamp(15px,4.4vw,18px)] font-extrabold text-violeta">{valor}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
