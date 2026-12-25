'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { avisarAdmins } from '@/lib/avisos';
import { DETALLES_PRENDA, ESTADOS_PRENDA, GENEROS_CALZADO, MEDIDAS_ESPECIALES, ORIGENES_PRENDA, SIN_DETALLES, esOrigenNuevo, pideGenero, talleValido, tiposPara } from '@/lib/catalogo';
import { HORAS_ENTRE_REPUBLICAR } from '@/lib/publicacion';

export type DatosPrenda = {
  id?: string;
  titulo: string;
  descripcion: string;
  categoria: string;
  tipo: string;
  /** Solo calzados, perfumes y relojes: mujer, hombre, unisex o niños (0024, 0043) */
  genero?: string;
  talle: string;
  marca: string;
  color: string;
  /** nuevo, outlet, liquidacion, temporada_pasada o segunda_mano */
  origen: string;
  estadoPrenda: string;
  detalles: string[];
  detallesNota: string;
  /** Precio de la prenda antes del descuento individual (si no tiene descuento, es el precio de venta) */
  precioGs: number;
  precioOriginalGs: number | null;
  /** Descuento individual (0033): % (0–90), si está activo, y si participa en Pasamanos Multiplica */
  descuentoPct?: number;
  descuentoActivo?: boolean;
  multiplica?: boolean;
  fotos: string[];
  /** Alguna foto quedó dudosa en la revisión automática: la publicación espera al admin */
  revisarFotos?: boolean;
  motivoRevision?: string;
  /** Unidades disponibles (1 para una prenda usada) */
  stock: number;
  /** Solo se guardan con planes que incluyen inventario */
  sku?: string;
  costoGs?: number | null;
};

// Evita que se saque la venta de la plataforma: sin teléfonos, emails ni links
const CONTACTO = /(\+?595|09\d{2})[\s.-]?\d{3}[\s.-]?\d{3}|[\w.-]+@[\w-]+\.\w+|https?:\/\/|wa\.me|instagram\.com/i;

