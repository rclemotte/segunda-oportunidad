'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { limpiarFechaNacimiento } from '@/lib/edad';
import { avisarAdmins } from '@/lib/avisos';

export type DatosVendedor = {
  alias: string;
  ciudad: string;
  departamento: string;
  nombreCompleto: string;
  ciNumero: string;
  whatsapp: string;
  /** 0090: AAAA-MM-DD, obligatoria para vendedores (va a perfiles.fecha_nacimiento) */
  fechaNacimiento?: string;
  /** Dónde se retiran sus ventas (la transportadora lo pide para el retiro a domicilio) */
  direccionRetiro: string;
  referenciaRetiro: string;
  ubicacionRetiro: string;
  /** 0039: datos completos para la solicitud de retiro */
  barrioRetiro: string;
  numeroRetiro: string;
  horariosRetiro: string;
  instruccionesRetiro: string;
  latRetiro: number | null;
  lngRetiro: number | null;
  ciFrentePath: string | null;
  ciDorsoPath: string | null;
  banco: string;
  tipoCuenta: 'caja_ahorro' | 'cuenta_corriente' | 'billetera';
  numeroCuenta: string;
  titular: string;
  ciTitular: string;
};

export async function guardarVendedor(d: DatosVendedor) {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };

  const req = [d.alias, d.ciudad, d.departamento, d.nombreCompleto, d.ciNumero, d.whatsapp, d.direccionRetiro, d.banco, d.numeroCuenta, d.titular, d.ciTitular];
  if (req.some((v) => !v?.trim())) return { error: 'Completá todos los campos.' };
  const fechaNacimiento = limpiarFechaNacimiento(d.fechaNacimiento);
  if (!fechaNacimiento) return { error: 'Completá tu fecha de nacimiento (como figura en la cédula).' };
  if (fechaNacimiento === 'invalida') return { error: 'Revisá tu fecha de nacimiento: tiene que ser como figura en la cédula.' };
  if (/\d{6,}|@|https?:/i.test(d.alias)) return { error: 'El alias no puede tener teléfonos, emails ni links.' };

  const { data: existe } = await supabase.from('vendedores').select('perfil_id').eq('perfil_id', user.id).maybeSingle();

  const v = { alias: d.alias.trim(), ciudad: d.ciudad.trim(), departamento: d.departamento };
  const r1 = existe
    ? await supabase.from('vendedores').update(v).eq('perfil_id', user.id)
    : await supabase.from('vendedores').insert({ perfil_id: user.id, ...v });
  if (r1.error) return { error: r1.error.message };

  const privado = {
    perfil_id: user.id,
    nombre_completo: d.nombreCompleto.trim(),
    ci_numero: d.ciNumero.trim(),
    whatsapp: d.whatsapp.trim(),
    direccion_retiro: d.direccionRetiro.trim().slice(0, 200),
    referencia_retiro: d.referenciaRetiro.trim().slice(0, 200),
    ubicacion_retiro: /^https?:\/\//i.test(d.ubicacionRetiro.trim()) ? d.ubicacionRetiro.trim().slice(0, 500) : '',
    ...(d.ciFrentePath ? { ci_frente_path: d.ciFrentePath } : {}),
    ...(d.ciDorsoPath ? { ci_dorso_path: d.ciDorsoPath } : {}),
    actualizado_en: new Date().toISOString(),
  };
  const coordOk = (n: number | null, min: number, max: number) => (typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max ? Number(n.toFixed(6)) : null);
  const retiro = {
    barrio_retiro: (d.barrioRetiro ?? '').trim().slice(0, 60),
    numero_retiro: (d.numeroRetiro ?? '').trim().slice(0, 20),
    horarios_retiro: (d.horariosRetiro ?? '').trim().slice(0, 120),
    instrucciones_retiro: (d.instruccionesRetiro ?? '').trim().slice(0, 200),
    lat_retiro: coordOk(d.latRetiro, -28, -19),
    lng_retiro: coordOk(d.lngRetiro, -63, -54),
  };
  let r2 = await supabase.from('vendedores_privado').upsert({ ...privado, ...retiro });
  // Si la migración 0039 todavía no corrió, se guarda sin los datos nuevos
  if (r2.error && /column|schema cache/i.test(r2.error.message)) r2 = await supabase.from('vendedores_privado').upsert(privado);
  if (r2.error) return { error: r2.error.message };

  const cuenta = {
    vendedor_id: user.id,
    banco: d.banco.trim(),
    tipo_cuenta: d.tipoCuenta,
    numero_cuenta: d.numeroCuenta.trim(),
    titular: d.titular.trim(),
    ci_titular: d.ciTitular.trim(),
  };
  const { data: cuentaExiste } = await supabase.from('cuentas_cobro').select('vendedor_id, banco, numero_cuenta, titular').eq('vendedor_id', user.id).maybeSingle();
  const cuentaCambio = !!cuentaExiste && (cuentaExiste.banco !== cuenta.banco || cuentaExiste.numero_cuenta !== cuenta.numero_cuenta || cuentaExiste.titular !== cuenta.titular);
  const r3 = cuentaExiste
    ? await supabase.from('cuentas_cobro').update(cuenta).eq('vendedor_id', user.id)
    : await supabase.from('cuentas_cobro').insert(cuenta);
  if (r3.error) return { error: r3.error.message };

  const rp = await supabase.from('perfiles').update({ telefono: d.whatsapp.trim(), fecha_nacimiento: fechaNacimiento }).eq('id', user.id);
  // Si la migración 0090 todavía no corrió, se guarda sin la fecha
  if (rp.error) await supabase.from('perfiles').update({ telefono: d.whatsapp.trim() }).eq('id', user.id);

  if (!existe) {
    await avisarAdmins({
      asunto: `Nuevo vendedor para aprobar: ${v.alias}`,
      titulo: 'Se registró un vendedor nuevo',
      lineas: [['Tienda', v.alias], ['Ciudad', `${v.ciudad}, ${v.departamento}`], 'Revisá su cédula y su cuenta de cobro para que pueda cobrar.'],
      boton: { texto: 'Revisar en Admin → Vendedores', ruta: '/admin/vendedores' },
    });
  } else if (cuentaCambio) {
    await avisarAdmins({
      asunto: `Cuenta de cobro cambiada: ${v.alias}`,
      titulo: 'Un vendedor cambió su cuenta de cobro',
      lineas: [['Tienda', v.alias], ['Banco', cuenta.banco], 'Verificala antes de la próxima liquidación.'],
      boton: { texto: 'Revisar en Admin → Vendedores', ruta: '/admin/vendedores' },
    });
  }

  revalidatePath('/vender');
  return { ok: true };
}

