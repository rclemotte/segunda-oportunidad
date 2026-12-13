import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fecha, fechaHora, gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { nombreCategoria } from '@/lib/catalogo';
import { CANALES_SEG, ESTADOS_CAMPANA, OBJETIVOS, PERFILES_SEG, urlAnuncio, type Anunciante, type Campana, type Espacio, type Pieza } from '@/lib/ads';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { BotonCancelar } from './BotonCancelar';

export const metadata = { title: 'Campaña · Pasamanos Ads' };

export default async function DetalleCampana({ params }: { params: { id: string } }) {
  const { supabase, user } = await requerirSesion(`/anunciar/campanas/${params.id}`);
  const [{ data: a }, { data: c }, { data: pz }] = await Promise.all([
    supabase.from('ads_anunciantes').select('*').eq('perfil_id', user.id).maybeSingle(),
    supabase.from('ads_campanas').select('*').eq('id', params.id).maybeSingle(),
    supabase.from('ads_piezas').select('*').eq('campana_id', params.id).order('orden'),
  ]);
  const anunciante = a as Anunciante | null;
  const campana = c as Campana | null;
  if (!anunciante || !campana || campana.anunciante_id !== anunciante.id) notFound();
  const piezas = (pz ?? []) as Pieza[];
  const { data: e } = await supabase.from('ads_espacios').select('*').eq('codigo', campana.espacio).single();
  const espacio = e as Espacio;
  const ids = piezas.map((p) => p.prenda_id).filter(Boolean) as string[];
  const { data: prs } = ids.length ? await supabase.from('prendas').select('id, titulo, precio_gs, fotos, estado').in('id', ids) : { data: [] };
  const loteId = piezas.find((p) => p.lote_id)?.lote_id;
  const { data: lote } = loteId ? await supabase.from('lotes').select('numero, nombre').eq('id', loteId).maybeSingle() : { data: null };
  const editable = campana.estado === 'borrador' || campana.estado === 'rechazada';
  const cancelable = ['borrador', 'en_revision', 'pendiente_pago', 'rechazada'].includes(campana.estado);
  const reservaVigente = campana.reserva_hasta && new Date(campana.reserva_hasta) > new Date();

  const seg: string[] = [];
  if (campana.seg_categorias.length) seg.push(`Categorías: ${campana.seg_categorias.map(nombreCategoria).join(', ')}`);
  if (campana.seg_departamentos.length) seg.push(`Departamentos: ${campana.seg_departamentos.join(', ')}`);
  if (campana.seg_busquedas.length) seg.push(`Búsquedas: ${campana.seg_busquedas.join(', ')}`);
  if (campana.seg_horas.length) seg.push(`Horas: ${campana.seg_horas.map((h) => `${h}h`).join(', ')}`);
  if (campana.seg_perfil !== 'todos') seg.push(PERFILES_SEG.find((p) => p.id === campana.seg_perfil)?.nombre ?? '');
  if (campana.seg_canal !== 'todos') seg.push(CANALES_SEG.find((p) => p.id === campana.seg_canal)?.nombre ?? '');

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo={`#${campana.numero} · ${campana.nombre}`} subtitulo={espacio.nombre} volver="/anunciar" />
        <Etiqueta tono={ESTADOS_CAMPANA[campana.estado].tono}>{ESTADOS_CAMPANA[campana.estado].nombre}</Etiqueta>
      </div>

      <div className="mb-4 space-y-3">
        {campana.estado === 'borrador' && <Aviso tipo="info">Es un borrador: todavía no reservaste el lugar. Editala y enviala cuando esté lista.</Aviso>}
        {campana.estado === 'en_revision' && <Aviso tipo="info">Estamos revisando tu anuncio. Te avisamos por email cuando esté aprobado para pagarlo.</Aviso>}
        {campana.estado === 'rechazada' && <Aviso tipo="error">Necesita cambios: {campana.motivo}</Aviso>}
        {campana.estado === 'pendiente_pago' && reservaVigente && (
          <Aviso tipo="alerta" titulo={`Te guardamos el lugar hasta el ${fechaHora(campana.reserva_hasta)}`}>
            En breve vas a poder pagar desde esta página por transferencia. La campaña se activa con el pago acreditado.
          </Aviso>
        )}
        {campana.estado === 'pendiente_pago' && !reservaVigente && (
          <Aviso tipo="error">Venció la reserva del lugar sin el pago. Cancelala y creá una nueva con otras fechas.</Aviso>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <section className="tarjeta space-y-3 p-5">
            <h2 className="text-lg font-extrabold text-tinta">Así se va a ver</h2>
            {espacio.objetivo === 'prenda' && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {(prs ?? []).map((p) => (
                  <div key={p.id as string} className="overflow-hidden rounded-2xl border border-carbon/10 bg-white text-[12px]">
                    <div className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={urlFoto((p.fotos as string[])[0])} alt="" className="aspect-square w-full object-cover" />
                      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-lg bg-white/95 px-2 py-0.5 text-[11px] font-bold text-violeta-700 shadow-sm"><Sparkles className="h-3 w-3" /> Patrocinado</span>
                    </div>
                    <div className="p-2">
                      <p className="line-clamp-2 font-semibold text-tinta">{p.titulo as string}</p>
                      <p className="font-bold text-violeta">{gs(p.precio_gs as number)}</p>
                      {p.estado !== 'activa' && <p className="font-semibold text-error">Ya no está publicada</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {espacio.objetivo === 'tienda' && <p className="text-sm">Tu tienda aparece primero en la franja de tiendas, con la etiqueta &quot;Patrocinado&quot;.</p>}
            {espacio.objetivo === 'proveedor' && <p className="text-sm">Tu empresa aparece primero entre los proveedores mayoristas, con la etiqueta &quot;Patrocinado&quot;.</p>}
            {espacio.objetivo === 'lote' && <p className="text-sm">Lote #{lote?.numero} · {lote?.nombre}, primero en Mayoristas → Lotes, con la etiqueta &quot;Patrocinado&quot;.</p>}
            {espacio.objetivo === 'imagen' &&
              piezas.map((p) => (
                <div key={p.id} className="space-y-2">
                  <div className="relative overflow-hidden rounded-2xl">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={urlAnuncio(p.imagen_path)} alt={p.titulo} className="w-full object-cover" />
                    <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg bg-white/95 px-2 py-0.5 text-[11px] font-bold text-violeta-700 shadow-sm"><Sparkles className="h-3 w-3" /> Patrocinado</span>
                  </div>
                  {p.imagen_movil_path && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={urlAnuncio(p.imagen_movil_path)} alt="" className="max-w-[220px] rounded-2xl" />
                  )}
                  {p.texto && <p className="text-sm">{p.texto}</p>}
                  {p.enlace && <p className="text-[12px] text-carbon-500">Lleva a: {p.enlace}</p>}
                  {campana.categoria && <p className="text-[12px] text-carbon-500">Categoría: {nombreCategoria(campana.categoria)}</p>}
                </div>
              ))}
          </section>

          <section className="tarjeta space-y-1 p-5 text-sm">
            <h2 className="mb-1 text-lg font-extrabold text-tinta">Detalles</h2>
            <p>Objetivo: {OBJETIVOS.find((o) => o.id === campana.objetivo)?.nombre}</p>
            <p>Fechas: {fecha(campana.desde)} al {fecha(campana.hasta)} ({campana.dias} {campana.dias === 1 ? 'día' : 'días'}){campana.exclusivo ? ' · exclusivo' : ''}</p>
            <p>A quién: {seg.length ? seg.join(' · ') : 'todos'}</p>
            <p className="text-[12px] text-carbon-500">Creada el {fecha(campana.creado_en)}{campana.enviada_en ? ` · enviada el ${fechaHora(campana.enviada_en)}` : ''}</p>
          </section>
        </div>

        <aside className="space-y-3">
          <div className="tarjeta space-y-2 p-5 text-sm">
            <h2 className="text-lg font-extrabold text-tinta">Precio</h2>
            <div className="flex justify-between"><span>{gs(campana.precio_dia_gs)} × {campana.dias}{campana.items > 1 ? ` × ${campana.items}` : ''}</span><span>{gs(campana.subtotal_gs)}</span></div>
            {campana.descuento_gs > 0 && <div className="flex justify-between text-ok"><span>Descuento del plan ({campana.descuento_pct}%)</span><span>−{gs(campana.descuento_gs)}</span></div>}
            <div className="flex justify-between border-t border-carbon/10 pt-1 text-base font-extrabold text-tinta"><span>Total</span><span>{gs(campana.total_gs)}</span></div>
            {editable && <p className="text-[12px] text-carbon-500">El precio final se fija al enviar.</p>}
          </div>
          {editable && <Link href={`/anunciar/campanas/${campana.id}/editar`} className="btn-primario h-12 w-full">Editar y enviar</Link>}
          {cancelable && <BotonCancelar id={campana.id} />}
        </aside>
      </div>
    </>
  );
}
