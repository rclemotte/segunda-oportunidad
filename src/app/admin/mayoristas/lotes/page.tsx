import Link from 'next/link';
import { Boxes } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { nombreCategoria } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import { ESTADOS_LOTE, type Lote } from '@/lib/lotes';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Vacio } from '@/components/ui/Vacio';

export const dynamic = 'force-dynamic';

const FILTROS = [
  { v: '', t: 'Todos' },
  { v: 'en_revision', t: 'En revisión' },
  { v: 'aprobado', t: 'Aprobados' },
  { v: 'rechazado', t: 'Para corregir' },
  { v: 'borrador', t: 'Borradores' },
  { v: 'pausado', t: 'Pausados' },
  { v: 'cerrado', t: 'Cerrados' },
];

export default async function LotesAdmin({ searchParams }: { searchParams: { estado?: string } }) {
  const { supabase } = await requerirAdmin();
  const [{ data: ls }, { data: provs }, { data: its }] = await Promise.all([
    supabase.from('lotes').select('*').order('creado_en', { ascending: false }),
    supabase.from('proveedores').select('id, nombre, estado'),
    supabase.from('lote_items').select('lote_id, cantidad, reservada, vendida'),
  ]);
  const todos = (ls ?? []) as Lote[];
  const nombreProv = new Map((provs ?? []).map((p) => [p.id as string, p.nombre as string]));
  const activos = todos.filter((l) => l.estado === 'aprobado');
  const idsActivos = new Set(activos.map((l) => l.id));
  const items = (its ?? []).filter((i) => idsActivos.has(i.lote_id));
  const agrupados = activos.filter((l) => l.inventario === 'agrupado') as (Lote & { reservadas?: number; vendidas?: number })[];
  const reservadas = items.reduce((a, i) => a + i.reservada, 0) + agrupados.reduce((a, l) => a + (l.reservadas ?? 0), 0);
  const vendidas = items.reduce((a, i) => a + i.vendida, 0) + agrupados.reduce((a, l) => a + (l.vendidas ?? 0), 0);
  const unidades = activos.reduce((a, l) => a + l.cantidad_total, 0);
  const lotes = searchParams.estado ? todos.filter((l) => l.estado === searchParams.estado) : todos;
  const enRevision = todos.filter((l) => l.estado === 'en_revision').length;
  const provPendientes = (provs ?? []).filter((p) => p.estado === 'pendiente').length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi titulo="Lotes activos" valor={String(activos.length)} />
        <Kpi titulo="Para revisar" valor={String(enRevision)} nota={provPendientes ? `${provPendientes} proveedores pendientes` : undefined} />
        <Kpi titulo="Prendas disponibles" valor={(unidades - reservadas - vendidas).toLocaleString('es-PY')} nota="en lotes activos" />
        <Kpi titulo="Comprometidas" valor={reservadas.toLocaleString('es-PY')} nota="reservadas por compradores" />
        <Kpi titulo="Vendidas" valor={vendidas.toLocaleString('es-PY')} />
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTROS.map((f) => (
          <Link key={f.v} href={f.v ? `?estado=${f.v}` : '?'} className={`chip ${(searchParams.estado ?? '') === f.v ? 'chip-activo' : ''}`}>
            {f.t}{f.v === 'en_revision' && enRevision ? ` (${enRevision})` : ''}
          </Link>
        ))}
      </div>

      {lotes.length ? (
        <div className="tarjeta overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="text-left text-[12px] text-carbon-500">
              <tr className="border-b border-carbon/10">
                <th className="p-3">Lote</th><th className="p-3">Proveedor</th><th className="p-3 text-right">Unidades</th>
                <th className="p-3 text-right">Pide (neto)</th><th className="p-3">Modalidades</th><th className="p-3">Límite</th><th className="p-3">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {lotes.map((l) => (
                <tr key={l.id}>
                  <td className="p-3">
                    <Link href={`/admin/mayoristas/lotes/${l.id}`} className="flex items-center gap-3">
                      <img src={urlFoto(l.fotos[0])} alt="" className="h-12 w-10 rounded-lg bg-lavanda object-cover" />
                      <span>
                        <b className="text-violeta">#{l.numero} · {l.nombre}</b>
                        <span className="block text-[12px] text-carbon-500">{nombreCategoria(l.categoria)}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="p-3">{nombreProv.get(l.proveedor_id) ?? '—'}</td>
                  <td className="p-3 text-right font-bold">{l.cantidad_total.toLocaleString('es-PY')}</td>
                  <td className="p-3 text-right">{l.neto_completo_gs ? gs(l.neto_completo_gs) : l.neto_unidad_gs ? `${gs(l.neto_unidad_gs)} c/u` : '—'}</td>
                  <td className="p-3 text-[12px]">
                    {l.solo_completo ? 'Solo completo' : [l.acepta_parciales && 'Parcial', l.divide_paquetes && 'Paquetes', l.compradores_eligen && 'Elegir', l.solo_surtidos && 'Surtidos', l.acepta_colectiva && 'Colectiva'].filter(Boolean).join(' · ')}
                  </td>
                  <td className="p-3">{l.fecha_limite ? fecha(l.fecha_limite) : '—'}</td>
                  <td className="p-3"><Etiqueta tono={ESTADOS_LOTE[l.estado].tono}>{ESTADOS_LOTE[l.estado].nombre}</Etiqueta></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Vacio icono={Boxes} titulo="No hay lotes" texto="Los proveedores aprobados cargan sus lotes desde pasamanos.com.py/proveedor." />
      )}
    </div>
  );
}
