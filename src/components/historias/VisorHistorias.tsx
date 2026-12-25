'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BadgeCheck, ChevronLeft, ChevronRight, ShoppingBag, Store, X } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { urlFoto } from '@/lib/storage';
import { gs } from '@/lib/format';
import { AvatarTienda } from '@/components/AvatarTienda';
import { useTienda } from '@/components/TiendaProvider';
import { haceHistoria, idVisitante, marcarVista, nombreCategoriaHistoria, type GrupoHistorias, type ProductoHistoria } from '@/lib/historias';
import { textoTalle } from '@/lib/catalogo';

/** Cuánto dura cada foto en pantalla */
const DURACION_MS = 6000;

type Evento = 'vista' | 'producto' | 'comprar' | 'tienda';

function registrar(historia: string, tipo: Evento, prenda?: string) {
  crearClienteNavegador()
    .rpc('historia_registrar', { p_historia: historia, p_tipo: tipo, p_visitante: idVisitante(), p_prenda: prenda ?? null })
    .then(
      () => {},
      () => {},
    );
}

/**
 * Visor de historias a pantalla completa, estilo Instagram: barras de progreso, tocar a la derecha para avanzar y a la
 * izquierda para volver, mantener apretado para pausar. Cada foto puede tener hasta 4 productos para ver o comprar sin salir.
 * Cuenta vistas y clics para el vendedor (0072).
 */
