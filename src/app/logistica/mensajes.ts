import { envioEsVariable, nombreEnvio } from '@/lib/catalogo';
import { diaCorto } from '@/lib/envios';
import { gs } from '@/lib/format';
import { MULTIENVIOS, esMultienvios, esRetiroEnSucursal } from '@/lib/multienvios';
import { mapaComprador, mapaVendedor, unir } from './solicitud';
import type { PedidoLogistica } from './tipos';

/**
 * Mensajes de WhatsApp de Logística al vendedor (retiro) y al comprador (entrega).
 * Llevan todos los datos cargados para que cada uno los confirme y diga en qué horario va a estar.
 * Cada parte recibe solo sus propios datos: nunca el teléfono ni la dirección de la otra.
 */

const FALTA = '(nos falta, ¿nos la pasás?)';

const limpio = (x: string | null | undefined) => (x ?? '').trim();
const saludo = (nombre: string | null | undefined) => `¡Hola${limpio(nombre) ? ` ${limpio(nombre).split(/\s+/)[0]}` : ''}! 👋`;

/** Une las líneas de un bloque sin las vacías, y los bloques con un renglón en blanco. */
const armar = (...bloques: (string | false | null | undefined)[][]) =>
  bloques
    .map((b) => b.filter(Boolean).join('\n'))
    .filter(Boolean)
    .join('\n\n');

function lineasPrendas(p: PedidoLogistica, sitio: string) {
  return p.items.flatMap((i) => [
    `👗 *${limpio(i.titulo)}* · talle ${i.talle} · ${gs(i.precio_gs)}`,
    i.prenda_id && sitio ? `${sitio}/prenda/${i.prenda_id}` : '',
  ]);
}

/** Hoy en Paraguay (yyyy-mm-dd), para no mencionar un retiro programado que ya pasó. */
function hoyParaguay() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Asuncion' });
}

export function mensajeVendedor(p: PedidoLogistica, sitio: string, retiroProgramado?: string | null) {
  const enMano = p.metodo_envio === 'entrega_en_mano';
  const envio = esMultienvios(p.metodo_envio) ? MULTIENVIOS.nombre : nombreEnvio(p.metodo_envio);
  const una = p.items.length === 1;
  const prendas = lineasPrendas(p, sitio);

  // Ya se despachó: no hay retiro que coordinar
  if (p.estado === 'en_camino' || p.estado === 'entregado') {
    return armar(
      [`${saludo(p.vendedor_nombre)} Te escribimos de logística de *Pasamanos* por tu venta de la compra *#${p.compra_numero}*, que ya ${p.estado === 'entregado' ? 'fue entregada' : 'está en camino'}.`],
      prendas,
    );
  }

  const direccion = unir([p.vendedor_direccion, p.vendedor_numero].map(limpio).filter(Boolean).join(' '), p.vendedor_barrio);
  const mapa = mapaVendedor(p);
  const retiro = retiroProgramado && retiroProgramado.slice(0, 10) >= hoyParaguay() ? diaCorto(retiroProgramado) : '';
  const horario = limpio(p.horario_vendedor) || limpio(p.vendedor_horarios);

  return armar(
    [`${saludo(p.vendedor_nombre)} Te escribimos de logística de *Pasamanos*. ¡Vendiste! 🎉 El pago de la compra *#${p.compra_numero}* ya está confirmado y queremos coordinar ${enMano ? 'la entrega' : 'el retiro'}.`],
    prendas,
    [
      `*Datos ${enMano ? 'de la entrega' : 'del retiro'}*`,
      `👤 Nombre: ${limpio(p.vendedor_nombre) || FALTA}`,
      limpio(p.vendedor_alias) && `🏪 Tienda: ${limpio(p.vendedor_alias)}`,
      `📞 Teléfono: ${limpio(p.vendedor_whatsapp)}`,
      `🏙️ Ciudad: ${unir(p.vendedor_ciudad, p.vendedor_departamento) || FALTA}`,
      `📍 Dirección: ${direccion || FALTA}`,
      limpio(p.vendedor_referencia) && `🔎 Referencia: ${limpio(p.vendedor_referencia)}`,
      `🗺️ Ubicación: ${mapa || FALTA}`,
      limpio(p.vendedor_instrucciones) && `📝 Indicaciones: ${limpio(p.vendedor_instrucciones)}`,
      `🚚 ${enMano ? 'Forma de entrega' : 'Lo retira'}: ${envio}`,
      retiro && `📅 Retiro programado: ${retiro}`,
      horario && `🕒 Horario que tenemos anotado: ${horario}`,
    ],
    [
      'Por favor respondenos:',
      '1️⃣ ¿Están bien todos los datos? Si algo cambió, pasanos el correcto.',
      `2️⃣ ¿Qué día y en qué horario vas a estar disponible para ${enMano ? 'entregar' : 'que pasemos a retirar'} el paquete?`,
      `3️⃣ ¿Ya ${una ? 'tenés la prenda lista y embalada' : 'tenés las prendas listas y embaladas'}?`,
    ],
    ['¡Gracias! 💜'],
  );
}

