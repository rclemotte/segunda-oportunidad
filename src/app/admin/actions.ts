'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { crearClienteServidor } from '@/lib/supabase/server';
import { enviarEmailRechazo } from '@/lib/emailRechazo';
import { requerirAdmin } from '@/lib/sesion';
import { limpiarFechaNacimiento } from '@/lib/edad';
import { limpiarGenero } from '@/lib/genero';

async function rpc(fn: string, args: Record<string, unknown>) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc(fn, args);
  revalidatePath('/admin', 'layout');
  return { error: error?.message };
}

export async function aprobarPago(compraId: string) {
  return rpc('aprobar_pago', { p_compra: compraId });
}

export async function rechazarPago(compraId: string, motivo: string) {
  return rpc('rechazar_pago', { p_compra: compraId, p_motivo: motivo });
}

export async function cancelarPedido(pedidoId: string) {
  return rpc('cancelar_pedido', { p_pedido: pedidoId });
}

/** `montoVisto` es el total que la persona vio y transfirió: si entró otra venta mientras tanto, no se registra de más. */
export async function liquidar(vendedorId: string, montoVisto: string, referencia: string) {
  const { supabase } = await requerirAdmin();
  const { data, error } = await supabase.from('saldos_vendedor').select('disponible_gs').eq('vendedor_id', vendedorId).maybeSingle();
  if (error) return { error: error.message };
  if (Number(data?.disponible_gs ?? 0) !== Number(montoVisto))
    return { error: 'El saldo de este vendedor cambió mientras tenías la página abierta y no se registró nada. Revisá el monto actualizado antes de marcarlo como transferido.' };
  return rpc('liquidar_vendedor', { p_vendedor: vendedorId, p_referencia: referencia });
}

export async function decidirVendedor(vendedorId: string, aprobado: boolean, motivo: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase
    .from('vendedores')
    .update({ estado_kyc: aprobado ? 'aprobado' : 'rechazado', motivo_rechazo: aprobado ? null : motivo || null })
    .eq('perfil_id', vendedorId);
  if (!error && aprobado) {
    await supabase.from('cuentas_cobro').update({ verificada: true }).eq('vendedor_id', vendedorId);
  }
  await supabase.rpc('registrar_auditoria', { p_accion: aprobado ? 'aprobar_kyc' : 'rechazar_kyc', p_entidad: 'vendedores', p_entidad_id: vendedorId });
  revalidatePath('/admin/vendedores');
  return { error: error?.message };
}

export async function aprobarVendedor(vendedorId: string) {
  return decidirVendedor(vendedorId, true, '');
}

export async function rechazarVendedor(vendedorId: string, motivo: string) {
  return decidirVendedor(vendedorId, false, motivo);
}

export async function verificarCuenta(vendedorId: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.from('cuentas_cobro').update({ verificada: true }).eq('vendedor_id', vendedorId);
  revalidatePath('/admin/vendedores');
  return { error: error?.message };
}

export async function retirarPrenda(prendaId: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.from('prendas').update({ estado: 'retirada' }).eq('id', prendaId).in('estado', ['activa', 'pausada']);
  revalidatePath('/admin/prendas');
  revalidatePath('/');
  return { error: error?.message };
}

/** Admin → Prendas: rechazar con motivo. La prenda se retira y el vendedor recibe el aviso (0085). */
export async function rechazarPrenda(prendaId: string, motivo: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('admin_rechazar_prenda', { p_prenda: prendaId, p_motivo: motivo });
  revalidatePath('/admin/prendas');
  revalidatePath('/');
  if (error && /admin_rechazar_prenda/.test(error.message)) return { error: 'Falta correr la migración 0085_rechazo_prendas.sql en Supabase.' };
  if (error) return { error: error.message };
  // Email al vendedor con el mismo motivo (además del aviso en la campanita)
  const { data: prenda } = await supabase.from('prendas').select('titulo, vendedor_id, rechazo_motivo').eq('id', prendaId).maybeSingle();
  if (prenda) {
    const { data: perfil } = await supabase.from('perfiles').select('nombre, email').eq('id', prenda.vendedor_id).maybeSingle();
    if (perfil?.email) {
      const nombre = (perfil.nombre || '').trim().split(/\s+/)[0] || '';
      await enviarEmailRechazo(perfil.email, nombre, prenda.titulo, prenda.rechazo_motivo ?? motivo);
    }
  }
  return {};
}

