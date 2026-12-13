import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FileText, Sparkles } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fecha, fechaHora, gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { nombreCategoria } from '@/lib/catalogo';
import { CANALES_SEG, ESTADOS_CAMPANA, ESTADOS_PAGO_ADS, OBJETIVOS, PERFILES_SEG, hoyPy, referenciaAds, sumarDias, urlAnuncio, type Anunciante, type Campana, type Espacio, type PagoAds, type Pieza, type ReembolsoAds } from '@/lib/ads';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { BotonCancelar } from './BotonCancelar';
import { AccionesCampana } from './Acciones';
import { SubirComprobanteAds } from './Pago';
import { Resultados, type EstadisticasAds } from '@/components/ads/Resultados';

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
  const [{ data: pg }, { data: rs }, { data: ren }] = await Promise.all([
    supabase.from('ads_pagos').select('*').eq('campana_id', campana.id).maybeSingle(),
    supabase.from('ads_reembolsos').select('*').eq('campana_id', campana.id).order('creado_en'),
    supabase.from('ads_campanas').select('id, numero, estado').eq('renovada_de', campana.id).not('estado', 'in', '(cancelada,rechazada)').maybeSingle(),
  ]);
  // Resultados (0066): solo cuando la campaña ya salió
  const conResultados = !!campana.activada_en || ['activa', 'pausada', 'finalizada', 'suspendida'].includes(campana.estado);
  const { data: est } = conResultados ? await supabase.rpc('ads_estadisticas', { p_campana: campana.id }) : { data: null };
  const estadisticas = est as EstadisticasAds | null;
  const pago = pg as PagoAds | null;
  const reembolsos = (rs ?? []) as ReembolsoAds[];
  const renovacion = ren as { id: string; numero: number; estado: string } | null;
  const hoy = hoyPy();
  const renovable = ['programada', 'activa', 'pausada', 'finalizada'].includes(campana.estado) && !renovacion;
  const cuenta = [
    ['Banco', process.env.TRANSFERENCIA_BANCO],
    ['Titular', process.env.TRANSFERENCIA_TITULAR],
    ['Cuenta', process.env.TRANSFERENCIA_CUENTA],
    ['CI / RUC', process.env.TRANSFERENCIA_DOCUMENTO],
    ['Alias', process.env.TRANSFERENCIA_ALIAS],
  ].filter(([, v]) => v);
  const editable = campana.estado === 'borrador' || campana.estado === 'rechazada';
  const cancelable = ['borrador', 'en_revision', 'pendiente_pago', 'rechazada'].includes(campana.estado) && pago?.estado !== 'comprobante_recibido';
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
        {campana.estado === 'pendiente_pago' && pago?.estado === 'comprobante_recibido' && (
          <Aviso tipo="info" titulo="Recibimos tu comprobante">Lo confirmamos cuando lo vemos acreditado en el banco. Mientras tanto tu lugar sigue reservado.</Aviso>
        )}
        {campana.estado === 'pendiente_pago' && pago?.estado !== 'comprobante_recibido' && reservaVigente && (
          <Aviso tipo="alerta" titulo={`Te guardamos el lugar hasta el ${fechaHora(campana.reserva_hasta)}`}>
            Transferí {gs(campana.total_gs)} con la referencia {referenciaAds(campana.numero)} y subí el comprobante. La campaña se activa con el pago acreditado.
          </Aviso>
        )}
        {campana.estado === 'pendiente_pago' && pago?.estado !== 'comprobante_recibido' && !reservaVigente && (
          <Aviso tipo="error">Venció la reserva del lugar sin el pago. Cancelala y creá una nueva con otras fechas.</Aviso>
        )}
        {campana.estado === 'programada' && <Aviso tipo="ok">Pago acreditado. La campaña empieza el {fecha(campana.desde)} a las 0:00.</Aviso>}
        {campana.estado === 'activa' && <Aviso tipo="ok">Tu campaña se está mostrando hasta el {fecha(campana.hasta)} inclusive.</Aviso>}
        {campana.estado === 'pausada' && campana.revision_denuncias && (
          <Aviso tipo="alerta" titulo="En revisión por denuncias">
            Varias personas denunciaron este anuncio y lo pausamos mientras lo revisamos. Te avisamos por email apenas tengamos una respuesta.
          </Aviso>
        )}
        {campana.estado === 'pausada' && !campana.revision_denuncias && <Aviso tipo="info">Pausada: no se muestra. Los días pausados no se devuelven ni se agregan al final.</Aviso>}
        {campana.estado === 'finalizada' && <Aviso tipo="info">La campaña terminó el {fecha(campana.hasta)}.</Aviso>}
        {campana.estado === 'suspendida' && <Aviso tipo="error">Suspendida por Pasamanos: {campana.motivo}</Aviso>}
        {campana.estado === 'cancelada' && campana.motivo && <Aviso tipo="info">Cancelada: {campana.motivo}</Aviso>}
        {renovacion && (
          <Aviso tipo="info">
            Ya la renovaste: <Link href={`/anunciar/campanas/${renovacion.id}`} className="font-bold underline">campaña #{renovacion.numero}</Link> ({ESTADOS_CAMPANA[renovacion.estado as keyof typeof ESTADOS_CAMPANA]?.nombre.toLowerCase()}).
          </Aviso>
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

          {estadisticas && <Resultados e={estadisticas} conProductos={espacio.objetivo === 'prenda'} />}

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
          {campana.estado === 'pendiente_pago' && (reservaVigente || pago?.estado === 'comprobante_recibido') && (
            <div className="tarjeta space-y-2 p-5 text-sm">
              <h2 className="text-lg font-extrabold text-tinta">Pagar por transferencia</h2>
              {cuenta.length ? cuenta.map(([k, v]) => <p key={k}><span className="text-carbon-500">{k}:</span> <b>{v}</b></p>) : <p className="text-carbon-500">Escribinos para recibir los datos de la cuenta.</p>}
              <p><span className="text-carbon-500">Monto:</span> <b>{gs(campana.total_gs)}</b></p>
              <p><span className="text-carbon-500">Concepto:</span> <b className="font-mono">{referenciaAds(campana.numero)}</b></p>
              {pago && <p><Etiqueta tono={ESTADOS_PAGO_ADS[pago.estado].tono}>{ESTADOS_PAGO_ADS[pago.estado].nombre}</Etiqueta></p>}
              {pago?.estado === 'rechazado' && pago.motivo && <p className="text-[12px] font-semibold text-error">{pago.motivo}</p>}
              <SubirComprobanteAds campana={campana.id} usuarioId={user.id} hay={!!pago?.comprobante_path} />
              <p className="text-[12px] text-carbon-500">El pago se confirma cuando lo vemos acreditado en el banco, no solo con el comprobante.</p>
            </div>
          )}
          {pago?.estado === 'acreditado' && (
            <a href={`/api/recibo-ads/${campana.id}`} target="_blank" className="btn-secundario h-11 w-full">
              <FileText className="h-4 w-4" /> Recibo {pago.recibo_numero}
            </a>
          )}
          {reembolsos.map((r) => (
            <div key={r.id} className="tarjeta space-y-1 p-4 text-sm">
              <p className="font-bold text-violeta">Reembolso {r.referencia}: {gs(r.monto_gs)}</p>
              <p className="text-carbon-500">{r.motivo}</p>
              <p>{r.estado === 'pagado' ? `Transferido el ${fecha(r.resuelto_en)} (operación ${r.operacion})` : r.estado === 'pendiente' ? 'Te lo transferimos en los próximos días hábiles.' : 'Anulado'}</p>
            </div>
          ))}
          <AccionesCampana id={campana.id} estado={campana.revision_denuncias ? 'en_revision' : campana.estado} hoy={hoy} desdeSugerido={campana.hasta >= hoy ? sumarDias(campana.hasta, 1) : hoy} renovable={renovable} />
          {editable && <Link href={`/anunciar/campanas/${campana.id}/editar`} className="btn-primario h-12 w-full">Editar y enviar</Link>}
          {cancelable && <BotonCancelar id={campana.id} />}
        </aside>
      </div>
    </>
  );
}
