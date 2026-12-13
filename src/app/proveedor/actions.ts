'use server';

import { revalidatePath } from 'next/cache';
import { requerirSesion } from '@/lib/sesion';
import type { FilaInventario, TramoVolumen } from '@/lib/lotes';

type R = { error?: string; id?: string };

function refrescar(id?: string) {
  revalidatePath('/proveedor', 'layout');
  revalidatePath('/admin/mayoristas', 'layout');
  if (id) revalidatePath(`/proveedor/lotes/${id}`);
}

export type DatosProveedor = {
  nombre: string;
  razonSocial: string;
  ruc: string;
  telefono: string;
  email: string;
  rubro: string;
  depDireccion: string;
  depCiudad: string;
  depDepartamento: string;
  depReferencia: string;
};

export async function solicitarProveedor(d: DatosProveedor): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor');
  const { data, error } = await supabase.rpc('solicitar_proveedor', {
    p_nombre: d.nombre,
    p_razon_social: d.razonSocial,
    p_ruc: d.ruc,
    p_telefono: d.telefono,
    p_email: d.email,
    p_rubro: d.rubro,
    p_dep_direccion: d.depDireccion,
    p_dep_ciudad: d.depCiudad,
    p_dep_departamento: d.depDepartamento,
    p_dep_referencia: d.depReferencia,
  });
  refrescar();
  if (error) return { error: error.message };
  return { id: data as string };
}

export type DatosLote = {
  id?: string;
  nombre: string;
  categoria: string;
  estadoMercaderia: string;
  descripcion: string;
  fotos: string[];
  inventario: 'detallado' | 'agrupado';
  cantidadTotal: number;
  marcas: string[];
  modelos: string[];
  talles: string[];
  colores: string[];
  netoUnidadGs: number;
  netoCompletoGs: number | null;
  precioVolumen: TramoVolumen[];
  compraMinima: number;
  maximoComprador: number | null;
  garantia: string;
  fechaLimite: string | null;
  costoPreparacionGs: number;
  pesoUnidadKg: number | null;
  logistica: string[];
  soloCompleto: boolean;
  aceptaParciales: boolean;
  aceptaColectiva: boolean;
  objetivoUnidades: number | null;
  dividePaquetes: boolean;
  compradoresEligen: boolean;
  soloSurtidos: boolean;
};

const limpiarLista = (l: string[], max = 40) => Array.from(new Set(l.map((x) => x.trim().slice(0, 60)).filter(Boolean))).slice(0, max);

export async function guardarLote(d: DatosLote): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor');
  const { data: prov } = await supabase.rpc('mi_proveedor_aprobado');
  if (!prov) return { error: 'Tu cuenta de proveedor todavía no está aprobada.' };
  const solo = d.soloCompleto;
  const fila: Record<string, unknown> = {
    nombre: d.nombre.trim().slice(0, 100),
    categoria: d.categoria,
    estado_mercaderia: d.estadoMercaderia,
    descripcion: d.descripcion.trim().slice(0, 3000),
    fotos: d.fotos.slice(0, 10),
    inventario: d.inventario,
    neto_unidad_gs: Math.max(0, Math.round(d.netoUnidadGs || 0)),
    neto_completo_gs: d.netoCompletoGs ? Math.round(d.netoCompletoGs) : null,
    precio_volumen: d.precioVolumen
      .filter((t) => t.desde > 1 && t.neto_unidad_gs > 0)
      .sort((a, b) => a.desde - b.desde)
      .slice(0, 6),
    compra_minima: Math.max(1, Math.round(d.compraMinima || 1)),
    maximo_comprador: d.maximoComprador ? Math.round(d.maximoComprador) : null,
    garantia: d.garantia.trim().slice(0, 1000),
    fecha_limite: d.fechaLimite || null,
    costo_preparacion_gs: Math.max(0, Math.round(d.costoPreparacionGs || 0)),
    peso_unidad_kg: d.pesoUnidadKg && d.pesoUnidadKg > 0 ? d.pesoUnidadKg : null,
    logistica: d.logistica,
    solo_completo: solo,
    acepta_parciales: !solo && d.aceptaParciales,
    acepta_colectiva: !solo && d.aceptaColectiva,
    objetivo_unidades: !solo && d.aceptaColectiva && d.objetivoUnidades ? Math.round(d.objetivoUnidades) : null,
    divide_paquetes: !solo && d.dividePaquetes,
    compradores_eligen: !solo && !d.soloSurtidos && d.compradoresEligen,
    solo_surtidos: !solo && d.soloSurtidos,
    actualizado_en: new Date().toISOString(),
  };
  if (d.inventario === 'agrupado') {
    Object.assign(fila, {
      cantidad_total: Math.max(0, Math.round(d.cantidadTotal || 0)),
      marcas: limpiarLista(d.marcas),
      modelos: limpiarLista(d.modelos),
      talles: limpiarLista(d.talles),
      colores: limpiarLista(d.colores),
    });
  }
  if (d.id) {
    // Al corregir un lote rechazado vuelve a borrador
    const { error } = await supabase.from('lotes').update({ ...fila, estado: 'borrador' }).eq('id', d.id);
    refrescar(d.id);
    return error ? { error: error.message } : { id: d.id };
  }
  const { data, error } = await supabase.from('lotes').insert({ ...fila, proveedor_id: prov }).select('id').single();
  refrescar();
  if (error) return { error: error.message };
  return { id: data.id as string };
}