/** Admin → Prendas → A revisar: las fotos están bien, la publicación pasa a verse */
export async function aprobarFotosPrenda(prendaId: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.from('prendas').update({ moderacion: 'ok', moderacion_motivo: '' }).eq('id', prendaId);
  revalidatePath('/admin/prendas');
  revalidatePath('/');
  return { error: error?.message };
}

export async function aprobarSuscripcion(pagoId: string) {
  return rpc('aprobar_suscripcion', { p_pago: pagoId });
}

export async function rechazarSuscripcion(pagoId: string, motivo: string) {
  return rpc('rechazar_suscripcion', { p_pago: pagoId, p_motivo: motivo });
}

/** Dar un plan sin pago (prueba, cortesía). `dias` llega como texto desde el prompt del botón. */
export async function regalarPlan(vendedorId: string, plan: string, dias: string) {
  const n = parseInt(dias, 10);
  if (!n || n <= 0) return { error: 'Escribí una cantidad de días válida' };
  return rpc('regalar_plan', { p_vendedor: vendedorId, p_plan: plan, p_dias: n });
}

export async function quitarPlan(vendedorId: string) {
  return rpc('quitar_plan', { p_vendedor: vendedorId });
}

/** Fecha AAAA-MM-DD de un campo date, o null */
function fechaForm(form: FormData, k: string) {
  const v = String(form.get(k) ?? '');
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

/** Admin → Planes: guarda precio, comisión y límites de un plan (formulario) */
export async function guardarPlan(form: FormData) {
  const supabase = crearClienteServidor();
  const codigo = String(form.get('codigo') ?? '');
  const num = (k: string) => {
    const v = String(form.get(k) ?? '').replace(/\./g, '').trim();
    return v === '' ? null : Number(v);
  };
  const cambios = {
    nombre: String(form.get('nombre') ?? '').trim(),
    precio_gs: num('precio_gs') ?? 0,
    comision_pct: num('comision_pct') ?? 0,
    max_productos: num('max_productos'),
    promo_max_productos: num('promo_max_productos'),
    promo_hasta: fechaForm(form, 'promo_hasta'),
    gratis_hasta: codigo === 'ninguno' ? null : fechaForm(form, 'gratis_hasta'),
    max_destacados: num('max_destacados') ?? 0,
    muestra_tienda: form.get('muestra_tienda') === 'on',
    destaca: form.get('destaca') === 'on',
    tendencias: form.get('tendencias') === 'on',
    inventario: form.get('inventario') === 'on',
    punto_venta: form.get('punto_venta') === 'on',
    descuento_cantidad: form.get('descuento_cantidad') === 'on',
    vence_publicacion: form.get('vence_publicacion') === 'on',
    dias_publicacion: Math.min(90, Math.max(1, Math.round(num('dias_publicacion') ?? 7))),
    revende: form.get('revende') === 'on',
    visible: codigo === 'ninguno' || form.get('visible') === 'on',
    prueba: codigo !== 'ninguno' && form.get('prueba') === 'on',
    descripcion: String(form.get('descripcion') ?? '').trim().slice(0, 140),
  };
  if (!cambios.nombre) throw new Error('El plan necesita un nombre');
  if (cambios.promo_max_productos !== null && !(cambios.promo_max_productos > 0)) throw new Error('El máximo de la promo tiene que ser mayor a 0');
  // La prueba gratis es de un solo plan: si se marca acá, se saca de los demás
  if (cambios.prueba) await supabase.from('planes').update({ prueba: false }).neq('codigo', codigo);
  const { error } = await supabase.from('planes').update(cambios).eq('codigo', codigo);
  if (error) throw new Error(error.message);
  revalidatePath('/admin/planes');
  revalidatePath('/vender', 'layout');
}

/** Días de la prueba gratis (0 = sin prueba) */
export async function guardarDiasPrueba(form: FormData) {
  const supabase = crearClienteServidor();
  const dias = Math.round(Number(String(form.get('dias') ?? '0').trim() || 0));
  if (!(dias >= 0 && dias <= 90)) throw new Error('Los días de prueba tienen que estar entre 0 y 90');
  const { error } = await supabase.from('ajustes').upsert({ clave: 'dias_prueba', valor: dias });
  if (error) throw new Error(error.message);
  revalidatePath('/admin/planes');
  revalidatePath('/vender', 'layout');
}

/** Tope de comisión para promociones (0 = sin tope) */
export async function guardarTopeComision(form: FormData) {
  const supabase = crearClienteServidor();
  const tope = Number(String(form.get('tope') ?? '0').trim() || 0);
  if (!(tope >= 0 && tope <= 50)) throw new Error('El tope tiene que estar entre 0 y 50');
  const { error } = await supabase.from('ajustes').upsert({ clave: 'comision_tope_pct', valor: tope });
  if (error) throw new Error(error.message);
  revalidatePath('/admin/planes');
  revalidatePath('/vender', 'layout');
}

// ─── Faltas de vendedores (0030) ───
export async function registrarFalta(vendedorId: string, nota: string) {
  return rpc('registrar_falta', { p_vendedor: vendedorId, p_pedido: null, p_motivo: 'sin_stock', p_nota: nota ?? '' });
}

/** Cancela el pedido porque el vendedor ya no tenía la prenda y le registra una falta. */
export async function cancelarSinStock(pedidoId: string, vendedorId: string, nota: string) {
  const supabase = crearClienteServidor();
  const c = await supabase.rpc('cancelar_pedido', { p_pedido: pedidoId });
  if (c.error) return { error: c.error.message };
  const f = await supabase.rpc('registrar_falta', { p_vendedor: vendedorId, p_pedido: pedidoId, p_motivo: 'sin_stock', p_nota: nota ?? '' });
  revalidatePath('/admin', 'layout');
  return { error: f.error ? `Se canceló el pedido, pero no se registró la falta: ${f.error.message}` : undefined };
}

export async function anularFalta(faltaId: string, motivo: string) {
  return rpc('anular_falta', { p_falta: faltaId, p_motivo: motivo ?? '' });
}

export async function levantarSuspension(vendedorId: string) {
  return rpc('levantar_suspension', { p_vendedor: vendedorId });
}

export async function hacerFundadora(vendedorId: string) {
  return rpc('hacer_fundadora', { p_vendedor: vendedorId });
}

/** Ofertas de precio encendidas o apagadas (0033). Al apagarlas se cancelan las pendientes; las aceptadas se respetan. */
export async function guardarOfertasActivas(form: FormData) {
  const supabase = crearClienteServidor();
  const activas = String(form.get('activas') ?? '0') === '1';
  const { error } = await supabase.rpc('admin_ofertas_activas', { p_activas: activas });
  if (error) throw new Error(error.message);
  revalidatePath('/admin/promociones');
  revalidatePath('/prenda/[id]', 'page');
}

/** Parámetros del aporte de Pasamanos y del motor de rentabilidad (0034). Solo claves pm_*. */
const CLAVES_PM = [
  'pm_activo',
  'pm_aporte_2_pct',
  'pm_aporte_3_pct',
  'pm_aporte_4_pct',
  'pm_minimo_gs',
  'pm_tope_pedido_pct',
  'pm_margen_min_pct',
  'pm_procesamiento_pct',
  'pm_iva_pct',
  'pm_costos_gs',
  'pm_presupuesto_mensual_gs',
  'pm_presupuesto_semanal_gs',
  'pm_presupuesto_diario_gs',
  'pm_tope_comprador_mes_gs',
  'pm_pts_activo',
  'pm_pts_por_mil',
  'pm_pts_valor_gs',
  'pm_pts_vence_meses',
  'pm_pts_tope_pct',
  'pm_pts_presupuesto_mensual_gs',
  'pm_cupon_carrito_activo',
  'pm_cupon_carrito_pct',
  'pm_cupon_carrito_dias',
] as const;

export async function guardarParametrosPm(form: FormData) {
  const supabase = crearClienteServidor();
  for (const clave of CLAVES_PM) {
    if (clave === 'pm_activo') continue;
    const crudo = String(form.get(clave) ?? '').trim();
    if (crudo === '') continue;
    // Montos en Gs. con puntos de miles; porcentajes con coma o punto decimal
    const valor = clave.endsWith('_gs') ? Number(crudo.replace(/\./g, '')) : Number(crudo.replace(',', '.'));
    if (!Number.isFinite(valor) || valor < 0) throw new Error(`Revisá el valor de ${clave}`);
    const { error } = await supabase.rpc('admin_guardar_pm', { p_clave: clave, p_valor: valor });
    if (error) {
      // Parámetros de la 0036 (puntos, automatización): si la migración no corrió, se saltean
      if (/pm_pts_|pm_cupon_/.test(clave)) continue;
      throw new Error(error.message);
    }
  }
  // Planes que reciben el aporte (solo si el formulario es el de "Aporte": cada pestaña guarda lo suyo)
  if (form.get('planes_aporte') === '1') for (const codigo of ['ninguno', 'emprende', 'pro', 'business']) {
    const { error } = await supabase.from('planes').update({ aporte_pasamanos: form.get(`plan_${codigo}`) === 'on' }).eq('codigo', codigo);
    if (error && !/aporte_pasamanos/.test(error.message)) throw new Error(error.message);
  }
  revalidatePath('/admin/promociones');
  revalidatePath('/admin/club');
}

/** Interruptor inmediato del aporte de Pasamanos */
export async function guardarAporteActivo(form: FormData) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('admin_guardar_pm', { p_clave: 'pm_activo', p_valor: String(form.get('activo')) === '1' ? 1 : 0 });
  if (error) throw new Error(error.message);
  revalidatePath('/admin/promociones');
}

