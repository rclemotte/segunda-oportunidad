import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { gs } from '@/lib/format';
import { TablaSocial, type FilaSocial } from '@/components/social/TablaSocial';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pasamanos Social' };

const PERIODOS = [7, 30, 90] as const;

/** Admin → Marketing → Social (0075): ventas que llegan por enlaces compartidos, por red y por tienda */
export default async function SocialAdmin({ searchParams }: { searchParams: { dias?: string } }) {
  const { supabase } = await requerirAdmin();
  const dias = PERIODOS.find((p) => String(p) === searchParams.dias) ?? 30;
  const [{ data: resumen, error }, { data: tiendas }] = await Promise.all([
    supabase.rpc('social_resumen', { p_dias: dias, p_todas: true }),
    supabase.rpc('social_tiendas', { p_dias: dias }),
  ]);
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0075 en Supabase. ({error.message})</Aviso>;
  const filas = (tiendas ?? []) as { vendedor_id: string; alias: string; clics: number; compras: number; monto_gs: number }[];

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap gap-2">
        {PERIODOS.map((p) => (
          <Link key={p} href={`/admin/social?dias=${p}`} className={`chip ${p === dias ? 'chip-activo' : ''}`}>
            Últimos {p} días
          </Link>
        ))}
      </nav>
      <section className="tarjeta p-5">
        <h2 className="mb-3 text-lg font-extrabold text-tinta">Por red</h2>
        <TablaSocial filas={(resumen ?? []) as FilaSocial[]} />
      </section>
      <section className="tarjeta p-5">
        <h2 className="mb-3 text-lg font-extrabold text-tinta">Tiendas que más venden por redes</h2>
        {filas.length ? (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-carbon-500">
                <th className="py-1.5 font-semibold">Tienda</th>
                <th className="py-1.5 text-right font-semibold">Clics</th>
                <th className="py-1.5 text-right font-semibold">Compras</th>
                <th className="py-1.5 text-right font-semibold">Vendido</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {filas.map((t) => (
                <tr key={t.vendedor_id}>
                  <td className="py-2 font-bold text-tinta">{t.alias}</td>
                  <td className="py-2 text-right">{t.clics}</td>
                  <td className="py-2 text-right">{t.compras}</td>
                  <td className="py-2 text-right font-semibold text-violeta">{gs(Number(t.monto_gs) || 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-carbon-500">Sin movimiento en este período.</p>
        )}
      </section>
      <Aviso tipo="info">
        Se mide todo lo que entra por los links de “Compartir” (pasamanos.com.py/s/…): clics, productos agregados al carrito y compras de esa tienda hasta 30 días después. Las
        historias de las tiendas se moderan en Marketing → Historias.
      </Aviso>
    </div>
  );
}