/** Dirección de la tienda (pasamanos.com.py/tienda/<slug>) y presentación */
export async function guardarTienda(slug: string, descripcion: string): Promise<{ error?: string; slug?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  const desc = descripcion.trim().slice(0, 300);
  if (/(\+?595|09\d{2})[\s.-]?\d{3}[\s.-]?\d{3}|[\w.-]+@[\w-]+\.\w+|https?:\/\/|wa\.me/i.test(desc)) {
    return { error: 'No incluyas teléfonos, emails ni links: las ventas se hacen por la plataforma.' };
  }
  // La base normaliza el nombre (minúsculas, sin tildes, guiones) y valida que no esté usado
  const { data, error } = await supabase
    .from('vendedores')
    .update({ slug: slug.trim(), descripcion_tienda: desc })
    .eq('perfil_id', user.id)
    .select('slug')
    .single();
  if (error) return { error: error.message };
  revalidatePath('/vender');
  revalidatePath('/vender/tienda');
  revalidatePath(`/tienda/${data.slug}`);
  return { slug: data.slug };
}

/** Foto de perfil y portada de la tienda (0068). `null` = quitarla. Solo rutas de su carpeta en el bucket `prendas`. */
export async function guardarFotosTienda(fotos: { perfil?: string | null; portada?: string | null }): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  const cambios: { foto_perfil?: string | null; foto_portada?: string | null } = {};
  const valida = (r: string | null) => r === null || new RegExp(`^${user.id}/tienda/[\\w.-]+$`).test(r);
  if (fotos.perfil !== undefined) {
    if (!valida(fotos.perfil)) return { error: 'Foto no válida.' };
    cambios.foto_perfil = fotos.perfil;
  }
  if (fotos.portada !== undefined) {
    if (!valida(fotos.portada)) return { error: 'Foto no válida.' };
    cambios.foto_portada = fotos.portada;
  }
  const { data, error } = await supabase.from('vendedores').update(cambios).eq('perfil_id', user.id).select('slug').single();
  if (error) {
    return { error: /foto_perfil|foto_portada|fotos_tienda/.test(error.message) ? 'Falta actualizar la base (migración 0068). Avisá al administrador.' : error.message };
  }
  revalidatePath('/vender/tienda');
  if (data?.slug) revalidatePath(`/tienda/${data.slug}`);
  revalidatePath('/');
  return {};
}