/** Admin → Reportes: horas sin cambios para contar un carrito como abandonado (0035) */
export async function guardarHorasAbandono(form: FormData) {
  const supabase = crearClienteServidor();
  const horas = Math.round(Number(String(form.get('horas') ?? '').replace(',', '.')));
  if (!Number.isFinite(horas) || horas < 1 || horas > 720) throw new Error('Poné entre 1 y 720 horas');
  const { error } = await supabase.rpc('admin_guardar_pm', { p_clave: 'pm_carrito_abandono_horas', p_valor: horas });
  if (error) throw new Error(error.message);
  revalidatePath('/admin/reportes');
}

// ── Segunda etapa (0036): cupones de Pasamanos y carritos abandonados ──

/** Admin → Cupones: crear un cupón (de Pasamanos, de una tienda o compartido) */
export async function crearCuponAdmin(form: FormData) {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const txt = (k: string) => String(form.get(k) ?? '').trim();
  const numero = (k: string) => Number(txt(k).replace(/\./g, '').replace(',', '.')) || 0;
  const codigo = txt('codigo').toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (codigo.length < 3) throw new Error('El código va de 3 a 30 letras o números');
  const tipo = txt('tipo') === 'monto' ? 'monto' : 'pct';
  const tienda = txt('vendedor_id') || null;
  const financia = !tienda ? 'pasamanos' : txt('financia') === 'compartido' ? 'compartido' : 'vendedor';
  const fecha = (x: string, fin: boolean) => (/^\d{4}-\d{2}-\d{2}$/.test(x) ? new Date(`${x}T${fin ? '23:59:59' : '00:00:00'}-03:00`).toISOString() : null);
  let comprador: string | null = null;
  const email = txt('email').toLowerCase();
  if (email) {
    const { data } = await supabase.from('perfiles').select('id').ilike('email', email).maybeSingle();
    if (!data) throw new Error('No hay una cuenta con ese email');
    comprador = data.id;
  }
  const planes = ['ninguno', 'emprende', 'pro'].filter((c) => form.get(`plan_${c}`) === 'on');
  const { error } = await supabase.from('cupones').insert({
    codigo,
    descripcion: txt('descripcion').slice(0, 120),
    tipo,
    valor: numero('valor'),
    tope_gs: numero('tope_gs') || null,
    minimo_gs: numero('minimo_gs'),
    desde: fecha(txt('desde'), false),
    hasta: fecha(txt('hasta'), true),
    usos_max: numero('usos_max') || null,
    por_persona: Math.max(1, numero('por_persona') || 1),
    comprador_id: comprador,
    vendedor_id: tienda,
    financia,
    pasamanos_pct: financia === 'compartido' ? numero('pasamanos_pct') : 0,
    planes: !tienda && planes.length ? planes : null,
    primera_compra: form.get('primera_compra') === 'on',
    solo_club: form.get('solo_club') === 'on',
    origen: 'manual',
    creado_por: user?.id ?? null,
  });
  if (error) throw new Error(/duplicate|unique/.test(error.message) ? 'Ese código ya existe' : error.message);
  revalidatePath('/admin/cupones');
  // Vuelve a la lista donde quedó el cupón nuevo
  redirect(tienda ? '/admin/cupones?ver=tiendas' : '/admin/cupones');
}

