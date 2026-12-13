'use client';

import { ChatPedido, type Mensaje } from '@/components/pedidos/ChatPedido';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Clock, MapPin, MessageCircle, Store, Truck, User } from 'lucide-react';
import { ESTADOS_PEDIDO, PASOS_LOGISTICA, envioEsVariable, nombreEnvio } from '@/lib/catalogo';
import { fechaHora, gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { linkWhatsapp } from '@/lib/whatsapp';
import { diaCorto, nombreEstadoEnvio } from '@/lib/envios';
import { ETAPAS_GUIA, MULTIENVIOS, esMultienvios, esRetiroEnSucursal, nombreEtapaGuia, textoDireccion } from '@/lib/multienvios';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Semaforo } from '@/components/Semaforo';
import { aprobarEntrega, envioGenerado, etapaGuia, guardarNota, horarioComprador, horarioVendedor } from './actions';
import type { PedidoLogistica } from './tipos';
import { BloqueEntrega } from './BloqueEntrega';

export function TarjetaLogistica({
  pedido: p,
  firmados = {},
  sitio = '',
  envioTr = null,
  mensajes = [],
}: {
  pedido: PedidoLogistica;
  firmados?: Record<string, string>;
  sitio?: string;
  /** Envío por el panel de la transportadora (0039) */
  envioTr?: { codigo: string; estado: string; retiro_programado_para: string | null } | null;
  mensajes?: Mensaje[];
}) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [texto, setTexto] = useState('');
  const [costo, setCosto] = useState(p.costo_envio_informado_gs ? String(p.costo_envio_informado_gs) : '');
  const [nota, setNota] = useState(p.nota_logistica ?? '');
  const [error, setError] = useState('');

  const e = ESTADOS_PEDIDO[p.estado];
  const indice = PASOS_LOGISTICA.findIndex((x) => x.estado === p.estado);
  const variable = envioEsVariable(p.metodo_envio);
  const multi = esMultienvios(p.metodo_envio);
  const enSucursal = esRetiroEnSucursal(p.metodo_envio);
  const envio = nombreEnvio(p.metodo_envio);
  // En los mensajes alcanza con "Multienvíos" (sin "a domicilio" / "retiro en sucursal")
  const envioMsj = multi ? MULTIENVIOS.nombre : envio;
  const prendas = p.items.map((i) => `${i.titulo} (talle ${i.talle})`).join(', ');
  const d = p.direccion ?? {};
  const direccion = textoDireccion(d);
  const etapa = nombreEtapaGuia(p.guia_estado);
  // Quién recibe o retira (lo pide el checkout para Multienvíos) y su ubicación en el mapa
  const recibeNombre = d.recibe_nombre || p.comprador_nombre;
  const recibeTel = d.recibe_telefono || p.comprador_telefono;
  const mapaVendedor = p.vendedor_ubicacion && /^https?:\/\//i.test(p.vendedor_ubicacion) ? p.vendedor_ubicacion : null;
  const mapa = d.ubicacion && /^https?:\/\//i.test(d.ubicacion) ? d.ubicacion : null;
  const enCurso = indice >= 0;

  const msjVendedor =
    p.estado === 'coordinar_vendedor'
      ? `Hola ${p.vendedor_nombre?.split(' ')[0] ?? ''}! Te escribo de logística de Pasamanos. Vendiste: ${prendas} (compra #${p.compra_numero}). ¿En qué horario podemos pasar a retirar el paquete? Lo retira ${envioMsj}.`
      : `Hola! Te escribo de logística de Pasamanos por tu venta #${p.compra_numero} (${prendas}).`;
  const msjComprador =
    p.estado === 'coordinar_comprador'
      ? enSucursal
        ? `Hola ${p.comprador_nombre.split(' ')[0]}! Te escribo de logística de Pasamanos. Tu compra #${p.compra_numero} (${prendas}) ya está confirmada. Va por Multienvíos a la sucursal ${d.sucursal}${d.sucursal_direccion ? ` (${d.sucursal_direccion})` : ''}. ¿Confirmás que la retirás ahí? Te avisamos cuando llegue.`
        : `Hola ${p.comprador_nombre.split(' ')[0]}! Te escribo de logística de Pasamanos. Tu compra #${p.compra_numero} (${prendas}) ya está confirmada. ¿En qué horario podés recibirla en ${direccion}? Va por ${envioMsj}.` +
          (variable ? ' El costo del envío depende de la distancia y se lo pagás al motorista al recibir.' : '')
      : p.estado === 'en_camino'
        ? enSucursal && p.guia_estado === 'en_sucursal_destino'
          ? `Hola! Tu compra #${p.compra_numero} ya está en la sucursal Multienvíos ${d.sucursal}${d.sucursal_direccion ? ` (${d.sucursal_direccion})` : ''}. Ya podés retirarla` +
            (p.guia ? ` con la guía ${p.guia}.` : '.')
          : `Hola! Tu compra #${p.compra_numero} ya salió por ${envioMsj}.` +
            (p.guia ? ` ${multi ? 'Número de guía' : 'Seguimiento'}: ${p.guia}.` : '') +
            (variable && p.costo_envio_informado_gs ? ` El envío cuesta ${gs(p.costo_envio_informado_gs)} y se lo pagás al motorista.` : '')
        : `Hola! Te escribo de logística de Pasamanos por tu compra #${p.compra_numero}.`;
  const wVendedor = linkWhatsapp(p.vendedor_whatsapp, msjVendedor);
  const wComprador = linkWhatsapp(p.comprador_telefono, msjComprador);

  // Pedidos a Multienvíos por WhatsApp (todavía no tienen API)
  const destino = enSucursal ? `sucursal ${d.sucursal ?? ''} (${d.ciudad ?? ''})` : [d.ciudad, d.departamento].filter(Boolean).join(', ');
  const wRetiro = multi
    ? linkWhatsapp(
        MULTIENVIOS.whatsappRetiros,
        [
          'Hola! Somos Pasamanos (pasamanos.com.py). Queremos pedir un retiro a domicilio.',
          `Nombre: ${p.vendedor_nombre ?? p.vendedor_alias}`,
          `WhatsApp: ${p.vendedor_whatsapp ?? ''}`,
          `Ciudad / zona: ${[p.vendedor_ciudad, p.vendedor_departamento].filter(Boolean).join(', ')}`,
          `Dirección: ${p.vendedor_direccion ?? ''}`,
          p.vendedor_referencia ? `Referencia: ${p.vendedor_referencia}` : '',
          mapaVendedor ? `Ubicación: ${mapaVendedor}` : '',
          `Horario: ${p.horario_vendedor ?? ''}`,
          `Destino: ${destino}`,
          `Destinatario: ${recibeNombre}${d.recibe_ci ? ` (CI ${d.recibe_ci})` : ''} · ${recibeTel}`,
          `Notas: ${p.items.length} ${p.items.length === 1 ? 'prenda' : 'prendas'}, compra #${p.compra_numero}`,
        ].filter(Boolean).join('\n'),
      )
    : null;
  const wEntrega =
    multi && !enSucursal
      ? linkWhatsapp(
          MULTIENVIOS.whatsappEntregas,
          [
            'Hola! Somos Pasamanos (pasamanos.com.py). Queremos pedir una entrega a domicilio.',
            `Guía: ${p.guia ?? ''}`,
            `Recibe: ${recibeNombre}${d.recibe_ci ? ` (CI ${d.recibe_ci})` : ''}`,
            `WhatsApp: ${recibeTel}`,
            `Ciudad / zona: ${[d.ciudad, d.departamento].filter(Boolean).join(', ')}`,
            `Dirección: ${[d.calle, d.barrio].filter(Boolean).join(', ')}`,
            d.referencia ? `Referencia: ${d.referencia}` : '',
            mapa ? `Ubicación: ${mapa}` : '',
            p.horario_comprador ? `Horario: ${p.horario_comprador}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        )
      : null;

  function correr(fn: () => Promise<{ error?: string }>) {
    setError('');
    start(async () => {
      const r = await fn();
      if (r.error) setError(r.error);
      else setTexto('');
      router.refresh();
    });
  }

  return (
    <article className="tarjeta p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-extrabold text-tinta">
          Compra #{p.compra_numero} · {envio}
        </h2>
        <Etiqueta tono={e?.tono}>{e?.nombre ?? p.estado}</Etiqueta>
        {enCurso && !envioTr && <Semaforo desde={p.estado_desde} />}
      </div>

      {envioTr && (
        <p className="mt-2 rounded-xl bg-lavanda px-3 py-2 text-sm text-violeta">
          <b>Automático por el panel de Multienvíos</b> · {envioTr.codigo} · {nombreEstadoEnvio(envioTr.estado)}
          {envioTr.retiro_programado_para && <> · retiro {diaCorto(envioTr.retiro_programado_para)}</>}.{' '}
          {envioTr.estado === 'preparando' ? 'Esperando que el vendedor marque "Paquete listo".' : 'No hace falta coordinar por WhatsApp.'}{' '}
          <a href={`/transportadora?q=${envioTr.codigo}`} className="font-bold underline">Ver en el panel</a>
        </p>
      )}

      {enCurso && (
        <ol className="mt-3 grid grid-cols-4 gap-1.5 text-[11px] font-bold">
          {PASOS_LOGISTICA.map((x, i) => (
            <li key={x.estado} className="flex flex-col gap-1">
              <span className={`h-1.5 rounded-full ${i < indice ? 'bg-ok' : i === indice ? 'bg-violeta' : 'bg-violeta/15'}`} />
              <span className={i === indice ? 'text-violeta' : 'text-carbon-500'}>{i + 1}. {x.nombre}</span>
            </li>
          ))}
        </ol>
      )}

      <ul className="mt-3 flex flex-wrap gap-2">
        {p.items.map((i, n) => (
          <li key={n} className="flex items-center gap-2 rounded-xl bg-fondo p-1.5 pr-3 text-sm">
            <img src={urlFoto(i.foto)} alt="" className="h-10 w-8 rounded-lg object-cover" />
            <span>
              <span className="block font-semibold leading-tight">{i.titulo}</span>
              <span className="text-[12px] text-carbon-500">Talle {i.talle} · {gs(i.precio_gs)}</span>
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-4 grid gap-3 text-sm md:grid-cols-2">
        <div className={`rounded-2xl border-2 p-3 ${p.estado === 'coordinar_vendedor' ? 'border-violeta' : 'border-carbon/10'}`}>
          <p className="flex items-center gap-1.5 text-[12px] font-bold uppercase text-carbon-500"><Store className="h-4 w-4" /> Vendedor · retiro</p>
          <p className="mt-1 font-bold">{p.vendedor_alias} <span className="font-normal text-carbon-500">({p.vendedor_nombre ?? 'sin nombre'})</span></p>
          <p className="text-carbon-500">{[p.vendedor_ciudad, p.vendedor_departamento].filter(Boolean).join(', ')}</p>
          {p.vendedor_direccion ? (
            <p className="flex items-start gap-1 text-carbon-500">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {p.vendedor_direccion}
              {p.vendedor_referencia && ` (Ref: ${p.vendedor_referencia})`}
            </p>
          ) : (
            <p className="text-[12px] text-error">Sin dirección de retiro cargada</p>
          )}
          {mapaVendedor && (
            <a href={mapaVendedor} target="_blank" rel="noreferrer" className="font-bold text-violeta underline">
              Ver ubicación del vendedor
            </a>
          )}
          {p.horario_vendedor && <p className="mt-1 flex items-center gap-1"><Clock className="h-4 w-4 text-violeta" /> {p.horario_vendedor}</p>}
          {wVendedor ? (
            <a href={wVendedor} target="_blank" rel="noreferrer" className="btn-secundario mt-2 h-10 w-full text-sm">
              <MessageCircle className="h-4 w-4" /> WhatsApp al vendedor
            </a>
          ) : (
            <p className="mt-2 text-error">El vendedor no cargó su WhatsApp</p>
          )}
        </div>
        <div className={`rounded-2xl border-2 p-3 ${p.estado === 'coordinar_comprador' ? 'border-violeta' : 'border-carbon/10'}`}>
          <p className="flex items-center gap-1.5 text-[12px] font-bold uppercase text-carbon-500">
            <User className="h-4 w-4" /> Comprador · {enSucursal ? 'retira en sucursal' : 'entrega'}
          </p>
          <p className="mt-1 font-bold">{p.comprador_nombre}</p>
          <p className="flex items-start gap-1 text-carbon-500"><MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {direccion || 'Sin dirección'}</p>
          {enSucursal && d.sucursal_direccion && <p className="text-carbon-500">{d.sucursal_direccion}</p>}
          {!enSucursal && d.referencia && <p className="text-carbon-500">Ref: {d.referencia}</p>}
          {mapa && (
            <a href={mapa} target="_blank" rel="noreferrer" className="font-bold text-violeta underline">
              Ver ubicación en el mapa
            </a>
          )}
          {multi && d.recibe_ci && (
            <p className="mt-1 text-carbon-500">
              {enSucursal ? 'Retira' : 'Recibe'}: <b className="text-carbon">{recibeNombre}</b> · CI {d.recibe_ci} · {recibeTel}
            </p>
          )}
          {p.horario_comprador && <p className="mt-1 flex items-center gap-1"><Clock className="h-4 w-4 text-violeta" /> {p.horario_comprador}</p>}
          {wComprador && (
            <a href={wComprador} target="_blank" rel="noreferrer" className="btn-secundario mt-2 h-10 w-full text-sm">
              <MessageCircle className="h-4 w-4" /> WhatsApp al comprador
            </a>
          )}
        </div>
      </div>

      <p className="mt-3 text-[12px] text-carbon-500">
        Pagado el {fechaHora(p.creado_en)} · envío {variable ? (p.costo_envio_informado_gs ? `${gs(p.costo_envio_informado_gs)} (lo paga el comprador al motorista)` : 'a cobrar por el motorista') : gs(p.envio_gs)}
        {p.guia && ` · ${multi ? 'guía' : 'seguimiento'}: ${p.guia}`}
        {etapa && ` · ${etapa}`}
      </p>

      {enCurso && (
        <div className="mt-4 rounded-2xl bg-lavanda/50 p-3">
          {p.estado === 'coordinar_vendedor' && (
            <Paso
              titulo="1. Preguntale al vendedor a qué hora se puede retirar"
              placeholder="Ej. hoy de 14 a 17 h"
              valor={texto}
              onChange={setTexto}
              boton="Guardar horario"
              pendiente={pendiente}
              onClick={() => correr(() => horarioVendedor(p.id, texto))}
            />
          )}
          {p.estado === 'coordinar_comprador' && (
            <Paso
              titulo={enSucursal ? `2. Confirmá con el comprador que retira en la sucursal ${d.sucursal ?? ''}` : '2. Preguntale al comprador a qué hora puede recibir'}
              placeholder={enSucursal ? 'Ej. confirmó, retira en la sucursal' : 'Ej. hoy después de las 18 h'}
              valor={texto}
              onChange={setTexto}
              boton={enSucursal ? 'Confirmado' : 'Guardar horario'}
              pendiente={pendiente}
              onClick={() => correr(() => horarioComprador(p.id, texto))}
            />
          )}
          {p.estado === 'generar_envio' && (
            <div className="space-y-2">
              <p className="text-sm font-bold text-violeta">
                3. Generá el pedido en {envioMsj}: retiro {p.horario_vendedor}, {enSucursal ? `destino sucursal ${d.sucursal ?? ''}` : `entrega ${p.horario_comprador}`}
              </p>
              {wRetiro && (
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-carbon-500">
                  <a href={wRetiro} target="_blank" rel="noreferrer" className="btn-secundario h-10 px-3 text-sm">
                    <Truck className="h-4 w-4" /> Pedir retiro a Multienvíos
                  </a>
                  <span>{p.vendedor_direccion ? '' : 'Completá la dirección del vendedor. '}Lo pedido hasta las {MULTIENVIOS.horaCorteRetiro} se retira en el día.</span>
                </div>
              )}
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  className="campo h-11 flex-1"
                  placeholder={variable ? 'Link de seguimiento o código del viaje' : multi ? 'Número de guía de Multienvíos' : 'Número de guía de la transportadora'}
                  value={texto}
                  onChange={(ev) => setTexto(ev.target.value)}
                />
                {variable && (
                  <input
                    className="campo h-11 sm:w-44"
                    placeholder="Costo (Gs.)"
                    inputMode="numeric"
                    value={costo}
                    onChange={(ev) => setCosto(ev.target.value.replace(/\D/g, ''))}
                  />
                )}
                <button
                  className="btn-primario h-11 px-4 text-sm"
                  disabled={pendiente}
                  onClick={() => correr(() => envioGenerado(p.id, texto, costo ? Number(costo) : null))}
                >
                  {pendiente ? '…' : 'Envío generado'}
                </button>
              </div>
            </div>
          )}
          {p.estado === 'en_camino' && multi && (
            <div className="mb-3 space-y-2">
              <p className="text-sm font-bold text-violeta">¿En qué etapa está la guía?</p>
              <div className="flex flex-wrap gap-1.5">
                {ETAPAS_GUIA.map((x) => (
                  <button
                    key={x.estado}
                    type="button"
                    disabled={pendiente}
                    onClick={() => correr(() => etapaGuia(p.id, x.estado))}
                    className={`rounded-full border-2 px-3 py-1 text-[12px] font-bold ${p.guia_estado === x.estado ? 'border-violeta bg-violeta text-white' : 'border-violeta/20 text-violeta'}`}
                  >
                    {x.nombre}
                  </button>
                ))}
              </div>
              {wEntrega && p.guia_estado === 'en_sucursal_destino' && (
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-carbon-500">
                  <a href={wEntrega} target="_blank" rel="noreferrer" className="btn-secundario h-10 px-3 text-sm">
                    <Truck className="h-4 w-4" /> Pedir entrega a domicilio
                  </a>
                  <span>Lo pedido antes de las {MULTIENVIOS.horaCorteEntrega} entra al reparto del día.</span>
                </div>
              )}
              {enSucursal && p.guia_estado === 'en_sucursal_destino' && (
                <p className="text-[12px] text-carbon-500">Avisale al comprador que ya puede retirarlo (botón WhatsApp al comprador).</p>
              )}
            </div>
          )}
          {p.estado === 'en_camino' && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto text-sm font-bold text-violeta">4. Cuando el comprador lo reciba, aprobá la entrega (o esperá que lo confirme él, con el código o con la evidencia)</p>
              <button
                className="btn-acento h-11 px-4 text-sm"
                disabled={pendiente}
                onClick={() => {
                  if (!confirm('¿El comprador recibió el pedido? Se cierra el pedido y se libera el saldo del vendedor.')) return;
                  correr(() => aprobarEntrega(p.id));
                }}
              >
                <Check className="h-4 w-4" /> {pendiente ? '…' : 'Aprobar entrega'}
              </button>
            </div>
          )}
          {error && <p className="mt-2 text-sm text-error">{error}</p>}
        </div>
      )}

      {(p.entrega || (p.estado === 'en_camino' && p.entrega !== undefined)) && <BloqueEntrega pedido={p} firmados={firmados} sitio={sitio} />}

      {enCurso && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-bold text-carbon-500">{p.nota_logistica ? 'Nota: ' + p.nota_logistica : 'Agregar nota interna'}</summary>
          <div className="mt-2 flex gap-2">
            <input className="campo h-10 flex-1" value={nota} onChange={(ev) => setNota(ev.target.value)} placeholder="Solo la ve el equipo" />
            <button className="btn-secundario h-10 px-3 text-sm" disabled={pendiente} onClick={() => correr(() => guardarNota(p.id, nota))}>
              Guardar
            </button>
          </div>
        </details>
      )}
      <div className="mt-3">
        <ChatPedido pedidoId={p.id} yo="pasamanos" inicial={mensajes} abierto plegado titulo="Chat comprador ↔ vendedor" />
      </div>
    </article>
  );
}

function Paso({
  titulo,
  placeholder,
  valor,
  onChange,
  boton,
  pendiente,
  onClick,
}: {
  titulo: string;
  placeholder: string;
  valor: string;
  onChange: (v: string) => void;
  boton: string;
  pendiente: boolean;
  onClick: () => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-bold text-violeta">{titulo}</p>
      <div className="flex gap-2">
        <input className="campo h-11 flex-1" placeholder={placeholder} value={valor} onChange={(ev) => onChange(ev.target.value)} />
        <button className="btn-primario h-11 px-4 text-sm" disabled={pendiente || !valor.trim()} onClick={onClick}>
          {pendiente ? '…' : boton}
        </button>
      </div>
    </div>
  );
}