/** Descuento progresivo de la tienda (0031): % para la 2ª prenda, la 3ª y la 4ª y siguientes (prenda por prenda). */
export async function guardarDescuentoCantidad(pct2: number, pct3: number, pct4 = 0): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  const a = Math.round(Number(pct2) || 0);
  const b = Math.round(Number(pct3) || 0);
  const c = Math.round(Number(pct4) || 0);
  if ([a, b, c].some((x) => x < 0 || x > 50)) return { error: 'Cada descuento va de 0% a 50%.' };
  // descuento_4_pct es de 0028: si la migración no corrió, se guardan solo los dos primeros
  let { error } = await supabase.from('vendedores').update({ descuento_2_pct: a, descuento_3_pct: b, descuento_4_pct: c }).eq('perfil_id', user.id);
  if (error && /descuento_4_pct/.test(error.message)) {
    if (c > 0) return { error: 'Falta actualizar la base para el descuento por 4 prendas. Avisá al administrador.' };
    ({ error } = await supabase.from('vendedores').update({ descuento_2_pct: a, descuento_3_pct: b }).eq('perfil_id', user.id));
  }
  if (error) return { error: error.message };
  revalidatePath('/vender/tienda');
  return {};
}

export type DatosMultiplica = {
  activo: boolean;
  pct2: number;
  pct3: number;
  pct4: number;
  minimoGs: number;
  /** yyyy-mm-dd o '' (sin fecha) */
  desde: string;
  hasta: string;
  acumula: boolean;
};

/** Pasamanos Multiplica (0033): descuento por llevar varias prendas de la tienda, con mínimo, fechas y acumulación. */
export async function guardarMultiplica(d: DatosMultiplica): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  const [a, b, c] = [d.pct2, d.pct3, d.pct4].map((x) => Math.round(Number(x) || 0));
  if ([a, b, c].some((x) => x < 0 || x > 50)) return { error: 'Cada descuento va de 0% a 50%.' };
  const minimo = Math.round(Number(d.minimoGs) || 0);
  if (minimo < 0 || minimo > 100_000_000) return { error: 'Revisá el monto mínimo.' };
  // Fechas en hora de Paraguay: desde las 00:00 del primer día hasta las 23:59 del último
  const fecha = (x: string, fin: boolean) => (/^\d{4}-\d{2}-\d{2}$/.test(x) ? new Date(`${x}T${fin ? '23:59:59' : '00:00:00'}-03:00`).toISOString() : null);
  const desde = fecha(d.desde, false);
  const hasta = fecha(d.hasta, true);
  if (desde && hasta && hasta <= desde) return { error: 'La fecha de fin tiene que ser después de la de inicio.' };
  const { error } = await supabase
    .from('vendedores')
    .update({
      descuento_2_pct: a,
      descuento_3_pct: b,
      descuento_4_pct: c,
      multiplica_activo: !!d.activo,
      multiplica_minimo_gs: minimo,
      multiplica_desde: desde,
      multiplica_hasta: hasta,
      multiplica_acumula: !!d.acumula,
    })
    .eq('perfil_id', user.id);
  if (error) return { error: /multiplica_/.test(error.message) ? 'Falta actualizar la base (migración 0033). Avisá al administrador.' : error.message };
  revalidatePath('/vender/multiplica');
  return {};
}