export async function alternarCuponAdmin(form: FormData) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.from('cupones').update({ activo: String(form.get('activo')) === '1' }).eq('id', String(form.get('id')));
  if (error) throw new Error(error.message);
  revalidatePath('/admin/cupones');
}

/** Admin → Carritos: marca el carrito como contactado y, si se pide, le crea su cupón */
export async function contactarCarrito(id: string, conCupon: boolean): Promise<{ cupon?: string | null; error?: string }> {
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('admin_marcar_contactado', { p_carrito: id, p_con_cupon: conCupon });
  if (error) return { error: error.message };
  revalidatePath('/admin/carritos');
  return { cupon: (data as string | null) ?? null };
}

/** Forma de envío: nombre, descripción, precio por paquete y si se ofrece (Admin → Envíos) */
export async function guardarTarifa(form: FormData) {
  const supabase = crearClienteServidor();
  const codigo = String(form.get('codigo') ?? '');
  const nombre = String(form.get('nombre') ?? '').trim().slice(0, 60);
  if (!nombre) throw new Error('La forma de envío necesita un nombre');
  const cambios: Record<string, unknown> = {
    nombre,
    descripcion: String(form.get('descripcion') ?? '').trim().slice(0, 140),
    activo: form.get('activo') === 'on',
  };
  if (form.has('precio_gs')) {
    const precio = Number(String(form.get('precio_gs') ?? '').replace(/\D/g, '') || 0);
    if (!(precio >= 0 && precio <= 1_000_000)) throw new Error('Precio no válido');
    cambios.precio_gs = precio;
  }
  const { error } = await supabase.from('tarifas_envio').update(cambios).eq('codigo', codigo);
  if (error) throw new Error(error.message);
  revalidatePath('/admin/envios');
  revalidatePath('/checkout');
}

