import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { ESTADOS_CAMPANA, hoyPy, sumarDias } from '@/lib/ads';
import { Kpi } from '@/components/ui/Kpi';
import { Etiqueta } from '@/components/ui/Etiqueta';

export const dynamic = 'force-dynamic';

type Fila = { impresiones: number; clics: number; clics_invalidos: number };
type Medicion = Fila & {
  ctr: number;
  espacios: (Fila & { espacio: string })[];
  campanas: (Fila & { campana_id: string; numero: number; nombre: string; espacio: string; anunciante: string; estado: string; pct_invalidos: number })[];
};

const n = (x: number) => Number(x || 0).toLocaleString('es-PY');
const RANGOS = [
  { id: '7', nombre: 'Últimos 7 días' },
  { id: '30', nombre: 'Últimos 30 días' },
  { id: '90', nombre: 'Últimos 90 días' },
];

export default async function MedicionAds({ searchParams }: { searchParams: { dias?: string } }) {
  const { supabase } = await requerirAdmin();
  const dias = RANGOS.some((r) => r.id === searchParams.dias) ? Number(searchParams.dias) : 30;
  const hasta = hoyPy();
  const desde = sumarDias(hasta, -(dias - 1));
  const [{ data, error }, { data: es }] = await Promise.all([
    supabase.rpc('ads_medicion_admin', { p_desde: desde, p_hasta: hasta }),
    supabase.from('ads_espacios').select('codigo, nombre'),
  ]);
  const m = (data ?? { impresiones: 0, clics: 0, clics_invalidos: 0, ctr: 0, espacios: [], campanas: [] }) as Medicion;
  const nombreEsp = new Map(((es ?? []) as { codigo: string; nombre: string }[]).map((e) => [e.codigo, e.nombre]));
  const totalClics = m.clics + m.clics_invalidos;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {RANGOS.map((r) => (
          <Link key={r.id} href={`/admin/ads/medicion?dias=${r.id}`} className={`chip ${String(dias) === r.id ? 'chip-activo' : ''}`}>{r.nombre}</Link>
        ))}
      </div>
      {error && <p className="text-sm text-error">{error.message}</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Impresiones" valor={n(m.impresiones)} nota="Anuncios vistos en pantalla" />
        <Kpi titulo="Clics válidos" valor={n(m.clics)} nota={`${String(m.ctr).replace('.', ',')}% de las impresiones`} />
        <Kpi titulo="Clics inválidos filtrados" valor={n(m.clics_invalidos)} nota={totalClics ? `${Math.round((m.clics_invalidos * 100) / totalClics)}% de todos los clics` : 'Sin clics todavía'} />
        <Kpi titulo="Campañas medidas" valor={n(m.campanas.length)} nota={`${desde.slice(8, 10)}/${desde.slice(5, 7)} al ${hasta.slice(8, 10)}/${hasta.slice(5, 7)}`} />
      </div>
      <p className="text-[12px] text-carbon-500">
        Inválido: el mismo navegador repite el clic, pasa el máximo por hora, hay un pico anormal sobre el mismo anuncio, es el propio anunciante o es un
        robot. Nunca se cobran. La actividad anónima para detectarlos se borra a las 48 h; queda guardado solo el total por día.
      </p>

      <section>
        <h2 className="mb-2 text-lg font-extrabold text-tinta">Por espacio</h2>
        <div className="tarjeta overflow-x-auto p-2">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[12px] text-carbon-500">
                <th className="px-2 py-2 font-semibold">Espacio</th>
                <th className="px-2 py-2 text-right font-semibold">Impresiones</th>
                <th className="px-2 py-2 text-right font-semibold">Clics</th>
                <th className="px-2 py-2 text-right font-semibold">CTR</th>
                <th className="px-2 py-2 text-right font-semibold">Inválidos</th>
              </tr>
            </thead>
            <tbody>
              {m.espacios.map((e) => (
                <tr key={e.espacio} className="border-t border-carbon/5">
                  <td className="px-2 py-2">{nombreEsp.get(e.espacio) ?? e.espacio}</td>
                  <td className="px-2 py-2 text-right">{n(e.impresiones)}</td>
                  <td className="px-2 py-2 text-right">{n(e.clics)}</td>
                  <td className="px-2 py-2 text-right">{e.impresiones ? `${((e.clics * 100) / e.impresiones).toFixed(1).replace('.', ',')}%` : '—'}</td>
                  <td className="px-2 py-2 text-right">{n(e.clics_invalidos)}</td>
                </tr>
              ))}
              {!m.espacios.length && (
                <tr><td colSpan={5} className="px-2 py-4 text-center text-carbon-500">Todavía no hay datos en este período.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-extrabold text-tinta">Por campaña</h2>
        <div className="tarjeta overflow-x-auto p-2">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[12px] text-carbon-500">
                <th className="px-2 py-2 font-semibold">Campaña</th>
                <th className="px-2 py-2 font-semibold">Anunciante</th>
                <th className="px-2 py-2 text-right font-semibold">Impresiones</th>
                <th className="px-2 py-2 text-right font-semibold">Clics</th>
                <th className="px-2 py-2 text-right font-semibold">Inválidos</th>
              </tr>
            </thead>
            <tbody>
              {m.campanas.map((c) => (
                <tr key={c.campana_id} className="border-t border-carbon/5">
                  <td className="px-2 py-2">
                    <span className="font-bold text-violeta">#{c.numero}</span> {c.nombre}
                    <span className="block text-[11px] text-carbon-500">{nombreEsp.get(c.espacio) ?? c.espacio} · {ESTADOS_CAMPANA[c.estado as keyof typeof ESTADOS_CAMPANA]?.nombre ?? c.estado}</span>
                  </td>
                  <td className="px-2 py-2">{c.anunciante}</td>
                  <td className="px-2 py-2 text-right">{n(c.impresiones)}</td>
                  <td className="px-2 py-2 text-right">{n(c.clics)}</td>
                  <td className="px-2 py-2 text-right">
                    {n(c.clics_invalidos)}
                    {c.pct_invalidos >= 30 && c.clics_invalidos >= 5 && <span className="ml-1"><Etiqueta tono="error">{c.pct_invalidos}% revisar</Etiqueta></span>}
                  </td>
                </tr>
              ))}
              {!m.campanas.length && (
                <tr><td colSpan={5} className="px-2 py-4 text-center text-carbon-500">Todavía no hay datos en este período.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
