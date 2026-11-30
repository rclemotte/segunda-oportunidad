// Valores fijos del catálogo. Las categorías también están en la tabla `categorias`.

export const CATEGORIAS = [
  { slug: 'mujer', nombre: 'Mujer' },
  { slug: 'hombre', nombre: 'Hombre' },
  { slug: 'ninos', nombre: 'Niños' },
  { slug: 'calzados', nombre: 'Calzados' },
  { slug: 'accesorios', nombre: 'Accesorios' },
  { slug: 'deportivo', nombre: 'Deportivo' },
  { slug: 'premium', nombre: 'Premium' },
  { slug: 'ofertas', nombre: 'Ofertas' },
] as const;

export type CategoriaSlug = (typeof CATEGORIAS)[number]['slug'];

export function nombreCategoria(slug: string) {
  return CATEGORIAS.find((c) => c.slug === slug)?.nombre ?? slug;
}

export const ESTADOS_PRENDA = [
  { valor: 'nuevo_etiqueta', nombre: 'Nuevo con etiqueta', ayuda: 'Nunca se usó y conserva la etiqueta original.' },
  { valor: 'como_nuevo', nombre: 'Como nuevo', ayuda: 'Se usó muy poco y no tiene señales de uso.' },
  { valor: 'muy_bueno', nombre: 'Muy bueno', ayuda: 'Usado y bien cuidado. Mínimas señales de uso.' },
  { valor: 'bueno', nombre: 'Bueno', ayuda: 'Se nota el uso, pero está entero y en buenas condiciones.' },
  { valor: 'aceptable', nombre: 'Aceptable', ayuda: 'Uso visible o algún detalle, pero se puede seguir usando.' },
] as const;

/**
 * Detalles a tener en cuenta (selección múltiple). 'sin_detalles' es la
 * declaración explícita de que no tiene ninguno y no se combina con los demás.
 * `soloCalzado` / `noCalzado` limitan en qué categorías se ofrece cada uno.
 */
export const DETALLES_PRENDA = [
  { valor: 'mancha', nombre: 'Mancha' },
  { valor: 'agujero', nombre: 'Agujero pequeño' },
  { valor: 'descosido', nombre: 'Descosido' },
  { valor: 'falta_boton', nombre: 'Le falta un botón', noCalzado: true },
  { valor: 'cierre_falla', nombre: 'Cierre o broche con falla' },
  { valor: 'pilling', nombre: 'Bolitas (pilling)', noCalzado: true },
  { valor: 'decolorado', nombre: 'Color gastado o desteñido' },
  { valor: 'estirado', nombre: 'Estirado o deformado' },
  { valor: 'olor', nombre: 'Olor (guardado, perfume…)' },
  { valor: 'arreglo', nombre: 'Tiene un arreglo o costura' },
  { valor: 'falta_etiqueta', nombre: 'Sin etiqueta de talle' },
  { valor: 'suela_gastada', nombre: 'Suela gastada', soloCalzado: true },
  { valor: 'plantilla_gastada', nombre: 'Plantilla gastada', soloCalzado: true },
  { valor: 'raspones', nombre: 'Raspones o marcas', soloCalzado: true },
] as const;

export const SIN_DETALLES = 'sin_detalles';

export function detallesPara(categoria: string) {
  const calzado = categoria === 'calzados';
  return DETALLES_PRENDA.filter((d) => (calzado ? !('noCalzado' in d) : !('soloCalzado' in d)));
}

export function nombreDetalle(valor: string) {
  return DETALLES_PRENDA.find((d) => d.valor === valor)?.nombre ?? valor;
}

export function nombreEstadoPrenda(valor: string) {
  return ESTADOS_PRENDA.find((e) => e.valor === valor)?.nombre ?? valor;
}

export const TALLES_ROPA = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Único'];
// Calzados: numeración US (championes), del 4 al 14 con medios números. Se guarda como "US 8.5".
export const TALLES_CALZADO = Array.from({ length: 21 }, (_, i) => `US ${4 + i / 2}`);
export const TALLES_NINOS = ['2', '4', '6', '8', '10', '12', '14', '16'];

export function tallesPara(categoria: string) {
  if (categoria === 'calzados') return TALLES_CALZADO;
  if (categoria === 'ninos') return TALLES_NINOS;
  if (categoria === 'accesorios') return ['Único'];
  return TALLES_ROPA;
}

