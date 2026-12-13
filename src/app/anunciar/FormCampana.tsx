'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ImagePlus, Loader2, Lock, Sparkles } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { urlFoto } from '@/lib/storage';
import { fecha, gs } from '@/lib/format';
import { CATEGORIAS, DEPARTAMENTOS } from '@/lib/catalogo';
import {
  CANALES_SEG,
  DURACIONES,
  FRANJAS,
  OBJETIVOS,
  PERFILES_SEG,
  hoyPy,
  sumarDias,
  urlAnuncio,
  type Campana,
  type Cotizacion,
  type Duracion,
  type Espacio,
  type Pieza,
} from '@/lib/ads';
import { Aviso } from '@/components/ui/Aviso';
import { cotizar, enviarCampana, guardarCampana } from './actions';

export type PrendaElegible = { id: string; titulo: string; precio_gs: number; fotos: string[] };
export type LoteElegible = { id: string; numero: number; nombre: string };

function alternar<T>(lista: T[], v: T) {
  return lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v];
}

export function FormCampana({
  usuarioId,
  espacios,
  prendas,
  lotes,
  tieneTienda,
  esProveedor,
  esExterno,
  avanzado,
  inicial,
  piezas,
}: {
  usuarioId: string;
  espacios: Espacio[];
  prendas: PrendaElegible[];
  lotes: LoteElegible[];
  tieneTienda: boolean;
  esProveedor: boolean;
  esExterno: boolean;
  avanzado: boolean;
  inicial?: Campana | null;
  piezas?: Pieza[];
}) {
  const router = useRouter();
  const hoy = hoyPy();
  const banner = piezas?.find((p) => p.imagen_path);

  const [espacio, setEspacio] = useState(inicial?.espacio ?? '');
  const [nombre, setNombre] = useState(inicial?.nombre ?? '');
  const [objetivo, setObjetivo] = useState(inicial?.objetivo ?? 'visibilidad');
  const [duracion, setDuracion] = useState<Duracion>(inicial?.duracion ?? '7d');
  const [desde, setDesde] = useState(inicial && inicial.desde >= hoy ? inicial.desde : hoy);
  const [hasta, setHasta] = useState(inicial?.hasta ?? sumarDias(hoy, 6));
  const [exclusivo, setExclusivo] = useState(inicial?.exclusivo ?? false);
  const [categoria, setCategoria] = useState(inicial?.categoria ?? '');
  const [elegidas, setElegidas] = useState<string[]>((piezas ?? []).map((p) => p.prenda_id).filter(Boolean) as string[]);
  const [loteId, setLoteId] = useState((piezas ?? []).find((p) => p.lote_id)?.lote_id ?? '');
  const [imagen, setImagen] = useState(banner?.imagen_path ?? '');
  const [imagenMovil, setImagenMovil] = useState(banner?.imagen_movil_path ?? '');
  const [titulo, setTitulo] = useState(banner?.titulo ?? '');
  const [texto, setTexto] = useState(banner?.texto ?? '');
  const [enlace, setEnlace] = useState(banner?.enlace ?? '');
  const [segCat, setSegCat] = useState<string[]>(inicial?.seg_categorias ?? []);
  const [segDep, setSegDep] = useState<string[]>(inicial?.seg_departamentos ?? []);
  const [segBus, setSegBus] = useState((inicial?.seg_busquedas ?? []).join(', '));
  const [segHoras, setSegHoras] = useState<number[]>(inicial?.seg_horas ?? []);
  const [segPerfil, setSegPerfil] = useState(inicial?.seg_perfil ?? 'todos');
  const [segCanal, setSegCanal] = useState(inicial?.seg_canal ?? 'todos');
  const [acepta, setAcepta] = useState(false);
  const [autoriza, setAutoriza] = useState(false);
  const [q, setQ] = useState<Cotizacion | null>(null);
  const [errorQ, setErrorQ] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState<'' | 'guardar' | 'enviar' | 'imagen'>('');

  const e = espacios.find((x) => x.codigo === espacio);
  const disponible = (x: Espacio) => {
    if (x.objetivo === 'prenda') return !esExterno && prendas.length > 0;
    if (x.objetivo === 'tienda') return tieneTienda;
    if (x.objetivo === 'proveedor') return esProveedor;
    if (x.objetivo === 'lote') return esProveedor && lotes.length > 0;
    return true;
  };
  const motivoNoDisponible = (x: Espacio) => {
    if (x.objetivo === 'prenda') return esExterno ? 'Para productos publicados en Pasamanos' : 'Necesitás productos publicados';
    if (x.objetivo === 'tienda') return 'Necesitás un plan con tienda propia';
    if (x.objetivo === 'proveedor') return 'Para proveedores mayoristas';
    if (x.objetivo === 'lote') return 'Necesitás un lote aprobado';
    return '';
  };

  const datos = useMemo(
    () => ({
      id: inicial?.id,
      espacio,
      nombre,
      objetivo,
      duracion,
      desde,
      hasta: duracion === 'personalizada' ? hasta : undefined,
      exclusivo,
      categoria: e?.cupo_por_categoria ? categoria : '',
      items: e?.objetivo === 'prenda' ? Math.max(1, elegidas.length) : 1,
      prendas: elegidas,
      lote_id: loteId,
      imagen_path: imagen,
      imagen_movil_path: imagenMovil,
      titulo,
      texto,
      enlace,
      seg_categorias: segCat,
      seg_departamentos: segDep,
      seg_busquedas: segBus.split(',').map((s) => s.trim()).filter(Boolean),
      seg_horas: segHoras,
      seg_perfil: segPerfil,
      seg_canal: segCanal,
      campana_id: inicial?.id,
    }),
    [inicial?.id, espacio, nombre, objetivo, duracion, desde, hasta, exclusivo, categoria, e, elegidas, loteId, imagen, imagenMovil, titulo, texto, enlace, segCat, segDep, segBus, segHoras, segPerfil, segCanal],
  );

  // Cotización en vivo (precio, descuento del plan y lugar disponible)
  useEffect(() => {
    if (!espacio) return;
    let vigente = true;
    const t = setTimeout(async () => {
      const r = await cotizar(datos);
      if (!vigente) return;
      if (r.error) {
        setErrorQ(r.error);
        setQ(null);
      } else {
        setErrorQ('');
        setQ(r.q ?? null);
      }
    }, 300);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [datos, espacio]);

  async function subir(archivo: File | undefined, movil: boolean) {
    if (!archivo) return;
    setError('');
    setOcupado('imagen');
    try {
      const blob = await comprimirImagen(archivo, movil ? 1000 : 2000, 0.86);
      const ruta = `${usuarioId}/ads/${idAleatorio()}.jpg`;
      const { error } = await crearClienteNavegador().storage.from('anuncios').upload(ruta, blob, { contentType: 'image/jpeg' });
      if (error) throw new Error('No pudimos subir la imagen: ' + error.message);
      if (movil) setImagenMovil(ruta);
      else setImagen(ruta);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOcupado('');
    }
  }

  async function guardar(enviar: boolean) {
    setError('');
    if (!e) return setError('Elegí dónde querés aparecer.');
    setOcupado(enviar ? 'enviar' : 'guardar');
    const r = enviar ? await enviarCampana(datos, acepta, autoriza) : await guardarCampana(datos);
    setOcupado('');
    if (r.error) {
      setError(r.error);
      if (r.id && !inicial) router.replace(`/anunciar/campanas/${r.id}/editar`);
      return;
    }
    router.push(`/anunciar/campanas/${r.id}`);
    router.refresh();
  }

  const problemas = q?.problemas ?? [];

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="space-y-5">
        {/* 1. Dónde */}
        <section className="tarjeta space-y-3 p-5">
          <h2 className="text-lg font-extrabold text-tinta">1. Dónde querés aparecer</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {espacios.map((x) => {
              const ok = disponible(x) && !(x.solo_profesional && !avanzado);
              const activo = espacio === x.codigo;
              return (
                <button
                  type="button"
                  key={x.codigo}
                  disabled={!ok}
                  onClick={() => {
                    setEspacio(x.codigo);
                    if (!x.permite_exclusivo) setExclusivo(false);
                  }}
                  className={`rounded-2xl border p-3 text-left text-sm transition ${activo ? 'border-violeta bg-lavanda/60 ring-2 ring-violeta' : 'border-carbon/10 bg-white hover:bg-lavanda/30'} ${ok ? '' : 'cursor-not-allowed opacity-50'}`}
                >
                  <span className="flex items-start justify-between gap-2">
                    <b className="text-violeta">{x.nombre}</b>
                    {activo && <Check className="h-4 w-4 shrink-0 text-violeta" />}
                  </span>
                  <span className="block text-[12px] text-carbon-500">{x.ubicacion}</span>
                  <span className="mt-1 block font-bold text-tinta">{gs(x.precio_dia_gs)} / día{x.objetivo === 'prenda' ? ' por producto' : ''}</span>
                  {!disponible(x) && <span className="block text-[12px] text-carbon-500">{motivoNoDisponible(x)}</span>}
                  {disponible(x) && x.solo_profesional && !avanzado && (
                    <span className="flex items-center gap-1 text-[12px] font-semibold text-violeta-700"><Lock className="h-3 w-3" /> Plan Profesional</span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {e && (
          <>
            {/* 2. Qué */}
            <section className="tarjeta space-y-3 p-5">
              <h2 className="text-lg font-extrabold text-tinta">2. Qué querés mostrar</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label><span className="etiqueta-campo">Nombre de la campaña (solo lo ves vos)</span><input className="campo" maxLength={80} placeholder={e.nombre} value={nombre} onChange={(x) => setNombre(x.target.value)} /></label>
                <label>
                  <span className="etiqueta-campo">Objetivo</span>
                  <select className="campo" value={objetivo} onChange={(x) => setObjetivo(x.target.value)}>
                    {OBJETIVOS.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
                  </select>
                </label>
              </div>

              {e.objetivo === 'prenda' && (
                <div>
                  <span className="etiqueta-campo">Elegí hasta {e.max_items} productos ({elegidas.length} elegidos)</span>
                  <div className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                    {prendas.map((p) => {
                      const sel = elegidas.includes(p.id);
                      return (
                        <button
                          type="button"
                          key={p.id}
                          onClick={() => setElegidas(sel ? elegidas.filter((x) => x !== p.id) : elegidas.length < e.max_items ? [...elegidas, p.id] : elegidas)}
                          className={`flex items-center gap-2 rounded-xl border p-2 text-left text-[12px] ${sel ? 'border-violeta bg-lavanda/60 ring-2 ring-violeta' : 'border-carbon/10 bg-white'}`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={urlFoto(p.fotos[0])} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                          <span className="min-w-0">
                            <span className="line-clamp-2 font-semibold text-tinta">{p.titulo}</span>
                            <span className="text-carbon-500">{gs(p.precio_gs)}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {e.objetivo === 'tienda' && <Aviso tipo="info">Se destaca tu tienda completa, con su nombre y sus productos.</Aviso>}
              {e.objetivo === 'proveedor' && <Aviso tipo="info">Se destaca tu empresa entre los proveedores mayoristas.</Aviso>}
              {e.objetivo === 'lote' && (
                <label className="block max-w-md">
                  <span className="etiqueta-campo">Lote o remate *</span>
                  <select className="campo" value={loteId} onChange={(x) => setLoteId(x.target.value)}>
                    <option value="">Elegí…</option>
                    {lotes.map((l) => <option key={l.id} value={l.id}>#{l.numero} · {l.nombre}</option>)}
                  </select>
                </label>
              )}

              {e.objetivo === 'imagen' && (
                <div className="space-y-3">
                  {e.cupo_por_categoria && (
                    <label className="block max-w-xs">
                      <span className="etiqueta-campo">Categoría donde aparece *</span>
                      <select className="campo" value={categoria} onChange={(x) => setCategoria(x.target.value)}>
                        <option value="">Elegí…</option>
                        {CATEGORIAS.map((c) => <option key={c.slug} value={c.slug}>{c.nombre}</option>)}
                      </select>
                    </label>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <SubirImagen
                      titulo={`Imagen para computadora * (${e.ancho ?? 1200} × ${e.alto ?? 400} px)`}
                      ruta={imagen}
                      ocupado={ocupado === 'imagen'}
                      onArchivo={(f) => subir(f, false)}
                    />
                    <SubirImagen titulo="Imagen para celular (opcional, 800 × 600 px)" ruta={imagenMovil} ocupado={ocupado === 'imagen'} onArchivo={(f) => subir(f, true)} />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label><span className="etiqueta-campo">Título (para lectores de pantalla)</span><input className="campo" maxLength={80} value={titulo} onChange={(x) => setTitulo(x.target.value)} /></label>
                    <label><span className="etiqueta-campo">Enlace al tocar</span><input className="campo" maxLength={300} placeholder="https://… o /tienda/mi-tienda" value={enlace} onChange={(x) => setEnlace(x.target.value)} /></label>
                    <label className="sm:col-span-2"><span className="etiqueta-campo">Texto corto (opcional)</span><input className="campo" maxLength={160} value={texto} onChange={(x) => setTexto(x.target.value)} /></label>
                  </div>
                  <Aviso tipo="info">Los banners los revisamos antes de publicarlos. No se permite publicidad engañosa, falsificaciones ni campañas financieras sin autorización.</Aviso>
                </div>
              )}
            </section>

            {/* 3. Cuándo */}
            <section className="tarjeta space-y-3 p-5">
              <h2 className="text-lg font-extrabold text-tinta">3. Cuándo</h2>
              <div className="flex flex-wrap gap-2">
                {DURACIONES.map((d) => (
                  <button type="button" key={d.id} onClick={() => setDuracion(d.id)} className={`chip ${duracion === d.id ? 'chip-activo' : ''}`}>{d.nombre}</button>
                ))}
              </div>
              <div className="grid max-w-md gap-3 sm:grid-cols-2">
                <label><span className="etiqueta-campo">Desde</span><input className="campo" type="date" min={hoy} value={desde} onChange={(x) => setDesde(x.target.value)} /></label>
                {duracion === 'personalizada' ? (
                  <label><span className="etiqueta-campo">Hasta (incluido)</span><input className="campo" type="date" min={desde} value={hasta} onChange={(x) => setHasta(x.target.value)} /></label>
                ) : (
                  q && <p className="self-end pb-3 text-sm text-carbon-500">Hasta el {fecha(q.hasta)} inclusive</p>
                )}
              </div>
              {e.permite_exclusivo && (
                <label className="flex items-start gap-2 rounded-2xl bg-lavanda/40 p-3 text-sm">
                  <input type="checkbox" className="mt-1" checked={exclusivo} onChange={(x) => setExclusivo(x.target.checked)} />
                  <span><b>Exclusivo</b>: solo tu anuncio en este espacio esas fechas ({gs(e.precio_exclusivo_dia_gs ?? e.precio_dia_gs * e.cupo)} por día).</span>
                </label>
              )}
              <p className="text-[12px] text-carbon-500">La campaña empieza a las 0:00 del primer día (hora de Paraguay), siempre que el pago ya esté acreditado.</p>
            </section>

            {/* 4. A quién */}
            <section className="tarjeta space-y-3 p-5">
              <h2 className="text-lg font-extrabold text-tinta">4. A quién (opcional)</h2>
              <p className="-mt-2 text-[13px] text-carbon-500">Sin elegir nada, tu anuncio se muestra a todos. Usamos solo el contexto (qué mira o busca la persona y dónde está), nunca su historial.</p>
              <div>
                <span className="etiqueta-campo">Categorías</span>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIAS.map((c) => (
                    <button type="button" key={c.slug} onClick={() => setSegCat(alternar(segCat, c.slug))} className={`chip ${segCat.includes(c.slug) ? 'chip-activo' : ''}`}>{c.nombre}</button>
                  ))}
                </div>
              </div>
              <div>
                <span className="etiqueta-campo">Departamentos</span>
                <div className="flex flex-wrap gap-2">
                  {DEPARTAMENTOS.map((d) => (
                    <button type="button" key={d} onClick={() => setSegDep(alternar(segDep, d))} className={`chip ${segDep.includes(d) ? 'chip-activo' : ''}`}>{d}</button>
                  ))}
                </div>
              </div>
              <fieldset disabled={!avanzado} className={`space-y-3 rounded-2xl border border-carbon/10 p-4 ${avanzado ? '' : 'opacity-60'}`}>
                <legend className="flex items-center gap-1 px-1 text-[12px] font-bold text-carbon-500">
                  {!avanzado && <Lock className="h-3 w-3" />} Avanzada {avanzado ? '' : '· plan Profesional'}
                </legend>
                <label className="block"><span className="etiqueta-campo">Búsquedas (separadas por coma)</span><input className="campo" placeholder="jean, zapatillas nike, vestido de fiesta" value={segBus} onChange={(x) => setSegBus(x.target.value)} /></label>
                <div>
                  <span className="etiqueta-campo">Horarios</span>
                  <div className="flex flex-wrap gap-2">
                    {FRANJAS.map((f) => {
                      const sel = f.horas.every((h) => segHoras.includes(h));
                      return (
                        <button type="button" key={f.id} onClick={() => setSegHoras(sel ? segHoras.filter((h) => !f.horas.includes(h)) : Array.from(new Set([...segHoras, ...f.horas])).sort((a, b) => a - b))} className={`chip ${sel ? 'chip-activo' : ''}`}>{f.nombre}</button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label>
                    <span className="etiqueta-campo">Perfil</span>
                    <select className="campo" value={segPerfil} onChange={(x) => setSegPerfil(x.target.value)}>{PERFILES_SEG.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
                  </label>
                  <label>
                    <span className="etiqueta-campo">Modalidad</span>
                    <select className="campo" value={segCanal} onChange={(x) => setSegCanal(x.target.value)}>{CANALES_SEG.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
                  </label>
                </div>
              </fieldset>
            </section>
          </>
        )}
      </div>

      {/* Resumen y precio */}
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="tarjeta space-y-3 p-5 text-sm">
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-tinta"><Sparkles className="h-5 w-5 text-violeta" /> Resumen</h2>
          {!e && <p className="text-carbon-500">Elegí un espacio para ver el precio.</p>}
          {e && errorQ && <Aviso tipo="error">{errorQ}</Aviso>}
          {e && q && (
            <>
              <p><b className="text-violeta">{e.nombre}</b>{q.exclusivo ? ' · exclusivo' : ''}</p>
              <p className="text-carbon-500">{fecha(q.desde)} al {fecha(q.hasta)} · {q.dias} {q.dias === 1 ? 'día' : 'días'}</p>
              <dl className="space-y-1 border-t border-carbon/10 pt-2">
                <div className="flex justify-between"><dt>{gs(q.precio_dia_gs)} × {q.dias} {q.dias === 1 ? 'día' : 'días'}{q.items > 1 ? ` × ${q.items}` : ''}</dt><dd>{gs(q.subtotal_gs)}</dd></div>
                {q.descuento_gs > 0 && <div className="flex justify-between text-ok"><dt>Descuento de tu plan ({q.descuento_pct}%)</dt><dd>−{gs(q.descuento_gs)}</dd></div>}
                <div className="flex justify-between border-t border-carbon/10 pt-1 text-base font-extrabold text-tinta"><dt>Total</dt><dd>{gs(q.total_gs)}</dd></div>
              </dl>
              <p className="text-[12px] text-carbon-500">Lugares libres en esas fechas: {Math.max(0, q.libres)} de {q.cupo}.</p>
              {problemas.length > 0 && <Aviso tipo="alerta">{problemas.map((p) => <span key={p} className="block">{p}</span>)}</Aviso>}
              <p className="text-[12px] text-carbon-500">
                {q.aprobacion_auto ? 'Al enviarla se reserva el lugar y te mostramos cómo pagar.' : 'Al enviarla la revisamos; con la aprobación se reserva el lugar y te mostramos cómo pagar.'} Se paga por adelantado, por transferencia.
              </p>
            </>
          )}
          {e && (
            <>
              {e.objetivo === 'imagen' && (
                <label className="flex items-start gap-2 text-[13px]">
                  <input type="checkbox" className="mt-1" checked={autoriza} onChange={(x) => setAutoriza(x.target.checked)} />
                  <span>Tengo autorización para usar las marcas, imágenes y textos de este anuncio.</span>
                </label>
              )}
              <label className="flex items-start gap-2 text-[13px]">
                <input type="checkbox" className="mt-1" checked={acepta} onChange={(x) => setAcepta(x.target.checked)} />
                <span>Acepto las <Link href="/anunciar/condiciones" target="_blank" className="font-bold text-violeta underline">condiciones de Pasamanos Ads</Link>. Pasamanos no garantiza ventas.</span>
              </label>
              {error && <Aviso tipo="error">{error}</Aviso>}
              <button type="button" className="btn-primario h-12 w-full" disabled={!!ocupado || problemas.length > 0 || !q} onClick={() => guardar(true)}>
                {ocupado === 'enviar' ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Enviar y reservar'}
              </button>
              <button type="button" className="btn-secundario h-11 w-full" disabled={!!ocupado} onClick={() => guardar(false)}>
                {ocupado === 'guardar' ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Guardar borrador'}
              </button>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

function SubirImagen({ titulo, ruta, ocupado, onArchivo }: { titulo: string; ruta: string; ocupado: boolean; onArchivo: (f: File | undefined) => void }) {
  return (
    <label className="block cursor-pointer">
      <span className="etiqueta-campo">{titulo}</span>
      <span className="grid min-h-[120px] place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-violeta-200 bg-lavanda/30 text-center text-[13px] text-violeta">
        {ruta ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={urlAnuncio(ruta)} alt="" className="max-h-40 w-full object-cover" />
        ) : ocupado ? (
          <Loader2 className="h-6 w-6 animate-spin" />
        ) : (
          <span className="flex flex-col items-center gap-1 p-3"><ImagePlus className="h-6 w-6" /> Subir imagen (JPG, PNG o WebP)</span>
        )}
      </span>
      <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(x) => onArchivo(x.target.files?.[0])} />
    </label>
  );
}