// ── Tanda 3 logística (0041) ──
export async function registrarReserva(tipo: string, monto: number, concepto: string, incidencia: string | null, periodo: string | null, nota: string) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.rpc('reserva_registrar', {
    p_tipo: tipo, p_monto: monto, p_concepto: concepto, p_incidencia: incidencia, p_periodo: periodo, p_nota: nota,
  });
  revalidatePath('/admin', 'layout');
  return { error: error?.message };
}

export async function borrarReserva(id: string) {
  return rpc('reserva_borrar', { p_id: id });
}

export async function cargarFactura(numero: string, desde: string, hasta: string, monto: number, lineas: { codigo: string; monto: string }[], nota: string) {
  const supabase = crearClienteServidor();
  const { data, error } = await supabase.rpc('conc_cargar_factura', {
    p_transportadora: 'multienvios', p_numero: numero, p_desde: desde, p_hasta: hasta, p_monto: monto, p_lineas: lineas, p_nota: nota,
  });
  revalidatePath('/admin', 'layout');
  return { error: error?.message, estado: (data as { estado?: string } | null)?.estado };
}

export async function estadoFactura(id: string, estado: string, referencia = '') {
  return rpc('conc_estado_factura', { p_factura: id, p_estado: estado, p_referencia: referencia || null });
}

export async function borrarFactura(id: string) {
  return rpc('conc_borrar_factura', { p_factura: id });
}

// ── Pasamanos Club (0043) ─────────────────────────────────────
export async function resolverSolicitudClub(id: string, aprobar: string, motivo = '') {
  return rpc('admin_club_resolver', { p_solicitud: id, p_aprobar: aprobar === 'si', p_motivo: motivo });
}

export async function accionTiendaClub(vendedorId: string, accion: string, motivo = '') {
  return rpc('admin_club_tienda', { p_vendedor: vendedorId, p_accion: accion, p_motivo: motivo });
}

export async function accionBeneficioClub(id: string, accion: string, motivo = '') {
  return rpc('admin_club_beneficio', { p_id: id, p_accion: accion, p_motivo: motivo });
}

/** Alertas de fraude del Club (0047): 'liberar' o 'anular' los puntos en revisión, o 'vista' */
export async function alertaClub(id: string, accion: string) {
  return rpc('admin_club_alerta', { p_id: id, p_accion: accion });
}

