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

/**
 * Tipo de prenda (qué es). Se guarda en prendas.tipo; '' = sin tipo (prendas viejas).
 * `grupo` define en qué categorías se ofrece cada uno.
 */
export const TIPOS_PRENDA = [
  { valor: 'remera', nombre: 'Remeras', grupo: 'ropa' },
  { valor: 'camisa', nombre: 'Camisas', grupo: 'ropa' },
  { valor: 'blusa', nombre: 'Blusas', grupo: 'ropa' },
  { valor: 'top', nombre: 'Tops y bodies', grupo: 'ropa' },
  { valor: 'buzo', nombre: 'Buzos', grupo: 'ropa' },
  { valor: 'sweater', nombre: 'Sweaters y tejidos', grupo: 'ropa' },
  { valor: 'campera', nombre: 'Camperas y abrigos', grupo: 'ropa' },
  { valor: 'saco', nombre: 'Sacos y blazers', grupo: 'ropa' },
  { valor: 'pantalon', nombre: 'Pantalones', grupo: 'ropa' },
  { valor: 'jean', nombre: 'Jeans', grupo: 'ropa' },
  { valor: 'short', nombre: 'Shorts y bermudas', grupo: 'ropa' },
  { valor: 'pollera', nombre: 'Polleras', grupo: 'ropa' },
  { valor: 'vestido', nombre: 'Vestidos', grupo: 'ropa' },
  { valor: 'enterito', nombre: 'Enteritos y monos', grupo: 'ropa' },
  { valor: 'calza', nombre: 'Calzas', grupo: 'ropa' },
  { valor: 'conjunto', nombre: 'Conjuntos', grupo: 'ropa' },
  { valor: 'pijama', nombre: 'Pijamas', grupo: 'ropa' },
  { valor: 'ropa_interior', nombre: 'Ropa interior', grupo: 'ropa' },
  { valor: 'malla', nombre: 'Mallas y bikinis', grupo: 'ropa' },
  { valor: 'championes', nombre: 'Championes', grupo: 'calzado' },
  { valor: 'zapatos', nombre: 'Zapatos', grupo: 'calzado' },
  { valor: 'sandalias', nombre: 'Sandalias', grupo: 'calzado' },
  { valor: 'botas', nombre: 'Botas y borcegos', grupo: 'calzado' },
  { valor: 'ojotas', nombre: 'Ojotas', grupo: 'calzado' },
  { valor: 'tacos', nombre: 'Tacos', grupo: 'calzado' },
  { valor: 'cartera', nombre: 'Carteras y bolsos', grupo: 'accesorio' },
  { valor: 'mochila', nombre: 'Mochilas', grupo: 'accesorio' },
  { valor: 'cinturon', nombre: 'Cintos', grupo: 'accesorio' },
  { valor: 'gorra', nombre: 'Gorras y sombreros', grupo: 'accesorio' },
  { valor: 'lentes', nombre: 'Lentes', grupo: 'accesorio' },
  { valor: 'bijouterie', nombre: 'Bijouterie', grupo: 'accesorio' },
  { valor: 'reloj', nombre: 'Relojes', grupo: 'accesorio' },
  { valor: 'bufanda', nombre: 'Bufandas y pañuelos', grupo: 'accesorio' },
  { valor: 'otro', nombre: 'Otro', grupo: 'todos' },
] as const;

/** Tipos más buscados: los que se muestran como atajo cuando no hay categoría elegida. */
export const TIPOS_DESTACADOS = ['remera', 'jean', 'vestido', 'buzo', 'campera', 'pantalon', 'short', 'pollera', 'championes', 'zapatos', 'sandalias', 'cartera'];

/** Tipos que tienen sentido en una categoría. Sin categoría (o Premium/Ofertas), todos. */
export function tiposPara(categoria: string) {
  const grupo = categoria === 'calzados' ? 'calzado' : categoria === 'accesorios' ? 'accesorio' : ['', 'premium', 'ofertas'].includes(categoria) ? null : 'ropa';
  return TIPOS_PRENDA.filter((t) => !grupo || t.grupo === grupo || t.grupo === 'todos');
}

export function nombreTipo(valor: string) {
  return TIPOS_PRENDA.find((t) => t.valor === valor)?.nombre ?? valor;
}

/**
 * Colores para filtrar. El color se escribe a mano al publicar, así que se busca
 * por raíces de palabra (negro/negra, rojo/roja…).
 */
export const COLORES = [
  { valor: 'negro', nombre: 'Negro', hex: '#1f1f1f', raices: ['negr'] },
  { valor: 'blanco', nombre: 'Blanco', hex: '#ffffff', raices: ['blanc'] },
  { valor: 'gris', nombre: 'Gris', hex: '#9ca3af', raices: ['gris', 'plata', 'plomo'] },
  { valor: 'beige', nombre: 'Beige', hex: '#e8d9bf', raices: ['beige', 'crema', 'nude', 'arena', 'hueso'] },
  { valor: 'marron', nombre: 'Marrón', hex: '#7b4a2a', raices: ['marr', 'cafe', 'café', 'chocolate', 'camel', 'suela'] },
  { valor: 'azul', nombre: 'Azul', hex: '#1d4ed8', raices: ['azul', 'navy', 'marino'] },
  { valor: 'celeste', nombre: 'Celeste', hex: '#7dd3fc', raices: ['celest', 'turques'] },
  { valor: 'verde', nombre: 'Verde', hex: '#16a34a', raices: ['verde', 'oliva', 'militar'] },
  { valor: 'amarillo', nombre: 'Amarillo', hex: '#facc15', raices: ['amarill', 'mostaza', 'dorad'] },
  { valor: 'naranja', nombre: 'Naranja', hex: '#f97316', raices: ['naranj', 'coral'] },
  { valor: 'rojo', nombre: 'Rojo', hex: '#dc2626', raices: ['roj', 'bordo', 'bordó', 'vino'] },
  { valor: 'rosa', nombre: 'Rosa', hex: '#f472b6', raices: ['rosa', 'fucsia', 'magenta'] },
  { valor: 'violeta', nombre: 'Violeta', hex: '#7c3aed', raices: ['violet', 'lila', 'morad', 'lavanda'] },
  { valor: 'estampado', nombre: 'Estampado', hex: 'linear-gradient(135deg,#f472b6,#facc15,#7dd3fc)', raices: ['estamp', 'rayad', 'cuadr', 'floral', 'flores', 'print', 'multicolor', 'animal'] },
] as const;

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
