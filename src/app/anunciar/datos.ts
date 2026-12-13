import type { crearClienteServidor } from '@/lib/supabase/server';
import type { Anunciante, Espacio } from '@/lib/ads';
import type { LoteElegible, PrendaElegible } from './FormCampana';

type Cliente = ReturnType<typeof crearClienteServidor>;

/** Todo lo que necesita el formulario de campaña: espacios y lo que el anunciante puede promocionar. */
export async function datosCampana(supabase: Cliente, usuarioId: string, anunciante: Anunciante) {
  const [es, pr, v, pv, av] = await Promise.all([
    supabase.from('ads_espacios').select('*').eq('activo', true).order('orden'),
    supabase
      .from('prendas')
      .select('id, titulo, precio_gs, fotos')
      .eq('vendedor_id', usuarioId)
      .eq('estado', 'activa')
      .eq('moderacion', 'ok')
      .order('publicada_en', { ascending: false })
      .limit(200),
    supabase.from('vendedores').select('plan, plan_vence_en').eq('perfil_id', usuarioId).maybeSingle(),
    supabase.from('proveedores').select('id, estado').eq('perfil_id', usuarioId).maybeSingle(),
    supabase.rpc('ads_es_avanzado', { p_anunciante: anunciante.id }),
  ]);
  const planVigente = v.data && v.data.plan_vence_en && new Date(v.data.plan_vence_en as string) > new Date() ? (v.data.plan as string) : 'ninguno';
  const tieneTienda = !!v.data && ['emprende', 'pro', 'business'].includes(planVigente);
  const esProveedor = pv.data?.estado === 'aprobado';
  let lotes: LoteElegible[] = [];
  if (esProveedor) {
    const { data } = await supabase.from('lotes').select('id, numero, nombre').eq('proveedor_id', pv.data!.id).eq('estado', 'aprobado').order('creado_en', { ascending: false });
    lotes = (data ?? []) as LoteElegible[];
  }
  return {
    espacios: (es.data ?? []) as Espacio[],
    prendas: (pr.data ?? []) as PrendaElegible[],
    lotes,
    tieneTienda,
    esProveedor,
    esExterno: !['vendedor', 'mayorista'].includes(anunciante.tipo),
    avanzado: av.data === true,
  };
}