/** Puntos Club (0046): 'club_pts_activo' o 'club_pts_canje_global', 'si' / 'no' */
export async function interruptorPuntosClub(clave: string, activo: string) {
  return rpc('admin_club_puntos_interruptor', { p_clave: clave, p_activo: activo === 'si' });
}

/** Fecha de nacimiento cargada a mano por un admin mirando la cédula (0090). Vacía = borrarla. */
export async function guardarFechaNacimiento(perfilId: string, valor: string) {
  const { supabase } = await requerirAdmin();
  const f = limpiarFechaNacimiento(valor);
  if (f === 'invalida') return { error: 'Fecha no válida: tiene que ser de hace al menos 13 años.' };
  const { error } = await supabase.from('perfiles').update({ fecha_nacimiento: f }).eq('id', perfilId);
  if (error) return { error: /fecha_nacimiento/.test(error.message) ? 'Falta correr la migración 0090 en Supabase.' : error.message };
  revalidatePath('/admin/vendedores');
  revalidatePath('/admin/actividad');
  return {};
}

/** Género cargado o corregido por un admin (0091). Vacío = sin dato. */
export async function guardarGenero(perfilId: string, valor: string) {
  const { supabase } = await requerirAdmin();
  const g = limpiarGenero(valor);
  const { error } = await supabase.from('perfiles').update({ genero: g, genero_origen: g ? 'admin' : null }).eq('id', perfilId);
  if (error) return { error: /genero/.test(error.message) ? 'Falta correr la migración 0091 en Supabase.' : error.message };
  revalidatePath('/admin/usuarios');
  revalidatePath('/admin/actividad');
  return {};
}

/** Estima por el nombre el género de quien no tiene dato (no toca lo declarado ni lo cargado por admin). */
export async function estimarGeneros() {
  const { supabase } = await requerirAdmin();
  const { data, error } = await supabase.rpc('admin_estimar_genero');
  if (error) return { error: /admin_estimar_genero/.test(error.message) ? 'Falta correr la migración 0091 en Supabase.' : error.message };
  revalidatePath('/admin/usuarios');
  revalidatePath('/admin/actividad');
  return { cambiados: Number(data) || 0 };
}

/** Fotos de la cédula de una persona (vendedores), para Admin → Usuarios: URLs firmadas de 10 minutos y queda en auditoría. */
export async function verCedula(perfilId: string) {
  const { supabase } = await requerirAdmin();
  const { data, error } = await supabase
    .from('vendedores_privado')
    .select('nombre_completo, ci_numero, ci_frente_path, ci_dorso_path')
    .eq('perfil_id', perfilId)
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: 'Esta persona no cargó su cédula (solo la piden al registrarse como vendedor).' };
  const paths = [data.ci_frente_path, data.ci_dorso_path].filter(Boolean) as string[];
  const { data: firmadas } = paths.length ? await supabase.storage.from('documentos').createSignedUrls(paths, 600) : { data: [] };
  await supabase.rpc('registrar_auditoria', { p_accion: 'ver_kyc', p_entidad: 'vendedores', p_entidad_id: perfilId });
  const urlDe = new Map((firmadas ?? []).filter((f) => f.path && f.signedUrl).map((f) => [f.path as string, f.signedUrl]));
  return {
    nombre: data.nombre_completo as string,
    numero: data.ci_numero as string,
    frente: data.ci_frente_path ? urlDe.get(data.ci_frente_path) ?? null : null,
    dorso: data.ci_dorso_path ? urlDe.get(data.ci_dorso_path) ?? null : null,
  };
}

/** Número de cédula cargado o corregido por un admin (0097). Vacío = borrarlo. */
export async function guardarCedula(perfilId: string, valor: string) {
  const { supabase } = await requerirAdmin();
  const limpio = valor.replace(/\D/g, '');
  if (limpio && !/^\d{5,9}$/.test(limpio)) return { error: 'La cédula tiene que tener entre 5 y 9 números.' };
  const { error } = await supabase.from('perfiles').update({ ci_numero: limpio || null }).eq('id', perfilId);
  if (error) return { error: /ci_numero/.test(error.message) ? 'Falta correr la migración 0097 en Supabase.' : error.message };
  revalidatePath('/admin/usuarios');
  return {};
}
