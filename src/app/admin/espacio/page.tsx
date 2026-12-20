import { requerirAdmin } from '@/lib/sesion';
import { Aviso } from '@/components/ui/Aviso';
import { Kpi } from '@/components/ui/Kpi';

export const dynamic = 'force-dynamic';

type Espacio = {
  base_bytes: number;
  tablas: { tabla: string; bytes: number; filas: number }[];
  buckets: { bucket: string; archivos: number; bytes: number; mayor: number }[];
};

// Lo que incluye el plan Pro de Supabase sin costo extra (por proyecto / organización)
const GB = 1024 ** 3;
const INCLUIDO_BASE = 8 * GB;
const INCLUIDO_FOTOS = 100 * GB;

const NOMBRE_BUCKET: Record<string, string> = {
  prendas: 'Fotos de prendas y tiendas',
  documentos: 'Fotos de cédulas',
  comprobantes: 'Comprobantes de pago',
  entregas: 'Fotos de entregas',
  envios: 'Fotos de envíos',
  anuncios: 'Imágenes de anuncios',
};

function tam(b: number) {
  const n = Number(b) || 0;
  if (n >= GB) return `${(n / GB).toFixed(2).replace('.', ',')} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1).replace('.', ',')} MB`;
  return `${Math.round(n / 1024)} KB`;
}
const pct = (usado: number, total: number) => Math.min(100, (usado / total) * 100);

function Barra({ usado, total }: { usado: number; total: number }) {
  const p = pct(usado, total);
  return (
    <div className="h-2 overflow-hidden rounded-full bg-carbon/5">
      <div className={p > 80 ? 'h-full bg-error' : p > 50 ? 'h-full bg-alerta' : 'h-full bg-violeta'} style={{ width: `${Math.max(p, 1)}%` }} />
    </div>
  );
}

/** Admin → Espacio (0084): cuánto ocupan la base y las fotos, contra lo incluido en el plan Pro */
export default async function EspacioAdmin() {
  const { supabase } = await requerirAdmin();
  const { data, error } = await supabase.rpc('admin_espacio');
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0084 en Supabase. ({error.message})</Aviso>;

  const e = data as Espacio;
  const fotos = (e.buckets ?? []).reduce((s, b) => s + (Number(b.bytes) || 0), 0);
  const archivos = (e.buckets ?? []).reduce((s, b) => s + (Number(b.archivos) || 0), 0);

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Base de datos" valor={tam(e.base_bytes)} nota={`${pct(e.base_bytes, INCLUIDO_BASE).toFixed(1).replace('.', ',')}% de 8 GB incluidos`} />
        <Kpi titulo="Fotos y archivos" valor={tam(fotos)} nota={`${pct(fotos, INCLUIDO_FOTOS).toFixed(2).replace('.', ',')}% de 100 GB incluidos`} />
        <Kpi titulo="Cantidad de archivos" valor={archivos.toLocaleString('es-PY').replace(/,/g, '.')} />
        <Kpi titulo="Promedio por archivo" valor={archivos ? tam(fotos / archivos) : '—'} />
      </section>

      <section className="tarjeta space-y-4 p-5">
        <h2 className="text-lg font-extrabold text-tinta">Uso contra el plan</h2>
        <div className="space-y-1 text-sm">
          <div className="flex justify-between"><span className="font-semibold">Base de datos</span><span>{tam(e.base_bytes)} de 8 GB</span></div>
          <Barra usado={e.base_bytes} total={INCLUIDO_BASE} />
        </div>
        <div className="space-y-1 text-sm">
          <div className="flex justify-between"><span className="font-semibold">Fotos y archivos</span><span>{tam(fotos)} de 100 GB</span></div>
          <Barra usado={fotos} total={INCLUIDO_FOTOS} />
        </div>
        <p className="text-[12px] text-carbon-500">
          Si se pasa, Supabase no corta el servicio: cobra el extra en la factura del mes. La transferencia de datos (egress) y el detalle de la factura se ven en el panel de Supabase → Organización → Usage.
        </p>
      </section>

      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-tinta">Fotos por carpeta</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="text-left text-[12px] text-carbon-500">
                <th className="py-1 font-semibold">Carpeta</th>
                <th className="py-1 text-right font-semibold">Archivos</th>
                <th className="py-1 text-right font-semibold">Ocupa</th>
                <th className="py-1 text-right font-semibold">Promedio</th>
                <th className="py-1 text-right font-semibold">El más grande</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {(e.buckets ?? []).map((b) => (
                <tr key={b.bucket}>
                  <td className="py-2 font-semibold">{NOMBRE_BUCKET[b.bucket] ?? b.bucket}</td>
                  <td className="py-2 text-right">{Number(b.archivos).toLocaleString('es-PY').replace(/,/g, '.')}</td>
                  <td className="py-2 text-right">{tam(b.bytes)}</td>
                  <td className="py-2 text-right">{b.archivos ? tam(b.bytes / b.archivos) : '—'}</td>
                  <td className="py-2 text-right">{tam(b.mayor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="tarjeta space-y-3 p-5">
        <h2 className="text-lg font-extrabold text-tinta">Tablas más grandes</h2>
        <ul className="divide-y divide-carbon/5 text-sm">
          {(e.tablas ?? []).map((t) => (
            <li key={t.tabla} className="flex justify-between py-2">
              <span className="font-semibold">{t.tabla}</span>
              <span className="text-carbon-500">{Math.max(0, Number(t.filas)).toLocaleString('es-PY').replace(/,/g, '.')} filas · {tam(t.bytes)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