export const ESTADOS_PEDIDO: Record<string, { nombre: string; tono: 'ok' | 'alerta' | 'error' | 'violeta' | 'gris' }> = {
  pago_en_revision: { nombre: 'Validando pago', tono: 'alerta' },
  coordinar_vendedor: { nombre: 'Coordinando retiro', tono: 'violeta' },
  coordinar_comprador: { nombre: 'Coordinando entrega', tono: 'violeta' },
  generar_envio: { nombre: 'Pidiendo el envío', tono: 'violeta' },
  en_camino: { nombre: 'En camino', tono: 'alerta' },
  entregado: { nombre: 'Entregado', tono: 'ok' },
  cancelado: { nombre: 'Cancelado', tono: 'error' },
  // pedidos anteriores al flujo de Logística
  preparar_envio: { nombre: 'Coordinando retiro', tono: 'violeta' },
};

/** Pasos de la bandeja de Logística, en orden. */
export const PASOS_LOGISTICA = [
  { estado: 'coordinar_vendedor', nombre: 'Horario del vendedor', corto: 'Vendedor' },
  { estado: 'coordinar_comprador', nombre: 'Horario del comprador', corto: 'Comprador' },
  { estado: 'generar_envio', nombre: 'Generar el delivery', corto: 'Delivery' },
  { estado: 'en_camino', nombre: 'Aprobar la entrega', corto: 'En camino' },
] as const;

export const ESTADOS_EN_CURSO = PASOS_LOGISTICA.map((p) => p.estado) as string[];

/** Semáforo: cada paso debería resolverse en 10 minutos como máximo. */
export const SEMAFORO_MIN = { amarillo: 5, rojo: 10 };

const NOMBRES_ENVIO: Record<string, string> = {
  moto_bolt: 'Moto Bolt',
  uber_envios: 'Uber Envíos',
  transportadora: 'Transportadora',
  delivery: 'Delivery',
  encomienda: 'Encomienda',
  retiro: 'Retiro en punto',
};

export function nombreEnvio(codigo: string) {
  return NOMBRES_ENVIO[codigo] ?? codigo;
}

/** Moto Bolt y Uber Envíos: el costo varía y el comprador se lo paga al motorista. */
export function envioEsVariable(codigo: string) {
  return codigo === 'moto_bolt' || codigo === 'uber_envios';
}

export const ESTADOS_PAGO: Record<string, { nombre: string; tono: 'ok' | 'alerta' | 'error' }> = {
  en_revision: { nombre: 'Validando transferencia', tono: 'alerta' },
  aprobado: { nombre: 'Pago confirmado', tono: 'ok' },
  rechazado: { nombre: 'Pago rechazado', tono: 'error' },
};

export const COMISION_PCT_DEFAULT = 15;

export const DEPARTAMENTOS = [
  'Asunción', 'Central', 'Alto Paraná', 'Itapúa', 'Cordillera', 'Paraguarí', 'Caaguazú', 'Guairá',
  'Misiones', 'Ñeembucú', 'San Pedro', 'Concepción', 'Amambay', 'Canindeyú', 'Caazapá',
  'Presidente Hayes', 'Boquerón', 'Alto Paraguay',
];

// Planes de tienda. Los precios reales salen de la tabla `ajustes` (precio_suscripcion_gs, precio_premium_gs).
export const PLANES = {
  tienda: {
    nombre: 'Tienda',
    beneficios: ['Tu nombre de tienda visible en cada prenda', 'Página propia de tu tienda para compartir', 'Aparecés en el listado de tiendas'],
  },
  premium: {
    nombre: 'Premium',
    beneficios: [
      'Todo lo del plan Tienda',
      'Tus prendas salen primero en el inicio y en Explorar',
      'Aparecés en "Tiendas de tu ciudad"',
      'Panel de tendencias: qué se vende, talles, marcas y precios promedio de otras tiendas',
    ],
  },
} as const;

export type PlanPago = keyof typeof PLANES;

export const NOMBRE_TIENDA_OCULTO = 'Vendedor de Pasamanos';

/** Plan que rige hoy (igual que public.plan_vigente en la base). */
export function planVigente(plan: string | null | undefined, venceEn: string | null | undefined): 'ninguno' | PlanPago {
  if ((plan === 'tienda' || plan === 'premium') && venceEn && new Date(venceEn).getTime() > Date.now()) return plan;
  return 'ninguno';
}
