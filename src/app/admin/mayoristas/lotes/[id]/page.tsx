import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirAdmin } from '@/lib/sesion';
import { ESTADOS_LOTE, ESTADOS_PROVEEDOR, type Cotizacion, type ColectivaInfo, type Lote, type LoteItem, type Paquete, type Proveedor, type Regla } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { PreciosLote } from '@/components/lotes/PreciosLote';
import { ResumenLote } from '@/components/lotes/ResumenLote';
import { TablaInventario } from '@/components/lotes/TablaInventario';
import { VentasLote, type VentaLote } from '@/components/lotes/VentasLote';
import { ProgresoColectiva } from '@/components/lotes/ProgresoColectiva';
import { BotonAccion } from '../../../Boton';
import { revisarLote } from '../../actions';
import { AjusteStock } from './AjusteStock';

export const dynamic = 'force-dynamic';

export default async function LoteAdmin({ params }: { params: { id: string } }) {
  const { supabase } = await requerirAdmin();
  const { data } = await supabase.from('lotes').select('*').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  const lote = data as Lote;
  const [{ data: prov }, { data: its, count }, { data: precios }, { data: paqs }, { data: regs }, { data: ventas }] = await Promise.all([
    supabase.from('proveedores').select('*').eq('id', lote.proveedor_id).maybeSingle(),
    supabase.from('lote_items').select('*', { count: 'exact' }).eq('lote_id', lote.id).order('creado_en').limit(500),
    supabase.rpc('lote_precios', { p_lote: lote.id }),
    supabase.from('lote_paquetes').select('*').eq('lote_id', lote.id).order('creado_en'),
    supabase.from('lote_reglas').select('*').eq('lote_id', lote.id),
    supabase.rpc('ventas_de_lote', { p_lote: lote.id }),
  ]);
  const { data: colectiva } = lote.acepta_colectiva ? await supabase.rpc('lote_colectiva', { p_lote: lote.id }) : { data: null };
  const p = prov as Proveedor | null;
  const est = ESTADOS_LOTE[lote.estado];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo={`Lote #${lote.numero}`} subtitulo={lote.nombre} volver="/admin/mayoristas/lotes" />
        <Etiqueta tono={est.tono}>{est.nombre}</Etiqueta>
      </div>

      {p && (
        <div className="tarjeta flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <div>
            <p className="font-bold text-violeta">{p.nombre} {p.razon_social && <span className="font-normal text-carbon-500">· {p.razon_social}</span>}</p>
            <p className="text-carbon-500">RUC {p.ruc || '—'} · {p.telefono || p.contacto} · Depósito: {p.deposito_direccion}, {p.deposito_ciudad}</p>
          </div>
          <Etiqueta tono={ESTADOS_PROVEEDOR[p.estado].tono}>Proveedor {ESTADOS_PROVEEDOR[p.estado].nombre.toLowerCase()}</Etiqueta>
        </div>
      )}

      {lote.motivo && <Aviso tipo={lote.estado === 'rechazado' ? 'error' : 'info'}>Motivo: {lote.motivo}</Aviso>}

      <div className="flex flex-wrap gap-2">
        {(lote.estado === 'en_revision' || lote.estado === 'rechazado' || lote.estado === 'pausado') && (
          <BotonAccion accion={revisarLote} args={[lote.id, 'aprobado']} texto="Aprobar lote" clase="btn-acento h-11 px-5 text-sm" confirmar="¿Aprobar este lote?" />
        )}
        {lote.estado === 'en_revision' && (
          <BotonAccion accion={revisarLote} args={[lote.id, 'rechazado']} texto="Pedir correcciones" clase="btn-secundario h-11 px-4 text-sm" pedirTexto="¿Qué tiene que corregir el proveedor?" />
        )}
        {lote.estado === 'aprobado' && <BotonAccion accion={revisarLote} args={[lote.id, 'pausado']} texto="Pausar" clase="btn-secundario h-11 px-4 text-sm" confirmar="¿Pausar el lote?" />}
        {lote.estado !== 'cerrado' && lote.estado !== 'borrador' && (
          <BotonAccion accion={revisarLote} args={[lote.id, 'cerrado']} texto="Cerrar lote" clase="btn-secundario h-11 px-4 text-sm text-error" confirmar="¿Cerrar el lote? Ya no se va a poder vender." />
        )}
        {p && <Link href="/admin/mayoristas/proveedores" className="btn-secundario h-11 px-4 text-sm">Ver proveedores</Link>}
      </div>

      {colectiva && lote.estado !== 'borrador' && <ProgresoColectiva c={colectiva as ColectivaInfo} />}
      <PreciosLote precios={precios as Record<string, Cotizacion> | null} />
      <ResumenLote lote={lote} />
      <VentasLote paquetes={(paqs ?? []) as Paquete[]} reglas={(regs ?? []) as Regla[]} ventas={(ventas ?? []) as VentaLote[]} />
      <TablaInventario items={(its ?? []) as LoteItem[]} netoLote={lote.neto_unidad_gs} total={count ?? undefined} />
      {lote.estado !== 'borrador' && (
        <AjusteStock loteId={lote.id} items={(its ?? []) as LoteItem[]} agrupado={lote.inventario === 'agrupado'} total={lote.cantidad_total} />
      )}
    </div>
  );
}
