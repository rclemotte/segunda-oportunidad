'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';
import { avisarAdmins } from '@/lib/avisos';

export type DatosVendedor = {
  alias: string;
  ciudad: string;
  departamento: string;
  nombreCompleto: string;
  ciNumero: string;
  whatsapp: string;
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

  const req = [d.alias, d.ciudad, d.departamento, d.nombreCompleto, d.ciNumero, d.whatsapp, d.banco, d.numeroCuenta, d.titular, d.ciTitular];
  if (req.some((v) => !v?.trim())) return { error: 'Completá todos los campos.' };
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
    ...(d.ciFrentePath ? { ci_frente_path: d.ciFrentePath } : {}),
    ...(d.ciDorsoPath ? { ci_dorso_path: d.ciDorsoPath } : {}),
    actualizado_en: new Date().toISOString(),
  };
  const r2 = await supabase.from('vendedores_privado').upsert(privado);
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

  await supabase.from('perfiles').update({ telefono: d.whatsapp.trim() }).eq('id', user.id);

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

/** Descuento por cantidad de la tienda (0026, 0028): % al llevar 2, 3 o más y 4 o más prendas. */
export async function guardarDescuentoCantidad(pct2: number, pct3: number, pct4 = 0): Promise<{ error?: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Tu sesión expiró.' };
  const a = Math.round(Number(pct2) || 0);
  const b = Math.round(Number(pct3) || 0);
  const c = Math.round(Number(pct4) || 0);
  if ([a, b, c].some((x) => x < 0 || x > 20)) return { error: 'Cada descuento va de 0% a 20%.' };
  if (b > 0 && b < a) return { error: 'El descuento por 3 prendas no puede ser menor que el de 2.' };
  if (c > 0 && c < Math.max(a, b)) return { error: 'El descuento por 4 o más prendas no puede ser menor que los anteriores.' };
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
