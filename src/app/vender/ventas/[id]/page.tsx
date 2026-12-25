import { notFound } from 'next/navigation';
import { CheckCircle2, Clock } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { ESTADOS_PEDIDO, nombreEnvio, textoTalle } from '@/lib/catalogo';
import { ACREDITADA_POR, ESTADOS_ENTREGA, type Entrega } from '@/lib/entregas';
import { urlFoto } from '@/lib/storage';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { FormEntrega } from './FormEntrega';
import { FormCodigo } from './FormCodigo';
import { FormPaquete } from './FormPaquete';
import Link from 'next/link';
import QRCode from 'qrcode';
import { FileDown } from 'lucide-react';
import { ESTADOS_ENVIO, diaCorto } from '@/lib/envios';
import { Seguimiento } from '@/components/envios/Seguimiento';
import { BloqueIncidencias } from '@/components/envios/BloqueIncidencias';
import { ChatPedido, type Mensaje } from '@/components/pedidos/ChatPedido';
import { DevolucionVendedor } from '@/components/envios/Devolucion';
import type { Incidencia } from '@/lib/envios';
import { sitioPublico } from '@/lib/entregasServidor';

import { DetalleLiquidacion, type Liquidacion } from '@/components/club/DetalleLiquidacion';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Informar entrega' };

const ABIERTOS = ['coordinar_vendedor', 'coordinar_comprador', 'generar_envio', 'en_camino', 'preparar_envio'];

