import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { Kpi } from '@/components/ui/Kpi';
import { RANGOS_EDAD } from '@/lib/edad';
import { GENEROS } from '@/lib/genero';

export const dynamic = 'force-dynamic';

const PERIODOS = [7, 14, 30, 90] as const;

type GrupoEdad = {
  grupo: 'todos' | 'compradores' | 'vendedores';
  total: number;
  sin_dato: number;
  promedio: number | null;
  rangos: Record<string, number>;
  /** 0091 (si la migración no corrió, no viene) */
  generos?: Record<string, number>;
  genero_estimado?: number;
};
const NOMBRE_GRUPO = { todos: 'Todos los usuarios', compradores: 'Compradores', vendedores: 'Vendedores' } as const;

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
  const [{ data, error }, { data: edadData, error: edadError }] = await Promise.all([
    supabase.rpc('admin_actividad', { p_dias: dias }),
    supabase.rpc('admin_rangos_edad'),
  ]);
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0069 en Supabase. ({error.message})</Aviso>;

  const a = data as Actividad;
  const t = a.totales;
  const filas = a.dias ?? [];
  const suma = (k: keyof Omit<Dia, 'dia'>) => filas.reduce((s, f) => s + n(f[k]), 0);
  const max = Math.max(1, ...filas.map((f) => n(f.registros) + n(f.ingresaron)));
  const edades = (edadData ?? []) as GrupoEdad[];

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
      <section className="tarjeta space-y-4 p-5">
        <div>
          <h2 className="text-lg font-extrabold text-tinta">Rangos de edad</h2>
          <p className="text-[12px] text-carbon-500">
            Por la fecha de nacimiento: opcional al registrarse y en Mi cuenta, obligatoria en los datos de vendedor. A los vendedores anteriores se la podés
            cargar mirando la cédula en <Link href="/admin/vendedores?ver=sin_edad" className="font-bold text-violeta underline">Vendedores → Sin edad</Link>.
            Compradores = hicieron al menos una compra.
          </p>
        </div>
        {edadError ? (
          <Aviso tipo="alerta">Falta correr la migración 0090 en Supabase. ({edadError.message})</Aviso>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {edades.map((g) => {
              const conDato = n(g.total) - n(g.sin_dato);
              const top = Math.max(1, ...RANGOS_EDAD.map((r) => n(g.rangos?.[r.clave])));
              return (
                <div key={g.grupo} className="rounded-2xl border border-violeta-100 p-4">
                  <p className="font-extrabold text-tinta">{NOMBRE_GRUPO[g.grupo] ?? g.grupo}</p>
                  <p className="text-[12px] text-carbon-500">
                    {mil(conDato)} de {mil(n(g.total))} con fecha{g.promedio != null && conDato > 0 ? ` · promedio ${String(g.promedio).replace('.', ',')} años` : ''}
                  </p>
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {RANGOS_EDAD.map((r) => {
                      const c = n(g.rangos?.[r.clave]);
                      return (
                        <li key={r.clave} className="grid grid-cols-[76px_1fr_64px] items-center gap-2">
                          <span className="text-carbon-500">{r.nombre}</span>
                          <span className="h-2 overflow-hidden rounded-full bg-carbon/5">
                            <span className="block h-full bg-violeta" style={{ width: `${(c / top) * 100}%` }} />
                          </span>
                          <span className="text-right font-semibold">
                            {c || '·'}
                            {c > 0 && <span className="text-[11px] font-normal text-carbon-500"> {Math.round((c / Math.max(1, conDato)) * 100)}%</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  {n(g.sin_dato) > 0 && <p className="mt-2 text-[12px] text-carbon-500">Sin fecha: {mil(n(g.sin_dato))}</p>}
                </div>
              );
            })}
          </div>
        )}
      </section>
      {edades.some((g) => g.generos) && (
        <section className="tarjeta space-y-4 p-5">
          <div>
            <h2 className="text-lg font-extrabold text-tinta">Género</h2>
            <p className="text-[12px] text-carbon-500">
              Opcional al registrarse y en Mi cuenta. A los que ya estaban se les estimó por el nombre: revisalos en{' '}
              <Link href="/admin/usuarios?ver=estimado" className="font-bold text-violeta underline">Usuarios → Género estimado</Link>.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {edades.map((g) => {
              const gen = g.generos ?? {};
              const total = Math.max(1, n(g.total));
              return (
                <div key={g.grupo} className="rounded-2xl border border-violeta-100 p-4">
                  <p className="font-extrabold text-tinta">{NOMBRE_GRUPO[g.grupo] ?? g.grupo}</p>
                  <p className="text-[12px] text-carbon-500">
                    {mil(n(g.total))} personas{n(g.genero_estimado) > 0 ? ` · ${mil(n(g.genero_estimado))} estimados por el nombre` : ''}
                  </p>
                  <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-carbon/5">
                    <span className="bg-violeta" style={{ width: `${(n(gen.mujer) / total) * 100}%` }} />
                    <span className="bg-violeta-300" style={{ width: `${(n(gen.hombre) / total) * 100}%` }} />
                    <span className="bg-lima" style={{ width: `${((n(gen.otro) + n(gen.no_decir)) / total) * 100}%` }} />
                  </div>
                  <ul className="mt-3 space-y-1 text-sm">
                    {[...GENEROS.map((x) => ({ clave: x.valor as string, nombre: x.nombre })), { clave: 'sin_dato', nombre: 'Sin dato' }].map((x) => (
                      <li key={x.clave} className="flex justify-between">
                        <span className="text-carbon-500">{x.nombre}</span>
                        <span className="font-semibold">
                          {n(gen[x.clave]) || '·'}
                          {n(gen[x.clave]) > 0 && <span className="text-[11px] font-normal text-carbon-500"> {Math.round((n(gen[x.clave]) / total) * 100)}%</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