export function VisorHistorias({ grupos, inicio, onCerrar, onVista }: { grupos: GrupoHistorias[]; inicio: number; onCerrar: () => void; onVista?: (id: string) => void }) {
  const [g, setG] = useState(inicio);
  const [i, setI] = useState(0);
  const [pausa, setPausa] = useState(false);
  const [avance, setAvance] = useState(0);
  const router = useRouter();
  const { agregar, enCarrito } = useTienda();
  const tiempo = useRef({ inicio: 0, acumulado: 0 });
  // Mantener apretado pausa; al soltar después de un rato no se cambia de historia
  const apreton = useRef(0);
  const toque = (accion: () => void) => (e: React.MouseEvent) => {
    // detail 0: lo activó el teclado
    if (e.detail === 0 || performance.now() - apreton.current < 350) accion();
  };

  const grupo = grupos[g];
  const historia = grupo?.historias[i];

  const siguiente = useCallback(() => {
    if (!grupo) return;
    if (i < grupo.historias.length - 1) setI(i + 1);
    else if (g < grupos.length - 1) {
      setG(g + 1);
      setI(0);
    } else onCerrar();
  }, [g, i, grupo, grupos.length, onCerrar]);

  const anterior = useCallback(() => {
    if (i > 0) setI(i - 1);
    else if (g > 0) {
      setG(g - 1);
      setI(grupos[g - 1].historias.length - 1);
    } else {
      tiempo.current = { inicio: performance.now(), acumulado: 0 };
      setAvance(0);
    }
  }, [g, i, grupos]);

  // Vista: se cuenta una vez por persona y se marca como vista en este navegador
  useEffect(() => {
    if (!historia) return;
    marcarVista(historia.id);
    onVista?.(historia.id);
    registrar(historia.id, 'vista');
    tiempo.current = { inicio: performance.now(), acumulado: 0 };
    setAvance(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historia?.id]);

  // Reloj de la barra de progreso
  useEffect(() => {
    if (!historia) return;
    if (pausa) {
      tiempo.current.acumulado += performance.now() - tiempo.current.inicio;
      return;
    }
    tiempo.current.inicio = performance.now();
    let raf = 0;
    const paso = () => {
      const t = tiempo.current.acumulado + performance.now() - tiempo.current.inicio;
      const a = Math.min(1, t / DURACION_MS);
      setAvance(a);
      if (a >= 1) siguiente();
      else raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [historia, pausa, siguiente]);

  // Teclado (escritorio) y sin scroll de fondo
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar();
      if (e.key === 'ArrowRight') siguiente();
      if (e.key === 'ArrowLeft') anterior();
    };
    window.addEventListener('keydown', tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', tecla);
      document.body.style.overflow = antes;
    };
  }, [onCerrar, siguiente, anterior]);

  if (!grupo || !historia) return null;
  const urlTienda = `/tienda/${grupo.tienda.slug || grupo.tienda.id}`;

  const comprar = (p: ProductoHistoria) => {
    registrar(historia.id, 'comprar', p.id);
    if (!enCarrito(p.id)) agregar({ id: p.id, titulo: p.titulo, precio_gs: p.precio_gs, talle: p.talle, foto: p.foto, vendedor_id: p.vendedor_id, vendedor_alias: p.vendedor_alias });
    onCerrar();
    router.push('/carrito');
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/95" role="dialog" aria-modal="true" aria-label={`Historias de ${grupo.tienda.alias}`}>
      {/* Flechas en escritorio */}
      <button type="button" onClick={anterior} className="absolute left-4 hidden h-11 w-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 md:grid" aria-label="Anterior">
        <ChevronLeft className="h-6 w-6" />
      </button>
      <button type="button" onClick={siguiente} className="absolute right-4 hidden h-11 w-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 md:grid" aria-label="Siguiente">
        <ChevronRight className="h-6 w-6" />
      </button>

      <div className="relative h-full w-full overflow-hidden bg-tinta md:h-[92vh] md:max-h-[860px] md:w-auto md:aspect-[9/16] md:rounded-3xl">
        <img src={urlFoto(historia.foto)} alt={historia.texto || `Historia de ${grupo.tienda.alias}`} className="absolute inset-0 h-full w-full select-none object-cover" draggable={false} />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/60 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/75 to-transparent" />

        {/* Zonas para tocar: izquierda vuelve, derecha avanza, mantener pausa */}
        <div
          className="absolute inset-0 flex"
          onPointerDown={() => {
            apreton.current = performance.now();
            setPausa(true);
          }}
          onPointerUp={() => setPausa(false)}
          onPointerLeave={() => setPausa(false)}
          onPointerCancel={() => setPausa(false)}
        >
          <button type="button" className="h-full w-1/3" onClick={toque(anterior)} aria-label="Historia anterior" />
          <button type="button" className="h-full w-2/3" onClick={toque(siguiente)} aria-label="Historia siguiente" />
        </div>

        {/* Progreso */}
        <div className="absolute inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] flex gap-1">
          {grupo.historias.map((h, k) => (
            <span key={h.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35">
              <span className="block h-full bg-white" style={{ width: `${k < i ? 100 : k === i ? avance * 100 : 0}%` }} />
            </span>
          ))}
        </div>

        {/* Tienda */}
        <div className="absolute inset-x-3 top-[calc(max(0.75rem,env(safe-area-inset-top))+12px)] flex items-center gap-2.5">
          <Link href={urlTienda} onClick={() => registrar(historia.id, 'tienda')} className="flex min-w-0 items-center gap-2.5">
            <AvatarTienda alias={grupo.tienda.alias} foto={grupo.tienda.foto_perfil} className="h-9 w-9 rounded-full border-2 border-white bg-violeta text-sm text-white" />
            <span className="min-w-0">
              <span className="flex items-center gap-1 text-[14px] font-extrabold text-white">
                <span className="truncate">{grupo.tienda.alias}</span>
                {grupo.tienda.verificada && <BadgeCheck className="h-4 w-4 shrink-0 fill-ok text-white" aria-label="Tienda verificada" />}
              </span>
              <span className="block text-[11px] text-white/75">
                {nombreCategoriaHistoria(historia.categoria)} · {haceHistoria(historia.creado_en)}
              </span>
            </span>
          </Link>
          <button type="button" onClick={onCerrar} className="ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-full text-white hover:bg-white/15" aria-label="Cerrar">
            <X className="h-6 w-6" />
          </button>
        </div>

        {/* Texto, productos y botones */}
        <div className="absolute inset-x-0 bottom-0 space-y-3 px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {historia.texto && <p className="px-1 text-[15px] font-bold leading-snug text-white drop-shadow">{historia.texto}</p>}
          {historia.productos.length > 0 && (
            <div className="sin-scroll -mx-3 flex snap-x gap-2 overflow-x-auto px-3">
              {historia.productos.map((p) => (
                <div key={p.id} className="flex w-[78%] max-w-[300px] shrink-0 snap-start items-center gap-2.5 rounded-2xl bg-white p-2 shadow-lg">
                  <Link href={`/prenda/${p.id}`} onClick={() => registrar(historia.id, 'producto', p.id)} className="flex min-w-0 flex-1 items-center gap-2.5">
                    <img src={urlFoto(p.foto)} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-bold text-tinta">{p.titulo}</span>
                      <span className="flex items-baseline gap-1.5">
                        <span className="text-[14px] font-extrabold text-violeta">{gs(p.precio_gs)}</span>
                        {p.antes_gs && <span className="text-[11px] text-carbon-500 line-through">{gs(p.antes_gs)}</span>}
                      </span>
                      <span className="block text-[11px] text-carbon-500">{textoTalle(p.talle)}</span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => comprar(p)}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-lima text-tinta"
                    aria-label={`Comprar ${p.titulo}`}
                    title="Comprar ahora"
                  >
                    <ShoppingBag className="h-5 w-5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            {historia.productos.length === 1 ? (
              <button type="button" onClick={() => comprar(historia.productos[0])} className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-lima text-[14px] font-extrabold text-tinta">
                <ShoppingBag className="h-4 w-4" /> Comprar ahora
              </button>
            ) : null}
            <Link
              href={urlTienda}
              onClick={() => registrar(historia.id, 'tienda')}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-white/95 text-[14px] font-extrabold text-violeta"
            >
              <Store className="h-4 w-4" /> Ver tienda
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
