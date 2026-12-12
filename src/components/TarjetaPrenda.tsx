import Link from 'next/link';
import type { Prenda } from '@/lib/tipos';
import { gs } from '@/lib/format';
import { esOrigenNuevo, nombreEstadoPrenda, nombreOrigen } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import { NOMBRE_CAMPANA, precioConCampana } from '@/lib/campanas';
import { Sparkles, Store } from 'lucide-react';
import { textoBeneficio } from '@/lib/club';
import { BotonFavorito } from './BotonFavorito';
import { SelloClub } from './SelloClub';

export function TarjetaPrenda({ prenda, conPorcentaje = false }: { prenda: Prenda; conPorcentaje?: boolean }) {
  const vendida = prenda.estado !== 'activa';
  // Descuento individual del vendedor (0033): siempre se muestra con su precio anterior y el %
  // y la campaña de la tienda que corre ahora (0036: flash o liquidación)
  const camp = precioConCampana(prenda);
  const precio = camp.precio;
  const propio = camp.pct > 0;
  const antes = propio ? camp.antes : prenda.precio_original_gs;
  const rebaja = propio
    ? camp.pct
    : conPorcentaje && prenda.precio_original_gs && prenda.precio_original_gs > prenda.precio_gs
      ? Math.round((1 - prenda.precio_gs / prenda.precio_original_gs) * 100)
      : 0;
  return (
    <div className="group">
      <Link href={`/prenda/${prenda.id}`} className="block">
        <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-lavanda">
          <img
            src={urlFoto(prenda.fotos[0])}
            alt={prenda.titulo}
            loading="lazy"
            className={`h-full w-full object-cover transition duration-300 group-hover:scale-[1.03] ${vendida ? 'opacity-60' : ''}`}
          />
          <BotonFavorito id={prenda.id} className="absolute right-2 top-2" />
          {/* Solo lo que el vendedor marcó con la estrella (el plan ya no marca todas sus prendas) */}
          {!vendida && prenda.destacada && (
            <span className="absolute bottom-2 left-2 rounded-full bg-lima px-2.5 py-1 text-[11px] font-bold text-violeta">Destacado</span>
          )}
          {!vendida && (propio ? rebaja > 0 : rebaja >= 5) && (
            <span className="absolute left-2 top-2 rounded-full bg-violeta px-2.5 py-1 text-[11px] font-bold text-lima">
              {camp.tipo ? `${NOMBRE_CAMPANA[camp.tipo]} ` : ''}−{rebaja}%
            </span>
          )}
          {/* Acceso anticipado Club (0044): solo socios hasta que se libere */}
          {!vendida && prenda.club_anticipado_hasta && new Date(prenda.club_anticipado_hasta).getTime() > Date.now() && (
            <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-violeta px-2.5 py-1 text-[11px] font-bold text-lima">
              <Sparkles className="h-3 w-3" /> Anticipado Club
            </span>
          )}
          {vendida && (
            <span className="absolute left-2 top-2 rounded-full bg-carbon px-2.5 py-1 text-[11px] font-bold text-white">
              {prenda.estado === 'reservada' ? 'Reservada' : prenda.estado === 'vendida' ? 'Vendida' : 'No disponible'}
            </span>
          )}
        </div>
        <div className="px-1 pt-2">
          <p className="truncate text-[14px] font-bold text-carbon">{prenda.titulo}</p>
          <p className="truncate text-[12px] text-carbon-500">
            Talle {prenda.talle} · {esOrigenNuevo(prenda.origen) ? nombreOrigen(prenda.origen) : nombreEstadoPrenda(prenda.estado_prenda)}
          </p>
          <p className="mt-0.5 flex items-baseline gap-1.5">
            <span className="text-[15px] font-extrabold text-violeta">{gs(precio)}</span>
            {antes && antes > precio && <span className="text-[11px] text-carbon-300 line-through">{gs(antes)}</span>}
          </p>
          {/* Pasamanos Club (0043): beneficio exclusivo para socios que paga la tienda */}
          {!vendida && prenda.tienda_club && prenda.club_tipo && Number(prenda.club_valor) > 0 && (
            <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-bold text-violeta">
              <Sparkles className="h-3 w-3 shrink-0" /> Club: {textoBeneficio({ tipo: prenda.club_tipo, valor: Number(prenda.club_valor), minimo_gs: prenda.club_minimo_gs })}
            </p>
          )}
        </div>
      </Link>
      {/* Con plan pago (muestra tienda) se ve de qué tienda es; con Ocasional la vista no trae el nombre */}
      {prenda.vendedor_alias && (
        <Link
          href={`/tienda/${prenda.vendedor_slug || prenda.vendedor_id}`}
          className="mx-1 mt-1 flex items-center gap-1 text-[12px] font-semibold text-violeta hover:underline"
        >
          <Store className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{prenda.vendedor_alias}</span>
          {/* Sello Tienda Club cuando la tarjeta no muestra ya el beneficio Club */}
          {prenda.tienda_club && !(prenda.club_tipo && Number(prenda.club_valor) > 0) && <SelloClub chico />}
        </Link>
      )}
    </div>
  );
}

/**
 * `dosFilas`: muestra solo dos filas en cualquier pantalla (4 en celular, 6 en tablet, 10 en
 * escritorio). Pasar al menos 10 prendas; las que sobran se esconden con CSS.
 */
export function GrillaPrendas({ prendas, dosFilas = false, conPorcentaje = false }: { prendas: Prenda[]; dosFilas?: boolean; conPorcentaje?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
      {prendas.map((p, i) => {
        const oculta = !dosFilas ? '' : i >= 10 ? 'hidden' : i >= 6 ? 'hidden lg:block' : i >= 4 ? 'hidden sm:block' : '';
        return oculta ? (
          <div key={p.id} className={oculta}>
            <TarjetaPrenda prenda={p} conPorcentaje={conPorcentaje} />
          </div>
        ) : (
          <TarjetaPrenda key={p.id} prenda={p} conPorcentaje={conPorcentaje} />
        );
      })}
    </div>
  );
}