export function mensajeComprador(p: PedidoLogistica, sitio: string) {
  const d = p.direccion ?? {};
  const multi = esMultienvios(p.metodo_envio);
  const enSucursal = esRetiroEnSucursal(p.metodo_envio);
  const enMano = p.metodo_envio === 'entrega_en_mano';
  const variable = envioEsVariable(p.metodo_envio);
  const envio = multi ? MULTIENVIOS.nombre : nombreEnvio(p.metodo_envio);
  const prendas = lineasPrendas(p, sitio);
  const compra = `Te escribimos de logística de *Pasamanos* por tu compra *#${p.compra_numero}*`;

  if (p.estado === 'entregado') {
    return armar([`${saludo(p.comprador_nombre)} ${compra}, que figura como entregada.`], prendas);
  }

  const enCamino = p.estado === 'en_camino';
  const enDestino = enCamino && enSucursal && p.guia_estado === 'en_sucursal_destino';
  const novedad = enDestino
    ? '¡Ya llegó a la sucursal y podés retirarla! 🎉'
    : enCamino
      ? '¡Ya está en camino! 🚚'
      : `El pago está confirmado ✅ y queremos coordinar ${enSucursal ? 'el envío' : 'la entrega'}.`;

  const costo = variable
    ? p.costo_envio_informado_gs
      ? `${gs(p.costo_envio_informado_gs)}, se lo pagás al motorista`
      : 'depende de la distancia y se lo pagás al motorista al recibir'
    : '';
  const mapa = mapaComprador(d);
  const recibe = limpio(d.recibe_nombre) || limpio(p.comprador_nombre);

  const lugar = enSucursal
    ? [
        `🏢 Sucursal: ${unir(d.sucursal ? `${MULTIENVIOS.nombre} ${limpio(d.sucursal)}` : '', d.ciudad, d.departamento) || FALTA}`,
        limpio(d.sucursal_direccion) && `📍 Dirección: ${limpio(d.sucursal_direccion)}`,
        limpio(d.sucursal_telefono) && `☎️ Teléfono de la sucursal: ${limpio(d.sucursal_telefono)}`,
      ]
    : [
        `🏙️ Ciudad: ${unir(d.ciudad, d.departamento) || FALTA}`,
        `📍 Dirección: ${unir(d.calle, d.barrio) || FALTA}`,
        limpio(d.referencia) && `🔎 Referencia: ${limpio(d.referencia)}`,
        `🗺️ Ubicación: ${mapa || FALTA}`,
      ];

  const pregunta = enDestino
    ? '2️⃣ ¿Qué día y en qué horario vas a pasar a retirarla?'
    : enSucursal
      ? '2️⃣ ¿Confirmás que la retirás en esa sucursal? Te avisamos apenas llegue.'
      : '2️⃣ ¿Qué día y en qué horario vas a estar disponible para recibir el paquete?';

  return armar(
    [`${saludo(p.comprador_nombre)} ${compra}. ${novedad}`],
    prendas,
    [
      `*Datos ${enSucursal ? 'para retirar' : 'de la entrega'}*`,
      `👤 ${enSucursal ? 'Retira' : 'Recibe'}: ${recibe || FALTA}`,
      // Solo para retirar en sucursal, donde la piden
      enSucursal && limpio(d.recibe_ci) && `🪪 Cédula: ${limpio(d.recibe_ci)}`,
      `📞 Teléfono: ${limpio(d.recibe_telefono) || limpio(p.comprador_telefono)}`,
      ...lugar,
      limpio(d.observaciones) && `📝 Observaciones: ${limpio(d.observaciones)}`,
      `🚚 ${enMano ? 'Forma de entrega' : 'Envío'}: ${envio}`,
      costo && `💵 Costo del envío: ${costo}`,
      limpio(p.guia) && `🔢 ${multi ? 'Número de guía' : 'Seguimiento'}: ${limpio(p.guia)}`,
      limpio(p.horario_comprador) && !enSucursal && `🕒 Horario que tenemos anotado: ${limpio(p.horario_comprador)}`,
    ],
    ['Por favor respondenos:', '1️⃣ ¿Están bien todos los datos? Si algo cambió, pasanos el correcto.', pregunta],
    ['¡Gracias! 💜'],
  );
}
