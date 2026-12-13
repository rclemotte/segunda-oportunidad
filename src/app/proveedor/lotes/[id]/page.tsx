import { notFound } from 'next/navigation';
import { ESTADOS_LOTE, type ColectivaInfo, type Lote, type LoteItem, type Paquete, type Regla } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { ResumenLote } from '@/components/lotes/ResumenLote';
import { TablaInventario } from '@/components/lotes/TablaInventario';
import { VentasLote, type VentaLote } from '@/components/lotes/VentasLote';
import { ProgresoColectiva } from '@/components/lotes/ProgresoColectiva';
import { BotonAccion } from '@/app/admin/Boton';
import { FormLote } from '../FormLote';
import { miProveedor } from '../../datos';
import { borrarLote, enviarRevision, pausarLote, retirarRevision } from '../../actions';
import { Inventario } from './Inventario';
import { Armado } from './Armado';

const MAX_FILAS = 300;

export default async function LoteProveedor({ params, searchParams }: { params: { id: string }; searchParams: { nuevo?: string; editar?: string } }) {
  const { supabase, user, proveedor } = await miProveedor(`/proveedor/lotes/${params.id}`);
  const { data } = await supabase.from('lotes').select('*').eq('id', params.id).maybeSingle();
  if (!data || !proveedor) notFound();
  const lote = data as Lote;
  const { data: its, count } = await supabase.from('lote_items').select('*', { count: 'exact' }).eq('lote_id', lote.id).order('creado_en').limit(MAX_FILAS);
  const items = (its ?? []) as LoteItem[];
  const [{ data: paqs }, { data: regs }, { data: ventas }] = await Promise.all([
    supabase.from('lote_paquetes').select('*').eq('lote_id', lote.id).order('creado_en'),
    supabase.from('lote_reglas').select('*').eq('lote_id', lote.id),
    supabase.rpc('ventas_de_lote', { p_lote: lote.id }),
  ]);
  const { data: colectiva } = lote.acepta_colectiva ? await supabase.rpc('lote_colectiva', { p_lote: lote.id }) : { data: null };
  const paquetes = (paqs ?? []) as Paquete[];
  const reglas = (regs ?? []) as Regla[];
  const editable = proveedor.estado === 'aprobado' && (lote.estado === 'borrador' || lote.estado === 'rechazado');
  const est = ESTADOS_LOTE[lote.estado];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo={`Lote #${lote.numero}`} subtitulo={lote.nombre} volver="/proveedor" />
        <Etiqueta tono={est.tono}>{est.nombre}</Etiqueta>
      </div>

      {searchParams.nuevo && lote.inventario === 'detallado' && <Aviso tipo="ok">Lote guardado. Ahora cargá el inventario abajo y después envialo a revisión.</Aviso>}
      {lote.estado === 'rechazado' && <Aviso tipo="error">Pasamanos te pide corregir: {lote.motivo}</Aviso>}
      {lote.estado === 'en_revision' && <Aviso tipo="alerta">Lo estamos revisando. Te avisamos cuando esté aprobado. Si necesitás cambiar algo, retiralo de la revisión.</Aviso>}
      {lote.estado === 'aprobado' && <Aviso tipo="ok">Aprobado. Muy pronto los comerciantes de Pasamanos van a poder comprarlo.</Aviso>}

      <div className="flex flex-wrap gap-2">
        {editable && (
          <>
            <BotonAccion accion={enviarRevision} args={[lote.id]} texto="Enviar a revisión" clase="btn-acento h-11 px-5 text-sm" confirmar="¿Enviamos el lote a revisión? Mientras lo revisamos no lo vas a poder editar." />
            <BotonAccion accion={borrarLote} args={[lote.id]} texto="Borrar lote" clase="btn-secundario h-11 px-4 text-sm text-error" confirmar="¿Borrar este lote y su inventario?" />
          </>
        )}
        {lote.estado === 'en_revision' && <BotonAccion accion={retirarRevision} args={[lote.id]} texto="Retirar de revisión para editar" clase="btn-secundario h-11 px-4 text-sm" />}
        {lote.estado === 'aprobado' && <BotonAccion accion={pausarLote} args={[lote.id, 'si']} texto="Pausar" clase="btn-secundario h-11 px-4 text-sm" confirmar="¿Pausar el lote?" />}
        {lote.estado === 'pausado' && lote.revisado_en && <BotonAccion accion={pausarLote} args={[lote.id, 'no']} texto="Reactivar" clase="btn-primario h-11 px-4 text-sm" />}
      </div>

      {editable ? (
        <>
          {lote.inventario === 'detallado' && <Inventario loteId={lote.id} items={items} total={count ?? items.length} netoLote={lote.neto_unidad_gs} />}
          <Armado lote={lote} items={items} paquetes={paquetes} reglas={reglas} />
          <details open={!searchParams.nuevo} className="space-y-3">
            <summary className="cursor-pointer text-lg font-extrabold text-violeta">Datos y condiciones del lote</summary>
            <div className="mt-3"><FormLote usuarioId={user.id} inicial={lote} /></div>
          </details>
        </>
      ) : (
        <>
          {colectiva && lote.estado !== 'borrador' && <ProgresoColectiva c={colectiva as ColectivaInfo} />}
          <ResumenLote lote={lote} />
          <VentasLote paquetes={paquetes} reglas={reglas} ventas={(ventas ?? []) as VentaLote[]} />
          <TablaInventario items={items} netoLote={lote.neto_unidad_gs} total={count ?? undefined} />
        </>
      )}
    </div>
  );
}
