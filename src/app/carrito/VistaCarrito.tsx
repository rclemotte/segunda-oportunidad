'use client';

import Link from 'next/link';
import { marcarEmbudo } from '@/lib/embudo';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Lock, ShoppingBag, Sparkles, Tag, Ticket, Trash2, Truck } from 'lucide-react';
import { useTienda } from '@/components/TiendaProvider';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { gs } from '@/lib/format';
import { NOMBRE_TIENDA_OCULTO, textoTalle } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { calcularGrupos, conAporte, pctPosicion, siguienteEscalon, siguienteTramo, textoEscalones, textoTramos, tieneDescuento, type Escalones, type TramosMonto } from '@/lib/descuentos';
import { useCotizacion, useDescuentos } from '@/lib/useDescuentos';
import { useRecomendaciones } from '@/lib/useRecomendaciones';
import { useClub, type EnvioClub } from '@/lib/useClub';
import { hastaCorto, textoBeneficio } from '@/lib/club';
import { SelloClub } from '@/components/SelloClub';
import { Recomendados } from './Recomendados';

export function VistaCarrito() {
  const { carrito, quitar, listo } = useTienda();
  const [noDisponibles, setNoDisponibles] = useState<string[]>([]);
  // Prendas en acceso anticipado Club (0044): hasta cuándo son solo para socios
  const [anticipadas, setAnticipadas] = useState<Record<string, string>>({});

  const ids = carrito.map((i) => i.id).join(',');
  useEffect(() => {
    if (!ids) return;
    const supabase = crearClienteNavegador();
    supabase
      // La vista `catalogo` ya marca 'vencida' según el plan de cada vendedor
      .from('catalogo')
      .select('id, estado, stock, club_anticipado_hasta')
      .in('id', ids.split(','))
      .then(async ({ data, error }) => {
        // Sin la migración 0044 la columna no existe: se pide sin ella
        const filas = (error ? (await supabase.from('catalogo').select('id, estado, stock').in('id', ids.split(','))).data : data) as
          | { id: string; estado: string; stock: number; club_anticipado_hasta?: string | null }[]
          | null;
        const activas = new Set((filas ?? []).filter((p) => p.estado === 'activa' && p.stock > 0).map((p) => p.id));
        setNoDisponibles(ids.split(',').filter((id) => !activas.has(id)));
        setAnticipadas(
          Object.fromEntries(
            (filas ?? []).filter((p) => p.club_anticipado_hasta && new Date(p.club_anticipado_hasta).getTime() > Date.now()).map((p) => [p.id, p.club_anticipado_hasta!]),
          ),
        );
      });
  }, [ids]);

  const grupos = useMemo(() => {
    const m = new Map<string, { id: string; alias: string; items: typeof carrito }>();
    carrito.forEach((i) => {
      const g = m.get(i.vendedor_id) ?? { id: i.vendedor_id, alias: i.vendedor_alias || NOMBRE_TIENDA_OCULTO, items: [] };
      g.items.push(i);
      m.set(i.vendedor_id, g);
    });
    return [...m.values()];
  }, [carrito]);

  const { escalones, montos } = useDescuentos(grupos.map((g) => g.id));
  const { prendas: sugeridas, prefs } = useRecomendaciones(grupos.map((g) => g.id));
  const club = useClub(grupos.map((g) => g.id));
  const disponibles = carrito.filter((i) => !noDisponibles.includes(i.id));
  // El cálculo lo hace la base (cotizar_carrito, el mismo de la compra); si no responde, el local
  const { cotizacion } = useCotizacion(disponibles.map((i) => i.id));
  const local = calcularGrupos(disponibles, escalones);
  const calculo = cotizacion ?? {
    ...local,
    lineas: Object.fromEntries(Object.entries(local.lineas).map(([id, l]) => [id, { ...l, precio: l.final + l.descuento }])),
    grupos: local.grupos.map((g) => ({ ...g, minimo: 0, base: g.bruto, faltaMinimo: 0, monto: 0, montoPct: 0, montoBase: g.bruto, club: 0, clubPct: 0 })),
  };
  const porTienda = Object.fromEntries(calculo.grupos.map((g) => [g.vendedor_id, g]));
  const descuentoTiendas = calculo.descuento - (calculo.aporte ?? 0);
  // Un comprador que no es socio no puede pagar prendas en acceso anticipado
  const bloqueadas = club.socio ? [] : disponibles.filter((i) => anticipadas[i.id]);

  // La próxima meta de cada tienda: mínimo de su promoción, aporte de Pasamanos o el próximo tramo por monto
  const metaDe = (id: string) => {
    const g = porTienda[id] as (typeof calculo.grupos)[number] & { faltaAporte?: number; montoBase?: number };
    if (!g) return { falta: 0, meta: '' };
    const opciones: { falta: number; meta: string }[] = [];
    if (tieneDescuento(escalones[id]) && g.faltaMinimo > 0) opciones.push({ falta: g.faltaMinimo, meta: 'desbloquear sus descuentos' });
    if (g.faltaMinimo === 0 && (g.faltaAporte ?? 0) > 0) opciones.push({ falta: g.faltaAporte!, meta: 'el descuento extra de Pasamanos' });
    const tr = siguienteTramo(montos[id], g.montoBase ?? g.bruto);
    if (tr) opciones.push({ falta: tr.faltan, meta: `${tr.pct}% OFF en toda la tienda` });
    return opciones.sort((a, b) => a.falta - b.falta)[0] ?? { falta: 0, meta: '' };
  };

  if (!listo) return null;

  if (!carrito.length) {
    return (
      <>
        <Titulo titulo="Mi carrito" />
        <Vacio icono={ShoppingBag} titulo="Tu carrito está vacío" texto="Cada prenda es única: cuando te guste una, agregala antes de que se vaya." accion={{ href: '/buscar', label: 'Explorar prendas' }} />
      </>
    );
  }

  return (
    <>
      <Titulo titulo="Mi carrito" subtitulo={`${carrito.length} ${carrito.length === 1 ? 'prenda' : 'prendas'}`} volver="/buscar" />
      {club.cupon && (
        <Link href={`/checkout?cupon=${club.cupon}`} onClick={() => marcarEmbudo('checkout')} className="mb-3 flex items-center gap-3 rounded-2xl bg-lila px-4 py-3 text-violeta">
          <Ticket className="h-5 w-5 shrink-0" />
          <span className="flex-1 text-sm">
            <b>Te guardamos un cupón: {club.cupon}.</b> Usalo al pagar esta compra.
          </span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      )}
      <div className="mb-4">
        <Aviso tipo="alerta">Cada prenda es única. Se reserva para vos cuando confirmás la compra con el comprobante.</Aviso>
      </div>

      <div className="space-y-4">
        {grupos.map((g) => (
          <div key={g.id} className="tarjeta p-4">
            <p className="mb-2 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wide text-carbon-500">
              Vende {g.alias}
              {club.tiendas[g.id] && <SelloClub chico className="normal-case tracking-normal" />}
            </p>
            {montos[g.id] && (
              <p className="mb-2 mr-1 inline-flex items-center gap-1.5 rounded-full bg-lavanda px-3 py-1 text-[12px] font-bold text-violeta">
                <Tag className="h-3.5 w-3.5" /> {textoTramos(montos[g.id], gs)}
              </p>
            )}
            {tieneDescuento(escalones[g.id]) && (
              <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-lila px-3 py-1 text-[12px] font-bold text-violeta">
                <Tag className="h-3.5 w-3.5" /> Llevá más y pagá menos: {textoEscalones(escalones[g.id])}
              </p>
            )}
            <ul className="divide-y divide-carbon/5">
              {g.items.map((i) => {
                const fuera = noDisponibles.includes(i.id);
                return (
                  <li key={i.id} className="flex items-center gap-3 py-3">
                    <Link href={`/prenda/${i.id}`} className="h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-lavanda">
                      <img src={urlFoto(i.foto)} alt="" className={`h-full w-full object-cover ${fuera ? 'opacity-40' : ''}`} />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{i.titulo}</p>
                      <p className="text-[12px] text-carbon-500">{textoTalle(i.talle)}</p>
                      {!fuera && anticipadas[i.id] && (
                        <p className="flex items-center gap-1 text-[12px] font-bold text-violeta">
                          <Sparkles className="h-3.5 w-3.5 shrink-0" /> Acceso anticipado Club hasta el {hastaCorto(anticipadas[i.id])}
                        </p>
                      )}
                      {fuera ? (
                        <p className="text-sm font-bold text-error">Ya no está disponible</p>
                      ) : calculo.lineas[i.id]?.descuento ? (
                        <p className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-extrabold text-violeta">{gs(calculo.lineas[i.id].final)}</span>
                          <span className="text-[12px] text-carbon-500 line-through">{gs(calculo.lineas[i.id].precio)}</span>
                          <EtiquetaLinea l={calculo.lineas[i.id]} />
                        </p>
                      ) : (
                        <p className="font-extrabold text-violeta">{gs(calculo.lineas[i.id]?.precio ?? i.precio_gs)}</p>
                      )}
                    </div>
                    <button onClick={() => quitar(i.id)} className="grid h-10 w-10 place-items-center rounded-full text-carbon-300 hover:bg-error-bg hover:text-error" aria-label="Quitar">
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </li>
                );
              })}
            </ul>
            <PieTienda
              escalones={(porTienda[g.id] as { aporte?: number } | undefined)?.aporte ? conAporte(escalones[g.id]) : escalones[g.id]}
              descuento={porTienda[g.id]?.descuento ?? 0}
              siguiente={siguienteEscalon(
                (porTienda[g.id] as { aporte?: number } | undefined)?.aporte ? conAporte(escalones[g.id]) : escalones[g.id],
                porTienda[g.id]?.cantidad ?? 0,
              )}
              cantidad={porTienda[g.id]?.cantidad ?? 0}
              faltaMinimo={porTienda[g.id]?.faltaMinimo ?? 0}
              minimo={porTienda[g.id]?.minimo ?? 0}
              base={porTienda[g.id]?.base ?? 0}
              aporte={(porTienda[g.id] as { aporte?: number } | undefined)?.aporte ?? 0}
              faltaAporte={(porTienda[g.id] as { faltaAporte?: number } | undefined)?.faltaAporte ?? 0}
              tramos={montos[g.id]}
              monto={(porTienda[g.id] as { monto?: number } | undefined)?.monto ?? 0}
              montoPct={(porTienda[g.id] as { montoPct?: number } | undefined)?.montoPct ?? 0}
              montoBase={(porTienda[g.id] as { montoBase?: number } | undefined)?.montoBase ?? 0}
            />
            {(porTienda[g.id] as { club?: number } | undefined)?.club ? (
              <p className="mt-2 flex items-center gap-1.5 text-[13px] font-bold text-violeta">
                <Sparkles className="h-4 w-4 shrink-0" /> Incluye {gs((porTienda[g.id] as { club?: number }).club ?? 0)} de descuento Club por ser socio
              </p>
            ) : club.tiendas[g.id] ? (
              club.socio ? (
                club.tiendas[g.id].minimo > (porTienda[g.id]?.bruto ?? 0) && (
                  <p className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold text-violeta">
                    <Sparkles className="h-4 w-4 shrink-0" /> Socios: {club.tiendas[g.id].pct}% OFF desde {gs(club.tiendas[g.id].minimo)}. Te faltan{' '}
                    {gs(club.tiendas[g.id].minimo - (porTienda[g.id]?.bruto ?? 0))}
                  </p>
                )
              ) : (
                <Link href="/cuenta/club" className="mt-2 flex items-center gap-1.5 rounded-2xl bg-lavanda/60 px-3 py-2 text-[13px] font-semibold text-violeta">
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span className="flex-1">
                    Los socios de Pasamanos Club tienen {club.tiendas[g.id].pct}% OFF en esta tienda
                    {club.tiendas[g.id].minimo ? ` desde ${gs(club.tiendas[g.id].minimo)}` : ''}. Unite gratis
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )
            ) : null}
            <EnvioTienda envios={club.envios[g.id]} socio={club.socio} base={(porTienda[g.id]?.bruto ?? 0) - (porTienda[g.id]?.descuento ?? 0)} />
            <Recomendados
              vendedorId={g.id}
              alias={g.alias}
              prendas={sugeridas}
              prefs={prefs}
              tallesCarrito={g.items.map((i) => i.talle)}
              {...metaDe(g.id)}
            />
          </div>
        ))}
      </div>

      <div className="tarjeta mt-4 space-y-2 p-5">
        <div className="flex justify-between text-sm">
          <span className="text-carbon-500">Subtotal ({disponibles.length} prendas)</span>
          <span className="font-semibold">{gs(calculo.bruto)}</span>
        </div>
        {descuentoTiendas > 0 && (
          <div className="flex justify-between text-sm">
            <span className="text-carbon-500">Descuento de las tiendas</span>
            <span className="font-semibold text-ok">−{gs(descuentoTiendas)}</span>
          </div>
        )}
        {(calculo.aporte ?? 0) > 0 && (
          <div className="flex justify-between text-sm">
            <span className="text-carbon-500">Descuento extra Pasamanos</span>
            <span className="font-semibold text-ok">−{gs(calculo.aporte)}</span>
          </div>
        )}
        {calculo.descuento > 0 && (
          <p className="text-right text-[12px] font-bold text-ok">Estás ahorrando {gs(calculo.descuento)} en esta compra</p>
        )}
        <div className="flex justify-between text-sm">
          <span className="text-carbon-500">Envío</span>
          <span className="text-carbon-500">Se elige en el paso siguiente</span>
        </div>
        <div className="flex justify-between border-t border-carbon/5 pt-3 text-lg font-extrabold text-violeta">
          <span>Total</span>
          <span>{gs(calculo.neto)}</span>
        </div>
        {bloqueadas.length > 0 && noDisponibles.length === 0 && (
          <div className="rounded-2xl bg-lavanda/60 p-3 text-[13px] text-violeta">
            <p className="font-bold">
              {bloqueadas.length === 1 ? `"${bloqueadas[0].titulo}" está` : `${bloqueadas.length} prendas están`} en acceso anticipado para socios del Club.
            </p>
            <p className="mt-1">
              {bloqueadas.length === 1 ? 'Sumate gratis al Club para comprarla ahora, o quitala y esperá a que se libere.' : 'Sumate gratis al Club para comprarlas ahora, o quitalas y esperá a que se liberen.'}{' '}
              <Link href="/cuenta/club" className="font-bold underline">
                Unirme al Club
              </Link>
            </p>
          </div>
        )}
        {noDisponibles.length > 0 ? (
          <button className="btn-primario mt-2 w-full" onClick={() => noDisponibles.forEach(quitar)}>
            Quitar las no disponibles
          </button>
        ) : bloqueadas.length > 0 ? (
          <button className="btn-secundario mt-2 w-full" onClick={() => bloqueadas.forEach((i) => quitar(i.id))}>
            Quitar las de acceso anticipado
          </button>
        ) : (
          <Link href={club.cupon ? `/checkout?cupon=${club.cupon}` : '/checkout'} onClick={() => marcarEmbudo('checkout')} className="btn-primario mt-2 w-full">
            Continuar a la entrega <ArrowRight className="h-4 w-4" />
          </Link>
        )}
        <p className="flex items-center justify-center gap-1.5 pt-1 text-[12px] text-carbon-500">
          <Lock className="h-3.5 w-3.5" /> Pagás por transferencia a Pasamanos
        </p>
      </div>
    </>
  );
}

