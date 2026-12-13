import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { fecha, fechaHora, gs } from '@/lib/format';
import { ESTADOS_ENVIO_PE, ESTADOS_SINIESTRO_PE, TIPOS_SINIESTRO, mensajesTienda, urlSeguimiento, type EnvioPe, type EventoPe, type SiniestroPe } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { ajustesPe, miComercio } from '../datos';
import { AccionesEnvio, MensajesTienda } from './Acciones';
import { ReportarProblema } from './Reportar';

export const metadata = { title: 'Envío · Pasamanos Envíos' };

const hora = (t: string | null) => (t ? t.slice(0, 5) : '');

export default async function DetalleEnvio({ params, searchParams }: { params: { id: string }; searchParams: { aviso?: string } }) {
  const { supabase, comercio, user } = await miComercio(`/envios/comercio/envios/${params.id}`);
  if (!comercio) redirect('/envios/comercio');
  const [{ data }, { data: ev }, a, { data: sn }] = await Promise.all([
    supabase.from('envios_pe').select('*').eq('id', params.id).maybeSingle(),
    supabase.from('envio_pe_eventos').select('*').eq('envio_id', params.id).order('id'),
    ajustesPe(supabase),
    supabase.from('siniestros_pe').select('*').eq('envio_id', params.id).order('creado_en'),
  ]);
  const reclamos = (sn ?? []) as SiniestroPe[];
  const reclamoAbierto = reclamos.some((s) => s.estado === 'abierto' || s.estado === 'en_revision');
  const e = data as EnvioPe | null;
  if (!e) notFound();
  const reclamable = ['pagado', 'en_ruta', 'retirado', 'entregado', 'entrega_fallida', 'devuelto'].includes(e.estado);
  const eventos = (ev ?? []) as EventoPe[];
  const link = urlSeguimiento(e.token);
  const vencida = e.estado === 'cotizado' && (!e.cotizado_en || new Date(e.cotizado_en).getTime() < Date.now() - a.horasCot * 3600_000);
  const cotizable = (e.estado === 'cotizado' || e.estado === 'sin_ubicacion') && e.dest_lat != null && (vencida || !e.tarifa_gs);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo={e.codigo} subtitulo={e.pedido_externo ? `Tu pedido ${e.pedido_externo}` : comercio.nombre} volver="/envios/comercio/envios" />
        <Etiqueta tono={ESTADOS_ENVIO_PE[e.estado].tono}>{ESTADOS_ENVIO_PE[e.estado].nombre}</Etiqueta>
      </div>
      <div className="space-y-4">
        {e.prueba && <Aviso tipo="alerta">Envío de prueba: no se va a retirar mercadería real.</Aviso>}
        {searchParams.aviso && !e.tarifa_gs && <Aviso tipo="alerta">El envío quedó guardado pero no se pudo cotizar. Revisá la ubicación y tocá “Cotizar de nuevo”.</Aviso>}
        {e.estado === 'sin_ubicacion' && <Aviso tipo="info">Mandale el enlace al destinatario para que marque dónde recibe. El precio se calcula cuando lo marque.</Aviso>}

        <section className="tarjeta grid gap-4 p-5 text-sm md:grid-cols-3">
          <div>
            <p className="etiqueta-campo">Precio</p>
            <p className="text-2xl font-extrabold text-violeta">{e.tarifa_gs ? gs(e.tarifa_gs) : '—'}</p>
            {e.distancia_km != null && (
              <p className="text-carbon-500">{e.distancia_km} km por calle{e.distancia_fuente === 'estimada' ? ' (estimados)' : ''}{e.duracion_min ? ` · ${Math.round(e.duracion_min)} min` : ''}</p>
            )}
            {vencida && e.tarifa_gs ? <p className="text-[12px] font-semibold text-alerta">La cotización venció: cotizalo de nuevo para pagar.</p> : null}
          </div>
          <div>
            <p className="etiqueta-campo">Retiro</p>
            <p>{fecha(e.retiro_fecha)}{e.retiro_desde ? ` de ${hora(e.retiro_desde)} a ${hora(e.retiro_hasta)}` : ''}</p>
            <p className="text-carbon-500">{e.retiro_direccion}</p>
          </div>
          <div>
            <p className="etiqueta-campo">Destinatario</p>
            <p>{e.dest_nombre} · {e.dest_telefono}</p>
            <p className="text-carbon-500">{[e.dest_direccion, e.dest_ciudad, e.dest_referencia].filter(Boolean).join(' · ') || 'Sin dirección escrita'}</p>
            <p className="text-carbon-500">
              {e.dest_lat != null ? (e.dest_ubicacion_confirmada ? 'Ubicación confirmada por el destinatario' : 'Ubicación marcada por la tienda') : 'Sin ubicación'}
              {e.dest_disponibilidad ? ` · puede recibir: ${e.dest_disponibilidad}` : ''}
              {e.entrega_desde ? ` · de ${hora(e.entrega_desde)} a ${hora(e.entrega_hasta)}` : ''}
            </p>
          </div>
          <div className="md:col-span-3">
            <p className="etiqueta-campo">Contenido declarado</p>
            <p>{e.contenido} · {e.cantidad} {e.cantidad === 1 ? 'producto' : 'productos'} · valor {gs(e.valor_declarado_gs)} · {e.peso_kg} kg · {e.largo_cm}×{e.ancho_cm}×{e.alto_cm} cm{e.fragil ? ' · delicado' : ''}{e.precinto ? ` · precinto ${e.precinto}` : ''}</p>
            <p className="text-carbon-500">{e.fotos.length} fotos · {e.respaldo_valor.length ? 'con comprobante de valor' : 'sin comprobante de valor'}</p>
          </div>
          <div className="md:col-span-3">
            <AccionesEnvio id={e.id} estado={e.estado} lat={e.dest_lat} lng={e.dest_lng} cotizable={cotizable} />
            {e.estado === 'cotizado' && !vencida && e.tarifa_gs ? (
              <p className="mt-2 text-[13px]"><Link href="/envios/comercio/envios" className="font-bold text-violeta">Ir a pagar →</Link> (podés juntar varios envíos en una transferencia)</p>
            ) : null}
            {e.estado === 'pago_pendiente' && <p className="mt-2 text-[13px]"><Link href="/envios/comercio/pagos" className="font-bold text-violeta">Ver datos para transferir →</Link></p>}
            {['pagado', 'en_ruta'].includes(e.estado) && (
              <p className="mt-2 text-[13px]">
                <a href={`/api/etiqueta-pe/${e.id}`} target="_blank" rel="noreferrer" className="font-bold text-violeta">Imprimir etiqueta →</a> Pegala en el paquete: el conductor escanea el QR al retirar.
              </p>
            )}
            {e.estado === 'entrega_fallida' && e.motivo_fallida && <p className="mt-2 text-[13px] text-error">No se pudo entregar: {e.motivo_fallida}. El conductor te lo devuelve.</p>}
          </div>
        </section>

        <section className="tarjeta space-y-3 p-5">
          <h2 className="text-lg font-extrabold text-violeta">Escribile al destinatario</h2>
          <p className="text-[13px] text-carbon-500">Se abre tu WhatsApp con el mensaje listo. Pasamanos todavía no manda mensajes automáticos.</p>
          <MensajesTienda telefono={e.dest_telefono} mensajes={mensajesTienda(e, comercio.nombre)} link={link} />
        </section>

        {(reclamos.length > 0 || reclamable) && (
          <section className="tarjeta space-y-3 p-5 text-sm">
            <h2 className="text-lg font-extrabold text-violeta">Reclamos</h2>
            {reclamos.map((s) => (
              <div key={s.id} className="rounded-xl border border-carbon/10 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold">{s.codigo} · {TIPOS_SINIESTRO[s.tipo] ?? s.tipo} · {gs(s.monto_reclamado_gs)}</p>
                  <Etiqueta tono={ESTADOS_SINIESTRO_PE[s.estado].tono}>{ESTADOS_SINIESTRO_PE[s.estado].nombre}</Etiqueta>
                </div>
                <p className="text-carbon-500">{s.descripcion}</p>
                {s.estado === 'pagado' && <p className="text-ok">Te pagamos {gs(s.monto_pagado_gs)}{s.referencia_pago ? ` (operación ${s.referencia_pago})` : ''}.</p>}
                {s.resolucion && <p className="text-[13px]">{s.resolucion}</p>}
              </div>
            ))}
            {reclamable && !reclamoAbierto && <ReportarProblema id={e.id} codigo={e.codigo} usuarioId={user.id} valor={e.valor_declarado_gs} />}
            {reclamoAbierto && <p className="text-[13px] text-carbon-500">Lo estamos revisando. Te avisamos por acá cuando lo resolvamos.</p>}
          </section>
        )}

        <section className="tarjeta space-y-2 p-5 text-sm">
          <h2 className="text-lg font-extrabold text-violeta">Historial</h2>
          <ol className="space-y-2 border-l-2 border-lavanda pl-4">
            {eventos.map((x) => (
              <li key={x.id}>
                <p className="font-semibold">{x.nota}</p>
                <p className="text-[12px] text-carbon-500">{fechaHora(x.creado_en)} · {x.actor}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
