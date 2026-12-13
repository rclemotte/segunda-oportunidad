import { requerirAdmin } from '@/lib/sesion';
import { nombreCategoria } from '@/lib/catalogo';
import { hoyPy, type Espacio } from '@/lib/ads';
import { FormEspacio } from './FormEspacio';

export const dynamic = 'force-dynamic';

type Celda = { espacio: string; categoria: string | null; dia: string; usados: number; cupo: number; exclusivo: boolean };
const DIAS = 28;

export default async function EspaciosAdmin() {
  const { supabase } = await requerirAdmin();
  const hoy = hoyPy();
  const [{ data: es }, { data: cal }] = await Promise.all([
    supabase.from('ads_espacios').select('*').order('orden'),
    supabase.rpc('ads_calendario', { p_desde: hoy, p_dias: DIAS }),
  ]);
  const espacios = (es ?? []) as Espacio[];
  const celdas = (cal ?? []) as Celda[];
  const filas = Array.from(new Set(celdas.map((c) => `${c.espacio}|${c.categoria ?? ''}`)));
  const dias = Array.from(new Set(celdas.map((c) => c.dia))).sort();

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h2 className="text-lg font-extrabold text-tinta">Ocupación de los próximos {DIAS} días</h2>
        <p className="-mt-1 text-[13px] text-carbon-500">Cuenta lo que está en revisión, esperando el pago (dentro de la reserva), programado, activo o pausado. Un exclusivo ocupa todo el espacio.</p>
        <div className="tarjeta overflow-x-auto p-3">
          <table className="text-[11px]">
            <thead>
              <tr>
                <th className="sticky left-0 bg-white pr-2 text-left font-bold text-carbon-500">Espacio</th>
                {dias.map((d) => (
                  <th key={d} className="px-0.5 font-semibold text-carbon-500">{d.slice(8)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const [cod, cat] = f.split('|');
                const e = espacios.find((x) => x.codigo === cod);
                return (
                  <tr key={f}>
                    <td className="sticky left-0 whitespace-nowrap bg-white pr-2 font-semibold text-tinta">{e?.nombre ?? cod}{cat ? ` · ${nombreCategoria(cat)}` : ''}</td>
                    {dias.map((d) => {
                      const c = celdas.find((x) => x.espacio === cod && (x.categoria ?? '') === cat && x.dia === d);
                      const pct = c ? c.usados / c.cupo : 0;
                      const color = !c || c.usados === 0 ? 'bg-carbon/[0.04] text-carbon-500' : c.exclusivo ? 'bg-violeta text-white' : pct >= 1 ? 'bg-violeta-500 text-white' : pct >= 0.5 ? 'bg-violeta-200 text-violeta-700' : 'bg-lila text-violeta-700';
                      return (
                        <td key={d} className="p-0.5">
                          <span title={c ? `${c.usados} de ${c.cupo}${c.exclusivo ? ' · exclusivo' : ''}` : ''} className={`grid h-7 w-7 place-items-center rounded-md font-bold ${color}`}>
                            {c?.exclusivo ? 'E' : c?.usados || ''}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold text-tinta">Espacios y tarifas</h2>
        <p className="-mt-1 text-[13px] text-carbon-500">CPM y CPC quedan guardados pero no se usan hasta que se habiliten esas modalidades. Los descuentos por plan están en Parámetros.</p>
        <div className="grid gap-3 lg:grid-cols-2">
          {espacios.map((e) => <FormEspacio key={e.codigo} e={e} />)}
        </div>
      </section>
    </div>
  );
}
