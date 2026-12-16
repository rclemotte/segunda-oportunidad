import { notFound } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { ESTADOS_PAGO, ESTADOS_PEDIDO, envioEsVariable, nombreEnvio } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import { esMultienvios, esRetiroEnSucursal, nombreEtapaGuia } from '@/lib/multienvios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import type { Entrega } from '@/lib/entregas';
import { EntregaComprador } from './EntregaComprador';
import { Seguimiento } from '@/components/envios/Seguimiento';
import { BloqueIncidencias } from '@/components/envios/BloqueIncidencias';
import { ChatPedido, type Mensaje } from '@/components/pedidos/ChatPedido';
import { CalificarPedido } from '@/components/pedidos/CalificarPedido';
import { DevolucionComprador } from '@/components/envios/Devolucion';
import { ESTADOS_ENVIO, type Incidencia } from '@/lib/envios';
import { NOMBRE_AHORRO } from '@/components/club/TuAhorro';

export const dynamic = 'force-dynamic';

type Pedido = {
  id: string;
  estado: string;
  guia: string | null;
  guia_estado?: string | null;
  horario_comprador: string | null;
  costo_envio_informado_gs: number | null;
  subtotal_gs: number;
  envio_gs: number;
  vendedores: { alias: string } | null;
  pedido_items: { id: string; titulo: string; talle: string; foto: string | null; precio_gs: number }[];
};

