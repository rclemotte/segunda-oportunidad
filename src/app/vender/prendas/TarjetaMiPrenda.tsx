import Link from 'next/link';
import { ArrowRight, CalendarDays, Check, ExternalLink, Eye, Heart, Lightbulb, Pause, Pencil, Play, RefreshCw, Star, Tag, Trash2, type LucideIcon } from 'lucide-react';
import { gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { seAdministra, type MiPrenda, type Situacion } from '@/lib/misPrendas';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { textoTalle } from '@/lib/catalogo';

const SITUACION: Record<Situacion, { nombre: string; tono: 'ok' | 'alerta' | 'error' | 'violeta' | 'gris' }> = {
  publicada: { nombre: 'Publicada', tono: 'ok' },
  'por-vencer': { nombre: 'Por vencer', tono: 'alerta' },
  vencida: { nombre: 'Vencida', tono: 'error' },
  pausada: { nombre: 'Pausada', tono: 'gris' },
  revision: { nombre: 'En revisión', tono: 'alerta' },
  reservada: { nombre: 'Reservada', tono: 'violeta' },
  vendida: { nombre: 'Vendida', tono: 'violeta' },
  agotada: { nombre: 'Agotada', tono: 'error' },
};

export type AccionPrenda = 'destacar' | 'republicar' | 'pausar' | 'reactivar' | 'eliminar';

export function TarjetaMiPrenda({
  p,
  inventario,
  ocupada,
  seleccion,
  onAccion,
}: {
  p: MiPrenda;
  /** El plan permite reponer stock de una agotada */
  inventario: boolean;
  ocupada: boolean;
  /** Selección múltiple encendida: la tarjeta se marca al tocarla y se guardan los botones */
  seleccion: { marcada: boolean; alternar: () => void } | null;
  onAccion: (accion: AccionPrenda) => void;
}) {
  const { nombre, tono } = SITUACION[p.situacion];
  const administrable = seAdministra(p);
  // Vencida, por vencer o con pocas visitas: Republicar pasa de ícono a botón lleno con el motivo
  const recomendar = administrable && p.esperaHoras === 0 && (p.situacion === 'vencida' || p.situacion === 'por-vencer' || p.pocaVisibilidad);
  const variante = [textoTalle(p.talle), p.color, `Stock: ${p.stock}`, p.sku && `Cód. ${p.sku}`].filter(Boolean).join(' · ');

  const cuerpo = (
    <div className="flex gap-3">
      <Foto p={p} seleccion={seleccion} />
      <div className="min-w-0 flex-1">
        <h2 className="break-words text-[15px] font-bold leading-snug text-tinta">{p.titulo}</h2>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="whitespace-nowrap text-[17px] font-extrabold leading-tight text-violeta">{gs(p.precio_gs)}</span>
          <Etiqueta tono={tono}>{nombre}</Etiqueta>
        </div>
        <p className="mt-1 break-words text-[12.5px] leading-snug text-carbon-500">{variante}</p>
        <ul className="mt-1 space-y-1 text-[12px] leading-snug text-carbon-500">
          <li className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold text-carbon">
            {p.visitas !== null && (
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <Eye className="h-3.5 w-3.5 text-violeta" aria-hidden /> {p.visitas} {p.visitas === 1 ? 'visita' : 'visitas'}
              </span>
            )}
            {p.favoritos !== null && (
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <Heart className="h-3.5 w-3.5 text-violeta" aria-hidden /> {p.favoritos} {p.favoritos === 1 ? 'favorito' : 'favoritos'}
              </span>
            )}
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <Tag className="h-3.5 w-3.5 text-violeta" aria-hidden /> {p.ofertas} {p.ofertas === 1 ? 'oferta' : 'ofertas'}
              {p.ofertasPendientes > 0 && <span className="h-2 w-2 rounded-full bg-insignia" role="img" aria-label={`${p.ofertasPendientes} para responder`} />}
            </span>
          </li>
          {p.vence && (
            <li className={`flex items-center gap-1.5 ${p.situacion === 'vencida' ? 'font-semibold text-error' : p.situacion === 'por-vencer' ? 'font-semibold text-alerta' : ''}`}>
              <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden /> {p.vence.texto}
            </li>
          )}
          <li className="flex items-center gap-1.5"><RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden /> {p.republicacion}</li>
        </ul>
      </div>
    </div>
  );

  if (seleccion)
    return (
      <li>
        <div
          role="checkbox"
          aria-checked={seleccion.marcada}
          aria-label={p.titulo}
          aria-disabled={!administrable}
          tabIndex={administrable ? 0 : -1}
          onClick={administrable ? seleccion.alternar : undefined}
          onKeyDown={(e) => {
            if (e.key !== ' ' || !administrable) return;
            e.preventDefault();
            seleccion.alternar();
          }}
          className={`tarjeta cursor-pointer select-none p-3 transition ${administrable ? '' : 'opacity-50'} ${seleccion.marcada ? '!border-violeta ring-2 ring-violeta/25' : ''}`}
        >
          {cuerpo}
        </div>
      </li>
    );

  return (
    <li className={`tarjeta p-3 transition ${ocupada ? 'opacity-60' : ''}`} aria-busy={ocupada}>
      {cuerpo}

      {recomendar && (
        <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-lila py-1 pl-3 pr-1">
          <Lightbulb className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
          <p className="min-w-0 flex-1 text-[12px] font-semibold leading-tight text-violeta-700">
            {p.situacion === 'vencida' ? 'Ya no se ve. Republicala para que vuelva.'
              : p.situacion === 'por-vencer' ? 'Republicala antes de que venza.'
              : 'Pocas visitas esta semana. Republicala para que suba.'}
          </p>
          <button type="button" disabled={ocupada} onClick={() => onAccion('republicar')} className="flex h-10 shrink-0 items-center gap-1.5 rounded-[10px] bg-violeta px-3 text-[13px] font-bold text-white hover:bg-violeta-600">
            <RefreshCw className={`h-4 w-4 ${ocupada ? 'animate-spin' : ''}`} aria-hidden /> Republicar
          </button>
        </div>
      )}

      <div className="mt-2 flex items-center justify-between border-t border-violeta-100 pt-1.5">
        {administrable && (
          <>
            <Accion icono={Star} texto={p.destacada ? 'Quitar' : 'Destacar'} etiqueta={p.destacada ? 'Quitar de destacados' : 'Destacar'} llena={p.destacada} disabled={ocupada} onClick={() => onAccion('destacar')} />
            <Link href={`/vender/prendas/${p.id}`} className={`${ACCION} text-violeta-700`}>
              <Pencil className="h-5 w-5 text-violeta" aria-hidden /> Editar
            </Link>
            {!recomendar && (
              <Accion
                icono={RefreshCw}
                texto={p.esperaHoras > 0 ? `En ${p.esperaHoras} h` : 'Republicar'}
                etiqueta={p.esperaHoras > 0 ? `Republicar: disponible en ${p.esperaHoras} horas` : undefined}
                disabled={ocupada || p.esperaHoras > 0}
                onClick={() => onAccion('republicar')}
              />
            )}
            {p.estado === 'activa' ? (
              <Accion icono={Pause} texto="Pausar" disabled={ocupada} onClick={() => onAccion('pausar')} />
            ) : (
              <Accion icono={Play} texto="Reactivar" disabled={ocupada} onClick={() => onAccion('reactivar')} />
            )}
            <Accion icono={Trash2} texto="Eliminar" peligro disabled={ocupada} onClick={() => onAccion('eliminar')} />
          </>
        )}
        {p.estado === 'vendida' && inventario && (
          <Link href={`/vender/prendas/${p.id}`} className="flex h-11 items-center rounded-full bg-lila px-4 text-[13px] font-bold text-violeta">Reponer stock</Link>
        )}
        {administrable ? (
          <Link href={`/prenda/${p.id}`} aria-label="Ver publicación" className={`${ACCION} text-violeta-700`}>
            <ExternalLink className="h-5 w-5 text-violeta" aria-hidden /> Ver
          </Link>
        ) : (
          <Link href={`/prenda/${p.id}`} className="ml-auto flex h-11 items-center gap-1 rounded-full px-3 text-[13px] font-bold text-violeta hover:bg-violeta-50">
            Ver publicación <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        )}
      </div>
    </li>
  );
}

/** Foto 4:5 recortada pareja; en selección múltiple lleva la casilla encima. */
function Foto({ p, seleccion }: { p: MiPrenda; seleccion: { marcada: boolean } | null }) {
  const dentro = (
    <>
      <img src={urlFoto(p.foto)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      {p.destacada && (
        <span className="absolute inset-x-1 bottom-1 flex items-center justify-center gap-1 rounded-lg bg-violeta py-0.5 text-[11px] font-bold text-white">
          <Star className="h-3 w-3 fill-current" aria-hidden /> Destacada
        </span>
      )}
      {seleccion && (
        <span className={`absolute left-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-lg border-2 ${seleccion.marcada ? 'border-violeta bg-violeta text-white' : 'border-violeta bg-white'}`}>
          {seleccion.marcada && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}
        </span>
      )}
    </>
  );
  const clase = 'relative block aspect-[4/5] w-[clamp(88px,27vw,120px)] shrink-0 self-start overflow-hidden rounded-xl bg-lavanda';
  return seleccion ? <span className={clase}>{dentro}</span> : <Link href={`/prenda/${p.id}`} className={clase} tabIndex={-1} aria-hidden>{dentro}</Link>;
}

const ACCION = 'flex h-12 min-w-10 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-xl text-[clamp(10px,2.9vw,11.5px)] sm:min-w-[72px] sm:text-[12px] font-semibold leading-none transition hover:bg-violeta-50 disabled:opacity-40';

function Accion({
  icono: Icono,
  texto,
  etiqueta,
  llena,
  peligro,
  ...boton
}: { icono: LucideIcon; texto: string; etiqueta?: string; llena?: boolean; peligro?: boolean } & Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, 'disabled' | 'onClick'>) {
  return (
    <button type="button" aria-label={etiqueta ?? texto} className={`${ACCION} ${peligro ? 'text-error' : 'text-violeta-700'}`} {...boton}>
      <Icono className={`h-5 w-5 ${peligro ? '' : 'text-violeta'} ${llena ? 'fill-current' : ''}`} aria-hidden /> {texto}
    </button>
  );
}
