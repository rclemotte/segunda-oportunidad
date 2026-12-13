import { requerirAdmin } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { CATEGORIAS_ESTANDAR, ESTADOS_ALTA, VENDE_POR, type Comercio, type Indicadores, type DocLogistica, type DocRequerido, type Sucursal } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { BotonAccion } from '../Boton';
import { revisarComercio } from './actions';
import { DocumentosAdmin, urlsFirmadas } from './Documentos';

export const dynamic = 'force-dynamic';

type Resumen = {
  comercios_pendientes: number;
  comercios_activos: number;
  conductores_pendientes: number;
  conductores_habilitados: number;
  conductores_suspendidos: number;
  vehiculos_pendientes: number;
  docs_pendientes: number;
  docs_por_vencer: number;
  modo_prueba: boolean;
  envios_hoy?: number;
  envios_pagados?: number;
  envios_sin_ruta?: number;
  rutas_en_revision?: number;
  rutas_sin_conductor?: number;
  rutas_asignadas?: number;
  rutas_en_curso?: number;
  entregas_fallidas?: number;
  entregados_hoy?: number;
  envios_pago_pendiente?: number;
  pagos_por_verificar?: number;
  reembolsos_pendientes?: number;
};

export default async function PasamanosEnviosAdmin() {
  const { supabase } = await requerirAdmin();
  const [{ data: r, error }, { data: cs }, { data: ss }, { data: ds }, { data: rq }, { data: ind }] = await Promise.all([
    supabase.rpc('pe_resumen_admin'),
    supabase.from('comercios_logisticos').select('*').order('creado_en', { ascending: false }),
    supabase.from('comercio_sucursales').select('*'),
    supabase.from('docs_logistica').select('*').eq('dueno', 'comercio'),
    supabase.from('docs_requeridos').select('*').eq('dueno', 'comercio'),
    supabase.rpc('pe_indicadores', { p_dias: 30 }),
  ]);
  if (error) return <Aviso tipo="error">Falta correr la migración 0058 en Supabase ({error.message}).</Aviso>;
  const res = r as Resumen;
  const comercios = (cs ?? []) as Comercio[];
  const orden = { pendiente: 0, rechazado: 1, aprobado: 2, suspendido: 3 };
  comercios.sort((a, b) => orden[a.estado] - orden[b.estado]);
  const docs = (ds ?? []) as DocLogistica[];
  const urls = await urlsFirmadas(supabase, docs);
  const cat = (id: string) => CATEGORIAS_ESTANDAR.find((c) => c.id === id)?.nombre ?? id;
  const vp = (id: string) => VENDE_POR.find((c) => c.id === id)?.nombre ?? id;

  return (
    <div className="space-y-5">
      {res.modo_prueba && (
        <Aviso tipo="alerta"><b>Modo prueba activo.</b> Se pueden registrar comercios y conductores, pero no se transporta mercadería real. Se apaga en Parámetros cuando haya seguro y revisión legal.</Aviso>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Comercios por revisar" valor={String(res.comercios_pendientes)} nota={`${res.comercios_activos} aprobados`} />
        <Kpi titulo="Conductores por revisar" valor={String(res.conductores_pendientes)} nota={`${res.conductores_habilitados} habilitados · ${res.conductores_suspendidos} suspendidos`} />
        <Kpi titulo="Documentos por revisar" valor={String(res.docs_pendientes)} nota={`${res.vehiculos_pendientes} vehículos por revisar`} />
        <Kpi titulo="Documentos por vencer" valor={String(res.docs_por_vencer)} nota="Se avisa al conductor y se suspende solo al vencer" />
        <Kpi titulo="Envíos creados hoy" valor={String(res.envios_hoy ?? 0)} nota={`${res.envios_pago_pendiente ?? 0} esperando pago`} />
        <Kpi titulo="Envíos pagados sin ruta" valor={String(res.envios_sin_ruta ?? 0)} nota="Se agrupan solos al llegar la hora de corte" />
        <Kpi titulo="Rutas para revisar" valor={String(res.rutas_en_revision ?? 0)} nota={`${res.rutas_sin_conductor ?? 0} buscando conductor · ${res.rutas_asignadas ?? 0} con conductor`} />
        <Kpi titulo="Rutas en curso" valor={String(res.rutas_en_curso ?? 0)} nota={`${res.entregados_hoy ?? 0} entregados hoy · ${res.entregas_fallidas ?? 0} sin entregar por devolver`} />
        <Kpi titulo="Pagos para verificar" valor={String(res.pagos_por_verificar ?? 0)} nota="Con comprobante: mirá el banco" />
        <Kpi titulo="Reembolsos pendientes" valor={String(res.reembolsos_pendientes ?? 0)} />
      </div>

      {ind && <IndicadoresPe i={ind as Indicadores} />}

      <h2 className="text-lg font-extrabold text-violeta">Comercios</h2>
      <p className="-mt-3 text-sm text-carbon-500">Se registran solos en <b>pasamanos.com.py/envios</b>. Usan Pasamanos solo para enviar: no se les cobra comisión sobre sus ventas.</p>
      {comercios.length === 0 && <p className="tarjeta p-5 text-sm text-carbon-500">Todavía no se registró ningún comercio.</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {comercios.map((c) => {
          const sucs = ((ss ?? []) as Sucursal[]).filter((s) => s.comercio_id === c.id && s.activo);
          return (
            <div key={c.id} className="tarjeta space-y-2 p-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-violeta">#{c.numero} · {c.nombre}</p>
                  <p className="text-carbon-500">{[c.razon_social, c.ruc && `RUC ${c.ruc}`].filter(Boolean).join(' · ') || 'Sin RUC'} · {c.representante}</p>
                </div>
                <Etiqueta tono={ESTADOS_ALTA[c.estado].tono}>{ESTADOS_ALTA[c.estado].nombre}</Etiqueta>
              </div>
              <p>{c.telefono}{c.email ? ` · ${c.email}` : ''}</p>
              <p className="text-carbon-500">
                Retiro: {c.direccion}, {c.ciudad} ({c.departamento}){c.referencia ? ` · ${c.referencia}` : ''} · {c.horarios_retiro}
                {c.lat != null && c.lng != null && (
                  <> · <a className="font-bold text-violeta underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${c.lat},${c.lng}`}>mapa</a></>
                )}
              </p>
              <p className="text-carbon-500">
                {c.categorias.map(cat).join(', ')}{c.vende_por.length ? ` · vende por ${c.vende_por.map(vp).join(', ')}` : ''}{c.volumen_estimado ? ` · ${c.volumen_estimado}` : ''}
              </p>
              {sucs.length > 0 && <p className="text-carbon-500">{sucs.length} sucursal(es): {sucs.map((s) => s.nombre).join(', ')}</p>}
              {(rq ?? []).length > 0 && <DocumentosAdmin reqs={(rq ?? []) as DocRequerido[]} docs={docs.filter((d) => d.comercio_id === c.id)} urls={urls} />}
              <p className="text-[12px] text-carbon-500">Pidió el alta el {fecha(c.creado_en)}</p>
              {c.motivo && <p className="text-[12px] text-error">Motivo: {c.motivo}</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                {c.estado !== 'aprobado' && <BotonAccion accion={revisarComercio} args={[c.id, 'aprobado']} texto="Aprobar" clase="btn-lima h-9 px-4 text-[13px]" confirmar={`¿Aprobar a ${c.nombre}?`} />}
                {c.estado === 'pendiente' && <BotonAccion accion={revisarComercio} args={[c.id, 'rechazado']} texto="Pedir correcciones" clase="btn-secundario h-9 px-3 text-[13px]" pedirTexto="¿Qué tiene que corregir?" />}
                {c.estado === 'aprobado' && <BotonAccion accion={revisarComercio} args={[c.id, 'suspendido']} texto="Suspender" clase="btn-secundario h-9 px-3 text-[13px] text-error" pedirTexto="Motivo de la suspensión" />}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Cómo viene la operación en los últimos 30 días (solo lo entregado o devuelto cuenta). */
function IndicadoresPe({ i }: { i: Indicadores }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-extrabold text-violeta">Últimos {i.dias} días</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Entregas logradas" valor={i.tasa_entrega == null ? '—' : `${i.tasa_entrega}%`} nota={`${i.entregados} entregados · ${i.fallidos} fallidos o devueltos`} />
        <Kpi titulo="Rutas terminadas" valor={String(i.rutas)} nota={`${i.km_promedio} km promedio · ${i.minutos_aceptacion} min hasta que un conductor la toma`} />
        <Kpi titulo="Contribución" valor={gs(i.contribucion_gs)} nota={`Cobrado ${gs(i.ingreso_gs)} − conductores ${gs(i.pago_conductores_gs)}${i.contribucion_paquete_gs != null ? ` · ${gs(i.contribucion_paquete_gs)} por paquete` : ''}`} />
        <Kpi titulo="Reserva de contingencia" valor={gs(i.reserva_gs)} nota={`${i.siniestros_abiertos} reclamos abiertos · ${gs(i.siniestros_pagados_gs)} pagados en el período`} />
      </div>
    </section>
  );
}
