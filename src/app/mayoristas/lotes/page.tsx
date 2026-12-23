import Link from 'next/link';
import { Boxes, ClipboardList, PackageCheck, ShieldCheck, Truck } from 'lucide-react';
import { obtenerSesion } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { nombreCategoria } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import { MODALIDADES_COMPRA, nombreMercaderia, type LoteCatalogo } from '@/lib/lotes';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { ProgresoColectiva } from '@/components/lotes/ProgresoColectiva';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { servirAnuncios } from '@/lib/anuncios';
import { Patrocinado } from '@/components/ads/Patrocinado';
import { Impresion } from '@/components/ads/Impresion';
import { urlClic } from '@/lib/anunciosVistos';
import { ProveedoresPatrocinados } from '@/components/ads/ProveedoresPatrocinados';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Lotes y liquidaciones' };

export default async function LotesCatalogo({ searchParams }: { searchParams: { proveedor?: string } }) {
  const { supabase, user } = await obtenerSesion();
  const pasos = [
    { i: Boxes, t: 'Lotes de importadores', d: 'Mercadería nueva, outlet y de temporada pasada, a precio mayorista.' },
    { i: ClipboardList, t: 'Comprá como te sirva', d: 'El lote entero, un microlote, paquetes armados, eligiendo prendas o sumándote a una compra colectiva.' },
    { i: ShieldCheck, t: 'Composición garantizada', d: 'Antes de pagar ves exactamente qué incluye tu pedido.' },
    { i: Truck, t: 'Te lo enviamos', d: 'El proveedor lo prepara y la transportadora te lo lleva. Pasamanos intermedia todo.' },
  ];
  if (!user) {
    return (
      <div className="contenedor max-w-6xl pt-4 md:pt-8">
        <Titulo titulo="Lotes y liquidaciones" subtitulo="Comprá stock por mayor para tu tienda" volver="/mayoristas" />
        <Vacio icono={Boxes} titulo="Ingresá para ver los lotes" accion={{ href: '/ingresar?next=/mayoristas/lotes', label: 'Ingresar' }} />
      </div>
    );
  }
  const [{ data }, remates, proveedoresAds] = await Promise.all([
    supabase.rpc('lotes_disponibles'),
    // Pasamanos Ads (0065): remates patrocinados primero y proveedores destacados
    servirAnuncios('remate', { canal: 'mayorista', limite: 6 }),
    servirAnuncios('mayorista', { canal: 'mayorista', limite: 6 }),
  ]);
  const todos = (data ?? []) as LoteCatalogo[];
  // ?proveedor=: los lotes de un proveedor destacado (solo mientras su anuncio esté activo)
  const proveedor = searchParams.proveedor ? proveedoresAds.items.find((p) => p.proveedor_id === searchParams.proveedor) : undefined;
  const patrocinados = new Map(remates.items.filter((r) => r.lote_id).map((r) => [r.lote_id!, r]));
  const base = proveedor ? todos.filter((l) => proveedor.lotes?.includes(l.id)) : todos;
  const lotes = [...base.filter((l) => patrocinados.has(l.id)), ...base.filter((l) => !patrocinados.has(l.id))];

  return (
    <div className="contenedor max-w-6xl pt-4 md:pt-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo="Lotes y liquidaciones" subtitulo="Comprá stock por mayor para tu tienda" volver="/mayoristas" />
        <div className="flex flex-wrap gap-2">
          <Link href="/mayoristas/calculadora" className="btn-secundario h-10 px-4 text-sm">Calculadora de margen</Link>
          <Link href="/mayoristas/lotes/pedidos" className="btn-secundario h-10 px-4 text-sm"><PackageCheck className="h-4 w-4" /> Mis pedidos de lotes</Link>
        </div>
      </div>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {pasos.map(({ i: Icono, t, d }) => (
          <div key={t} className="tarjeta p-4 text-sm">
            <Icono className="h-6 w-6 text-violeta" />
            <p className="mt-2 font-bold text-violeta">{t}</p>
            <p className="text-carbon-500">{d}</p>
          </div>
        ))}
      </div>
      {proveedor ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-extrabold text-tinta">Lotes de {proveedor.nombre}</h2>
          <Patrocinado />
          <Link href="/mayoristas/lotes" className="ml-auto text-sm font-bold text-violeta underline">Ver todos los lotes</Link>
        </div>
      ) : (
        <ProveedoresPatrocinados items={proveedoresAds.items.slice(0, 3)} />
      )}
      {lotes.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {lotes.map((l) => (
            <Link
              key={l.id}
              href={patrocinados.has(l.id) ? urlClic(patrocinados.get(l.id)!.pieza_id, `/mayoristas/lotes/${l.id}`) : `/mayoristas/lotes/${l.id}`}
              prefetch={patrocinados.has(l.id) ? false : undefined}
              className="tarjeta group block overflow-hidden"
            >
              {patrocinados.has(l.id) && <Impresion pieza={patrocinados.get(l.id)!.pieza_id} campana={patrocinados.get(l.id)!.campana_id} />}
              <div className="relative aspect-[4/3] overflow-hidden bg-lavanda">
                <img src={urlFoto(l.fotos[0])} alt={l.nombre} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.03]" />
                <span className="absolute left-3 top-3"><Etiqueta tono="lima">{nombreMercaderia(l.estado_mercaderia)}</Etiqueta></span>
                {patrocinados.has(l.id) && <Patrocinado blanca className="absolute right-3 top-3" />}
              </div>
              <div className="space-y-1 p-4 text-sm">
                <p className="font-bold text-violeta">{l.nombre}</p>
                <p className="text-carbon-500">{nombreCategoria(l.categoria)} · {l.marcas.slice(0, 4).join(', ')}{l.marcas.length > 4 ? '…' : ''}</p>
                <p>
                  <b className="text-lg text-violeta">{gs(l.desde_por_unidad_gs)}</b> <span className="text-carbon-500">por unidad comprando {l.desde_unidades}</span>
                </p>
                <div className="h-2 overflow-hidden rounded-full bg-carbon/10">
                  <div className="h-full bg-violeta" style={{ width: `${Math.min(100, Math.round(((l.cantidad_total - l.disponibles) * 100) / Math.max(l.cantidad_total, 1)))}%` }} />
                </div>
                <p className="text-[12px] text-carbon-500">
                  {l.disponibles.toLocaleString('es-PY')} de {l.cantidad_total.toLocaleString('es-PY')} disponibles · mínimo {l.compra_minima}
                  {l.fecha_limite ? ` · hasta el ${fecha(l.fecha_limite)}` : ''}
                </p>
                {l.colectiva && (
                  <>
                    {l.colectiva.por_unidad_gs ? (
                      <p className="text-[13px]">En compra colectiva: <b className="text-violeta">{gs(l.colectiva.por_unidad_gs)}</b> por unidad</p>
                    ) : null}
                    <ProgresoColectiva c={l.colectiva} compacto />
                  </>
                )}
                <p className="flex flex-wrap gap-1 pt-1">
                  {l.modalidades.map((m) => <Etiqueta key={m} tono="violeta">{MODALIDADES_COMPRA[m]?.nombre ?? m}</Etiqueta>)}
                </p>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <Vacio icono={Boxes} titulo="Todavía no hay lotes disponibles" texto="Estamos sumando importadores y distribuidores. Volvé pronto." />
      )}
    </div>
  );
}
