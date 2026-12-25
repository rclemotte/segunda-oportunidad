import Link from 'next/link';
import type { Prenda } from '@/lib/tipos';
import { gs } from '@/lib/format';
import { esOrigenNuevo, nombreEstadoPrenda, nombreOrigen, textoTalle, tieneMedida } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import { NOMBRE_CAMPANA, precioConCampana } from '@/lib/campanas';
import { Sparkles, Star, Store } from 'lucide-react';
import { textoBeneficio } from '@/lib/club';
import { BotonFavorito } from './BotonFavorito';
import { SelloClub } from './SelloClub';
import { Patrocinado } from './ads/Patrocinado';
import { Impresion } from './ads/Impresion';
import { urlClic } from '@/lib/anunciosVistos';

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
  const anticipado = !vendida && prenda.club_anticipado_hasta && new Date(prenda.club_anticipado_hasta).getTime() > Date.now();
  const conRebaja = !vendida && (propio ? rebaja > 0 : rebaja >= 5);
  const ahorro = !vendida && antes && antes > precio ? Math.round((1 - precio / antes) * 100) : 0;
  return (
    <div className="group flex h-full flex-col overflow-hidden rounded-2xl border border-violeta-100 bg-white shadow-tarjeta transition hover:-translate-y-0.5 hover:shadow-flotante">
      {/* Anuncio pagado: el clic pasa por /ir/anuncio para medirlo (0066) */}
      {prenda.patrocinado && <Impresion pieza={prenda.pieza_id} campana={prenda.campana_id} />}
      <Link href={prenda.patrocinado ? urlClic(prenda.pieza_id, `/prenda/${prenda.id}`) : `/prenda/${prenda.id}`} className="block" prefetch={prenda.patrocinado ? false : undefined}>
        <div className="relative aspect-[4/5] overflow-hidden bg-lavanda">
          <img
            src={urlFoto(prenda.fotos[0])}
            alt={prenda.titulo}
            loading="lazy"
            className={`h-full w-full object-cover transition duration-300 group-hover:scale-[1.03] ${vendida ? 'opacity-60' : ''}`}
          />
          <BotonFavorito id={prenda.id} className="absolute right-2 top-2" />
          {conRebaja && (
            <span className="insignia-oferta absolute left-2 top-2">
              {camp.tipo ? `${NOMBRE_CAMPANA[camp.tipo]} ` : ''}−{rebaja}%
            </span>
          )}
          {vendida && (
            <span className="insignia absolute left-2 top-2 bg-carbon text-white">
              {prenda.estado === 'reservada' ? 'Reservada' : prenda.estado === 'vendida' ? 'Vendida' : 'No disponible'}
            </span>
          )}
          {!vendida && (
            <div className="absolute inset-x-2 bottom-2 flex flex-wrap items-end gap-1">
              {/* Pasamanos Ads (0065): todo anuncio pagado lleva la etiqueta */}
              {prenda.patrocinado && <Patrocinado blanca />}
              {/* Origen: Nuevo, Outlet, Liquidación, Segunda mano… */}
              {prenda.origen && <span className="insignia-blanca">{nombreOrigen(prenda.origen)}</span>}
              {/* Solo lo que el vendedor marcó con la estrella (el plan ya no marca todas sus prendas) */}
              {prenda.destacada && !prenda.patrocinado && (
                <span className="insignia-oferta">
                  <Star className="h-3 w-3 fill-current" /> Destacado
                </span>
              )}
              {/* Acceso anticipado Club (0044): solo socios hasta que se libere */}
              {anticipado && (
                <span className="insignia ml-auto bg-violeta text-white">
                  <Sparkles className="h-3 w-3" /> Anticipado Club
                </span>
              )}
            </div>
          )}
        </div>
        <div className="px-3 pt-2.5">
          <p className="truncate text-[14px] font-bold text-tinta">{prenda.titulo}</p>
          <p className="truncate text-[12px] text-carbon-500">
            {tieneMedida(prenda.categoria, prenda.talle) && `${textoTalle(prenda.talle)} · `}{esOrigenNuevo(prenda.origen) ? nombreOrigen(prenda.origen) : nombreEstadoPrenda(prenda.estado_prenda, prenda.categoria)}
          </p>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-[16px] font-extrabold text-violeta">{gs(precio)}</span>
            {antes && antes > precio && <span className="text-[12px] text-carbon-300 line-through">{gs(antes)}</span>}
          </p>
          {ahorro >= 5 && <span className="insignia-suave mt-1">Ahorrás {ahorro}%</span>}
          {/* Pasamanos Club (0043): beneficio exclusivo para socios que paga la tienda */}
          {!vendida && prenda.tienda_club && prenda.club_tipo && Number(prenda.club_valor) > 0 && (
            <p className="mt-1 flex items-center gap-1 truncate text-[11px] font-bold text-violeta">
              <Sparkles className="h-3 w-3 shrink-0" /> Club: {textoBeneficio({ tipo: prenda.club_tipo, valor: Number(prenda.club_valor), minimo_gs: prenda.club_minimo_gs })}
            </p>
          )}
        </div>
      </Link>
      {/* Con plan pago (muestra tienda) se ve de qué tienda es; con Ocasional la vista no trae el nombre */}
      {prenda.vendedor_alias && (
        <Link
          href={`/tienda/${prenda.vendedor_slug || prenda.vendedor_id}`}
          className="mx-3 mt-1.5 flex items-center gap-1 text-[12px] font-semibold text-violeta hover:underline"
        >
          <Store className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{prenda.vendedor_alias}</span>
          {/* Sello Tienda Club cuando la tarjeta no muestra ya el beneficio Club */}
          {prenda.tienda_club && !(prenda.club_tipo && Number(prenda.club_valor) > 0) && <SelloClub chico />}
        </Link>
      )}
      <div className="pb-3" />
    </div>
  );
}

/**
 * `dosFilas`: muestra solo dos filas en cualquier pantalla (4 en celular, 6 en tablet, 10 en
 * escritorio). Pasar al menos 10 prendas; las que sobran se esconden con CSS.
 */
export function GrillaPrendas({ prendas, dosFilas = false, conPorcentaje = false }: { prendas: Prenda[]; dosFilas?: boolean; conPorcentaje?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-5">
      {prendas.map((p, i) => {
        const oculta = !dosFilas ? '' : i >= 10 ? 'hidden' : i >= 6 ? 'hidden lg:block' : i >= 4 ? 'hidden sm:block' : '';
        const clave = p.patrocinado ? `ad-${p.id}` : p.id;
        return oculta ? (
          <div key={clave} className={oculta}>
            <TarjetaPrenda prenda={p} conPorcentaje={conPorcentaje} />
          </div>
        ) : (
          <TarjetaPrenda key={clave} prenda={p} conPorcentaje={conPorcentaje} />
        );
      })}
    </div>
  );
}
