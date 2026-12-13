import { notFound } from 'next/navigation';
import { requerirAdmin } from '@/lib/sesion';
import { fecha as fmtFecha, fechaHora, gs } from '@/lib/format';
import { linkNavegar } from '@/lib/rutas';
import { ESTADOS_ENVIO_PE, ESTADOS_RUTA_PE, duracion, hora, type BloquePe, type EnvioPe, type ParadaPe, type RutaPe } from '@/lib/enviosPropios';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';
import { Aviso } from '@/components/ui/Aviso';
import { MapaPuntos } from '@/components/envios/Mapa';
import { BotonAccion } from '../../../Boton';
import { desbloquearCodigo } from '../../actions';

const PARADA: Record<string, string> = { pendiente: 'Pendiente', hecha: 'Hecha', fallida: 'No se pudo', devuelta: 'Devuelta', no_retirado: 'Sin retirar' };

export const dynamic = 'force-dynamic';

export default async function RutaAdmin({ params }: { params: { id: string } }) {
  const { supabase } = await requerirAdmin();
  const { data: r } = await supabase.from('rutas_pe').select('*, conductores(nombre, apellido, telefono), vehiculos(marca, modelo, matricula, tipo)').eq('id', params.id).maybeSingle();
  if (!r) notFound();
  const ruta = r as RutaPe & {
    conductores: { nombre: string; apellido: string; telefono: string } | null;
    vehiculos: { marca: string; modelo: string; matricula: string; tipo: string } | null;
  };
  const [{ data: ps }, { data: es }, { data: b }] = await Promise.all([
    supabase.from('ruta_pe_paradas').select('*').eq('ruta_id', ruta.id).order('orden'),
    supabase.from('envios_pe').select('*, comercios_logisticos(nombre)').eq('ruta_id', ruta.id),
    supabase.from('bloques_pe').select('*').eq('codigo', ruta.bloque).maybeSingle(),
  ]);
  const paradas = (ps ?? []) as ParadaPe[];
  const envios = (es ?? []) as (EnvioPe & { comercios_logisticos: { nombre: string } | null })[];
  const porId = Object.fromEntries(envios.map((e) => [e.id, e]));
  const bloque = b as BloquePe | null;

  // Un punto por lugar: los retiros en el mismo comercio se muestran juntos
  const puntos = paradas.filter((p, i) => p.tipo === 'entrega' || paradas.findIndex((x) => x.tipo === 'retiro' && x.lat === p.lat && x.lng === p.lng) === i)
    .map((p) => ({
      id: p.id, lat: Number(p.lat), lng: Number(p.lng),
      titulo: p.tipo === 'retiro' ? `Retiro · ${porId[p.envio_id]?.comercios_logisticos?.nombre ?? ''}` : `${p.orden}. ${porId[p.envio_id]?.dest_nombre ?? ''}`,
      texto: p.direccion, color: p.tipo === 'retiro' ? '#470A7F' : p.estado === 'hecha' ? '#1E8E3E' : p.estado === 'fallida' ? '#D93025' : '#6B01C5',
      letra: p.tipo === 'retiro' ? 'R' : String(p.orden),
    }));
  if (ruta.ultima_lat != null && ruta.ultima_lng != null && ruta.estado === 'en_curso') {
    puntos.push({ id: 'conductor', lat: Number(ruta.ultima_lat), lng: Number(ruta.ultima_lng), titulo: 'Conductor', texto: ruta.ultima_pos_en ? `Última ubicación ${fechaHora(ruta.ultima_pos_en)}` : '', color: '#D9A400', letra: 'C' });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo={ruta.codigo} subtitulo={`${fmtFecha(ruta.fecha)} · ${bloque?.nombre ?? ruta.bloque} · retiro ${hora(bloque?.retiro_desde)}–${hora(bloque?.retiro_hasta)}`} volver="/admin/pasamanos-envios/rutas" />
        <Etiqueta tono={ESTADOS_RUTA_PE[ruta.estado].tono}>{ESTADOS_RUTA_PE[ruta.estado].nombre}</Etiqueta>
      </div>
      {ruta.motivo_revision && <Aviso tipo="alerta">{ruta.motivo_revision}</Aviso>}
      {ruta.motivo_cancelacion && <Aviso tipo="error">Cancelada: {ruta.motivo_cancelacion}</Aviso>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Paquetes" valor={String(ruta.paquetes)} nota={`${ruta.paradas} paradas · ${ruta.volumen_l} l · ${ruta.peso_kg} kg`} />
        <Kpi titulo="Recorrido estimado" valor={`${ruta.km} km`} nota={duracion(ruta.minutos)} />
        <Kpi titulo="Cobrado a comercios" valor={gs(ruta.ingreso_gs)} nota={`Pago conductor ${gs(ruta.pago_conductor_gs)}`} />
        <Kpi titulo="Le queda a Pasamanos" valor={gs(ruta.contribucion_gs)} nota={`Objetivo ${gs(ruta.contribucion_obj_gs)} · valor llevado ${gs(ruta.valor_gs)}`} />
      </div>
      {ruta.conductores && (
        <p className="tarjeta p-4 text-sm">
          <b>Conductor:</b> {ruta.conductores.nombre} {ruta.conductores.apellido} · {ruta.conductores.telefono}
          {ruta.vehiculos && <> · {ruta.vehiculos.marca} {ruta.vehiculos.modelo} {ruta.vehiculos.matricula}</>}
          {ruta.aceptada_en && <span className="text-carbon-500"> · aceptó {fechaHora(ruta.aceptada_en)}</span>}
          {ruta.iniciada_en && <span className="text-carbon-500"> · inició {fechaHora(ruta.iniciada_en)}</span>}
          {ruta.finalizada_en && <span className="text-carbon-500"> · terminó {fechaHora(ruta.finalizada_en)}</span>}
        </p>
      )}
      {puntos.length > 0 && <MapaPuntos puntos={puntos} alto={360} />}
      <div className="tarjeta overflow-x-auto p-0">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="text-left text-[12px] text-carbon-500"><th className="p-3">#</th><th>Parada</th><th>Envío</th><th>Dirección</th><th>Estado parada</th><th>Estado envío</th><th></th></tr></thead>
          <tbody>
            {paradas.map((p) => {
              const e = porId[p.envio_id];
              return (
                <tr key={p.id} className="border-t border-carbon/5">
                  <td className="p-3 font-bold text-violeta">{p.orden}</td>
                  <td>{p.tipo === 'retiro' ? `Retiro · ${e?.comercios_logisticos?.nombre ?? ''}` : `Entrega · ${e?.dest_nombre ?? ''}`}</td>
                  <td>{e?.codigo}</td>
                  <td className="text-[13px]">{p.direccion}{p.ciudad && `, ${p.ciudad}`}</td>
                  <td className="text-[12px]">{PARADA[p.estado ?? 'pendiente']}{p.hecha_en && <span className="block text-carbon-500">{fechaHora(p.hecha_en)}</span>}</td>
                  <td>
                    {e && <Etiqueta tono={ESTADOS_ENVIO_PE[e.estado].tono}>{ESTADOS_ENVIO_PE[e.estado].nombre}</Etiqueta>}
                    {e?.motivo_fallida && p.tipo === 'entrega' && <span className="block text-[11px] text-error">{e.motivo_fallida}</span>}
                    {e && p.tipo === 'entrega' && (e.intentos_codigo ?? 0) >= 5 && (
                      <BotonAccion accion={desbloquearCodigo} args={[e.id]} texto="Desbloquear código" clase="block text-[12px] font-bold text-violeta" confirmar="¿Ya hablaste con el destinatario? Se habilitan de nuevo los intentos." />
                    )}
                  </td>
                  <td className="pr-3 text-right"><a href={linkNavegar(Number(p.lat), Number(p.lng))} target="_blank" rel="noreferrer" className="text-[12px] font-bold text-violeta">Google Maps</a></td>
                </tr>
              );
            })}
            {!paradas.length && <tr><td colSpan={6} className="p-5 text-carbon-500">La ruta no tiene paradas.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