function PieTienda({
  escalones,
  descuento,
  siguiente,
  cantidad,
  faltaMinimo,
  minimo,
  base,
  aporte,
  faltaAporte,
  tramos,
  monto,
  montoPct,
  montoBase,
}: {
  escalones: Escalones | undefined;
  descuento: number;
  siguiente: { faltan: number; pct: number; posicion: number } | null;
  /** Prendas de la tienda que participan de Multiplica */
  cantidad: number;
  /** Mínimo de la tienda (0033): cuánto falta, el mínimo y lo que ya suma */
  faltaMinimo: number;
  minimo: number;
  base: number;
  /** Aporte de Pasamanos en esta tienda (0034) y cuánto falta para que aporte */
  aporte: number;
  faltaAporte: number;
  /** Descuento por monto mínimo (0035): tramos de la tienda, lo que se descuenta, su % y la suma que cuenta */
  tramos: TramosMonto | undefined;
  monto: number;
  montoPct: number;
  montoBase: number;
}) {
  const proximo = siguienteTramo(tramos, montoBase);
  // Barra de progreso: 1ª, 2ª, 3ª, 4ª+ con el % que eligió la tienda
  const logradas = faltaMinimo > 0 ? 0 : cantidad;
  const niveles = [1, 2, 3, 4].map((pos) => ({ pos, pct: pctPosicion(escalones, pos) }));
  return (
    <div className="mt-1 space-y-1.5 border-t border-carbon/5 pt-3 text-[13px]">
      {tieneDescuento(escalones) && faltaMinimo > 0 && (
        <div className="rounded-2xl bg-lavanda/60 p-3">
          <p className="font-bold text-violeta">¡Te faltan {gs(faltaMinimo)} para desbloquear los descuentos de esta tienda!</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white">
            <div className="h-full rounded-full bg-violeta" style={{ width: `${Math.min(100, Math.round((base / Math.max(minimo, 1)) * 100))}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-carbon-500">La tienda activa sus descuentos desde {gs(minimo)} en prendas (sin contar el envío).</p>
        </div>
      )}
      {tieneDescuento(escalones) && (
        <div className="pb-1">
          <div className="grid grid-cols-4 gap-1">
            {niveles.map((n) => (
              <div key={n.pos} className="text-center">
                <div className={`h-2 rounded-full ${logradas >= n.pos ? 'bg-violeta' : 'bg-lavanda'}`} />
                <p className={`mt-1 text-[11px] font-bold ${logradas >= n.pos ? 'text-violeta' : 'text-carbon-500'}`}>
                  {n.pos === 4 ? '4ª o más' : `${n.pos}ª`} · {n.pct ? `−${n.pct}%` : 'normal'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
      {minimo > 0 && faltaMinimo === 0 && descuento > 0 && (
        <p className="font-bold text-violeta">¡Felicitaciones! Ya desbloqueaste los descuentos de esta tienda.</p>
      )}
      {monto > 0 && (
        <p className="font-bold text-violeta">¡Desbloqueaste {montoPct}% OFF por monto en esta tienda!</p>
      )}
      {proximo && (
        <div className="rounded-2xl bg-lavanda/60 p-3">
          <p className="font-bold text-violeta">
            Te faltan {gs(proximo.faltan)} para {proximo.pct}% OFF {monto > 0 ? 'en vez del ' + montoPct + '%' : 'en esta tienda'}
          </p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white">
            <div className="h-full rounded-full bg-violeta" style={{ width: `${Math.min(100, Math.round((montoBase / Math.max(proximo.desde, 1)) * 100))}%` }} />
          </div>
          {tramos && !tramos.acumula && tieneDescuento(escalones) && (
            <p className="mt-1 text-[11px] text-carbon-500">No se suma al descuento por varias prendas: te aplicamos el que más te conviene.</p>
          )}
        </div>
      )}
      {descuento > 0 && (
        <p className="flex justify-between font-bold text-ok">
          <span>Ahorrás en esta tienda</span>
          <span>−{gs(descuento)}</span>
        </p>
      )}
      {aporte > 0 && <p className="-mt-1 text-[12px] text-carbon-500">Incluye {gs(aporte)} de descuento extra que pone Pasamanos.</p>}
      {faltaMinimo === 0 && faltaAporte > 0 && descuento > 0 && (
        <p className="flex items-center gap-1.5 font-semibold text-violeta">
          <Tag className="h-4 w-4 shrink-0" /> Sumá {gs(faltaAporte)} más en prendas de esta tienda y Pasamanos te agrega otro descuento
        </p>
      )}
      {siguiente && faltaMinimo === 0 && (
        <p className="flex items-center gap-1.5 font-semibold text-violeta">
          <Tag className="h-4 w-4 shrink-0" />
          {siguiente.faltan === 1
            ? `¡Agregá otra prenda de esta tienda y obtené ${siguiente.pct}% OFF en ella!`
            : `Sumá ${siguiente.faltan} prendas más de esta tienda: la ${siguiente.posicion}ª tiene ${siguiente.pct}% OFF`}
        </p>
      )}
      {cantidad > 1 ? (
        <p className="flex items-center gap-1.5 text-carbon-500">
          <Truck className="h-4 w-4 shrink-0" /> Un solo envío para las {cantidad} prendas de esta tienda
        </p>
      ) : (
        <p className="flex items-center gap-1.5 text-carbon-500">
          <Truck className="h-4 w-4 shrink-0" /> Si sumás más prendas de esta tienda, pagás un solo envío
        </p>
      )}
    </div>
  );
}

/** Qué descuento tiene la prenda: posición (Multiplica), monto mínimo y/o el extra de Pasamanos */
function EtiquetaLinea({ l }: { l: { posicion: number; pct: number; montoPct?: number; progresivoPct?: number; pasamanos?: number; clubPct?: number } }) {
  const partes: string[] = [];
  if ((l.progresivoPct ?? 0) > 0 || (l.pasamanos ?? 0) > 0) partes.push(`${l.posicion}ª prenda`);
  if ((l.montoPct ?? 0) > 0) partes.push(`${l.montoPct}% por monto`);
  if ((l.clubPct ?? 0) > 0) partes.push(`${Math.round((l.clubPct ?? 0) * 10) / 10}% Club`);
  return (
    <span className="rounded-full bg-ok-bg px-2 py-0.5 text-[11px] font-bold text-ok">
      {partes.join(' + ') || 'Descuento'} · −{l.pct}%
    </span>
  );
}

/** Envío Club de la tienda (0044): al socio le dice si ya lo tiene o cuánto le falta; al que no es socio lo invita */
function EnvioTienda({ envios, socio, base }: { envios: EnvioClub[] | undefined; socio: boolean | null; base: number }) {
  // null = todavía no sabemos si es socio (o no inició sesión)
  if (!envios?.length) return null;
  const restringido = (e: EnvioClub) => !!(e.metodos?.length || e.departamentos?.length || e.ciudades?.length);
  const logrado = envios.filter((e) => base >= e.minimo).sort((a, b) => (a.tipo === 'envio_gratis' ? -1 : b.tipo === 'envio_gratis' ? 1 : 0))[0];
  const proximo = envios.filter((e) => e.minimo > base).sort((a, b) => a.minimo - b.minimo)[0];
  if (socio !== true) {
    const e = envios[0];
    return (
      <Link href="/cuenta/club" className="mt-2 flex items-center gap-1.5 rounded-2xl bg-lavanda/60 px-3 py-2 text-[13px] font-semibold text-violeta">
        <Truck className="h-4 w-4 shrink-0" />
        <span className="flex-1">Socios del Club: {textoBeneficio(e)} en esta tienda. Unite gratis</span>
        <ArrowRight className="h-4 w-4" />
      </Link>
    );
  }
  return (
    <div className="mt-2 space-y-1 text-[13px] font-semibold text-violeta">
      {logrado && (
        <p className="flex items-center gap-1.5">
          <Truck className="h-4 w-4 shrink-0" /> {textoBeneficio(logrado, false)} por ser socio{restringido(logrado) ? ' (según cómo y dónde lo recibas)' : ''}: lo ves al elegir la entrega
        </p>
      )}
      {proximo && (!logrado || proximo.tipo === 'envio_gratis') && logrado?.tipo !== 'envio_gratis' && (
        <p className="flex items-center gap-1.5">
          <Truck className="h-4 w-4 shrink-0" /> {textoBeneficio(proximo, false)} desde {gs(proximo.minimo)}: te faltan {gs(proximo.minimo - base)}
        </p>
      )}
    </div>
  );
}
