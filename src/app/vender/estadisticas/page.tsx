import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CircleDashed, Share2, Eye, Heart, Package, ShoppingBag, Store, TrendingUp, Users, Wallet } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { Titulo } from '@/components/ui/Titulo';
import { Aviso } from '@/components/ui/Aviso';
import { Pestanas } from '@/components/ui/Pestanas';
import { gs } from '@/lib/format';
import { planDelVendedor } from '@/lib/planes';
import { urlFoto } from '@/lib/storage';
import { TablaSocial, type FilaSocial } from '@/components/social/TablaSocial';
import { EstadisticasNegocio, PESTANAS_ESTADISTICAS, type DatosNegocio } from './EstadisticasNegocio';
import { consultarIndicadores, textoEstrellas, textoRespuesta } from '@/lib/indicadores';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Estadísticas de mi tienda' };

const PERIODOS = [7, 30, 90] as const;

type Panel = {
  dias: number;
  vistas_productos: number;
  visitas_tienda: number;
  seguidores: number;
  seguidores_nuevos: number;
  productos_activos: number;
  ventas: number;
  productos_vendidos: number;
  ingresos_gs: number;
  historias_activas: number;
  historias_vistas: number;
  historias_clics: number;
  mas_vistos: { id: string; titulo: string; foto: string | null; precio_gs: number; estado: string; vistas: number }[];
  por_dia: { dia: string; vistas: number }[];
};

const n = (x: unknown) => Number(x) || 0;
const mil = (x: number) => x.toLocaleString('es-PY').replace(/,/g, '.');

function Dato({ icono: I, titulo, valor, nota }: { icono: typeof Eye; titulo: string; valor: string; nota?: string }) {
  return (
    <div className="tarjeta p-4">
      <p className="flex items-center gap-1.5 text-[12px] font-semibold text-carbon-500">
        <I className="h-4 w-4 text-violeta" /> {titulo}
      </p>
      <p className="mt-1 whitespace-nowrap text-[17px] font-extrabold text-tinta md:text-xl">{valor}</p>
      {nota && <p className="mt-0.5 text-[11px] text-carbon-500">{nota}</p>}
    </div>
  );
}

