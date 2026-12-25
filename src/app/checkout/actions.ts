'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { crearClienteServidor } from '@/lib/supabase/server';
import { avisarAdmins } from '@/lib/avisos';
import { gs } from '@/lib/format';
import { limpiarCedula } from '@/lib/cedula';

export type DatosCompra = {
  prendas: string[];
  metodoEnvio: string;
  nombre: string;
  telefono: string;
  /** Cédula del comprador (0097): solo si todavía no la tenía; queda fija en su perfil */
  ci?: string;
  direccion: { departamento: string; ciudad: string; barrio: string; calle: string; referencia: string;
    sucursal_id?: string;
    recibe_nombre?: string;
    recibe_ci?: string;
    recibe_telefono?: string;
    ubicacion?: string;
    observaciones?: string;
  };
  comprobantePath: string;
  /** Cupón (0036) y si usa sus puntos */
  cupon?: string;
  usarPuntos?: boolean;
};

export async function crearCompra(d: DatosCompra): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const supabase = crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Tu sesión expiró. Volvé a ingresar.' };

  const { data, error } = await supabase.rpc('crear_compra', {
    p_prendas: d.prendas,
    p_metodo_envio: d.metodoEnvio,
    p_nombre: d.nombre.trim(),
    p_telefono: d.telefono.trim(),
    p_direccion: d.direccion,
    p_comprobante_path: d.comprobantePath,
    // Solo se mandan si hay cupón o puntos: así la compra sigue andando aunque la 0036 no se haya corrido
    ...(d.cupon ? { p_cupon: d.cupon } : {}),
    ...(d.usarPuntos ? { p_usar_puntos: true } : {}),
  });
  if (error) return { ok: false, error: error.message };

  // Pasamanos Social (0075): si llegó por un enlace compartido, se atribuye lo que compró de esa tienda
  const ref = cookies().get('pm_ref')?.value;
  if (ref && /^[a-zA-Z0-9]{8}$/.test(ref)) await supabase.rpc('enlace_compra', { p_codigo: ref, p_compra: data as string }).then(() => {}, () => {});

  // Guarda nombre y celular en el perfil para la próxima compra
  await supabase.from('perfiles').update({ nombre: d.nombre.trim(), telefono: d.telefono.trim() }).eq('id', user.id);
  // Cédula confirmada por el comprador (0097): se guarda una sola vez (si ya tenía, no se toca)
  const ci = limpiarCedula(d.ci);
  if (ci) await supabase.from('perfiles').update({ ci_numero: ci }).eq('id', user.id).is('ci_numero', null).then(() => {}, () => {});

  const { data: compra } = await supabase.from('compras').select('total_gs, envio_gs').eq('id', data as string).maybeSingle();
  await avisarAdmins({
    asunto: `Compra nueva para validar${compra ? `: ${gs(compra.total_gs)}` : ''}`,
    titulo: 'Entró una compra con comprobante',
    lineas: [
      ['Comprador', d.nombre.trim()],
      ['Prendas', String(d.prendas.length)],
      ...(compra ? ([['Total', gs(compra.total_gs)]] as [string, string][]) : []),
      ['Entrega', `${d.direccion.ciudad}, ${d.direccion.departamento}`],
      'Validá la transferencia para que el pedido pase a Logística.',
    ],
    boton: { texto: 'Ir a Pagos por validar', ruta: '/admin/pagos' },
  });

  revalidatePath('/');
  return { ok: true, id: data as string };
}
