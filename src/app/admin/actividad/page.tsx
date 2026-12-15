import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { Kpi } from '@/components/ui/Kpi';

export const dynamic = 'force-dynamic';

const PERIODOS = [7, 14, 30, 90] as const;

type Dia = { dia: string; registros: number; ingresaron: number; vendedores: number; publicaciones: number; compras: number; compras_aprobadas: number };
type Actividad = {
  dias: Dia[];
  totales: { usuarios: number; vendedores: number; activos_7: number; activos_30: number; publicaciones_activas: number };
};

const n = (x: unknown) => Number(x) || 0;
const mil = (x: number) => x.toLocaleString('es-PY').replace(/,/g, '.');
const DIAS_SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
function fecha(iso: string) {
  const [a, m, d] = iso.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return `${DIAS_SEMANA[f.getUTCDay()]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

/** Admin → Actividad (0069): registros, ingresos, vendedores, publicaciones y compras por día */
export default async function ActividadAdmin({ searchParams }: { searchParams: { dias?: string } }) {
  const { supabase } = await requerirAdmin();
  const dias = PERIODOS.find((p) => String(p) === searchParams.dias) ?? 30;
  const { data, error } = await supabase.rpc('admin_actividad', { p_dias: dias });
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0069 en Supabase. ({error.message})</Aviso>;

  const a = data as Actividad;
  const t = a.totales;
  const filas = a.dias ?? [];
  const suma = (k: keyof Omit<Dia, 'dia'>) => filas.reduce((s, f) => s + n(f[k]), 0);
  const max = Math.max(1, ...filas.map((f) => n(f.registros) + n(f.ingresaron)));

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap gap-2">
        {PERIODOS.map((p) => (
          <Link key={p} href={`/admin/actividad?dias=${p}`} className={`chip ${p === dias ? 'chip-activo' : ''}`}>
            Últimos {p} días
          </Link>
        ))}
      </nav>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Personas registradas" valor={mil(n(t.usuarios))} nota={`${mil(suma('registros'))} nuevas en ${dias} días`} />
        <Kpi titulo="Entraron últimos 7 días" valor={mil(n(t.activos_7))} nota={`${mil(n(t.activos_30))} en los últimos 30 días`} />
        <Kpi titulo="Vendedores" valor={mil(n(t.vendedores))} nota={`${mil(suma('vendedores'))} nuevos en ${dias} días`} />
        <Kpi
          titulo="Compras"
          valor={mil(suma('compras'))}
          nota={`${mil(suma('compras_aprobadas'))} con pago aprobado · ${mil(suma('publicaciones'))} publicaciones nuevas`}
        />
      </section>

      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-tinta">Día por día</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-sm">
            <thead>
              <tr className="text-left text-[12px] text-carbon-500">
                <th className="py-1 font-semibold">Día</th>
                <th className="py-1 text-right font-semibold">Registros nuevos</th>
                <th className="py-1 text-right font-semibold">Entraron</th>
                <th className="py-1 font-semibold"></th>
                <th className="py-1 text-right font-semibold">Vendedores nuevos</th>
                <th className="py-1 text-right font-semibold">Publicaciones</th>
                <th className="py-1 text-right font-semibold">Compras</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {filas.map((f) => (
                <tr key={f.dia}>
                  <td className="py-2 font-semibold capitalize">{fecha(f.dia)}</td>
                  <td className="py-2 text-right">{n(f.registros) || '·'}</td>
                  <td className="py-2 text-right">{n(f.ingresaron) || '·'}</td>
                  <td className="w-32 py-2 pl-3">
                    <div className="flex h-2 overflow-hidden rounded-full bg-carbon/5">
                      <div className="bg-violeta" style={{ width: `${(n(f.registros) / max) * 100}%` }} />
                      <div className="bg-violeta-300" style={{ width: `${(n(f.ingresaron) / max) * 100}%` }} />
                    </div>
                  </td>
                  <td className="py-2 text-right">{n(f.vendedores) || '·'}</td>
                  <td className="py-2 text-right">{n(f.publicaciones) || '·'}</td>
                  <td className="py-2 text-right">
                    {n(f.compras) || '·'}
                    {n(f.compras) > 0 && <span className="text-carbon-500"> ({n(f.compras_aprobadas)} aprob.)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[12px] text-carbon-500">
          Hora de Paraguay. &quot;Entraron&quot; cuenta a cada persona una sola vez, en el último día en que inició sesión; quien sigue con la sesión abierta no
          vuelve a contar. Las visitas totales a la web (con o sin cuenta) están en Vercel → Analytics.
        </p>
      </section>
    </div>
  );
}
