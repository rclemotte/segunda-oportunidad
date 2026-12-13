import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import {
  ESTADOS_ALTA,
  type Conductor, type DocLogistica, type DocRequerido, type Nivel, type TipoVehiculo, type Vehiculo,
} from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { BotonAccion } from '../../Boton';
import { cambiarNivel, revisarConductor, revisarVehiculo, topeVehiculo } from '../actions';
import { DocumentosAdmin, urlsFirmadas } from '../Documentos';

export const dynamic = 'force-dynamic';

type Estado = { conductor_id: string; faltantes: string[]; habilitado: boolean; tope_paquete_gs: number; tope_ruta_gs: number };

export default async function ConductoresAdmin({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase } = await requerirAdmin();
  const [{ data: cs, error }, { data: vs }, { data: ds }, { data: rq }, { data: nv }, { data: tps }, { data: est }] = await Promise.all([
    supabase.from('conductores').select('*').order('creado_en', { ascending: false }),
    supabase.from('vehiculos').select('*').order('creado_en'),
    supabase.from('docs_logistica').select('*').in('dueno', ['conductor', 'vehiculo']),
    supabase.from('docs_requeridos').select('*').in('dueno', ['conductor', 'vehiculo']).order('orden'),
    supabase.from('niveles_conductor').select('*').order('orden'),
    supabase.from('tipos_vehiculo').select('*'),
    supabase.rpc('pe_estado_conductores'),
  ]);
  if (error) return <Aviso tipo="error">Falta correr la migración 0058 en Supabase ({error.message}).</Aviso>;

  const filtro = searchParams.ver ?? 'todos';
  let conductores = (cs ?? []) as Conductor[];
  const orden = { pendiente: 0, rechazado: 1, suspendido: 2, aprobado: 3 };
  conductores.sort((a, b) => orden[a.estado] - orden[b.estado]);
  if (filtro !== 'todos') conductores = conductores.filter((c) => c.estado === filtro);
  const vehiculos = (vs ?? []) as Vehiculo[];
  const docs = (ds ?? []) as DocLogistica[];
  const reqs = (rq ?? []) as DocRequerido[];
  const niveles = (nv ?? []) as Nivel[];
  const tipos = (tps ?? []) as TipoVehiculo[];
  const estados = (est ?? []) as Estado[];
  const urls = await urlsFirmadas(supabase, docs.filter((d) => conductores.some((c) => c.id === d.conductor_id)));
  const FILTROS = [['todos', 'Todos'], ['pendiente', 'En revisión'], ['aprobado', 'Aprobados'], ['suspendido', 'Suspendidos'], ['rechazado', 'Para corregir']];

  return (
    <div className="space-y-4">
      <p className="text-sm text-carbon-500">
        Se registran en <b>pasamanos.com.py/envios/conductor</b>. Para aprobar a un conductor, primero aprobá sus documentos y al menos un vehículo.
        Si un documento obligatorio vence, el sistema lo suspende solo y lo reactiva cuando apruebes el nuevo.
      </p>
      <div className="flex flex-wrap gap-2 text-sm">
        {FILTROS.map(([k, n]) => (
          <a key={k} href={`?ver=${k}`} className={`chip ${filtro === k ? 'chip-activo' : ''}`}>{n}</a>
        ))}
      </div>
      {conductores.length === 0 && <p className="tarjeta p-5 text-sm text-carbon-500">No hay conductores en esta lista.</p>}
      {conductores.map((c) => {
        const e = estados.find((x) => x.conductor_id === c.id);
        const suyos = vehiculos.filter((v) => v.conductor_id === c.id);
        return (
          <div key={c.id} className="tarjeta space-y-3 p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold text-violeta">#{c.numero} · {c.nombre} {c.apellido}</p>
                <p className="text-carbon-500">CI {c.cedula} · nació el {fecha(c.fecha_nacimiento)} · {c.telefono}{c.email ? ` · ${c.email}` : ''}</p>
                <p className="text-carbon-500">{c.domicilio}, {c.ciudad} ({c.departamento})</p>
                <p className="text-carbon-500">Cobra en {c.banco} · cuenta {c.cuenta_numero} · {c.cuenta_titular} (CI {c.cuenta_ci})</p>
                {c.referencias && <p className="text-carbon-500">Referencias: {c.referencias}</p>}
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <Etiqueta tono={ESTADOS_ALTA[c.estado].tono}>{ESTADOS_ALTA[c.estado].nombre}{c.suspension_auto ? ' (automático)' : ''}</Etiqueta>
                {e?.habilitado && <Etiqueta tono="ok">Puede tomar rutas</Etiqueta>}
              </div>
            </div>
            {e && e.faltantes.length > 0 && <Aviso tipo="alerta">Falta: {e.faltantes.join(', ')}</Aviso>}
            {c.motivo && <p className="text-[12px] text-error">Motivo: {c.motivo}</p>}

            <div>
              <p className="mb-1 font-bold text-carbon-500">Documentos personales</p>
              <DocumentosAdmin reqs={reqs.filter((r) => r.dueno === 'conductor')} docs={docs.filter((d) => d.conductor_id === c.id && d.dueno === 'conductor')} urls={urls} />
            </div>

            {suyos.length === 0 && <p className="text-[13px] text-alerta">Todavía no cargó vehículos.</p>}
            {suyos.map((v) => {
              const t = tipos.find((x) => x.codigo === v.tipo);
              return (
                <div key={v.id} className={`space-y-2 rounded-2xl border border-carbon/10 p-3 ${v.activo ? '' : 'opacity-50'}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-violeta">{t?.nombre ?? v.tipo} · {v.marca} {v.modelo} {v.anio ?? ''} · {v.matricula}</p>
                      <p className="text-[12px] text-carbon-500">
                        {v.capacidad_litros ?? t?.capacidad_litros} L · {v.peso_max_kg ?? t?.peso_max_kg} kg · {v.consumo_km_l ?? t?.consumo_km_l} km/l · {v.combustible}
                        {v.compartimiento ? ` · ${v.compartimiento}` : ''}{v.seguridad ? ` · ${v.seguridad}` : ''}
                        {v.valor_max_gs ? ` · tope propio ${gs(v.valor_max_gs)}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Etiqueta tono={v.estado === 'aprobado' ? 'ok' : v.estado === 'rechazado' ? 'error' : 'alerta'}>{v.estado === 'aprobado' ? 'Aprobado' : v.estado === 'rechazado' ? 'Para corregir' : 'En revisión'}</Etiqueta>
                      {v.estado !== 'aprobado' && <BotonAccion accion={revisarVehiculo} args={[v.id, 'aprobado']} texto="Aprobar vehículo" clase="btn-acento h-8 px-3 text-[12px]" />}
                      {v.estado !== 'rechazado' && <BotonAccion accion={revisarVehiculo} args={[v.id, 'rechazado']} texto="Rechazar" clase="btn-secundario h-8 px-3 text-[12px]" pedirTexto="¿Qué tiene que corregir?" />}
                      <BotonAccion accion={topeVehiculo} args={[v.id, v.estado]} texto="Tope de valor" clase="btn-secundario h-8 px-3 text-[12px]" pedirTexto="Valor máximo de mercadería para este vehículo, en guaraníes (0 = sin tope propio)" />
                    </div>
                  </div>
                  <DocumentosAdmin reqs={reqs.filter((r) => r.dueno === 'vehiculo')} docs={docs.filter((d) => d.vehiculo_id === v.id)} urls={urls} />
                </div>
              );
            })}

            <div className="flex flex-wrap items-center gap-2 border-t border-carbon/10 pt-3">
              <form action={cambiarNivel} className="flex items-center gap-2">
                <input type="hidden" name="conductor" value={c.id} />
                <select name="nivel" defaultValue={c.nivel} className="campo h-9 w-auto py-0 text-[13px]">
                  {niveles.map((n) => <option key={n.codigo} value={n.codigo}>{n.nombre} ({gs(n.tope_paquete_gs)} / {gs(n.tope_ruta_gs)})</option>)}
                </select>
                <button className="btn-secundario h-9 px-3 text-[13px]">Cambiar nivel</button>
              </form>
              {e && <span className="text-[12px] text-carbon-500">Tope efectivo: {gs(e.tope_paquete_gs)} por paquete · {gs(e.tope_ruta_gs)} por ruta</span>}
              <span className="flex-1" />
              {c.estado !== 'aprobado' && <BotonAccion accion={revisarConductor} args={[c.id, 'aprobado']} texto="Aprobar conductor" clase="btn-acento h-9 px-4 text-[13px]" confirmar={`¿Aprobar a ${c.nombre} ${c.apellido}?`} />}
              {c.estado === 'pendiente' && <BotonAccion accion={revisarConductor} args={[c.id, 'rechazado']} texto="Pedir correcciones" clase="btn-secundario h-9 px-3 text-[13px]" pedirTexto="¿Qué tiene que corregir?" />}
              {c.estado === 'aprobado' && <BotonAccion accion={revisarConductor} args={[c.id, 'suspendido']} texto="Suspender" clase="btn-secundario h-9 px-3 text-[13px] text-error" pedirTexto="Motivo de la suspensión" />}
            </div>
          </div>
        );
      })}
    </div>
  );
}
