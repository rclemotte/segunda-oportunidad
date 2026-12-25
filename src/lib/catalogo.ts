// Valores fijos del catálogo. Las categorías también están en la tabla `categorias`.

export const CATEGORIAS = [
  { slug: 'mujer', nombre: 'Mujer' },
  { slug: 'hombre', nombre: 'Hombre' },
  { slug: 'ninos', nombre: 'Niños' },
  { slug: 'calzados', nombre: 'Calzados' },
  { slug: 'accesorios', nombre: 'Accesorios' },
  { slug: 'perfumes', nombre: 'Perfumes' },
  { slug: 'relojes', nombre: 'Relojes' },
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
  { valor: 'bufanda', nombre: 'Bufandas y pañuelos', grupo: 'accesorio' },
  { valor: 'perfume', nombre: 'Perfumes', grupo: 'perfume' },
  { valor: 'body_splash', nombre: 'Body splash y colonias', grupo: 'perfume' },
  { valor: 'set_perfume', nombre: 'Sets de perfumería', grupo: 'perfume' },
  { valor: 'reloj', nombre: 'Relojes', grupo: 'reloj' },
  { valor: 'smartwatch', nombre: 'Smartwatches', grupo: 'reloj' },
  { valor: 'otro', nombre: 'Otro', grupo: 'todos' },
] as const;

/** Tipos más buscados: los que se muestran como atajo cuando no hay categoría elegida. */
export const TIPOS_DESTACADOS = ['remera', 'jean', 'vestido', 'buzo', 'campera', 'pantalon', 'short', 'pollera', 'championes', 'zapatos', 'sandalias', 'cartera'];

const GRUPO_DE_CATEGORIA: Record<string, string> = { calzados: 'calzado', accesorios: 'accesorio', perfumes: 'perfume', relojes: 'reloj' };