export type DatosMonto = {
  activo: boolean;
  acumula: boolean;
  /** Hasta 3 tramos: desde cuánto (Gs., precios vigentes sin envío) y qué % */
  tramos: { desde: number; pct: number }[];
};

/** Descuento por monto mínimo de compra (0035, spec §13): lo paga el vendedor. */
export async function guardarMonto(d: DatosMonto): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  const tramos = (d.tramos ?? [])
    .map((t) => ({ desde: Math.round(Number(t.desde) || 0), pct: Math.round(Number(t.pct) || 0) }))
    .filter((t) => t.pct > 0 || t.desde > 0)
    .sort((a, b) => a.desde - b.desde)
    .slice(0, 3);
  for (const t of tramos) {
    if (t.pct <= 0 || t.pct > 50) return { error: 'Cada descuento va de 1% a 50%.' };
    if (t.desde <= 0 || t.desde > 100_000_000) return { error: 'Poné desde qué monto vale cada descuento.' };
  }
  if (new Set(tramos.map((t) => t.desde)).size !== tramos.length) return { error: 'Dos descuentos no pueden empezar en el mismo monto.' };
  if (d.activo && !tramos.length) return { error: 'Cargá al menos un descuento para activar la promoción.' };
  const fila: Record<string, number | boolean> = { monto_activo: !!d.activo && tramos.length > 0, monto_acumula: !!d.acumula };
  [0, 1, 2].forEach((k) => {
    fila[`monto_${k + 1}_desde_gs`] = tramos[k]?.desde ?? 0;
    fila[`monto_${k + 1}_pct`] = tramos[k]?.pct ?? 0;
  });
  const { error } = await supabase.from('vendedores').update(fila).eq('perfil_id', user.id);
  if (error) return { error: /monto_/.test(error.message) ? 'Falta actualizar la base (migración 0035). Avisá al administrador.' : error.message };
  revalidatePath('/vender/multiplica');
  return {};
}

/** Marca qué prendas participan de Pasamanos Multiplica (todas, ninguna o una por una). */
export async function participarMultiplica(ids: string[], participa: boolean): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  if (!ids.length) return {};
  const { error } = await supabase.from('prendas').update({ multiplica: participa }).in('id', ids.slice(0, 500)).eq('vendedor_id', user.id);
  if (error) return { error: error.message };
  revalidatePath('/vender/multiplica');
  return {};
}

// ── Segunda etapa (0036): socios del Club, campañas y cupones de la tienda ──

async function vendedorActual() {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

const falta0036 = (m: string) => (/club_|campanas|cupones/.test(m) ? 'Falta actualizar la base (migración 0036). Avisá al administrador.' : m);

/** Descuento para socios de Pasamanos Club: lo paga la tienda */
export type DatosCampana = {
  tipo: 'flash' | 'liquidacion';
  nombre: string;
  pct: number;
  /** yyyy-mm-ddThh:mm en hora de Paraguay (flash) */
  desde: string;
  hasta: string;
  diasMin: number;
  /** vacío = toda la tienda */
  prendas: string[];
};

/** Valida una campaña y arma sus columnas (sin el dueño ni el tipo). La usan crear y editar. */
function filaCampana(d: DatosCampana): { error: string } | { fila: Record<string, unknown> } {
  const pct = Math.round(Number(d.pct) || 0);
  if (pct < 1 || pct > 70) return { error: 'El descuento va de 1% a 70%.' };
  const hora = (x: string) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(x) ? new Date(`${x}:00-03:00`).toISOString() : null);
  const fila: Record<string, unknown> = { nombre: (d.nombre || '').trim().slice(0, 60), pct, prendas: d.prendas?.length ? d.prendas.slice(0, 500) : null };
  if (d.tipo === 'flash') {
    const desde = hora(d.desde);
    const hasta = hora(d.hasta);
    if (!desde || !hasta) return { error: 'Elegí el día y la hora de inicio y de fin.' };
    if (hasta <= desde) return { error: 'El fin tiene que ser después del inicio.' };
    if (new Date(hasta).getTime() - new Date(desde).getTime() > 7 * 86400_000) return { error: 'Una oferta flash dura como máximo 7 días.' };
    Object.assign(fila, { desde, hasta });
  } else {
    const dias = Math.round(Number(d.diasMin) || 0);
    if (dias < 1 || dias > 3650) return { error: 'Poné desde cuántos días publicada entra en liquidación.' };
    fila.dias_min = dias;
  }
  return { fila };
}