export async function guardarPrenda(d: DatosPrenda): Promise<{ ok: true; id: string; enRevision: boolean } | { ok: false; error: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Tu sesión expiró.' };

  // El dueño edita lo suyo; el admin puede editar la publicación de cualquier vendedor
  let duenoId = user.id;
  let comoAdmin = false;
  // Producto que entró por una compra (0106): al cargarle la primera foto se publica
  let primeraFoto = false;
  if (d.id) {
    const { data: actual } = await supabase.from('prendas').select('vendedor_id, fotos').eq('id', d.id).maybeSingle();
    if (!actual) return { ok: false, error: 'No encontramos la publicación.' };
    primeraFoto = !actual.fotos?.length;
    if (actual.vendedor_id !== user.id) {
      const { data: perfil } = await supabase.from('perfiles').select('rol').eq('id', user.id).maybeSingle();
      if (perfil?.rol !== 'admin') return { ok: false, error: 'No podés editar esta publicación.' };
      comoAdmin = true;
      duenoId = actual.vendedor_id;
    }
  }

  if (d.titulo.trim().length < 3) return { ok: false, error: 'Escribí un título.' };
  if (!d.fotos.length) return { ok: false, error: 'Subí al menos una foto.' };
  // Fotos válidas: las subidas por quien guarda y, si edita el admin, las que ya tenía el vendedor
  if (d.fotos.some((f) => !f.startsWith(`${user.id}/`) && !f.startsWith(`${duenoId}/`))) return { ok: false, error: 'Foto no válida.' };
  if (!tiposPara(d.categoria).some((t) => t.valor === d.tipo)) return { ok: false, error: 'Elegí qué tipo de prenda es.' };
  const conGenero = pideGenero(d.categoria);
  const genero = conGenero ? d.genero ?? '' : '';
  if (conGenero && !GENEROS_CALZADO.some((g) => g.valor === genero)) {
    return { ok: false, error: 'Contanos para quién es: mujer, hombre, unisex o niños.' };
  }
  if (!d.talle?.trim()) return { ok: false, error: 'Elegí el talle.' };
  if (MEDIDAS_ESPECIALES[d.categoria] && !talleValido(d.categoria, d.talle)) return { ok: false, error: `Revisá el tamaño (en ${MEDIDAS_ESPECIALES[d.categoria].unidad}).` };
  if (d.categoria === 'perfumes' && !d.marca.trim()) return { ok: false, error: 'Escribí la marca del perfume.' };
  if (!ORIGENES_PRENDA.some((o) => o.valor === d.origen)) return { ok: false, error: 'Contanos si es nuevo, outlet, liquidación o de segunda mano.' };
  if (!ESTADOS_PRENDA.some((e) => e.valor === d.estadoPrenda)) return { ok: false, error: 'Elegí el estado de la prenda.' };
  if (esOrigenNuevo(d.origen) && !d.estadoPrenda.startsWith('nuevo_')) {
    return { ok: false, error: 'Si es nuevo, outlet o liquidación, el estado tiene que ser "Nuevo con etiqueta" o "Nuevo sin etiqueta".' };
  }
  const detalles = Array.from(new Set(d.detalles)).filter((x) => x === SIN_DETALLES || DETALLES_PRENDA.some((e) => e.valor === x));
  if (!detalles.length) return { ok: false, error: 'Contanos si la prenda tiene algún detalle, o marcá "Sin detalles".' };
  if (detalles.includes(SIN_DETALLES) && detalles.length > 1) return { ok: false, error: '"Sin detalles" no se combina con otros detalles.' };
  if (d.precioGs < 5000) return { ok: false, error: 'El precio mínimo es Gs. 5.000.' };
  const descuentoPct = Math.round(Number(d.descuentoPct ?? 0)) || 0;
  if (descuentoPct < 0 || descuentoPct > 90) return { ok: false, error: 'El descuento va de 0% a 90%.' };
  const descuentoActivo = !!d.descuentoActivo && descuentoPct > 0;
  const precioVigente = descuentoActivo ? Math.round((d.precioGs * (100 - descuentoPct)) / 100) : Math.round(d.precioGs);
  if (precioVigente < 5000) return { ok: false, error: 'Con el descuento el precio queda por debajo de Gs. 5.000.' };
  const stock = Math.round(Number(d.stock));
  if (!Number.isFinite(stock) || stock < 0 || stock > 99999) return { ok: false, error: 'Revisá la cantidad en stock.' };
  if (!d.id && stock < 1) return { ok: false, error: 'Cargá al menos una unidad en stock.' };
  if (CONTACTO.test(`${d.titulo} ${d.descripcion} ${d.detallesNota}`)) {
    return { ok: false, error: 'No incluyas teléfonos, emails ni links: la venta se hace por la plataforma.' };
  }

  const fila = {
    titulo: d.titulo.trim(),
    descripcion: d.descripcion.trim(),
    categoria: d.categoria,
    tipo: d.tipo,
    // Solo se manda donde se pide: así el resto se puede publicar aunque falte correr 0024
    ...(conGenero ? { genero } : {}),
    talle: d.talle,
    marca: d.marca.trim(),
    color: d.color.trim(),
    origen: d.origen,
    estado_prenda: d.estadoPrenda,
    detalles,
    detalles_nota: detalles.includes(SIN_DETALLES) ? '' : d.detallesNota.trim().slice(0, 200),
    precio_gs: precioVigente,
    // La base recalcula precio_gs desde el precio de lista y el descuento (0033)
    ...(d.descuentoPct !== undefined
      ? { precio_lista_gs: Math.round(d.precioGs), descuento_pct: descuentoPct, descuento_activo: descuentoActivo, multiplica: d.multiplica !== false }
      : {}),
    precio_original_gs: d.precioOriginalGs ? Math.round(d.precioOriginalGs) : null,
    fotos: d.fotos.slice(0, 6),
    stock,
    // Revisión de fotos (0020). Si ya estaba en revisión y no cambiaron las fotos, la base la mantiene.
    // Si edita el admin, no se toca: una publicación en revisión se aprueba con el botón "Aprobar".
    ...(comoAdmin && !d.revisarFotos
      ? {}
      : {
          moderacion: d.revisarFotos ? 'revisar' : 'ok',
          moderacion_motivo: d.revisarFotos ? (d.motivoRevision || 'Foto dudosa').slice(0, 200) : '',
        }),
  };

  // Editar con stock 0 una publicación activa la pausa (la base no deja una activa sin stock)
  let estadoNuevo: { estado?: string; publicada_en?: string } = primeraFoto && stock > 0 ? { estado: 'activa', publicada_en: new Date().toISOString() } : {};
  if (d.id && stock === 0) {
    const { data: actual } = await supabase.from('prendas').select('estado').eq('id', d.id).maybeSingle();
    if (actual?.estado === 'activa') estadoNuevo = { estado: 'pausada' };
  }

  const guardar = (f: Record<string, unknown>) =>
    d.id
      ? supabase.from('prendas').update({ ...f, ...estadoNuevo }).eq('id', d.id).eq('vendedor_id', duenoId).select('id, moderacion').single()
      : supabase.from('prendas').insert({ ...f, vendedor_id: user.id }).select('id, moderacion').single();
  let r = await guardar(fila);
  // Si todavía no corrió 0033, se guarda sin descuento individual (solo si no se pidió uno)
  if (r.error && /precio_lista_gs|descuento_pct|descuento_activo|multiplica/.test(r.error.message) && !descuentoActivo) {
    const { precio_lista_gs: _a, descuento_pct: _b, descuento_activo: _c, multiplica: _d, ...sinDescuento } = fila as Record<string, unknown>;
    r = await guardar(sinDescuento);
  }
  if (r.error) return { ok: false, error: r.error.message };

  // SKU y costo (privados): solo si el formulario los mandó (planes con inventario)
  if (!comoAdmin && (d.sku !== undefined || d.costoGs !== undefined)) {
    const inv = await supabase.from('inventario').upsert({
      prenda_id: r.data.id,
      vendedor_id: user.id,
      sku: (d.sku ?? '').trim().slice(0, 40),
      costo_gs: d.costoGs ? Math.round(d.costoGs) : null,
      actualizado_en: new Date().toISOString(),
    });
    if (inv.error) return { ok: false, error: 'Se guardó el producto, pero no el SKU/costo: ' + inv.error.message };
  }

  if (r.data.moderacion === 'revisar' && d.revisarFotos && !comoAdmin) {
    await avisarAdmins({
      asunto: `Publicación para revisar: ${d.titulo}`,
      titulo: 'Una foto necesita revisión',
      lineas: [['Publicación', d.titulo], ['Motivo', (d.motivoRevision || 'Foto dudosa').slice(0, 200)], 'No se muestra en el catálogo hasta que la apruebes.'],
      boton: { texto: 'Ir a Prendas → A revisar', ruta: '/admin/prendas' },
    });
  }

  revalidatePath('/');
  revalidatePath('/vender/prendas');
  revalidatePath('/vender/inventario');
  revalidatePath('/admin/prendas');
  revalidatePath(`/prenda/${r.data.id}`);
  return { ok: true, id: r.data.id, enRevision: r.data.moderacion === 'revisar' };
}