export default async function VentaEntrega({ params }: { params: { id: string } }) {
  const { supabase, user } = await requerirSesion(`/vender/ventas/${params.id}`);
  const { data: v } = await supabase
    .from('pedidos')
    .select('id, estado, metodo_envio, ciudad_destino, guia, subtotal_gs, comision_gs, envio_tienda_gs, cashback_pts, referido_pts, creado_en, entregado_en, vendedor_id, pedido_items(id, titulo, talle, foto)')
    .eq('id', params.id)
    .eq('vendedor_id', user.id)
    .maybeSingle();
  if (!v) notFound();
  const { data: e } = await supabase.from('entregas').select('*').eq('pedido_id', v.id).maybeSingle();
  // Envío por transportadora (0039). Si la migración no corrió, la consulta falla y se sigue como antes.
  const { data: envio } = await supabase
    .from('envios')
    .select('id, codigo, estado, modalidad, retiro_programado_para, guia_transportadora, a_cotizar, envio_eventos(estado, tipo, nota, creado_en)')
    .eq('pedido_id', v.id)
    .eq('tipo', 'ida')
    .maybeSingle();
  const { data: privado } = envio?.estado === 'preparando'
    ? await supabase.from('vendedores_privado').select('direccion_retiro, horarios_retiro, ubicacion_retiro, lat_retiro').eq('perfil_id', user.id).maybeSingle()
    : { data: null };
  const { data: ajustePeso } = await supabase.from('ajustes').select('valor').eq('clave', 'log_peso_max_kg').maybeSingle();
  const qr = envio && envio.estado !== 'preparando'
    ? await QRCode.toDataURL(`${sitioPublico()}/transportadora?q=${envio.codigo}`, { margin: 1, width: 360 })
    : null;
  // Incidencias y devolución (0040); si la migración no corrió, quedan vacías
  const [{ data: incs }, { data: devolucion }] = await Promise.all([
    supabase.from('incidencias').select('*, incidencia_eventos(actor_rol, texto, evidencias, creado_en)').eq('pedido_id', v.id).order('creado_en'),
    supabase.from('envios').select('id, codigo, estado, motivo_devolucion, recibido_vendedor_en, retiro_programado_para, envio_eventos(estado, tipo, nota, creado_en)').eq('pedido_id', v.id).eq('tipo', 'devolucion').maybeSingle(),
  ]);
  const eventosEnvio = ((envio?.envio_eventos ?? []) as { estado: string | null; tipo: string; nota: string | null; creado_en: string }[]).sort((a, b) => a.creado_en.localeCompare(b.creado_en));
  const entrega = e as Entrega | null;
  const est = ESTADOS_PEDIDO[v.estado];
  const abierto = ABIERTOS.includes(v.estado);
  // Chat del pedido (0042)
  const [{ data: msgs, error: errChat }, { data: chatAbierto }] = await Promise.all([
    supabase.from('pedido_mensajes').select('*').eq('pedido_id', v.id).order('creado_en'),
    supabase.rpc('chat_abierto', { p_pedido: v.id }),
  ]);
  const puedeInformar = abierto && (!entrega || ['informada', 'pendiente', 'escalada'].includes(entrega.estado));
  // Liquidación desglosada (0045); si la migración no corrió, no se muestra
  const { data: liq } = await supabase.rpc('liquidacion_detalle', { p_pedido: v.id });
  const items = v.pedido_items as { id: string; titulo: string; talle: string; foto: string | null }[];

  return (
    <div className="contenedor max-w-2xl pt-4 md:pt-8">
      <Titulo titulo="Entrega de tu venta" subtitulo={`${fechaHora(v.creado_en)} · ${nombreEnvio(v.metodo_envio)}`} volver="/vender#ventas" />

      <section className="tarjeta p-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[12px] font-bold uppercase text-carbon-500">Para vos {gs(v.subtotal_gs - v.comision_gs - (Number((v as { envio_tienda_gs?: number }).envio_tienda_gs) || 0) - (Number((v as { cashback_pts?: number }).cashback_pts) || 0) - (Number((v as { referido_pts?: number }).referido_pts) || 0))}</p>
          <Etiqueta tono={est?.tono}>{est?.nombre}</Etiqueta>
        </div>
        <ul className="flex flex-wrap gap-2">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-2 rounded-xl bg-fondo p-1.5 pr-3 text-sm">
              <img src={urlFoto(i.foto)} alt="" className="h-10 w-8 rounded-lg object-cover" />
              <span><span className="block font-semibold leading-tight">{i.titulo}</span><span className="text-[12px] text-carbon-500">{textoTalle(i.talle)}</span></span>
            </li>
          ))}
        </ul>
      </section>

      {liq && <DetalleLiquidacion l={liq as Liquidacion} />}

      {envio && (
        <section className="tarjeta mt-4 p-4 text-sm">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto font-extrabold text-tinta">Envío por transportadora</h2>
            <Etiqueta tono={ESTADOS_ENVIO[envio.estado]?.tono}>{ESTADOS_ENVIO[envio.estado]?.nombre}</Etiqueta>
          </div>
          {envio.estado === 'preparando' ? (
            <>
              <p className="text-carbon-500">
                Armá el paquete con las prendas, cerralo bien y marcá <b>Paquete listo</b>. Recién ahí le pedimos el retiro a la transportadora: las solicitudes hasta las 12:00
                se retiran en el día operativo; después, al siguiente.
              </p>
              {privado && (!privado.direccion_retiro || !privado.horarios_retiro || (privado.lat_retiro == null && !privado.ubicacion_retiro)) ? (
                <div className="mt-3">
                  <Aviso tipo="alerta">
                    Antes completá tu dirección, tus horarios y el punto en el mapa para el retiro: <Link href={`/vender/ubicacion?volver=/vender/ventas/${v.id}`} className="font-bold underline">marcar mi ubicación</Link>.
                  </Aviso>
                </div>
              ) : (
                <FormPaquete pedidoId={v.id} usuarioId={user.id} pesoMax={Number(ajustePeso?.valor ?? 5)} />
              )}
            </>
          ) : (
            <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
              <div className="space-y-2">
                <p className="font-mono text-2xl font-extrabold tracking-wider text-violeta">{envio.codigo}</p>
                {envio.retiro_programado_para && <p>Retiro: <b>{diaCorto(envio.retiro_programado_para)}</b></p>}
                {envio.guia_transportadora && <p>Guía de la transportadora: <b>{envio.guia_transportadora}</b></p>}
                {envio.a_cotizar && <p className="text-alerta">Paquete de más de 5 kg: la tarifa queda a cotizar.</p>}
                <p className="text-carbon-500">Escribí el código en el paquete o pegá la etiqueta. Si no tenés impresora, mostrá el QR desde tu celular a quien retira.</p>
                <a href={`/api/etiqueta/${envio.codigo}`} target="_blank" rel="noreferrer" className="btn-secundario h-11 px-4">
                  <FileDown className="h-4 w-4" /> Descargar etiqueta PDF
                </a>
                <div className="pt-2"><Seguimiento estado={envio.estado} modalidad={envio.modalidad} eventos={eventosEnvio} mostrarNotas /></div>
              </div>
              {qr && <img src={qr} alt={`QR del envío ${envio.codigo}`} className="h-44 w-44 justify-self-center rounded-xl border border-violeta/10" />}
            </div>
          )}
        </section>
      )}

      {devolucion && (
        <section className="tarjeta mt-4 p-4 text-sm">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto font-extrabold text-tinta">Devolución {devolucion.codigo}</h2>
            <Etiqueta tono={devolucion.recibido_vendedor_en ? 'ok' : 'alerta'}>{devolucion.recibido_vendedor_en ? 'Recibida' : ESTADOS_ENVIO[devolucion.estado]?.nombre}</Etiqueta>
          </div>
          <p className="text-carbon-500">Motivo: {devolucion.motivo_devolucion}. Las prendas vuelven a tu dirección de retiro por transportadora. Esta venta se anula cuando confirmes que te llegaron.</p>
          <div className="mt-3">
            <Seguimiento estado={devolucion.estado} modalidad="domicilio" eventos={((devolucion.envio_eventos ?? []) as { estado: string | null; tipo: string; nota: string | null; creado_en: string }[]).sort((a, b) => a.creado_en.localeCompare(b.creado_en))} />
          </div>
          {!devolucion.recibido_vendedor_en && !['preparando', 'solicitud_recibida'].includes(devolucion.estado) && <DevolucionVendedor envioId={devolucion.id} />}
        </section>
      )}

      {!errChat && (
        <div className="mt-4">
          <ChatPedido pedidoId={v.id} yo="vendedor" inicial={(msgs ?? []) as Mensaje[]} abierto={!!chatAbierto} titulo="Chat con el comprador" metodo={v.metodo_envio} />
        </div>
      )}

      {envio && <BloqueIncidencias pedidoId={v.id} incidencias={(incs ?? []) as Incidencia[]} puedeReportar={abierto} />}

      {entrega && (
        <section className="tarjeta mt-4 space-y-1 p-4 text-sm">
          <div className="flex items-center justify-between">
            <p className="font-extrabold text-violeta">Estado de la entrega</p>
            <Etiqueta tono={ESTADOS_ENTREGA[entrega.estado].tono}>{ESTADOS_ENTREGA[entrega.estado].nombre}</Etiqueta>
          </div>
          {entrega.informada_en && <p className="text-carbon-500">Informaste la entrega el {fechaHora(entrega.informada_en)}. Le avisamos al comprador {entrega.recordatorios} {entrega.recordatorios === 1 ? 'vez' : 'veces'}.</p>}
          {entrega.archivos.length > 0 && <p className="text-carbon-500">Evidencias adjuntas: {entrega.archivos.length}{entrega.viaje_id ? ` · viaje ${entrega.viaje_id}` : ''}</p>}
          {entrega.evidencia_verificada && <p className="flex items-center gap-1 text-ok"><CheckCircle2 className="h-4 w-4" /> Logística verificó tu evidencia</p>}
          {entrega.acreditada_en && <p className="text-carbon-500">Recepción acreditada por {ACREDITADA_POR[entrega.acreditada_por ?? ''] ?? '—'} el {fechaHora(entrega.acreditada_en)}.</p>}
          {entrega.estado === 'revision' && entrega.revision_hasta && (
            <p className="flex items-center gap-1 text-violeta"><Clock className="h-4 w-4" /> El comprador tiene hasta las {fechaHora(entrega.revision_hasta)} para revisar. Si no hay reclamos, se libera tu saldo.</p>
          )}
          {entrega.estado === 'reclamo' && <Aviso tipo="error">El comprador reportó un problema. Tu saldo queda retenido hasta que el equipo lo revise.</Aviso>}
          {['pendiente', 'escalada'].includes(entrega.estado) && entrega.motivo && <p className="text-carbon-500">{entrega.motivo}. Tu saldo queda retenido mientras lo revisamos.</p>}
          {entrega.estado === 'liberada' && <p className="font-bold text-ok">Entrega confirmada: el saldo ya está disponible para la próxima liquidación.</p>}
        </section>
      )}

      {abierto && !envio && (!entrega || !['revision', 'reclamo', 'liberada', 'cancelada'].includes(entrega.estado)) && (
        <section className="tarjeta mt-4 p-4">
          <h2 className="font-extrabold text-tinta">¿El comprador te dio su código?</h2>
          <p className="mt-1 text-sm text-carbon-500">
            Cada compra tiene un código de 6 dígitos que solo ve el comprador. Si te lo da al recibir, cargalo acá y la entrega queda confirmada.
          </p>
          <FormCodigo pedidoId={v.id} />
        </section>
      )}

      {puedeInformar && !envio && (
        <section className="tarjeta mt-4 p-4">
          <h2 className="font-extrabold text-tinta">{entrega ? 'Agregar evidencia' : 'Informar entrega'}</h2>
          <p className="mt-1 text-sm text-carbon-500">
            Si el comprador no tiene el código a mano, informá la entrega con todo lo que tengas. Le avisamos para que confirme. Que el viaje figure
            como finalizado no alcanza: sumá un comprobante o una foto de la entrega.
          </p>
          <FormEntrega pedidoId={v.id} usuarioId={user.id} yaInformada={!!entrega?.informada_en} />
        </section>
      )}

      {!abierto && !entrega && v.estado === 'entregado' && (
        <div className="mt-4"><Aviso tipo="ok">Entrega confirmada el {fechaHora(v.entregado_en)}.</Aviso></div>
      )}
    </div>
  );
}