/** Oferta flash (con horario) o liquidación de prendas con más de X días publicadas */
export async function crearCampana(d: DatosCampana): Promise<{ error?: string }> {
  const { supabase, user } = await vendedorActual();
  if (!user) return { error: 'Tu sesión expiró.' };
  const r = filaCampana(d);
  if ('error' in r) return r;
  const { error } = await supabase.from('campanas').insert({ vendedor_id: user.id, tipo: d.tipo, ...r.fila });
  if (error) return { error: falta0036(error.message) };
  revalidatePath('/vender/multiplica');
  return {};
}

/** Cambia una campaña ya creada. El tipo (flash o liquidación) no se cambia. */
export async function editarCampana(id: string, d: DatosCampana): Promise<{ error?: string }> {
  const { supabase, user } = await vendedorActual();
  if (!user) return { error: 'Tu sesión expiró.' };
  const r = filaCampana(d);
  if ('error' in r) return r;
  const { data, error } = await supabase.from('campanas').update(r.fila).eq('id', id).eq('vendedor_id', user.id).eq('tipo', d.tipo).select('id');
  if (error) return { error: falta0036(error.message) };
  if (!data?.length) return { error: 'No encontramos esa promoción. Actualizá la página.' };
  revalidatePath('/vender/multiplica');
  return {};
}

export async function cambiarCampana(id: string, accion: 'pausar' | 'activar' | 'borrar'): Promise<{ error?: string }> {
  const { supabase, user } = await vendedorActual();
  if (!user) return { error: 'Tu sesión expiró.' };
  const q =
    accion === 'borrar'
      ? supabase.from('campanas').delete().eq('id', id).eq('vendedor_id', user.id)
      : supabase.from('campanas').update({ activo: accion === 'activar' }).eq('id', id).eq('vendedor_id', user.id);
  const { error } = await q;
  if (error) return { error: error.message };
  revalidatePath('/vender/multiplica');
  return {};
}

export type DatosCuponTienda = {
  codigo: string;
  tipo: 'pct' | 'monto';
  valor: number;
  minimoGs: number;
  hasta: string;
  usosMax: number;
  soloClub: boolean;
  /** 0047: para quién es (todas, primera compra en la tienda, clientas que ya compraron) */
  para?: 'todos' | 'primera_tienda' | 'recurrentes';
  comprasMin?: number;
  /** 0047: cupón "para tu próxima compra" que se regala solo al entregar un pedido */
  proxima?: boolean;
  diasValidez?: number;
  emitirDesdeGs?: number;
};

/** Valida un cupón de la tienda y arma las columnas que se pueden editar. La usan crear y editar. */
function filaCupon(d: DatosCuponTienda): { error: string } | { fila: Record<string, unknown> } {
  const valor = Math.round(Number(d.valor) || 0);
  if (d.tipo === 'pct' ? valor < 1 || valor > 70 : valor < 1000) return { error: d.tipo === 'pct' ? 'El % va de 1 a 70.' : 'El monto mínimo del cupón es Gs. 1.000.' };
  return {
    fila: {
      tipo: d.tipo,
      valor,
      minimo_gs: Math.max(0, Math.round(Number(d.minimoGs) || 0)),
      hasta: /^\d{4}-\d{2}-\d{2}$/.test(d.hasta) ? new Date(`${d.hasta}T23:59:59-03:00`).toISOString() : null,
      usos_max: !d.proxima && Number(d.usosMax) > 0 ? Math.round(Number(d.usosMax)) : null,
      solo_club: !!d.soloClub,
    },
  };
}

/** Columnas de 0047, según el cupón sea para la próxima compra o para un grupo de compradoras */
function filaCupon0047(d: DatosCuponTienda): Record<string, unknown> {
  if (d.proxima)
    return {
      dias_validez: Math.min(365, Math.max(1, Math.round(Number(d.diasValidez) || 30))),
      emitir_desde_gs: Math.max(0, Math.round(Number(d.emitirDesdeGs) || 0)) || null,
    };
  return { para: d.para ?? 'todos', compras_min: d.para === 'recurrentes' ? Math.min(50, Math.max(1, Math.round(Number(d.comprasMin) || 1))) : null };
}

