import Link from 'next/link';
import { Boxes } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { nombreCategoria } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import { ESTADOS_LOTE, type Lote, type PanelLotes } from '@/lib/lotes';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Vacio } from '@/components/ui/Vacio';
import { PanelLotesAdmin, rangoPeriodo } from './Panel';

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

export default async function LotesAdmin({ searchParams }: { searchParams: { estado?: string; periodo?: string } }) {
  const { supabase } = await requerirAdmin();
  const periodo = ['30', 'mes', '90', 'todo'].includes(searchParams.periodo ?? '') ? searchParams.periodo! : '30';
  const [{ data: ls }, { data: provs }, { data: its }, { data: panelData }] = await Promise.all([
    supabase.from('lotes').select('*').order('creado_en', { ascending: false }),
    supabase.from('proveedores').select('id, nombre, estado'),
    supabase.from('lote_items').select('lote_id, cantidad, reservada, vendida'),
    supabase.rpc('lotes_panel_admin', { p_desde: rangoPeriodo(periodo).desde }),
  ]);
  const panel = panelData as PanelLotes | null;
  const metricas = new Map((panel?.lotes ?? []).map((l) => [l.id, l]));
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
      {panel && <PanelLotesAdmin panel={panel} periodo={periodo} estado={searchParams.estado} />}
      <h2 className="pt-2 text-lg font-extrabold text-violeta">Inventario</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi titulo="Lotes activos" valor={String(activos.length)} />
        <Kpi titulo="Para revisar" valor={String(enRevision)} nota={provPendientes ? `${provPendientes} proveedores pendientes` : undefined} />
        <Kpi titulo="Prendas disponibles" valor={(unidades - reservadas - vendidas).toLocaleString('es-PY')} nota="en lotes activos" />
        <Kpi titulo="Comprometidas" valor={reservadas.toLocaleString('es-PY')} nota="reservadas por compradores" />
        <Kpi titulo="Vendidas" valor={vendidas.toLocaleString('es-PY')} />
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTROS.map((f) => (
          <Link key={f.v} href={`?periodo=${periodo}${f.v ? `&estado=${f.v}` : ''}`} className={`chip ${(searchParams.estado ?? '') === f.v ? 'chip-activo' : ''}`}>
            {f.t}{f.v === 'en_revision' && enRevision ? ` (${enRevision})` : ''}
          </Link>
        ))}
      </div>

      {lotes.length ? (
        <div className="tarjeta overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="text-left text-[12px] text-carbon-500">
              <tr className="border-b border-carbon/10">
                <th className="p-3">Lote</th><th className="p-3">Proveedor</th><th className="p-3 text-right">Unidades</th>
                <th className="p-3 text-right">Pide (neto)</th><th className="p-3">Modalidades</th><th className="p-3">Límite</th><th className="p-3 text-right">Vendido</th><th className="p-3">Estado</th>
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
                  <td className="p-3 text-right">
                    {metricas.get(l.id)?.vendidas ? (
                      <>
                        <b>{gs(metricas.get(l.id)!.ventas_gs)}</b>
                        <span className="block text-[12px] text-carbon-500">{metricas.get(l.id)!.vendidas} u. · {metricas.get(l.id)!.compradores} compr.</span>
                      </>
                    ) : '—'}
                  </td>
                  <td className="p-3">
                    <Etiqueta tono={ESTADOS_LOTE[l.estado].tono}>{ESTADOS_LOTE[l.estado].nombre}</Etiqueta>
                    {(metricas.get(l.id)?.reclamos ?? 0) > 0 && <span className="mt-1 block text-[12px] font-bold text-error">{metricas.get(l.id)!.reclamos} reclamo(s)</span>}
                  </td>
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