export async function cambiarEstadoPrenda(id: string, estado: 'activa' | 'pausada' | 'retirada') {
  const supabase = crearClienteServidor();
  const { error } = await supabase.from('prendas').update({ estado }).eq('id', id);
  revalidatePath('/vender/prendas');
  revalidatePath('/');
  return { error: error?.message };
}

/** Vuelve a contar los días de la publicación (7 o 15 según el plan) y la sube al principio del catálogo */
export async function republicarPrenda(id: string) {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  // publicada_en lo fija la base en el momento exacto (ver 0005_vencimiento_publicaciones.sql)
  const { error } = await supabase
    .from('prendas')
    .update({ estado: 'activa', publicada_en: new Date().toISOString() })
    .eq('id', id)
    .eq('vendedor_id', user.id)
    .in('estado', ['activa', 'pausada']);
  revalidatePath('/vender/prendas');
  revalidatePath('/vender');
  revalidatePath('/');
  return { error: error?.message };
}

/**
 * Aplica un cambio a varias publicaciones propias. Va de a tandas; si la base rechaza una tanda
 * (una sola prenda alcanza para eso), se prueba de a una para que las demás igual se guarden.
 */
async function cambiarVarias(ids: string[], cambios: () => Record<string, string>, antesDe?: string): Promise<{ hechas: number; error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { hechas: 0, error: 'Tu sesión expiró.' };
  const unicos = Array.from(new Set(ids)).slice(0, 1000);
  const aplicar = (grupo: string[]) => {
    let q = supabase.from('prendas').update(cambios()).in('id', grupo).eq('vendedor_id', user.id).eq('estado', 'activa');
    if (antesDe) q = q.lte('publicada_en', antesDe).gt('stock', 0);
    return q.select('id');
  };
  let hechas = 0;
  let error: string | undefined;
  for (let i = 0; i < unicos.length; i += 50) {
    const grupo = unicos.slice(i, i + 50);
    const r = await aplicar(grupo);
    if (!r.error) {
      hechas += r.data.length;
      continue;
    }
    for (const uno of await Promise.all(grupo.map((id) => aplicar([id])))) {
      if (uno.error) error = uno.error.message;
      else hechas += uno.data.length;
    }
  }
  revalidatePath('/vender/prendas');
  revalidatePath('/vender');
  revalidatePath('/');
  return { hechas, error };
}