/** Cupón de la tienda: lo paga la tienda y vale solo para sus prendas */
export async function crearCuponTienda(d: DatosCuponTienda): Promise<{ error?: string }> {
  const { supabase, user } = await vendedorActual();
  if (!user) return { error: 'Tu sesión expiró.' };
  const codigo = d.proxima
    ? `PROXIMA-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
    : (d.codigo || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (codigo.length < 3 || codigo.length > 30) return { error: 'El código va de 3 a 30 letras o números.' };
  const r = filaCupon(d);
  if ('error' in r) return r;
  const { error } = await supabase.from('cupones').insert({
    codigo,
    ...r.fila,
    vendedor_id: user.id,
    financia: 'vendedor',
    origen: 'tienda',
    creado_por: user.id,
    ...(d.proxima ? { plantilla: true } : {}),
    ...(d.proxima || (d.para && d.para !== 'todos') ? filaCupon0047(d) : {}),
  });
  if (error) return { error: /duplicate|unique/.test(error.message) ? 'Ese código ya existe. Probá con otro.' : falta0036(error.message) };
  revalidatePath('/vender/multiplica');
  return {};
}

/** Cambia un cupón ya creado. El código no se cambia: puede estar compartido. */
export async function editarCuponTienda(id: string, d: DatosCuponTienda): Promise<{ error?: string }> {
  const { supabase, user } = await vendedorActual();
  if (!user) return { error: 'Tu sesión expiró.' };
  const r = filaCupon(d);
  if ('error' in r) return r;
  const { data, error } = await supabase
    .from('cupones')
    .update({ ...r.fila, ...filaCupon0047(d) })
    .eq('id', id)
    .eq('vendedor_id', user.id)
    .is('comprador_id', null)
    .eq('plantilla', !!d.proxima)
    .select('id');
  if (error) return { error: falta0036(error.message) };
  if (!data?.length) return { error: 'No encontramos ese cupón. Actualizá la página.' };
  revalidatePath('/vender/multiplica');
  return {};
}

/** Borra un cupón que nadie usó. Con usos solo se pausa: borrarlo se llevaría el registro de esas compras. */
export async function borrarCuponTienda(id: string): Promise<{ error?: string }> {
  const { supabase, user } = await vendedorActual();
  if (!user) return { error: 'Tu sesión expiró.' };
  const { count, error: e1 } = await supabase.from('cupon_usos').select('id', { count: 'exact', head: true }).eq('cupon_id', id);
  if (e1) return { error: e1.message };
  if (count) return { error: 'Este cupón ya se usó en una compra. Podés pausarlo.' };
  const { error } = await supabase.from('cupones').delete().eq('id', id).eq('vendedor_id', user.id).is('comprador_id', null);
  if (error) return { error: error.message };
  revalidatePath('/vender/multiplica');
  return {};
}

/** Prende o pausa «Comprá más, ahorrá más» o el descuento por monto sin tocar su configuración. */
export async function alternarPromoTienda(promo: 'cantidad' | 'monto', activo: boolean): Promise<{ error?: string }> {
  const { supabase, user } = await vendedorActual();
  if (!user) return { error: 'Tu sesión expiró.' };
  const { error } = await supabase
    .from('vendedores')
    .update(promo === 'cantidad' ? { multiplica_activo: activo } : { monto_activo: activo })
    .eq('perfil_id', user.id);
  if (error) return { error: error.message };
  revalidatePath('/vender/multiplica');
  return {};
}

export async function alternarCuponTienda(id: string, activo: boolean): Promise<{ error?: string }> {
  const { supabase, user } = await vendedorActual();
  if (!user) return { error: 'Tu sesión expiró.' };
  const { error } = await supabase.from('cupones').update({ activo }).eq('id', id).eq('vendedor_id', user.id);
  if (error) return { error: error.message };
  revalidatePath('/vender/multiplica');
  return {};
}
