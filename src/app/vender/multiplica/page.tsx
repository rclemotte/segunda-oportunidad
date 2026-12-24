import Link from 'next/link';
import { BarChart3, ChevronRight, Coins, Megaphone, Percent, ShoppingBag, Sparkles, Ticket } from 'lucide-react';
import { gs } from '@/lib/format';
import { DIAS_PERIODO, paraLiquidar, type Herramienta, type Promo } from '@/lib/multiplica';
import { cargarMultiplica } from '@/lib/multiplicaDatos';
import { CrearPromocion, TarjetasHerramientas } from '@/components/multiplica/TarjetasHerramientas';
import { EstadisticasPromos } from '@/components/multiplica/EstadisticasPromos';
import { ListaPromos } from '@/components/multiplica/ListaPromos';
import { Pagina, TituloSeccion } from '@/components/multiplica/Piezas';
import { Recomendaciones } from '@/components/multiplica/Recomendaciones';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pasamanos Multiplica' };

const LINK = '-mr-1 flex h-10 shrink-0 items-center gap-0.5 whitespace-nowrap px-1 text-[13px] font-bold underline-offset-4';

export default async function Multiplica() {
  const { supabase, plan, ahora, prendas, campanas, cupones, pedidos, promos, estadisticas } = await cargarMultiplica('/vender/multiplica');
  const { data: abandonados } = await supabase.rpc('carritos_con_mis_prendas');
  const ab = ((abandonados ?? []) as { carritos: number; prendas: number; valor_gs: number }[])[0];

  const bloqueada: Herramienta | null = plan.descuento_cantidad ? null : 'cantidad';
  // "!" en el ícono: un cupón que llegó a su tope de usos y sigue encendido
  const alertas = Array.from(new Set(promos.filter((p: Promo) => p.estado === 'agotada' && p.encendida).map((p) => p.herramienta)));
  const { actual } = estadisticas;
  const resumen = [
    { icono: Percent, valor: String(promos.filter((p) => p.estado === 'activa').length), texto: 'Activas' },
    { icono: Ticket, valor: String(cupones.length), texto: 'Cupones creados' },
    { icono: ShoppingBag, valor: String(actual.ventas), texto: 'Ventas con promo' },
    { icono: Coins, valor: gs(actual.vendido), texto: 'Ventas promocionadas' },
  ];

  return (
    <Pagina titulo="Pasamanos Multiplica" texto="Creá promociones, aumentá tus ventas y hacé que más personas compren en tu tienda." volver="/vender">
      <section className="rounded-[24px] bg-degrade-violeta p-4 text-white shadow-flotante" aria-labelledby="resumen">
        <div className="flex items-center justify-between gap-2">
          <h2 id="resumen" className="flex min-w-0 items-center gap-2 text-[clamp(16px,4.6vw,18px)] font-extrabold">
            <BarChart3 className="h-5 w-5 shrink-0" aria-hidden /> Resumen
          </h2>
          <a href="#estadisticas" className={`${LINK} underline`}>Ver estadísticas <ChevronRight className="h-4 w-4" aria-hidden /></a>
        </div>
        <dl className="-mx-2 mt-2 grid grid-cols-[1fr_1.05fr_1.05fr_1.7fr] divide-x divide-white/25 text-center">
          {resumen.map(({ icono: Icono, valor, texto }) => (
            <div key={texto} className="flex min-w-0 flex-col items-center px-1">
              <Icono className="h-6 w-6 text-white/90" strokeWidth={1.8} aria-hidden />
              <dd className={`mt-1.5 whitespace-nowrap font-extrabold leading-tight ${valor.startsWith('Gs') ? 'text-[clamp(12px,3.75vw,18px)] leading-[1.6]' : 'text-[20px]'}`}>{valor}</dd>
              <dt className="mt-0.5 text-[clamp(10.5px,2.9vw,12.5px)] leading-tight text-white/85">{texto}</dt>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-center text-[11.5px] text-white/75">Ventas de los últimos {DIAS_PERIODO} días</p>
      </section>

      <section className="mt-6" aria-labelledby="herramientas">
        <TituloSeccion id="herramientas">Herramientas de promoción</TituloSeccion>
        <TarjetasHerramientas promos={promos} bloqueada={bloqueada} alertas={alertas} />
        <CrearPromocion bloqueada={bloqueada} />
      </section>

      <Recomendaciones
        liquidar={paraLiquidar(prendas, pedidos, campanas, ahora).map((p) => ({ id: p.id, titulo: p.titulo, precio: p.precio_gs, foto: p.fotos?.[0] ?? null }))}
        carritos={ab && ab.carritos > 0 ? { carritos: ab.carritos, prendas: ab.prendas, valor: Number(ab.valor_gs) } : null}
        sugerirCantidad={!bloqueada && prendas.length > 1 && !promos.some((p) => p.clase === 'cantidad')}
      />

      <section id="mis-promociones" className="mt-7 scroll-mt-20" aria-labelledby="mis-promociones-titulo">
        <TituloSeccion id="mis-promociones-titulo">Mis promociones</TituloSeccion>
        {promos.length ? (
          <ListaPromos promos={promos} />
        ) : (
          <div className="tarjeta flex flex-col items-center px-6 py-8 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-lila text-violeta"><Megaphone className="h-7 w-7" aria-hidden /></span>
            <p className="mt-3 text-[16px] font-extrabold text-tinta">Todavía no creaste promociones</p>
            <p className="mt-1 text-[13.5px] leading-snug text-carbon-500">Elegí una de las cuatro herramientas de arriba: la vas a poder editar y pausar desde acá.</p>
          </div>
        )}
      </section>

      <EstadisticasPromos e={estadisticas} />

      <Link href="/vender/club" className="tarjeta mt-7 flex items-center gap-3 p-4">
        <Sparkles className="h-6 w-6 shrink-0 text-violeta" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-extrabold leading-tight text-violeta">Beneficios para socios de Pasamanos Club</span>
          <span className="mt-0.5 block text-[12.5px] leading-snug text-carbon-500">Las tiendas con Plan Profesional piden la entrada al Club y arman sus descuentos exclusivos en “Mis beneficios Club”.</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
      </Link>
    </Pagina>
  );
}
