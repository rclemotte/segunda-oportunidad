import { requerirAdmin } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { ESTADOS_PAGO_PE, type EnvioPe, type PagoPe } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { BotonAccion } from '../../Boton';
import { marcarReembolso, revisarPagoEnvio } from '../actions';

export const dynamic = 'force-dynamic';

export default async function PagosEnviosAdmin({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase } = await requerirAdmin();
  const todos = searchParams.ver === 'todos';
  let q = supabase.from('pagos_pe').select('*, comercios_logisticos(nombre)').order('creado_en', { ascending: false }).limit(200);
  if (!todos) q = q.in('estado', ['comprobante_recibido', 'pendiente', 'rechazado']);
  const [{ data: ps, error }, { data: rs }, { data: es }] = await Promise.all([
    q,
    supabase.from('envios_pe').select('*, comercios_logisticos(nombre)').eq('estado', 'reembolso_pendiente').order('estado_desde'),
    supabase.from('envios_pe').select('id, codigo, pago_id, tarifa_gs').not('pago_id', 'is', null),
  ]);
  if (error) return <Aviso tipo="error">Falta correr la migración 0059 en Supabase ({error.message}).</Aviso>;
  const pagos = (ps ?? []) as (PagoPe & { comercios_logisticos: { nombre: string } | null })[];
  const orden = { comprobante_recibido: 0, rechazado: 1, pendiente: 2, acreditado: 3, anulado: 4 };
  pagos.sort((a, b) => orden[a.estado] - orden[b.estado]);
  const rutas = pagos.map((p) => p.comprobante_path).filter(Boolean) as string[];
  const urls: Record<string, string> = {};
  if (rutas.length) {
    const { data } = await supabase.storage.from('comprobantes').createSignedUrls(rutas, 600);
    for (const f of data ?? []) if (f.path) urls[f.path] = f.signedUrl;
  }
  const reembolsos = (rs ?? []) as (EnvioPe & { comercios_logisticos: { nombre: string } | null })[];

  return (
    <div className="space-y-5">
      <Aviso tipo="info">
        Un pago se acredita solo cuando ves la transferencia en el extracto del banco. Escribí el número de operación: no se puede usar dos veces.
      </Aviso>
      {reembolsos.length > 0 && (
        <section className="tarjeta space-y-2 p-5 text-sm">
          <h2 className="text-lg font-extrabold text-tinta">Reembolsos pendientes</h2>
          {reembolsos.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-alerta-bg px-3 py-2">
              <span><b>{e.codigo}</b> · {e.comercios_logisticos?.nombre} · devolver <b>{gs(e.tarifa_gs)}</b> · {e.motivo_cancelacion}</span>
              <BotonAccion accion={marcarReembolso} args={[e.id]} texto="Ya devolví" clase="btn-acento h-8 px-3 text-[12px]" pedirTexto="Referencia de la transferencia de devolución" />
            </div>
          ))}
        </section>
      )}
      <div className="flex gap-2 text-sm">
        <a href="?" className={`chip ${!todos ? 'chip-activo' : ''}`}>Por resolver</a>
        <a href="?ver=todos" className={`chip ${todos ? 'chip-activo' : ''}`}>Todos</a>
      </div>
      {!pagos.length && <p className="tarjeta p-5 text-sm text-carbon-500">No hay pagos en esta lista.</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {pagos.map((p) => {
          const envs = ((es ?? []) as { id: string; codigo: string; pago_id: string }[]).filter((e) => e.pago_id === p.id);
          return (
            <div key={p.id} className="tarjeta space-y-2 p-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-violeta">{p.referencia} · {gs(p.monto_gs)}</p>
                  <p className="text-carbon-500">{p.comercios_logisticos?.nombre} · {envs.map((e) => e.codigo).join(', ') || 'sin envíos'}</p>
                </div>
                <Etiqueta tono={ESTADOS_PAGO_PE[p.estado].tono}>{ESTADOS_PAGO_PE[p.estado].nombre}</Etiqueta>
              </div>
              <p className="text-[12px] text-carbon-500">
                Generado {fechaHora(p.creado_en)}{p.comprobante_en ? ` · comprobante ${fechaHora(p.comprobante_en)}` : ''}{p.estado === 'pendiente' ? ` · vence ${fechaHora(p.vence_en)}` : ''}
                {p.referencia_banco ? ` · operación ${p.referencia_banco}` : ''}{p.prueba ? ' · PRUEBA' : ''}
              </p>
              {p.motivo && <p className="text-[12px] text-error">{p.motivo}</p>}
              <div className="flex flex-wrap gap-2">
                {p.comprobante_path && urls[p.comprobante_path] && <a href={urls[p.comprobante_path]} target="_blank" rel="noreferrer" className="btn-secundario h-9 px-3 text-[13px]">Ver comprobante</a>}
                {['comprobante_recibido', 'pendiente', 'rechazado'].includes(p.estado) && (
                  <>
                    <BotonAccion accion={revisarPagoEnvio} args={[p.id, 'acreditado']} texto="Acreditado en el banco" clase="btn-acento h-9 px-3 text-[13px]" pedirTexto={`Número de operación del extracto para ${gs(p.monto_gs)}`} />
                    {p.estado === 'comprobante_recibido' && <BotonAccion accion={revisarPagoEnvio} args={[p.id, 'rechazado']} texto="No está acreditado" clase="btn-secundario h-9 px-3 text-[13px]" pedirTexto="¿Qué pasó? (lo ve la tienda)" />}
                    <BotonAccion accion={revisarPagoEnvio} args={[p.id, 'anulado']} texto="Anular" clase="btn-secundario h-9 px-3 text-[13px] text-error" pedirTexto="Motivo (los envíos vuelven a cotizado)" />
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