/** Tipos que tienen sentido en una categoría. Sin categoría (o Premium/Ofertas), todos. */
export function tiposPara(categoria: string) {
  const grupo = ['', 'premium', 'ofertas'].includes(categoria) ? null : GRUPO_DE_CATEGORIA[categoria] ?? 'ropa';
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

/**
 * Origen de la prenda: Pasamanos no es solo segunda mano. Se guarda en prendas.origen
 * (0018_origen_y_talles.sql); las prendas anteriores quedaron como 'segunda_mano'.
 */
export const ORIGENES_PRENDA = [
  { valor: 'nuevo', nombre: 'Nuevo', ayuda: 'Producto nuevo de temporada.' },
  { valor: 'outlet', nombre: 'Outlet', ayuda: 'Nuevo, de outlet o con pequeñas fallas de fábrica.' },
  { valor: 'liquidacion', nombre: 'Liquidación', ayuda: 'Nuevo, de liquidación o excedente de stock.' },
  { valor: 'temporada_pasada', nombre: 'Temporada pasada', ayuda: 'Nuevo, de colecciones o temporadas anteriores.' },
  { valor: 'segunda_mano', nombre: 'Segunda mano', ayuda: 'Ya tuvo dueño: usado o casi sin uso.' },
] as const;

export const ORIGEN_DEFECTO = 'segunda_mano';

export function nombreOrigen(valor: string | null | undefined) {
  return ORIGENES_PRENDA.find((o) => o.valor === valor)?.nombre ?? 'Segunda mano';
}

/** Orígenes que son mercadería nueva (sin uso) */
export function esOrigenNuevo(valor: string | null | undefined) {
  return !!valor && valor !== 'segunda_mano';
}

export const ESTADOS_PRENDA = [
  { valor: 'nuevo_etiqueta', nombre: 'Nuevo con etiqueta', ayuda: 'Nunca se usó y conserva la etiqueta original.' },
  { valor: 'nuevo_sin_etiqueta', nombre: 'Nuevo sin etiqueta', ayuda: 'Nunca se usó, pero ya no tiene la etiqueta.' },
  { valor: 'como_nuevo', nombre: 'Como nuevo', ayuda: 'Se usó muy poco y no tiene señales de uso.' },
  { valor: 'muy_bueno', nombre: 'Muy bueno', ayuda: 'Usado y bien cuidado. Mínimas señales de uso.' },
  { valor: 'bueno', nombre: 'Bueno', ayuda: 'Se nota el uso, pero está entero y en buenas condiciones.' },
  { valor: 'aceptable', nombre: 'Aceptable', ayuda: 'Uso visible o algún detalle, pero se puede seguir usando.' },
] as const;

/**
 * Detalles a tener en cuenta (selección múltiple). 'sin_detalles' es la
 * declaración explícita de que no tiene ninguno y no se combina con los demás.
 * `en` limita en qué categorías se ofrece cada uno; sin `en`, en ropa, calzado y accesorios.
 * `noCalzado` lo saca de Calzados.
 */
export const DETALLES_PRENDA: readonly { valor: string; nombre: string; en?: readonly string[]; noCalzado?: boolean }[] = [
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
  { valor: 'suela_gastada', nombre: 'Suela gastada', en: ['calzados'] },
  { valor: 'plantilla_gastada', nombre: 'Plantilla gastada', en: ['calzados'] },
  { valor: 'raspones', nombre: 'Raspones o marcas', en: ['calzados'] },
  { valor: 'abierto', nombre: 'Abierto o probado', en: ['perfumes'] },
  { valor: 'falta_contenido', nombre: 'Falta contenido', en: ['perfumes'] },
  { valor: 'tester', nombre: 'Es tester', en: ['perfumes'] },
  { valor: 'sin_tapa', nombre: 'Sin tapa', en: ['perfumes'] },
  { valor: 'vidrio_rayado', nombre: 'Vidrio o caja con rayones', en: ['relojes'] },
  { valor: 'malla_gastada', nombre: 'Malla gastada o cambiada', en: ['relojes'] },
  { valor: 'sin_pila', nombre: 'Necesita pila o batería', en: ['relojes'] },
  { valor: 'no_funciona', nombre: 'No funciona', en: ['relojes'] },
  { valor: 'sin_caja', nombre: 'Sin caja original', en: ['perfumes', 'relojes'] },
];

export const SIN_DETALLES = 'sin_detalles';

export function detallesPara(categoria: string) {
  return DETALLES_PRENDA.filter((d) => (d.en ? d.en.includes(categoria) : !(d.noCalzado && categoria === 'calzados') && !MEDIDAS_ESPECIALES[categoria]));
}

export function nombreDetalle(valor: string) {
  return DETALLES_PRENDA.find((d) => d.valor === valor)?.nombre ?? valor;
}

/** En Perfumes el estado dice cuánto queda, y en Perfumes y Relojes "etiqueta" es la caja sellada. */
const ESTADOS_ESPECIALES: Record<string, Record<string, { nombre?: string; ayuda?: string }>> = {
  perfumes: {
    nuevo_etiqueta: { nombre: 'Nuevo sellado', ayuda: 'En su caja, con el celofán sin abrir.' },
    nuevo_sin_etiqueta: { nombre: 'Nuevo sin sellar', ayuda: 'Lleno y sin usar, pero sin el celofán o sin la caja.' },
    como_nuevo: { ayuda: 'Se probó unas pocas veces: está casi lleno.' },
    muy_bueno: { ayuda: 'Queda más de la mitad.' },
    bueno: { ayuda: 'Queda alrededor de la mitad.' },
    aceptable: { ayuda: 'Queda menos de la mitad.' },
  },
  relojes: {
    nuevo_etiqueta: { nombre: 'Nuevo en caja', ayuda: 'Nunca se usó y viene en su caja original.' },
    nuevo_sin_etiqueta: { nombre: 'Nuevo sin caja', ayuda: 'Nunca se usó, pero no tiene la caja original.' },
  },
};

/** Estados con el nombre y la ayuda que corresponden a la categoría */
export function estadosPara(categoria: string) {
  return ESTADOS_PRENDA.map((e) => ({ valor: e.valor as string, nombre: e.nombre as string, ayuda: e.ayuda as string, ...ESTADOS_ESPECIALES[categoria]?.[e.valor] }));
}

export function nombreEstadoPrenda(valor: string, categoria = '') {
  return estadosPara(categoria).find((e) => e.valor === valor)?.nombre ?? valor;
}

export const TALLES_LETRA = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'];
/** Jeans, pantalones y camisas por número: del 24 al 34 de a uno (cintura en pulgadas) y del 36 al 56 de a dos */
export const TALLES_NUMERO = [...Array.from({ length: 11 }, (_, i) => String(24 + i)), ...Array.from({ length: 11 }, (_, i) => String(36 + i * 2))];
export const TALLES_ROPA = [...TALLES_LETRA, ...TALLES_NUMERO, 'Único'];
/**
 * Calzados: el vendedor elige la numeración que trae la etiqueta. Se guarda con el
 * prefijo del sistema, ej. "US 8.5", "EUR 42", "BR 40", "CM 26.5".
 */
export const SISTEMAS_CALZADO = [
  { codigo: 'US', nombre: 'US', ayuda: 'Numeración de Estados Unidos (championes)', talles: Array.from({ length: 21 }, (_, i) => `US ${4 + i / 2}`) },
  { codigo: 'EUR', nombre: 'EUR', ayuda: 'Numeración europea', talles: Array.from({ length: 16 }, (_, i) => `EUR ${33 + i}`) },
  { codigo: 'BR', nombre: 'BR', ayuda: 'Numeración brasileña', talles: Array.from({ length: 15 }, (_, i) => `BR ${31 + i}`) },
  { codigo: 'CM', nombre: 'CM', ayuda: 'Largo del pie en centímetros', talles: Array.from({ length: 21 }, (_, i) => `CM ${21 + i / 2}`) },
] as const;
/** Para quién es el calzado, perfume o reloj (prendas.genero, 0024 y 0109). Unisex aparece al filtrar Mujer y al filtrar Hombre. */
export const GENEROS_CALZADO = [
  { valor: 'mujer', nombre: 'Mujer' },
  { valor: 'hombre', nombre: 'Hombre' },
  { valor: 'unisex', nombre: 'Unisex' },
  { valor: 'ninos', nombre: 'Niños' },
] as const;

/** Categorías donde se pide y se filtra para quién es (en Mujer, Hombre y Niños ya lo dice la categoría) */
export function pideGenero(categoria: string) {
  return ['calzados', 'perfumes', 'relojes'].includes(categoria);
}

export function nombreGenero(valor?: string) {
  return GENEROS_CALZADO.find((g) => g.valor === valor)?.nombre ?? '';
}

export const TALLES_CALZADO: string[] = SISTEMAS_CALZADO.flatMap((s) => [...s.talles]);
export const TALLES_NINOS = ['2', '4', '6', '8', '10', '12', '14', '16'];

/** Sistema de un talle de calzado ("EUR 42" → "EUR"); null si no es de calzado */
export function sistemaDeTalle(talle: string | null | undefined): string | null {
  const s = SISTEMAS_CALZADO.find((x) => talle?.startsWith(`${x.codigo} `));
  return s?.codigo ?? null;
}

export function tallesPara(categoria: string) {
  if (categoria === 'calzados') return TALLES_CALZADO;
  if (categoria === 'ninos') return TALLES_NINOS;
  if (categoria === 'accesorios') return ['Único'];
  if (MEDIDAS_ESPECIALES[categoria]) return MEDIDAS_ESPECIALES[categoria].opciones;
  return TALLES_ROPA;
}

/**
 * Perfumes y Relojes no tienen talle: en prendas.talle se guarda el contenido ("100 ml") o el
 * ancho de la caja ("42 mm"). `sinMedida` es lo que se guarda cuando no aplica o no se sabe.
 */
type MedidaEspecial = { titulo: string; unidad: string; min: number; max: number; opciones: string[]; sinMedida: { valor: string; nombre: string }; ayuda: string };
export const MEDIDAS_ESPECIALES: Record<string, MedidaEspecial> = {
  perfumes: {
    titulo: 'Contenido',
    unidad: 'ml',
    min: 1,
    max: 1000,
    opciones: [5, 10, 15, 30, 50, 60, 75, 80, 90, 100, 105, 120, 125, 150, 200, 250].map((n) => `${n} ml`),
    sinMedida: { valor: 'Único', nombre: 'Set o varios' },
    ayuda: 'Es el que dice el frasco, aunque ya esté usado.',
  },
  relojes: {
    titulo: 'Tamaño de la caja',
    unidad: 'mm',
    min: 10,
    max: 70,
    opciones: [24, 26, 28, 30, 32, 34, 36, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50].map((n) => `${n} mm`),
    sinMedida: { valor: 'Único', nombre: 'No lo sé' },
    ayuda: 'El ancho del reloj sin contar la perilla. Suele figurar atrás o en el manual.',
  },
};

/** ¿El talle sirve para la categoría? En Perfumes y Relojes vale cualquier número con su unidad */
export function talleValido(categoria: string, talle: string) {
  const m = MEDIDAS_ESPECIALES[categoria];
  if (!m) return tallesPara(categoria).includes(talle);
  if (talle === m.sinMedida.valor) return true;
  const x = /^(\d{1,4}) (ml|mm)$/.exec(talle);
  return !!x && x[2] === m.unidad && Number(x[1]) >= m.min && Number(x[1]) <= m.max;
}

/** "Talle M", pero "100 ml" o "42 mm" sin la palabra talle */
export function textoTalle(talle: string) {
  return /^\d+ (ml|mm)$/.test(talle) ? talle : `Talle ${talle}`;
}

/** Categorías donde "Único" quiere decir que no hay medida para mostrar */
export function tieneMedida(categoria: string, talle: string) {
  return !(MEDIDAS_ESPECIALES[categoria] && talle === MEDIDAS_ESPECIALES[categoria].sinMedida.valor);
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
  entrega_en_mano: 'Entrega en mano',
  moto_bolt: 'Moto Bolt',
  uber_envios: 'Uber Envíos',
  transportadora: 'Transportadora',
  multienvios_domicilio: 'Transportadora a domicilio',
  multienvios_sucursal: 'Transportadora · retiro en sucursal',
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


export const DEPARTAMENTOS = [
  'Asunción', 'Central', 'Alto Paraná', 'Itapúa', 'Cordillera', 'Paraguarí', 'Caaguazú', 'Guairá',
  'Misiones', 'Ñeembucú', 'San Pedro', 'Concepción', 'Amambay', 'Canindeyú', 'Caazapá',
  'Presidente Hayes', 'Boquerón', 'Alto Paraguay',
];

// Planes. Precios, comisión y límites reales salen de la tabla `planes` (editable en Admin → Planes).
// Códigos internos: 'ninguno' = Ocasional (gratis), 'emprende' = Habitual, 'pro' = Profesional.
export const CODIGOS_PLAN = ['ninguno', 'emprende', 'pro', 'business'] as const;
export type CodigoPlan = (typeof CODIGOS_PLAN)[number];
export type PlanPago = Exclude<CodigoPlan, 'ninguno'>;
export const PLANES_PAGOS: PlanPago[] = ['emprende', 'pro', 'business'];

/** Fila de la tabla `planes` */
export type Plan = {
  codigo: CodigoPlan;
  nombre: string;
  precio_gs: number;
  comision_pct: number;
  /** Límite de productos que rige HOY (con la promo aplicada si está vigente; null = sin límite) */
  max_productos: number | null;
  /** Límite normal, sin promo (lo que se edita en Admin → Planes) (0078) */
  max_productos_base: number | null;
  /** Límite durante la promoción (null = sin promo) (0078) */
  promo_max_productos: number | null;
  /** Último día de la promo, AAAA-MM-DD (0078) */
  promo_hasta: string | null;
  /** La promo de publicaciones rige hoy (0078) */
  promo_vigente: boolean;
  /** Sin mensualidad hasta este día, AAAA-MM-DD (0079) */
  gratis_hasta: string | null;
  /** Hoy no se cobra mensualidad: el vendedor lo activa solo (0079) */
  gratis_vigente: boolean;
  max_destacados: number;
  muestra_tienda: boolean;
  destaca: boolean;
  tendencias: boolean;
  inventario: boolean;
  vence_publicacion: boolean;
  /** Días que se ve cada publicación antes de republicarla (0019) */
  dias_publicacion: number;
  /** Puede revender productos de Mayoristas (0019) */
  revende: boolean;
  /** Punto de venta, caja y clientes (0012) */
  punto_venta: boolean;
  /** Se ofrece al elegir suscripción (0014) */
  visible: boolean;
  /** Este plan trae la prueba gratis (0014) */
  prueba: boolean;
  /** Frase corta para la pantalla de planes (0014) */
  descripcion: string;
  /** Puede ofrecer descuento por llevar varias prendas (0026) */
  descuento_cantidad: boolean;
  orden: number;
};

/** Valores por defecto (iguales a 0011 + 0014 + 0019 + 0078), por si la tabla no responde. Pasar por conPromo() antes de usarlos. */
export const PLANES_DEFECTO: Record<CodigoPlan, Plan> = {
  ninguno: { codigo: 'ninguno', nombre: 'Ocasional', precio_gs: 0, comision_pct: 20, max_productos: 50, max_productos_base: 50, promo_max_productos: 100, promo_hasta: '2027-03-31', promo_vigente: false, gratis_hasta: null, gratis_vigente: false, max_destacados: 0, muestra_tienda: false, destaca: false, tendencias: false, inventario: false, vence_publicacion: true, dias_publicacion: 15, revende: false, punto_venta: false, visible: true, prueba: false, descuento_cantidad: true, descripcion: 'Para vender de vez en cuando lo que ya no usás', orden: 0 },
  emprende: { codigo: 'emprende', nombre: 'Habitual', precio_gs: 150000, comision_pct: 15, max_productos: 150, max_productos_base: 150, promo_max_productos: 200, promo_hasta: '2027-03-31', promo_vigente: false, gratis_hasta: '2027-03-31', gratis_vigente: false, max_destacados: 1, muestra_tienda: true, destaca: false, tendencias: false, inventario: true, vence_publicacion: true, dias_publicacion: 30, revende: false, punto_venta: false, visible: true, prueba: false, descuento_cantidad: true, descripcion: 'Tu tienda online con inventario para vender en Pasamanos', orden: 1 },
  pro: { codigo: 'pro', nombre: 'Profesional', precio_gs: 300000, comision_pct: 10, max_productos: null, max_productos_base: null, promo_max_productos: null, promo_hasta: null, promo_vigente: false, gratis_hasta: null, gratis_vigente: false, max_destacados: 3, muestra_tienda: true, destaca: true, tendencias: true, inventario: true, vence_publicacion: true, dias_publicacion: 30, revende: true, punto_venta: true, visible: true, prueba: true, descuento_cantidad: true, descripcion: 'Todo Pasamanos Negocios: punto de venta, caja y clientes para tu local', orden: 2 },
  business: { codigo: 'business', nombre: 'Business', precio_gs: 299000, comision_pct: 7, max_productos: null, max_productos_base: null, promo_max_productos: null, promo_hasta: null, promo_vigente: false, gratis_hasta: null, gratis_vigente: false, max_destacados: 30, muestra_tienda: true, destaca: true, tendencias: true, inventario: true, vence_publicacion: false, dias_publicacion: 15, revende: true, punto_venta: true, visible: false, prueba: false, descuento_cantidad: true, descripcion: '', orden: 3 },
};

/** Hoy en Paraguay, AAAA-MM-DD */
function hoyParaguay() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion' }).format(new Date());
}

/**
 * Calcula el límite de productos que rige hoy (igual que public.max_productos_hoy en la base).
 * `max_productos_base` es el normal; `max_productos` queda con la promo aplicada si está vigente.
 */
export function conPromo(p: Plan): Plan {
  // También calcula gratis_vigente (mensualidad gratis hasta gratis_hasta, 0079)
  const base = p.max_productos_base;
  const hoy = hoyParaguay();
  const vigente = base !== null && !!p.promo_max_productos && !!p.promo_hasta && p.promo_hasta >= hoy;
  const gratis = p.codigo !== 'ninguno' && !!p.gratis_hasta && p.gratis_hasta >= hoy;
  return { ...p, promo_vigente: vigente, gratis_vigente: gratis, max_productos: vigente ? Math.max(base!, p.promo_max_productos!) : base };
}

/** "31/03" a partir de AAAA-MM-DD */
export function diaMesPromo(f: string | null) {
  if (!f) return '';
  const [, m, d] = f.split('-');
  return `${d}/${m}`;
}

/** Lista de beneficios de un plan, armada con sus números */
export function beneficiosPlan(p: Plan): string[] {
  const b: string[] = [];
  b.push(`${p.comision_pct}% de comisión por venta en Pasamanos`);
  b.push(
    !p.max_productos
      ? 'Productos ilimitados'
      : p.promo_vigente
        ? `Hasta ${p.max_productos} productos publicados (promo hasta el ${diaMesPromo(p.promo_hasta)}; después ${p.max_productos_base})`
        : `Hasta ${p.max_productos} productos publicados`,
  );
  if (p.muestra_tienda) b.push('Tu tienda propia: pasamanos.com.py/tienda/tu-nombre');
  else b.push('Tus productos salen como “Vendedor de Pasamanos”');
  if (p.inventario) b.push('Inventario: stock, SKU, costo y margen');
  if (p.punto_venta) b.push('Punto de venta, caja y clientes (ventas del local sin comisión)');
  if (p.descuento_cantidad) b.push('Descuento por llevar varias prendas (lo elegís vos)');
  if (p.max_destacados > 0) b.push(`${p.max_destacados} productos destacados`);
  if (p.destaca) b.push('Aparecés en "Tiendas de tu ciudad" y en la portada');
  if (p.tendencias) b.push('Panel de tendencias y precios del mercado');
  if (p.revende) b.push('Mayoristas: revendé sin comprar stock');
  if (p.vence_publicacion) b.push(`Cada publicación dura ${p.dias_publicacion} días y la renovás con un toque`);
  else b.push('Tus publicaciones no vencen');
  return b;
}

export function nombrePlan(codigo: string | null | undefined) {
  return PLANES_DEFECTO[(codigo as CodigoPlan) ?? 'ninguno']?.nombre ?? 'Ocasional';
}

export const NOMBRE_TIENDA_OCULTO = 'Vendedor de Pasamanos';

/** Plan que rige hoy (igual que public.plan_vigente en la base). */
export function planVigente(plan: string | null | undefined, venceEn: string | null | undefined): CodigoPlan {
  if ((plan === 'emprende' || plan === 'pro' || plan === 'business') && venceEn && new Date(venceEn).getTime() > Date.now()) return plan;
  return 'ninguno';
}

// Preferencias del perfil (0025): para quién busca, talles e intereses. Se piden en el registro.
export const GENEROS_PERFIL = [
  { valor: 'mujer', nombre: 'Mujer' },
  { valor: 'hombre', nombre: 'Hombre' },
  { valor: 'ninos', nombre: 'Niños' },
] as const;
export const TALLES_ROPA_PERFIL = TALLES_ROPA.filter((t) => t !== 'Único');
/** Intereses = tipos de prenda (sin "Otro") */
export const INTERESES = TIPOS_PRENDA.filter((t) => t.valor !== 'otro');

export type Preferencias = {
  generos: string[];
  talles_ropa: string[];
  talles_calzado: string[];
  intereses: string[];
};
export const PREFERENCIAS_VACIAS: Preferencias = { generos: [], talles_ropa: [], talles_calzado: [], intereses: [] };

/** Deja solo valores válidos (lo que llega del formulario no es confiable) */
export function limpiarPreferencias(p: Partial<Preferencias> | null | undefined): Preferencias {
  const filtrar = (xs: unknown, validos: readonly string[], max: number) =>
    Array.from(new Set(Array.isArray(xs) ? xs.filter((x): x is string => typeof x === 'string' && validos.includes(x)) : [])).slice(0, max);
  return {
    generos: filtrar(p?.generos, GENEROS_PERFIL.map((g) => g.valor), 3),
    talles_ropa: filtrar(p?.talles_ropa, TALLES_ROPA_PERFIL, 10),
    talles_calzado: filtrar(p?.talles_calzado, TALLES_CALZADO, 12),
    intereses: filtrar(p?.intereses, INTERESES.map((t) => t.valor), 40),
  };
}

export function tienePreferencias(p: Preferencias) {
  return p.generos.length + p.talles_ropa.length + p.talles_calzado.length + p.intereses.length > 0;
}