export async function borrarLote(id: string): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor');
  const { error } = await supabase.from('lotes').delete().eq('id', id);
  refrescar();
  return { error: error?.message };
}

/** Agrega variantes al inventario (importación o carga a mano). Con `reemplazar` borra las anteriores. */
export async function agregarItems(loteId: string, filas: FilaInventario[], reemplazar: boolean): Promise<R & { agregadas?: number }> {
  const { supabase } = await requerirSesion('/proveedor');
  if (!filas.length) return { error: 'No hay filas para agregar.' };
  if (filas.length > 20000) return { error: 'Máximo 20.000 filas por archivo.' };
  if (reemplazar) {
    const { error } = await supabase.from('lote_items').delete().eq('lote_id', loteId);
    if (error) return { error: error.message };
  }
  let agregadas = 0;
  for (let i = 0; i < filas.length; i += 500) {
    const tanda = filas.slice(i, i + 500).map((f) => ({
      lote_id: loteId,
      sku: f.sku,
      marca: f.marca,
      modelo: f.modelo,
      tipo: f.tipo,
      talle: f.talle,
      color: f.color,
      condicion: f.condicion,
      cantidad: f.cantidad,
      neto_unidad_gs: f.neto_unidad_gs,
    }));
    const { error } = await supabase.from('lote_items').insert(tanda);
    if (error) {
      refrescar(loteId);
      const repetido = error.message.includes('lote_items_sku_uidx');
      return {
        error: (repetido ? 'Hay códigos (sku) que ya están cargados en este lote. ' : '') + `Se agregaron ${agregadas} filas; falló a partir de la fila ${i + 2}: ${error.message}`,
        agregadas,
      };
    }
    agregadas += tanda.length;
  }
  refrescar(loteId);
  return { agregadas };
}

export async function borrarItem(loteId: string, itemId: string): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor');
  const { error } = await supabase.from('lote_items').delete().eq('id', itemId).eq('lote_id', loteId);
  refrescar(loteId);
  return { error: error?.message };
}

export async function enviarRevision(id: string): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor');
  const { error } = await supabase.rpc('enviar_lote_revision', { p_lote: id });
  refrescar(id);
  return { error: error?.message };
}

export async function retirarRevision(id: string): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor');
  const { error } = await supabase.rpc('retirar_lote_revision', { p_lote: id });
  refrescar(id);
  return { error: error?.message };
}

export async function pausarLote(id: string, pausar: string): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor');
  const { error } = await supabase.rpc('pausar_lote', { p_lote: id, p_pausar: pausar === 'si' });
  refrescar(id);
  return { error: error?.message };
}

// ── Surtidos predefinidos y reglas de composición (0049) ──────
export type DatosPaquete = {
  loteId: string;
  nombre: string;
  garantizado: string;
  unidades: number;
  cantidad: number;
  netoGs: number | null;
  composicion: { item: string; cantidad: number }[];
};

