import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { ESTADOS_ENVIO_PE, urlSeguimiento, type EnvioPe, type EstadoEnvioPe } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { BotonAccion } from '../../Boton';
import { cancelarEnvioAdmin } from '../actions';

export const dynamic = 'force-dynamic';

export default async function EnviosAdmin({ searchParams }: { searchParams: { estado?: string; q?: string } }) {
  const { supabase } = await requerirAdmin();
  let q = supabase.from('envios_pe').select('*, comercios_logisticos(nombre)').order('creado_en', { ascending: false }).limit(300);
  if (searchParams.estado && searchParams.estado in ESTADOS_ENVIO_PE) q = q.eq('estado', searchParams.estado);
  if (searchParams.q) q = q.or(`codigo.ilike.%${searchParams.q.replace(/[^\w-]/g, '')}%,pedido_externo.ilike.%${searchParams.q.replace(/[^\w-]/g, '')}%`);
  const { data, error } = await q;
  if (error) return <Aviso tipo="error">Falta correr la migración 0059 en Supabase ({error.message}).</Aviso>;
  const envios = (data ?? []) as (EnvioPe & { comercios_logisticos: { nombre: string } | null })[];

  return (
    <div className="space-y-4">
      <form className="flex flex-wrap gap-2 text-sm">
        <input name="q" defaultValue={searchParams.q} className="campo h-10 w-48" placeholder="PE000123 o pedido" />
        <select name="estado" defaultValue={searchParams.estado ?? ''} className="campo h-10 w-auto">
          <option value="">Todos los estados</option>
          {(Object.keys(ESTADOS_ENVIO_PE) as EstadoEnvioPe[]).map((k) => <option key={k} value={k}>{ESTADOS_ENVIO_PE[k].nombre}</option>)}
        </select>
        <button className="btn-secundario h-10 px-4">Filtrar</button>
      </form>
      <div className="tarjeta overflow-x-auto p-0">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="text-left text-[12px] text-carbon-500"><th className="p-3">Envío</th><th>Comercio</th><th>Destinatario</th><th>Retiro</th><th>Km</th><th>Precio</th><th>Valor</th><th>Estado</th><th></th></tr>
          </thead>
          <tbody>
            {envios.map((e) => (
              <tr key={e.id} className="border-t border-carbon/5 align-top">
                <td className="p-3 font-bold text-violeta">{e.codigo}{e.prueba && <span className="block text-[11px] font-semibold text-alerta">prueba</span>}</td>
                <td>{e.comercios_logisticos?.nombre}<span className="block text-[12px] text-carbon-500">{e.pedido_externo}</span></td>
                <td>{e.dest_nombre}<span className="block text-[12px] text-carbon-500">{e.dest_ciudad}</span></td>
                <td>{fecha(e.retiro_fecha)}</td>
                <td>{e.distancia_km ?? '—'}{e.distancia_fuente === 'estimada' && <span className="block text-[11px] text-alerta">estimada</span>}</td>
                <td>{e.tarifa_gs ? gs(e.tarifa_gs) : '—'}</td>
                <td>{gs(e.valor_declarado_gs)}</td>
                <td><Etiqueta tono={ESTADOS_ENVIO_PE[e.estado].tono}>{ESTADOS_ENVIO_PE[e.estado].nombre}</Etiqueta></td>
                <td className="space-y-1 py-2 pr-3 text-right">
                  <a href={urlSeguimiento(e.token)} target="_blank" rel="noreferrer" className="block text-[12px] font-bold text-violeta">Seguimiento</a>
                  {!['sin_ubicacion', 'cotizado', 'pago_pendiente'].includes(e.estado) && (
                    <a href={`/api/expediente-pe/${e.id}`} target="_blank" rel="noreferrer" className="block text-[12px] font-bold text-violeta">Expediente</a>
                  )}
                  {['sin_ubicacion', 'cotizado', 'pago_pendiente', 'pagado'].includes(e.estado) && (
                    <BotonAccion accion={cancelarEnvioAdmin} args={[e.id]} texto="Cancelar" clase="text-[12px] font-bold text-error" pedirTexto="Motivo de la cancelación" />
                  )}
                </td>
              </tr>
            ))}
            {!envios.length && <tr><td colSpan={9} className="p-5 text-carbon-500">No hay envíos.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