/** Panel del vendedor (Pasamanos 2.0, 0074): visitas, seguidores, ventas, ingresos, conversión e historias. */
export default async function EstadisticasTienda({ searchParams }: { searchParams: { dias?: string; ver?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/estadisticas');
  const { data: v } = await supabase.from('vendedores').select('perfil_id, alias, slug, plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle();
  if (!v) redirect('/vender');
  const dias = PERIODOS.find((p) => String(p) === searchParams.dias) ?? 30;
  // Plan Profesional: primero el negocio completo (0108) y en la otra pestaña, lo de Pasamanos
  const { plan } = await planDelVendedor(supabase, v);
  if (plan.punto_venta && searchParams.ver !== 'pasamanos') {
    const { data: negocio } = await supabase.rpc('estadisticas_negocio', { p_dias: dias });
    if (negocio) return <EstadisticasNegocio e={negocio as DatosNegocio} dias={dias} />;
  }
  const [{ data, error }, indicadores, { data: social, error: errSocial }] = await Promise.all([
    supabase.rpc('panel_tienda', { p_dias: dias }),
    consultarIndicadores([user.id]),
    // Pasamanos Social (0075): lo que vendieron los enlaces compartidos
    supabase.rpc('social_resumen', { p_dias: dias }),
  ]);
  const ind = indicadores[user.id];

  if (error) {
    return (
      <div className="contenedor max-w-3xl pt-4 md:pt-8">
        <Titulo titulo="Estadísticas" subtitulo={v.alias} volver="/vender" />
        <Aviso tipo="alerta">Falta actualizar la base (migración 0074). Avisá al administrador.</Aviso>
      </div>
    );
  }
  const p = data as Panel;
  const vistas = n(p.vistas_productos);
  const conversion = vistas > 0 ? (n(p.productos_vendidos) / vistas) * 100 : null;
  const serie = p.por_dia ?? [];
  const max = Math.max(1, ...serie.map((d) => n(d.vistas)));

  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <Titulo titulo="Estadísticas" subtitulo={v.alias} volver="/vender" />
      {plan.punto_venta && <Pestanas etiqueta="Qué estadísticas ver" activa="pasamanos" pestanas={PESTANAS_ESTADISTICAS} />}
      <nav className="mb-4 flex gap-2">
        {PERIODOS.map((d) => (
          <Link key={d} href={`/vender/estadisticas?ver=pasamanos&dias=${d}`} className={`chip ${d === dias ? 'chip-activo' : ''}`}>
            {d} días
          </Link>
        ))}
      </nav>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Dato icono={Eye} titulo="Vistas de productos" valor={mil(vistas)} />
        <Dato icono={Store} titulo="Visitas a la tienda" valor={mil(n(p.visitas_tienda))} />
        <Dato icono={Users} titulo="Seguidores" valor={mil(n(p.seguidores))} nota={n(p.seguidores_nuevos) ? `+${mil(n(p.seguidores_nuevos))} en ${dias} días` : undefined} />
        <Dato icono={Package} titulo="Productos activos" valor={mil(n(p.productos_activos))} />
        <Dato icono={ShoppingBag} titulo="Ventas" valor={mil(n(p.ventas))} nota={`${mil(n(p.productos_vendidos))} productos`} />
        <Dato icono={Wallet} titulo="Ingresos" valor={gs(n(p.ingresos_gs))} nota="Ventas con pago aprobado, sin envío" />
        <Dato
          icono={TrendingUp}
          titulo="Conversión"
          valor={conversion === null ? '—' : `${conversion.toLocaleString('es-PY', { maximumFractionDigits: 1 })}%`}
          nota="Productos vendidos por cada 100 vistas"
        />
        <Dato
          icono={Heart}
          titulo="Calificación"
          valor={ind && ind.estrellas != null && ind.resenas ? `${textoEstrellas(ind.estrellas)} ★` : '—'}
          nota={ind && ind.resenas ? `${ind.resenas} reseñas${ind.respuesta_min != null ? ` · respondés en ${textoRespuesta(ind.respuesta_min)}` : ''}` : 'Todavía sin reseñas'}
        />
      </section>

      {serie.length > 1 && (
        <section className="tarjeta mt-4 p-4">
          <h2 className="mb-3 font-extrabold text-tinta">Visitas por día</h2>
          <div className="flex h-28 items-end gap-[2px]">
            {serie.map((d) => (
              <span
                key={d.dia}
                title={`${d.dia.slice(0, 10)}: ${n(d.vistas)}`}
                className="flex-1 rounded-t bg-violeta-300"
                style={{ height: `${Math.max(3, (n(d.vistas) / max) * 100)}%` }}
              />
            ))}
          </div>
        </section>
      )}

      <section className="tarjeta mt-4 p-4">
        <h2 className="mb-1 flex items-center gap-1.5 font-extrabold text-tinta">
          <CircleDashed className="h-5 w-5 text-violeta" /> Historias y redes
        </h2>
        <p className="mb-3 text-[12px] text-carbon-500">Lo que generaron tus historias. Instagram se suma cuando conectemos la cuenta de la tienda.</p>
        <div className="grid grid-cols-3 gap-2 text-center text-[12px] text-carbon-500">
          <p><b className="block text-lg text-tinta">{mil(n(p.historias_activas))}</b>en el aire</p>
          <p><b className="block text-lg text-tinta">{mil(n(p.historias_vistas))}</b>vistas</p>
          <p><b className="block text-lg text-tinta">{mil(n(p.historias_clics))}</b>clics en productos</p>
        </div>
        <Link href="/vender/historias" className="btn-secundario mt-3 h-10 w-full text-[13px]">Mis historias</Link>
      </section>

      {!errSocial && (
        <section className="tarjeta mt-4 p-4">
          <h2 className="mb-1 flex items-center gap-1.5 font-extrabold text-tinta">
            <Share2 className="h-5 w-5 text-violeta" /> Pasamanos Social
          </h2>
          <p className="mb-3 text-[12px] text-carbon-500">
            Lo que generaron los links de tus productos y tu tienda compartidos en Instagram, WhatsApp y otras redes (los tuyos y los de tus clientes).
          </p>
          <TablaSocial filas={(social ?? []) as FilaSocial[]} />
        </section>
      )}

      <section className="tarjeta mt-4 p-4">
        <h2 className="mb-3 font-extrabold text-tinta">Lo más visto</h2>
        {p.mas_vistos?.length ? (
          <ol className="space-y-2">
            {p.mas_vistos.map((x, k) => (
              <li key={x.id}>
                <Link href={`/prenda/${x.id}`} className="flex items-center gap-3">
                  <span className="w-4 text-center text-[13px] font-extrabold text-carbon-300">{k + 1}</span>
                  <img src={urlFoto(x.foto)} alt="" className="h-12 w-12 rounded-xl object-cover" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-bold text-tinta">{x.titulo}</span>
                    <span className="text-[12px] text-carbon-500">{gs(x.precio_gs)}{x.estado !== 'activa' ? ' · ya no está a la venta' : ''}</span>
                  </span>
                  <span className="text-right text-[12px] text-carbon-500"><b className="block text-[15px] text-tinta">{mil(n(x.vistas))}</b>vistas</span>
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-carbon-500">Todavía no hay visitas en este período. Las contamos desde que se activó esta sección.</p>
        )}
      </section>
    </div>
  );
}
