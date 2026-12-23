/**
 * Envíos por transportadora a todo el país. En pantalla se llama "Transportadora" a secas (Riccardo,
 * 23/12/2026); los códigos internos (multienvios_domicilio…), las sucursales y los teléfonos siguen siendo
 * los de Multienvíos, la única cargada.
 * Datos de contacto tomados de multienvios.com.py (04/12/2026). Todavía no tienen API ni rastreo
 * en línea: los retiros y entregas se piden por WhatsApp (solo mensajes de texto).
 */
export const MULTIENVIOS = {
  nombre: 'Transportadora',
  /** Consultas y coordinación de envíos */
  whatsappConsultas: '0972 719 000',
  /** Línea de Retiros: pedidos hasta las 13:00 se retiran en el día */
  whatsappRetiros: '0983 689 489',
  /** Línea de Entregas a domicilio: pedidos antes de las 10:00 entran al reparto del día */
  whatsappEntregas: '0976 393 531',
  horaCorteRetiro: '13:00',
  horaCorteEntrega: '10:00',
};

/** Formas de envío que hace la transportadora. */
export function esMultienvios(codigo: string | null | undefined) {
  return codigo === 'multienvios_domicilio' || codigo === 'multienvios_sucursal';
}

export function esRetiroEnSucursal(codigo: string | null | undefined) {
  return codigo === 'multienvios_sucursal';
}

/** Etapas de la guía, como las muestra la transportadora. */
export const ETAPAS_GUIA = [
  { estado: 'admitida', nombre: 'Admitida' },
  { estado: 'en_transito', nombre: 'En tránsito' },
  { estado: 'en_sucursal_destino', nombre: 'En sucursal de destino' },
  { estado: 'entregada', nombre: 'Entregada' },
] as const;

export function nombreEtapaGuia(estado: string | null | undefined) {
  return ETAPAS_GUIA.find((e) => e.estado === estado)?.nombre ?? null;
}

export type SucursalEnvio = {
  id: string;
  nombre: string;
  ciudad: string;
  departamento: string;
  region: string;
  direccion: string;
  telefono: string | null;
};

type Direccion = Partial<Record<string, string>> | null | undefined;

/** Dirección de entrega en una línea: la sucursal de retiro o la dirección del comprador. */
export function textoDireccion(d: Direccion) {
  if (!d) return '';
  if (d.sucursal) {
    return `Retira en sucursal ${d.sucursal}` + (d.ciudad && !d.sucursal.startsWith(d.ciudad) ? ` (${d.ciudad})` : '');
  }
  return [d.calle, d.barrio, d.ciudad, d.departamento].filter(Boolean).join(', ');
}