export default async function DetalleCompra({ params, searchParams }: { params: { id: string }; searchParams: { nueva?: string } }) {
  const { supabase } = await requerirSesion('/cuenta');
  const { data: compra } = await supabase
    .from('compras')
    // pedidos(*): así la página no falla si todavía no se corrió la migración 0038 (guia_estado)
    .select('*, pedidos(*, vendedores(alias), pedido_items(id, titulo, talle, foto, precio_gs))')
    .eq('id', params.id)
    .maybeSingle();
  if (!compra) notFound();
  const ep = ESTADOS_PAGO[compra.estado_pago];
  const pedidos = (compra.pedidos ?? []) as Pedido[];
  const soporte = process.env.NEXT_PUBLIC_WHATSAPP_SOPORTE;
  const dir = (compra.direccion ?? {}) as Record<string, string>;
  const multi = esMultienvios(compra.metodo_envio);
  const enSucursal = esRetiroEnSucursal(compra.metodo_envio);

  // Lo que ahorró en esta compra (0045)
  const { data: ahorroRpc } = await supabase.rpc('ahorro_compra', { p_compra: compra.id });
  const ahorro = (ahorroRpc ?? {}) as Record<string, number>;
  const ahorroTipos = Object.entries(ahorro).filter(([k, v]) => k !== 'total' && Number(v) > 0);

  // Confirmación de entrega (0037): código y estado. Si la migración no corrió, no se muestra nada.
  const ids = pedidos.map((p) => p.id);
  const [{ data: codigos }, { data: entregas }] = ids.length
    ? await Promise.all([
        supabase.from('pedido_codigos').select('pedido_id, codigo').in('pedido_id', ids),
        supabase.from('entregas').select('pedido_id, estado, informada_en, entregado_declarado_en, respuesta, revision_hasta').in('pedido_id', ids),
      ])
    : [{ data: [] }, { data: [] }];
  const codigoDe = new Map(((codigos ?? []) as { pedido_id: string; codigo: string }[]).map((c) => [c.pedido_id, c.codigo]));
  const entregaDe = new Map(((entregas ?? []) as (Pick<Entrega, 'estado' | 'informada_en' | 'entregado_declarado_en' | 'respuesta' | 'revision_hasta'> & { pedido_id: string })[]).map((x) => [x.pedido_id, x]));
  const hayMigracion = codigos !== null;
  // Calificaciones que ya dejó (0073; sin la migración, no aparece la tarjeta)
  const { data: resenas, error: errResenas } = ids.length
    ? await supabase.from('resenas').select('pedido_id, estrellas, texto').in('pedido_id', ids)
    : { data: [], error: null };
  const resenaDe = new Map(((resenas ?? []) as { pedido_id: string; estrellas: number; texto: string | null }[]).map((r) => [r.pedido_id, r]));
  // Seguimiento del envío por transportadora (0039)
  const { data: envios } = ids.length
    ? await supabase.from('envios').select('pedido_id, codigo, estado, modalidad, envio_eventos(estado, tipo, nota, creado_en)').in('pedido_id', ids).eq('tipo', 'ida')
    : { data: [] };
  type EnvioComprador = { pedido_id: string; codigo: string; estado: string; modalidad: string; envio_eventos: { estado: string | null; tipo: string; nota: string | null; creado_en: string }[] };
  const envioDe = new Map(((envios ?? []) as EnvioComprador[]).map((x) => [x.pedido_id, x]));
  // Incidencias y devoluciones (0040)
  const [{ data: incs }, { data: devs }] = ids.length
    ? await Promise.all([
        supabase.from('incidencias').select('*, incidencia_eventos(actor_rol, texto, evidencias, creado_en)').in('pedido_id', ids).order('creado_en'),
        supabase.from('envios').select('id, pedido_id, codigo, estado, motivo_devolucion, datos_retorno, reembolso_gs, reembolso_estado, envio_eventos(estado, tipo, nota, creado_en)').in('pedido_id', ids).eq('tipo', 'devolucion'),
      ])
    : [{ data: [] }, { data: [] }];
  type DevComprador = { id: string; pedido_id: string; codigo: string; estado: string; motivo_devolucion: string; datos_retorno: Record<string, string>; reembolso_gs: number; reembolso_estado: string; envio_eventos: { estado: string | null; tipo: string; nota: string | null; creado_en: string }[] };
  const devDe = new Map(((devs ?? []) as DevComprador[]).map((x) => [x.pedido_id, x]));
  // Chat de cada pedido (0042)
  const [{ data: msgs, error: errChat }, abiertos] = ids.length
    ? await Promise.all([
        supabase.from('pedido_mensajes').select('id, pedido_id, rol, texto, creado_en').in('pedido_id', ids).order('creado_en'),
        Promise.all(ids.map((id) => supabase.rpc('chat_abierto', { p_pedido: id }).then((r) => [id, !!r.data] as const))),
      ])
    : [{ data: [], error: null }, [] as (readonly [string, boolean])[]];
  const chatAbierto = new Map(abiertos);
  const msgsDe = (id: string) => ((msgs ?? []) as (Mensaje & { pedido_id: string })[]).filter((m) => m.pedido_id === id);
  const incsDe = (id: string) => ((incs ?? []) as (Incidencia & { pedido_id: string })[]).filter((i) => i.pedido_id === id);

  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <Titulo titulo={`Compra #${compra.numero}`} subtitulo={fechaHora(compra.creado_en)} volver="/cuenta" />

      {searchParams.nueva && (
        <div className="tarjeta mb-4 flex flex-col items-center p-6 text-center">
          <CheckCircle2 className="h-12 w-12 text-ok" />
          <h2 className="mt-2 text-xl font-extrabold text-tinta">¡Recibimos tu pedido!</h2>
          <p className="mt-1 max-w-sm text-sm text-carbon-500">
            Tus prendas quedan reservadas. Validamos la transferencia y nuestro equipo de logística te escribe al {compra.telefono} para acordar el horario de entrega.
          </p>
        </div>
      )}

      <div className="mb-4 flex items-center justify-between">
        <span className="text-sm text-carbon-500">Estado del pago</span>
        <Etiqueta tono={ep?.tono}>{ep?.nombre}</Etiqueta>
      </div>
      {compra.estado_pago === 'rechazado' && (
        <div className="mb-4">
          <Aviso tipo="error">
            No pudimos validar tu transferencia{compra.motivo_rechazo ? `: ${compra.motivo_rechazo}` : ''}. Si creés que es un error, escribinos.
          </Aviso>
        </div>
      )}

      <div className="space-y-4">
        {pedidos.map((p) => {
          const e = ESTADOS_PEDIDO[p.estado];
          return (
            <section key={p.id} className="tarjeta p-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[12px] font-bold uppercase tracking-wide text-carbon-500">Vende {p.vendedores?.alias}</p>
                <Etiqueta tono={e?.tono}>{e?.nombre}</Etiqueta>
              </div>
              <ul className="divide-y divide-carbon/5">
                {p.pedido_items.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 py-2.5">
                    <img src={urlFoto(i.foto)} alt="" className="h-16 w-14 rounded-xl object-cover" />
                    <div className="flex-1">
                      <p className="font-bold">{i.titulo}</p>
                      <p className="text-[12px] text-carbon-500">Talle {i.talle}</p>
                    </div>
                    <p className="font-bold text-violeta">{gs(i.precio_gs)}</p>
                  </li>
                ))}
              </ul>
              {p.horario_comprador && !enSucursal && <p className="mt-2 text-sm text-carbon-500">Entrega acordada: <b>{p.horario_comprador}</b></p>}
              {p.guia && (
                <p className="mt-1 text-sm text-carbon-500">
                  {multi ? 'Guía de Multienvíos' : 'Seguimiento'}: <b>{p.guia}</b>
                  {multi && nombreEtapaGuia(p.guia_estado) && <> · {nombreEtapaGuia(p.guia_estado)}</>}
                </p>
              )}
              {enSucursal && p.guia_estado === 'en_sucursal_destino' && (
                <p className="mt-1 text-sm font-bold text-ok">¡Ya llegó! Podés retirarlo en la sucursal.</p>
              )}
              {envioDe.get(p.id) && (
                <div className="mt-3 rounded-2xl bg-fondo p-3">
                  <p className="mb-2 text-[12px] font-bold uppercase tracking-wide text-carbon-500">Seguimiento · {envioDe.get(p.id)!.codigo}</p>
                  <Seguimiento
                    estado={envioDe.get(p.id)!.estado}
                    modalidad={envioDe.get(p.id)!.modalidad}
                    eventos={[...envioDe.get(p.id)!.envio_eventos].sort((a, b) => a.creado_en.localeCompare(b.creado_en))}
                  />
                </div>
              )}
              {devDe.get(p.id) && (() => {
                const dv = devDe.get(p.id)!;
                return (
                  <div className="mt-3 rounded-2xl border-2 border-alerta/30 p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="mr-auto font-extrabold text-violeta">Devolución {dv.codigo}</p>
                      <Etiqueta tono="alerta">{ESTADOS_ENVIO[dv.estado]?.nombre}</Etiqueta>
                    </div>
                    <p className="mt-1 text-carbon-500">
                      Motivo: {dv.motivo_devolucion}.
                      {dv.reembolso_gs > 0 && <> Reembolso: <b>{gs(dv.reembolso_gs)}</b> {dv.reembolso_estado === 'hecho' ? '(ya transferido)' : '(cuando el vendedor reciba las prendas)'}.</>}
                    </p>
                    {dv.estado === 'preparando' ? (
                      <DevolucionComprador envioId={dv.id} inicial={dv.datos_retorno ?? {}} />
                    ) : (
                      <div className="mt-2">
                        <a href={`/api/etiqueta/${dv.codigo}`} target="_blank" rel="noreferrer" className="chip mb-2">Etiqueta de devolución (PDF)</a>
                        <Seguimiento estado={dv.estado} modalidad="domicilio" eventos={[...dv.envio_eventos].sort((a, b) => a.creado_en.localeCompare(b.creado_en))} />
                      </div>
                    )}
                  </div>
                );
              })()}
              {!errChat && compra.estado_pago === 'aprobado' && (
                <div className="mt-3">
                  <ChatPedido pedidoId={p.id} yo="comprador" inicial={msgsDe(p.id)} abierto={!!chatAbierto.get(p.id)} plegado={!msgsDe(p.id).length} titulo="Chat con el vendedor" />
                </div>
              )}
              {(incsDe(p.id).length > 0 || envioDe.get(p.id)) && (
                <div className="mt-3">
                  <BloqueIncidencias pedidoId={p.id} incidencias={incsDe(p.id)} puedeReportar={!!envioDe.get(p.id) && !['cancelado'].includes(p.estado) && !devDe.get(p.id)} />
                </div>
              )}
              {hayMigracion && compra.estado_pago === 'aprobado' && (
                <EntregaComprador pedidoId={p.id} estadoPedido={p.estado} codigo={codigoDe.get(p.id) ?? null} entrega={entregaDe.get(p.id) ?? null} />
              )}
              {p.estado === 'entregado' && !errResenas && (
                <CalificarPedido pedidoId={p.id} alias={p.vendedores?.alias ?? 'el vendedor'} inicial={resenaDe.get(p.id) ?? null} />
              )}
            </section>
          );
        })}
      </div>

      <section className="tarjeta mt-4 space-y-2 p-5 text-sm">
        <div className="flex justify-between"><span className="text-carbon-500">Prendas</span><span>{gs(compra.subtotal_gs + (compra.descuento_gs ?? 0))}</span></div>
        {(compra.descuento_gs ?? 0) - (compra.aporte_pasamanos_gs ?? 0) > 0 && (
          <div className="flex justify-between"><span className="text-carbon-500">Descuento de la tienda</span><span className="text-ok">−{gs(compra.descuento_gs! - (compra.aporte_pasamanos_gs ?? 0))}</span></div>
        )}
        {(compra.aporte_pasamanos_gs ?? 0) > 0 && (
          <div className="flex justify-between"><span className="text-carbon-500">Descuento extra Pasamanos</span><span className="text-ok">−{gs(compra.aporte_pasamanos_gs)}</span></div>
        )}
        <div className="flex justify-between">
          <span className="text-carbon-500">Envío · {nombreEnvio(compra.metodo_envio)}</span>
          <span>{envioEsVariable(compra.metodo_envio) ? 'Lo pagás al motorista' : gs(compra.envio_gs)}</span>
        </div>
        <div className="flex justify-between border-t border-carbon/5 pt-3 text-lg font-extrabold text-violeta"><span>Total</span><span>{gs(compra.total_gs)}</span></div>
        {Number(ahorro.total) > 0 && (
          <div className="rounded-2xl bg-ok-bg px-4 py-3 text-ok">
            <p className="font-extrabold">Ahorraste {gs(Number(ahorro.total))} en esta compra</p>
            <p className="text-[12px]">{ahorroTipos.map(([k, v]) => `${NOMBRE_AHORRO[k] ?? k} ${gs(Number(v))}`).join(' · ')}</p>
          </div>
        )}
      </section>

      {envioEsVariable(compra.metodo_envio) && (
        <div className="mt-4">
          <Aviso tipo="info">
            El costo de {nombreEnvio(compra.metodo_envio)} depende de la distancia: te lo confirmamos por WhatsApp
            {pedidos.some((p) => p.costo_envio_informado_gs) && ` (${pedidos.filter((p) => p.costo_envio_informado_gs).map((p) => gs(p.costo_envio_informado_gs)).join(' + ')})`} y se lo pagás al motorista al recibir.
          </Aviso>
        </div>
      )}

      {multi && (
        <section className="tarjeta mt-4 p-5 text-sm">
          <p className="font-extrabold text-violeta">Envío con Multienvíos, nuestro aliado de envíos</p>
          {enSucursal ? (
            <p className="mt-1 text-carbon-500">
              Lo retirás en la sucursal <b>{dir.sucursal}</b>
              {dir.sucursal_direccion && <>: {dir.sucursal_direccion}</>}
              {dir.ciudad && <> ({dir.ciudad})</>}
              {dir.sucursal_telefono && <> · Tel. {dir.sucursal_telefono}</>}. Te avisamos por WhatsApp cuando llegue.
            </p>
          ) : (
            <p className="mt-1 text-carbon-500">
              Te lo llevan a {[dir.calle, dir.barrio, dir.ciudad].filter(Boolean).join(', ')}. Coordinamos el horario por WhatsApp.
            </p>
          )}
        </section>
      )}

      {soporte && (
        <a href={`https://wa.me/${soporte}?text=${encodeURIComponent(`Hola, consulto por mi compra #${compra.numero}`)}`} target="_blank" rel="noreferrer" className="btn-secundario mt-4 w-full">
          Escribinos por WhatsApp
        </a>
      )}
    </div>
  );
}
