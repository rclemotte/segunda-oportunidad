import Link from 'next/link';
import { Boxes } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fecha, fechaHora, gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { ESTADOS_ENVIO_LOTE, ESTADOS_PEDIDO_LOTE, MODALIDADES_COMPRA, TIPOS_RECLAMO_LOTE, nombreLogistica, type PedidoLote } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { CuentaRegresiva } from '@/components/CuentaRegresiva';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { ProgresoColectiva } from '@/components/lotes/ProgresoColectiva';
import { Pagar } from './Pagar';
import { Recepcion } from './Recepcion';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis pedidos de lotes' };

export default async function PedidosLoteComprador({ searchParams }: { searchParams: { nuevo?: string } }) {
  const { supabase, user } = await requerirSesion('/mayoristas/lotes/pedidos');
  const { data } = await supabase.rpc('mis_pedidos_lote');
  const pedidos = (data ?? []) as PedidoLote[];
  const cuenta = [
    ['Banco', process.env.TRANSFERENCIA_BANCO],
    ['Titular', process.env.TRANSFERENCIA_TITULAR],
    ['Cuenta', process.env.TRANSFERENCIA_CUENTA],
    ['CI / RUC', process.env.TRANSFERENCIA_DOCUMENTO],
    ['Alias', process.env.TRANSFERENCIA_ALIAS],
  ].filter(([, v]) => v);

  return (
    <div className="contenedor max-w-4xl pt-4 md:pt-8">
      <Titulo titulo="Mis pedidos de lotes" volver="/mayoristas/lotes" />
      {searchParams.nuevo && <div className="mb-4"><Aviso tipo="ok">¡Listo! {pedidos.find((p) => p.id === searchParams.nuevo)?.estado === 'anotado' ? 'Ya estás anotado en la compra colectiva. Te avisamos cuando haya que pagar.' : 'Reservamos las unidades para vos.'}</Aviso></div>}
      {pedidos.length ? (
        <div className="space-y-3">
          {pedidos.map((p) => {
            const est = ESTADOS_PEDIDO_LOTE[p.estado];
            return (
              <article key={p.id} className="tarjeta space-y-3 p-4 text-sm">
                <div className="flex gap-3">
                  <img src={urlFoto(p.lotes?.fotos?.[0])} alt="" className="h-20 w-16 shrink-0 rounded-xl bg-lavanda object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="font-bold text-violeta">Pedido #{p.numero} · {p.lotes?.nombre}</p>
                      <Etiqueta tono={est.tono}>{est.nombre}</Etiqueta>
                    </div>
                    <p className="text-carbon-500">
                      {MODALIDADES_COMPRA[p.modalidad]?.nombre} · {p.unidades} unidades · {nombreLogistica(p.envio_modalidad)} · {fechaHora(p.creado_en)}
                    </p>
                    <p>
                      Mercadería {gs(p.precio_gs)} · Envío {p.envio_gs != null ? gs(p.envio_gs) : 'a cotizar'} ·{' '}
                      <b className="text-violeta">Total {p.total_gs != null ? gs(p.total_gs) : 'a confirmar'}</b>
                    </p>
                  </div>
                </div>
                <details>
                  <summary className="cursor-pointer text-[13px] font-bold text-violeta">Qué incluye</summary>
                  <ul className="mt-1 max-h-48 overflow-y-auto text-[13px]">{p.pedido_lote_items?.map((l, i) => <li key={i}>{l.cantidad} × {l.descripcion}</li>)}</ul>
                </details>
                {p.colectiva && ['anotado', 'cotizando_envio', 'esperando_pago', 'pago_en_revision', 'pagado'].includes(p.estado) && p.colectiva.estado !== 'confirmada' && (
                  <ProgresoColectiva c={p.colectiva} compacto />
                )}
                {p.estado === 'anotado' && p.colectiva && (
                  <div className="space-y-2 rounded-2xl bg-fondo p-3">
                    <p>
                      Estás anotado con <b>{p.unidades} unidades</b>. Todavía no pagás nada: cuando la compra llegue a {p.colectiva.objetivo.toLocaleString('es-PY')} unidades
                      te avisamos y tenés {p.colectiva.horas_pago} horas para pagar{p.total_gs != null ? <> <b>{gs(p.total_gs)}</b></> : ''}.
                      {p.colectiva.cierre ? ` Si no se llega antes del ${fecha(p.colectiva.cierre)}, se cierra sin costo.` : ''}
                    </p>
                    <Pagar pedidoId={p.id} usuarioId={user.id} puedePagar={false} textoCancelar="Bajarme de la compra colectiva" />
                  </div>
                )}
                {p.motivo && ['esperando_pago', 'cancelado', 'vencido', 'a_reintegrar'].includes(p.estado) && <Aviso tipo={p.estado === 'esperando_pago' ? 'error' : 'info'}>{p.motivo}</Aviso>}
                {p.estado === 'cotizando_envio' && <Aviso tipo="info">Estamos cotizando el envío. Te avisamos con el total para que pagues.</Aviso>}
                {p.estado === 'esperando_pago' && (
                  <div className="space-y-3 rounded-2xl bg-fondo p-3">
                    {p.reservado_hasta && <CuentaRegresiva hasta={p.reservado_hasta} texto="Tu reserva vence en" />}
                    <p>Transferí <b>{gs(p.total_gs)}</b> y adjuntá el comprobante:</p>
                    {cuenta.length > 0 && (
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-[13px]">
                        {cuenta.map(([k, v]) => (
                          <div key={k} className="contents"><dt className="text-carbon-500">{k}</dt><dd className="font-bold">{v}</dd></div>
                        ))}
                      </dl>
                    )}
                    <Pagar pedidoId={p.id} usuarioId={user.id} puedePagar />
                  </div>
                )}
                {p.estado === 'cotizando_envio' && <Pagar pedidoId={p.id} usuarioId={user.id} puedePagar={false} />}
                {p.estado === 'pago_en_revision' && <Aviso tipo="info">Recibimos tu comprobante. Lo validamos y avisamos al proveedor para que prepare tu pedido.</Aviso>}
                {p.estado === 'pagado' && p.confirmado === false && (
                  <Aviso tipo="info">Pago confirmado. Cuando lo pagado entre todos llegue al objetivo, avisamos al proveedor. Si no se llega, te devolvemos el dinero.</Aviso>
                )}
                {p.estado === 'pagado' && p.confirmado !== false && !p.envio && <Aviso tipo="ok">Pago confirmado. El proveedor está preparando tu pedido y te avisamos cuando salga.</Aviso>}
                {p.estado === 'pagado' && p.envio && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-carbon/10 p-3">
                    <div>
                      <p className="font-bold">Envío {p.envio.codigo}{p.envio.guia ? ` · guía ${p.envio.guia}` : ''}</p>
                      <p className="text-[13px] text-carbon-500">
                        {p.envio.estado === 'preparando' ? 'El proveedor está preparando tu pedido.'
                          : p.envio.estado === 'listo' ? `Preparado. Lo retiran del depósito el ${p.envio.retiro_fecha ? fecha(p.envio.retiro_fecha) : 'próximo día hábil'}.`
                          : p.envio.estado === 'entregado' && p.envio.entregado_en ? `Entregado el ${fechaHora(p.envio.entregado_en)}`
                          : `${p.envio.transportadora ?? 'Pasamanos'} · ${p.envio.paquetes ?? 1} paquete(s).`}
                      </p>
                    </div>
                    <Etiqueta tono={ESTADOS_ENVIO_LOTE[p.envio.estado].tono}>{ESTADOS_ENVIO_LOTE[p.envio.estado].nombre}</Etiqueta>
                  </div>
                )}
                {p.estado === 'pagado' && p.envio && !['preparando', 'listo', 'cancelado'].includes(p.envio.estado) && (!p.recepcion || p.recepcion === 'pendiente') && (
                  <Recepcion pedidoId={p.id} entregado={p.envio.estado === 'entregado'} usuarioId={user.id} unidades={p.unidades} />
                )}
                {p.recepcion === 'conforme' && <Aviso tipo="ok">Confirmaste que lo recibiste{p.recepcion_en ? ` el ${fecha(p.recepcion_en)}` : ''}. ¡Gracias!</Aviso>}
                {p.recepcion === 'reclamo' && !p.reclamo && <Aviso tipo="alerta">Recibimos tu reclamo: {p.recepcion_nota}. Te contactamos para resolverlo.</Aviso>}
                {p.reclamo && ['abierta', 'en_gestion'].includes(p.reclamo.estado) && (
                  <Aviso tipo="alerta">
                    Reclamo #{p.reclamo.numero} ({TIPOS_RECLAMO_LOTE[p.reclamo.tipo] ?? 'problema'}): {p.reclamo.estado === 'en_gestion' ? 'lo estamos gestionando' : 'lo recibimos'}. Te contactamos por WhatsApp para resolverlo.
                  </Aviso>
                )}
                {p.reclamo && p.reclamo.estado === 'resuelta' && (
                  <Aviso tipo="ok">
                    Reclamo #{p.reclamo.numero} resuelto: {p.reclamo.resolucion}
                    {Number(p.reclamo.compensacion_gs) > 0 ? ` Te devolvemos ${gs(p.reclamo.compensacion_gs!)}.` : ''}
                  </Aviso>
                )}
                {p.reclamo && p.reclamo.estado === 'descartada' && <Aviso tipo="info">Reclamo #{p.reclamo.numero} cerrado: {p.reclamo.resolucion}</Aviso>}
                {p.estado === 'reintegrado' && (
                  <Aviso tipo="ok">Te devolvimos {gs(p.total_gs ?? p.precio_gs)}{p.reintegrado_en ? ` el ${fecha(p.reintegrado_en)}` : ''}.{p.reintegro_nota ? ` ${p.reintegro_nota}` : ''}</Aviso>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <Vacio icono={Boxes} titulo="Todavía no compraste lotes" accion={{ href: '/mayoristas/lotes', label: 'Ver lotes disponibles' }} />
      )}
      <p className="mt-6 text-center text-[13px]"><Link href="/mayoristas/lotes" className="font-bold text-violeta">Ver más lotes →</Link></p>
    </div>
  );
}
