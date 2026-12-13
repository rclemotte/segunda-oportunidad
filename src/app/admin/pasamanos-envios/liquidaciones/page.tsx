import { requerirAdmin } from '@/lib/sesion';
import { fecha as fmtFecha, fechaHora, gs } from '@/lib/format';
import { ESTADOS_LIQUIDACION_PE, type LiquidacionPe } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { BotonAccion } from '../../Boton';
import { ajustarLiquidacion, anularLiquidacion, generarLiquidaciones, pagarLiquidacion } from '../actions';

export const dynamic = 'force-dynamic';

function hoyPy() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Asuncion' });
}

type Fila = LiquidacionPe & { conductores: { nombre: string; apellido: string; telefono: string } | null };

export default async function Liquidaciones({ searchParams }: { searchParams: { todas?: string } }) {
  const { supabase } = await requerirAdmin();
  let q = supabase.from('liquidaciones_pe').select('*, conductores(nombre, apellido, telefono)').order('creado_en', { ascending: false }).limit(200);
  if (!searchParams.todas) q = q.eq('estado', 'pendiente');
  const [{ data, error }, { data: ind }] = await Promise.all([q, supabase.rpc('pe_indicadores', { p_dias: 30 })]);
  if (error) return <Aviso tipo="error">Falta correr la migración 0062 en Supabase ({error.message}).</Aviso>;
  const liqs = (data ?? []) as Fila[];
  const i = ind as { liquidaciones_pendientes_gs: number; por_liquidar_gs: number } | null;

  return (
    <div className="space-y-4">
      <Aviso tipo="info">
        Los lunes a las 10:00 se arma sola una liquidación por conductor con las rutas terminadas hasta el domingo. Transferí desde el banco y
        marcala pagada con el número de operación (no se puede repetir).
      </Aviso>
      <div className="grid gap-3 md:grid-cols-3">
        <Kpi titulo="Para pagar" valor={gs(i?.liquidaciones_pendientes_gs ?? 0)} nota="Liquidaciones armadas sin pagar" />
        <Kpi titulo="Rutas terminadas sin liquidar" valor={gs(i?.por_liquidar_gs ?? 0)} nota="Entran en la próxima liquidación" />
        <div className="tarjeta space-y-2 p-4">
          <p className="text-[12px] font-semibold text-carbon-500">Armar ahora</p>
          <BotonAccion accion={generarLiquidaciones} args={[hoyPy()]} texto="Liquidar rutas hasta hoy" clase="btn-secundario h-9 px-3 text-[13px]"
            confirmar="¿Armar ya las liquidaciones con todas las rutas terminadas hasta hoy?" />
        </div>
      </div>
      <div className="flex gap-2 text-sm">
        <a href="?" className={`chip ${!searchParams.todas ? 'chip-activo' : ''}`}>Para pagar</a>
        <a href="?todas=1" className={`chip ${searchParams.todas ? 'chip-activo' : ''}`}>Todas</a>
      </div>
      <div className="tarjeta overflow-x-auto p-0">
        <table className="w-full min-w-[980px] text-sm">
          <thead>
            <tr className="text-left text-[12px] text-carbon-500"><th className="p-3">Liquidación</th><th>Conductor</th><th>Cuenta</th><th>Período</th><th>Rutas</th><th>Monto</th><th>Ajuste</th><th>Total</th><th>Estado</th><th></th></tr>
          </thead>
          <tbody>
            {liqs.map((l) => (
              <tr key={l.id} className="border-t border-carbon/5 align-top">
                <td className="p-3 font-bold text-violeta">{l.codigo}{l.prueba && <span className="block text-[11px] font-semibold text-alerta">prueba</span>}</td>
                <td>{l.conductores?.nombre} {l.conductores?.apellido}<span className="block text-[12px] text-carbon-500">{l.conductores?.telefono}</span></td>
                <td className="text-[13px]">{l.banco} {l.cuenta_numero}<span className="block text-[12px] text-carbon-500">{l.cuenta_titular} · CI {l.cuenta_ci}</span></td>
                <td className="text-[13px]">{fmtFecha(l.desde)} al {fmtFecha(l.hasta)}</td>
                <td>{l.rutas}<span className="block text-[12px] text-carbon-500">{l.entregas} entregas</span></td>
                <td>{gs(l.monto_gs)}</td>
                <td>{l.ajuste_gs ? gs(l.ajuste_gs) : '—'}{l.ajuste_motivo && <span className="block max-w-[160px] text-[11px] text-carbon-500">{l.ajuste_motivo}</span>}</td>
                <td className="font-bold">{gs(l.total_gs)}</td>
                <td>
                  <Etiqueta tono={ESTADOS_LIQUIDACION_PE[l.estado].tono}>{ESTADOS_LIQUIDACION_PE[l.estado].nombre}</Etiqueta>
                  {l.referencia_banco && <span className="mt-1 block text-[11px] text-carbon-500">Op. {l.referencia_banco} · {fechaHora(l.pagada_en)}</span>}
                  {l.motivo_anulacion && <span className="mt-1 block text-[11px] text-carbon-500">{l.motivo_anulacion}</span>}
                </td>
                <td className="space-y-1 py-2 pr-3 text-right">
                  {l.estado === 'pendiente' && (
                    <>
                      <BotonAccion accion={pagarLiquidacion} args={[l.id]} texto="Ya la pagué" clase="btn-primario h-9 w-full px-3 text-[12px]" pedirTexto={`Número de operación de la transferencia de ${gs(l.total_gs)}`} />
                      <BotonAccion accion={ajustarLiquidacion} args={[l.id]} texto="Bono o descuento" clase="block w-full text-[12px] font-bold text-violeta" pedirTexto="Monto y motivo, por ejemplo: -10000 paquete dañado o 5000 bono lluvia" />
                      <BotonAccion accion={anularLiquidacion} args={[l.id]} texto="Anular" clase="block w-full text-[12px] font-bold text-error" pedirTexto="Motivo (las rutas vuelven a la próxima liquidación)" />
                    </>
                  )}
                </td>
              </tr>
            ))}
            {!liqs.length && <tr><td colSpan={10} className="p-5 text-carbon-500">No hay liquidaciones {searchParams.todas ? '' : 'para pagar'}.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