/** Republicar varias: solo las activas (también vencidas) que no se republicaron en las últimas 24 h (0081) */
export async function republicarPrendas(ids: string[]) {
  const limite = new Date(Date.now() - HORAS_ENTRE_REPUBLICAR * 3600000).toISOString();
  return cambiarVarias(ids, () => ({ publicada_en: new Date().toISOString() }), limite);
}

/** Pausar varias publicaciones activas */
export async function pausarPrendas(ids: string[]) {
  return cambiarVarias(ids, () => ({ estado: 'pausada' }));
}

/** Ajuste rápido de stock desde el inventario */
export async function cambiarStock(id: string, stock: number) {
  const supabase = crearClienteServidor();
  const n = Math.round(stock);
  if (!Number.isFinite(n) || n < 0 || n > 99999) return { error: 'Cantidad no válida' };
  const { data: p } = await supabase.from('prendas').select('estado').eq('id', id).maybeSingle();
  if (!p) return { error: 'Producto no encontrado' };
  // Sin stock, una publicación activa pasa a pausada (la base no deja una activa con 0)
  const cambios: { stock: number; estado?: string } = { stock: n };
  if (n === 0 && p.estado === 'activa') cambios.estado = 'pausada';
  if (n > 0 && p.estado === 'vendida') cambios.estado = 'activa';
  const { error } = await supabase.from('prendas').update(cambios).eq('id', id);
  revalidatePath('/vender/inventario');
  revalidatePath('/vender/prendas');
  revalidatePath('/');
  return { error: error?.message };
}

/** Marcar o desmarcar como destacado (la base controla cuántos permite el plan) */
export async function destacarPrenda(id: string, destacada: boolean) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.from('prendas').update({ destacada }).eq('id', id);
  revalidatePath('/vender/prendas');
  revalidatePath('/vender/inventario');
  revalidatePath('/');
  return { error: error?.message };
}
