import { linkMapa } from '@/lib/envios';
import { esRetiroEnSucursal } from '@/lib/multienvios';
import type { PedidoLogistica } from './tipos';

/**
 * Solicitudes a la transportadora armadas con los mismos campos y en el mismo orden que sus formularios
 * en línea ("Pasamos a buscar tu encomienda" y "Te llevamos tu paquete hasta tu puerta").
 * La transportadora pide expresamente no escribir el número de cédula en la solicitud: no se incluye.
 */
export type CampoSolicitud = {
  etiqueta: string;
  valor: string;
  obligatorio: boolean;
  /** Qué mostrar mientras el campo está vacío (en vez de "Falta" o "—") */
  pendiente?: string;
};

export const unir = (...xs: (string | null | undefined)[]) => xs.map((x) => (x ?? '').trim()).filter(Boolean).join(', ');

export function mapaVendedor(p: PedidoLogistica) {
  if (p.vendedor_lat != null && p.vendedor_lng != null) return linkMapa(Number(p.vendedor_lat), Number(p.vendedor_lng));
  return p.vendedor_ubicacion && /^https?:\/\//i.test(p.vendedor_ubicacion) ? p.vendedor_ubicacion : '';
}

export function mapaComprador(d: PedidoLogistica['direccion']) {
  return d.ubicacion && /^https?:\/\//i.test(d.ubicacion) ? d.ubicacion : '';
}

/** Retiro a domicilio: lo que la transportadora pide para buscar el paquete en la casa del vendedor. */
export function solicitudRetiro(p: PedidoLogistica): CampoSolicitud[] {
  const d = p.direccion ?? {};
  const enSucursal = esRetiroEnSucursal(p.metodo_envio);
  const calle = unir([p.vendedor_direccion, p.vendedor_numero].map((x) => (x ?? '').trim()).filter(Boolean).join(' '), p.vendedor_barrio);
  const destino = enSucursal ? unir(d.ciudad, d.sucursal ? `sucursal ${d.sucursal}` : '') : unir(d.ciudad, d.departamento);
  const prendas = p.items.length === 1 ? '1 prenda' : `${p.items.length} prendas`;
  return [
    { etiqueta: 'Nombre y apellido', valor: (p.vendedor_nombre ?? '').trim(), obligatorio: true },
    { etiqueta: 'Teléfono (WhatsApp)', valor: (p.vendedor_whatsapp ?? '').trim(), obligatorio: true },
    { etiqueta: 'Ciudad / zona del retiro', valor: unir(p.vendedor_ciudad, p.vendedor_departamento), obligatorio: true },
    { etiqueta: 'Dirección del retiro', valor: calle, obligatorio: true },
    { etiqueta: 'Referencia', valor: (p.vendedor_referencia ?? '').trim(), obligatorio: false },
    { etiqueta: 'Ubicación del domicilio', valor: mapaVendedor(p), obligatorio: true },
    { etiqueta: '¿Hacia dónde va el envío?', valor: destino, obligatorio: false },
    {
      etiqueta: 'Observaciones',
      valor: unir(
        `${prendas} de Pasamanos, compra #${p.compra_numero}`,
        p.horario_vendedor ? `retirar ${p.horario_vendedor}` : p.vendedor_horarios ? `horario ${p.vendedor_horarios}` : '',
        p.vendedor_instrucciones,
      ),
      obligatorio: false,
    },
  ];
}

/**
 * Entrega a domicilio: lo que la transportadora pide para llevar el paquete a la casa del comprador.
 * En el paso 3 la guía todavía no existe: se pasa la que Logística va escribiendo y no se marca como faltante.
 */
export function solicitudEntrega(p: PedidoLogistica, guiaEnCurso?: string): CampoSolicitud[] {
  const d = p.direccion ?? {};
  const generando = guiaEnCurso !== undefined;
  return [
    {
      etiqueta: 'Número de guía',
      valor: (generando ? guiaEnCurso : p.guia ?? '').trim(),
      obligatorio: !generando,
      pendiente: generando ? 'Se completa cuando escribas abajo la guía que te da la transportadora' : undefined,
    },
    { etiqueta: 'Nombre de quien recibe', valor: (d.recibe_nombre || p.comprador_nombre || '').trim(), obligatorio: true },
    { etiqueta: 'Teléfono (WhatsApp)', valor: (d.recibe_telefono || p.comprador_telefono || '').trim(), obligatorio: true },
    { etiqueta: 'Ciudad / zona de la entrega', valor: unir(d.ciudad, d.departamento), obligatorio: true },
    { etiqueta: 'Dirección de la entrega', valor: unir(d.calle, d.barrio), obligatorio: true },
    { etiqueta: 'Referencia', valor: (d.referencia ?? '').trim(), obligatorio: false },
    { etiqueta: 'Ubicación del domicilio', valor: mapaComprador(d), obligatorio: true },
    { etiqueta: 'Observaciones', valor: unir(p.horario_comprador ? `recibe ${p.horario_comprador}` : '', d.observaciones), obligatorio: false },
  ];
}

export function faltantes(campos: CampoSolicitud[]) {
  return campos.filter((c) => c.obligatorio && !c.valor).map((c) => c.etiqueta);
}

/** Texto para WhatsApp o para pegar: un campo por línea, sin los vacíos. */
export function textoSolicitud(titulo: string, campos: CampoSolicitud[]) {
  return [titulo, ...campos.filter((c) => c.valor).map((c) => `${c.etiqueta.replace(/^¿|\?$/g, '')}: ${c.valor}`)].join('\n');
}
