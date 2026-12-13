import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { fecha as fmtFecha, gs } from '@/lib/format';
import { ESTADOS_RUTA_PE, duracion, hora, type BloquePe, type RutaPe, type TipoVehiculo } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { BotonAccion } from '../../Boton';
import { armarRutas, desarmarRuta, publicarRuta, quitarConductor } from '../actions';

export const dynamic = 'force-dynamic';

/** Fecha de hoy en Paraguay (AAAA-MM-DD). */
function hoyPy() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Asuncion' });
}

type Fila = RutaPe & { conductores: { nombre: string; apellido: string; telefono: string } | null };

export default async function RutasAdmin({ searchParams }: { searchParams: { fecha?: string; todas?: string } }) {
  const { supabase } = await requerirAdmin();
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.fecha ?? '') ? (searchParams.fecha as string) : hoyPy();
  let q = supabase.from('rutas_pe').select('*, conductores(nombre, apellido, telefono)').eq('fecha', dia).order('bloque').order('codigo');
  if (!searchParams.todas) q = q.neq('estado', 'cancelada');
  const [{ data, error }, { data: bl }, { data: tp }, { count: sinRuta }, { count: sinRutaTotal }] = await Promise.all([
    q,
    supabase.from('bloques_pe').select('*').order('orden'),
    supabase.from('tipos_vehiculo').select('codigo, nombre'),
    supabase.from('envios_pe').select('id', { count: 'exact', head: true }).eq('estado', 'pagado').is('ruta_id', null).eq('retiro_fecha', dia),
    supabase.from('envios_pe').select('id', { count: 'exact', head: true }).eq('estado', 'pagado').is('ruta_id', null),
  ]);
  if (error) return <Aviso tipo="error">Falta correr la migración 0060 en Supabase ({error.message}).</Aviso>;
  const rutas = (data ?? []) as Fila[];
  const bloques = (bl ?? []) as BloquePe[];
  const tipos = Object.fromEntries(((tp ?? []) as Pick<TipoVehiculo, 'codigo' | 'nombre'>[]).map((t) => [t.codigo, t.nombre]));
  const nombreBloque = Object.fromEntries(bloques.map((b) => [b.codigo, b.nombre]));
  const total = rutas.filter((r) => r.estado !== 'cancelada');
  const ingreso = total.reduce((s, r) => s + r.ingreso_gs, 0);
  const pago = total.reduce((s, r) => s + r.pago_conductor_gs, 0);

  return (
    <div className="space-y-4">
      <Aviso tipo="info">
        Al llegar la hora de corte de cada bloque, los envíos pagados se agrupan solos en rutas. Las que dejan ganancia se publican a los conductores;
        las que dan pérdida quedan acá para que decidas. La distancia es estimada (línea recta × factor).
      </Aviso>

      <form className="flex flex-wrap items-center gap-2 text-sm">
        <input type="date" name="fecha" defaultValue={dia} className="campo h-10 w-auto" />
        <label className="flex items-center gap-1 text-[13px]"><input type="checkbox" name="todas" value="1" defaultChecked={!!searchParams.todas} /> Ver canceladas</label>
        <button className="btn-secundario h-10 px-4">Ver</button>
      </form>

      <div className="grid gap-3 md:grid-cols-3">
        {bloques.filter((b) => b.activo).map((b) => (
          <div key={b.codigo} className="tarjeta space-y-2 p-4">
            <p className="font-extrabold text-violeta">{b.nombre}</p>
            <p className="text-[13px] text-carbon-500">
              Retiro {hora(b.retiro_desde)}–{hora(b.retiro_hasta)} · entrega {hora(b.entrega_desde)}–{hora(b.entrega_hasta)}
              <br />Corte {b.corte_dia_anterior ? 'el día anterior' : 'el mismo día'} a las {hora(b.corte)}
            </p>
            <BotonAccion accion={armarRutas} args={[dia, b.codigo]} texto="Armar rutas ahora" clase="btn-secundario h-9 px-3 text-[13px]"
              confirmar={`¿Agrupar ahora los envíos pagados del ${fmtFecha(dia)} para el bloque ${b.nombre}?`} />
          </div>
        ))}
        <div className="tarjeta space-y-1 p-4">
          <p className="text-[12px] font-semibold text-carbon-500">Envíos pagados sin ruta</p>
          <p className="text-lg font-extrabold text-violeta">{sinRuta ?? 0} <span className="text-[13px] font-semibold text-carbon-500">ese día</span></p>
          <p className="text-[12px] text-carbon-500">{sinRutaTotal ?? 0} en total</p>
          <p className="text-[12px] text-carbon-500">Rutas del día: ingreso {gs(ingreso)} · conductores {gs(pago)} · queda {gs(ingreso - pago)}</p>
        </div>
      </div>

      <div className="tarjeta overflow-x-auto p-0">
        <table className="w-full min-w-[1050px] text-sm">
          <thead>
            <tr className="text-left text-[12px] text-carbon-500">
              <th className="p-3">Ruta</th><th>Bloque</th><th>Zona</th><th>Paquetes</th><th>Recorrido</th><th>Vehículo</th>
              <th>Cobrado</th><th>Pago conductor</th><th>Queda</th><th>Estado</th><th></th>
            </tr>
          </thead>
          <tbody>
            {rutas.map((r) => {
              const tono = r.contribucion_gs <= 0 ? 'text-error' : r.contribucion_gs < r.contribucion_obj_gs ? 'text-alerta' : 'text-ok';
              return (
                <tr key={r.id} className="border-t border-carbon/5 align-top">
                  <td className="p-3">
                    <Link href={`/admin/pasamanos-envios/rutas/${r.id}`} className="font-bold text-violeta">{r.codigo}</Link>
                    {r.prueba && <span className="block text-[11px] font-semibold text-alerta">prueba</span>}
                  </td>
                  <td>{nombreBloque[r.bloque] ?? r.bloque}</td>
                  <td className="max-w-[180px] text-[13px]">{r.zona || '—'}</td>
                  <td>{r.paquetes}<span className="block text-[12px] text-carbon-500">{r.paradas} paradas</span></td>
                  <td>{r.km} km<span className="block text-[12px] text-carbon-500">{duracion(r.minutos)} · estimado</span></td>
                  <td className="text-[13px]">{r.tipo_minimo ? tipos[r.tipo_minimo] ?? r.tipo_minimo : '—'}<span className="block text-[12px] text-carbon-500">{r.volumen_l} l · {r.peso_kg} kg</span></td>
                  <td>{gs(r.ingreso_gs)}</td>
                  <td>{gs(r.pago_conductor_gs)}{r.pago_ajustado && <span className="block text-[11px] text-carbon-500">fijado a mano</span>}</td>
                  <td className={`font-bold ${tono}`}>{gs(r.contribucion_gs)}<span className="block text-[11px] font-normal text-carbon-500">objetivo {gs(r.contribucion_obj_gs)}</span></td>
                  <td>
                    <Etiqueta tono={ESTADOS_RUTA_PE[r.estado].tono}>{ESTADOS_RUTA_PE[r.estado].nombre}</Etiqueta>
                    {r.conductores && <span className="mt-1 block text-[12px]">{r.conductores.nombre} {r.conductores.apellido}</span>}
                    {r.motivo_revision && <span className="mt-1 block max-w-[200px] text-[11px] text-alerta">{r.motivo_revision}</span>}
                  </td>
                  <td className="space-y-1 py-2 pr-3 text-right">
                    {r.estado === 'en_revision' && (
                      <BotonAccion accion={publicarRuta} args={[r.id]} texto="Publicar igual" clase="block w-full text-[12px] font-bold text-violeta" confirmar={`¿Publicar ${r.codigo} con pago de ${gs(r.pago_conductor_gs)}? Queda ${gs(r.contribucion_gs)}.`} />
                    )}
                    {['en_revision', 'publicada'].includes(r.estado) && (
                      <BotonAccion accion={publicarRuta} args={[r.id]} texto="Cambiar pago y publicar" clase="block w-full text-[12px] font-bold text-violeta" pedirTexto="Pago al conductor en guaraníes" />
                    )}
                    {r.estado === 'asignada' && (
                      <BotonAccion accion={quitarConductor} args={[r.id]} texto="Quitar conductor" clase="block w-full text-[12px] font-bold text-alerta" pedirTexto="Motivo (se lo avisamos al conductor)" />
                    )}
                    {['en_revision', 'publicada', 'asignada'].includes(r.estado) && (
                      <BotonAccion accion={desarmarRuta} args={[r.id]} texto="Desarmar" clase="block w-full text-[12px] font-bold text-error" pedirTexto="Motivo para desarmar (los envíos vuelven a quedar sin ruta)" />
                    )}
                  </td>
                </tr>
              );
            })}
            {!rutas.length && <tr><td colSpan={11} className="p-5 text-carbon-500">No hay rutas para el {fmtFecha(dia)}.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
