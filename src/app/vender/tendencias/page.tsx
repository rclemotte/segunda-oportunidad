import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Lock, TrendingUp } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { planDelVendedor } from '@/lib/planes';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tendencias' };

type Categoria = {
  categoria: string;
  nombre: string;
  vendidas: number;
  precio_vendido_gs: number | null;
  dias_en_venderse: number | null;
  precio_publicado_gs: number | null;
  publicadas: number | null;
  mi_precio_gs: number | null;
  mis_publicadas: number;
};
type Stats = {
  dias: number;
  total_vendidas: number;
  ticket_promedio_gs: number;
  por_categoria: Categoria[];
  talles: { talle: string; vendidas: number }[];
  marcas: { marca: string; vendidas: number; precio_promedio_gs: number }[];
};

const PERIODOS = [30, 90];

export default async function Tendencias({ searchParams }: { searchParams: { dias?: string } }) {
  const { supabase, user, perfil } = await requerirSesion('/vender/tendencias');
  const { data: vendedor } = await supabase.from('vendedores').select('plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor && perfil?.rol !== 'admin') redirect('/vender');
  const { plan } = await planDelVendedor(supabase, vendedor ?? null);
  const premium = plan.tendencias || perfil?.rol === 'admin';

  if (!premium) {
    return (
      <div className="contenedor max-w-3xl pt-4 md:pt-8">
        <Titulo titulo="Tendencias del mercado" volver="/vender" />
        <Vacio
          icono={Lock}
          titulo="Disponible con el plan Profesional"
          texto="Mirá qué categorías, talles y marcas se venden más, y a qué precio publican y venden las otras tiendas."
          accion={{ href: '/vender/suscripcion?plan=pro', label: 'Ver plan Profesional' }}
        />
      </div>
    );
  }

  const dias = PERIODOS.includes(Number(searchParams.dias)) ? Number(searchParams.dias) : 30;
  const { data, error } = await supabase.rpc('estadisticas_mercado', { p_dias: dias });
  const s = data as Stats | null;
  const maxVendidas = Math.max(1, ...(s?.por_categoria ?? []).map((c) => c.vendidas));
  const maxTalle = Math.max(1, ...(s?.talles ?? []).map((t) => t.vendidas));

  return (
    <div className="contenedor max-w-4xl pt-4 md:pt-8">
      <Titulo titulo="Tendencias del mercado" subtitulo="Lo que se vende en todo Pasamanos" volver="/vender" />

      <div className="mb-5 flex gap-2">
        {PERIODOS.map((d) => (
          <Link key={d} href={`/vender/tendencias?dias=${d}`} className={`chip ${d === dias ? 'chip-activo' : ''}`}>
            Últimos {d} días
          </Link>
        ))}
      </div>

      {error || !s ? (
        <Vacio icono={TrendingUp} titulo="No pudimos cargar las tendencias" texto={error?.message ?? 'Probá de nuevo en un rato.'} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3">
            <Kpi titulo="Prendas vendidas" valor={String(s.total_vendidas)} nota={`en ${s.dias} días`} />
            <Kpi titulo="Precio promedio vendido" valor={gs(s.ticket_promedio_gs)} />
          </div>

          <section className="tarjeta p-5">
            <h2 className="mb-1 font-extrabold text-violeta">Por categoría</h2>
            <p className="mb-4 text-[12px] text-carbon-500">
              Precio publicado = promedio de lo que hoy tienen a la venta las otras tiendas. Tu precio = promedio de tus prendas activas.
            </p>
            <div className="space-y-4">
              {s.por_categoria.map((c) => {
                const diferencia = c.mi_precio_gs && c.precio_publicado_gs ? Math.round(((c.mi_precio_gs - c.precio_publicado_gs) / c.precio_publicado_gs) * 100) : null;
                return (
                  <div key={c.categoria} className="text-sm">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-bold">{c.nombre}</p>
                      <p className="text-[12px] text-carbon-500">{c.vendidas} {c.vendidas === 1 ? 'vendida' : 'vendidas'}</p>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-lavanda">
                      <div className="h-full rounded-full bg-violeta" style={{ width: `${(c.vendidas / maxVendidas) * 100}%` }} />
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[12px] md:grid-cols-4">
                      <Dato k="Se vende a" v={c.precio_vendido_gs ? gs(c.precio_vendido_gs) : '—'} />
                      <Dato k="Otras tiendas publican a" v={c.precio_publicado_gs ? gs(c.precio_publicado_gs) : '—'} />
                      <Dato
                        k="Tu precio promedio"
                        v={c.mi_precio_gs ? `${gs(c.mi_precio_gs)}${diferencia !== null ? ` (${diferencia > 0 ? '+' : ''}${diferencia}%)` : ''}` : '—'}
                      />
                      <Dato k="Tarda en venderse" v={c.dias_en_venderse !== null ? `${c.dias_en_venderse} días` : '—'} />
                    </dl>
                  </div>
                );
              })}
              {!s.por_categoria.length && <p className="text-sm text-carbon-500">Todavía no hay datos en este período.</p>}
            </div>
          </section>

          <div className="grid gap-6 md:grid-cols-2">
            <section className="tarjeta p-5">
              <h2 className="mb-4 font-extrabold text-violeta">Talles más vendidos</h2>
              <ul className="space-y-2.5 text-sm">
                {s.talles.map((t) => (
                  <li key={t.talle} className="grid grid-cols-[64px_1fr_32px] items-center gap-3">
                    <span className="font-bold">{t.talle}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-lavanda">
                      <span className="block h-full rounded-full bg-violeta" style={{ width: `${(t.vendidas / maxTalle) * 100}%` }} />
                    </span>
                    <span className="text-right text-carbon-500">{t.vendidas}</span>
                  </li>
                ))}
                {!s.talles.length && <li className="text-carbon-500">Sin ventas en este período.</li>}
              </ul>
            </section>
            <section className="tarjeta p-5">
              <h2 className="mb-4 font-extrabold text-violeta">Marcas más vendidas</h2>
              <ul className="divide-y divide-carbon/5 text-sm">
                {s.marcas.map((m) => (
                  <li key={m.marca} className="flex justify-between gap-3 py-2">
                    <span className="font-bold">{m.marca}</span>
                    <span className="text-carbon-500">{m.vendidas} · prom. {gs(m.precio_promedio_gs)}</span>
                  </li>
                ))}
                {!s.marcas.length && <li className="py-2 text-carbon-500">Sin ventas con marca en este período.</li>}
              </ul>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

function Dato({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-carbon-500">{k}</dt>
      <dd className="font-bold text-carbon">{v}</dd>
    </div>
  );
}
