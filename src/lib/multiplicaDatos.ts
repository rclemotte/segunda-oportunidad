import { redirect } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { traerTodas } from '@/lib/panelVendedor';
import { armarPromos, calcularResultados, type CampanaFila, type ConfigTienda, type CuponFila, type PedidoPromo, type PrendaMultiplica } from '@/lib/multiplica';

/** El vendedor y su plan; lo usan todas las pantallas de Multiplica */
export async function vendedorMultiplica(ruta: string) {
  const { supabase, user } = await requerirSesion(ruta);
  const { data: v } = await supabase.from('vendedores').select('*').eq('perfil_id', user.id).maybeSingle();
  if (!v) redirect('/vender');
  return { supabase, user, v, ...(await planDelVendedor(supabase, v)) };
}

type Ctx = Awaited<ReturnType<typeof vendedorMultiplica>>;

export function prendasActivas({ supabase, user }: Pick<Ctx, 'supabase' | 'user'>) {
  return supabase
    .from('catalogo')
    .select('id, titulo, talle, precio_gs, fotos, creado_en, multiplica, descuento_pct, campana_pct')
    .eq('vendedor_id', user.id)
    .eq('estado', 'activa')
    .order('precio_gs', { ascending: false })
    .limit(500)
    .then(({ data }) => (data ?? []) as PrendaMultiplica[]);
}

/** Todo lo que muestran la portada de Multiplica y las listas de ofertas y cupones */
export async function cargarMultiplica(ruta: string) {
  const ctx = await vendedorMultiplica(ruta);
  const { supabase, user, v, plan } = ctx;
  const [prendas, { data: campanas }, { data: cupones }, personales, pedidos] = await Promise.all([
    prendasActivas(ctx),
    supabase.from('campanas').select('id, tipo, nombre, pct, desde, hasta, dias_min, prendas, activo, creado_en').eq('vendedor_id', user.id).order('creado_en', { ascending: false }),
    // select('*'): con la 0047 trae también para, plantilla y días; los cupones personales regalados no se listan
    supabase.from('cupones').select('*, cupon_usos(estado)').eq('vendedor_id', user.id).is('comprador_id', null).order('creado_en', { ascending: false }),
    traerTodas<{ id: string }>((desde, hasta) =>
      supabase.from('cupones').select('id').eq('vendedor_id', user.id).eq('origen', 'proxima').order('id').range(desde, hasta),
    ),
    traerTodas<PedidoPromo>((desde, hasta) =>
      supabase
        .from('pedidos')
        .select('id, estado, creado_en, subtotal_gs, aporte_pasamanos_gs, cupon_id, cupon_gs, cupon_pasamanos_gs, pedido_items(prenda_id, titulo, foto, precio_gs, descuento_gs, descuento_monto_gs, campana_pct)')
        .eq('vendedor_id', user.id)
        .order('creado_en', { ascending: false })
        .order('id')
        .range(desde, hasta),
    ),
  ]);

  const ahora = Date.now();
  const filasCampanas = (campanas ?? []) as CampanaFila[];
  const filasCupones = ((cupones ?? []) as (Omit<CuponFila, 'usos'> & { cupon_usos?: { estado: string }[] })[]).map(({ cupon_usos, ...c }) => ({
    ...c,
    usos: (cupon_usos ?? []).filter((u) => u.estado === 'usado').length,
    emitidos: c.plantilla ? personales.length : undefined,
  }));
  const { bolsas, estadisticas } = calcularResultados(pedidos, filasCampanas, new Set(personales.map((c) => c.id)), ahora);
  const sitio = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.pasamanos.com.py').replace(/\/$/, '');
  const promos = armarPromos({
    v: v as ConfigTienda,
    permiteCantidad: plan.descuento_cantidad,
    campanas: filasCampanas,
    cupones: filasCupones,
    bolsas,
    tienda: plan.muestra_tienda && v.slug ? `${sitio}/tienda/${v.slug}` : null,
    ahora,
  });
  return { ...ctx, ahora, prendas, campanas: filasCampanas, cupones: filasCupones, pedidos, promos, estadisticas };
}