export async function guardarPaquete(d: DatosPaquete): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor');
  const comp = d.composicion.filter((c) => c.cantidad > 0);
  const unidades = comp.length ? comp.reduce((a, c) => a + c.cantidad, 0) : Math.round(d.unidades);
  if (d.nombre.trim().length < 2) return { error: 'Poné un nombre al surtido.' };
  if (!(unidades >= 1)) return { error: 'El surtido tiene que tener al menos 1 prenda.' };
  if (!(d.cantidad >= 1)) return { error: 'Indicá cuántos paquetes ofrecés.' };
  const { data, error } = await supabase
    .from('lote_paquetes')
    .insert({
      lote_id: d.loteId,
      nombre: d.nombre.trim().slice(0, 80),
      garantizado: d.garantizado.trim().slice(0, 500),
      unidades,
      cantidad: Math.round(d.cantidad),
      neto_gs: d.netoGs ? Math.round(d.netoGs) : null,
    })
    .select('id')
    .single();
  if (error) return { error: error.message };
  if (comp.length) {
    const r = await supabase.from('lote_paquete_items').insert(comp.map((c) => ({ paquete_id: data.id, item_id: c.item, cantidad: c.cantidad })));
    if (r.error) {
      await supabase.from('lote_paquetes').delete().eq('id', data.id);
      return { error: r.error.message };
    }
  }
  refrescar(d.loteId);
  return { id: data.id as string };
}

export async function borrarPaquete(loteId: string, id: string): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor');
  const { error } = await supabase.from('lote_paquetes').delete().eq('id', id).eq('lote_id', loteId);
  refrescar(loteId);
  return { error: error?.message };
}

export async function guardarRegla(loteId: string, dimension: string, valor: string, minPct: number, maxPct: number): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor');
  if (!valor.trim()) return { error: 'Elegí el valor de la regla.' };
  if (minPct < 0 || maxPct > 100 || minPct > maxPct) return { error: 'Revisá los porcentajes: el mínimo no puede ser mayor que el máximo.' };
  if (minPct === 0 && maxPct === 100) return { error: 'Poné un mínimo o un máximo.' };
  const { error } = await supabase.from('lote_reglas').insert({ lote_id: loteId, dimension, valor: valor.trim(), min_pct: minPct, max_pct: maxPct });
  refrescar(loteId);
  return { error: error?.message };
}

export async function borrarRegla(loteId: string, id: string): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor');
  const { error } = await supabase.from('lote_reglas').delete().eq('id', id).eq('lote_id', loteId);
  refrescar(loteId);
  return { error: error?.message };
}

// ─── Tanda 4: preparar pedidos y cobrar ───
export async function marcarPreparado(d: { envio: string; paquetes: number; pesoKg: number; dimensiones: string; fotos: string[]; nota: string }): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor/pedidos');
  const { error } = await supabase.rpc('lote_preparado', {
    p_envio: d.envio, p_paquetes: d.paquetes, p_peso_kg: d.pesoKg, p_dimensiones: d.dimensiones, p_fotos: d.fotos, p_nota: d.nota,
  });
  refrescar();
  return { error: error?.message };
}

export async function deshacerPreparado(envio: string): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor/pedidos');
  const { error } = await supabase.rpc('lote_preparado_deshacer', { p_envio: envio });
  refrescar();
  return { error: error?.message };
}

export async function guardarCuenta(d: { banco: string; titular: string; numero: string; documento: string; alias: string }): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor/cobros');
  const { error } = await supabase.rpc('guardar_cuenta_proveedor', {
    p_banco: d.banco, p_titular: d.titular, p_numero: d.numero, p_documento: d.documento, p_alias: d.alias,
  });
  refrescar();
  return { error: error?.message };
}

export async function informarFaltante(envio: string, unidades: number, descripcion: string): Promise<R> {
  const { supabase } = await requerirSesion('/proveedor/pedidos');
  const { error } = await supabase.rpc('proveedor_faltante', { p_envio: envio, p_unidades: unidades, p_descripcion: descripcion });
  refrescar();
  return { error: error?.message };
}
