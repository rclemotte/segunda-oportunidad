'use client';

import Link from 'next/link';
import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpDown, ChevronDown, Lightbulb, ListChecks, Pause, RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react';
import { CATEGORIAS } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import {
  buscar, FILTROS, ORDENES, ordenar, pasaFiltro, seAdministra, sePuedePausar, sePuedeRepublicar,
  type FiltroId, type MiPrenda, type OrdenId, type PrendaRechazada,
} from '@/lib/misPrendas';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { cambiarEstadoPrenda, destacarPrenda, pausarPrendas, republicarPrenda, republicarPrendas } from '../publicar/actions';
import { TarjetaMiPrenda, type AccionPrenda } from './TarjetaMiPrenda';

type Ver = FiltroId | 'rechazadas';
/** Tarjetas que se dibujan por vez: con cientos de prendas el celular se pone lento */
const POR_TANDA = 30;
const cuantas = (n: number) => (n === 1 ? '1 prenda' : `${n} prendas`);

export function ListaPrendas({
  prendas,
  rechazadas,
  inicial,
  puedeDestacar,
  inventario,
}: {
  prendas: MiPrenda[];
  rechazadas: PrendaRechazada[];
  inicial: Ver;
  puedeDestacar: boolean;
  inventario: boolean;
}) {
  const router = useRouter();
  const [ver, setVer] = useState<Ver>(inicial);
  const [texto, setTexto] = useState('');
  const consulta = useDeferredValue(texto);
  const [categoria, setCategoria] = useState('');
  const [orden, setOrden] = useState<OrdenId>('recientes');
  const [panel, setPanel] = useState(false);
  const [limite, setLimite] = useState(POR_TANDA);
  const [elegidas, setElegidas] = useState<Set<string> | null>(null);
  const [dialogo, setDialogo] = useState<{ tipo: 'eliminar'; prenda: MiPrenda } | { tipo: 'plan' } | null>(null);
  const [mensaje, setMensaje] = useState<{ texto: string; error?: boolean } | null>(null);
  const [ocupadas, setOcupadas] = useState<string[]>([]);
  const [pendiente, start] = useTransition();
  const chipActivo = useRef<HTMLButtonElement>(null);

  // El filtro queda en la dirección: al volver de editar una prenda se sigue en el mismo
  const cambiarVer = (v: Ver) => {
    setVer(v);
    setLimite(POR_TANDA);
    window.history.replaceState(null, '', v === 'todas' ? '/vender/prendas' : `/vender/prendas?ver=${v}`);
  };
  useEffect(() => {
    const chip = chipActivo.current;
    const fila = chip?.parentElement;
    if (chip && fila) fila.scrollLeft = chip.offsetLeft - fila.offsetLeft - (fila.clientWidth - chip.offsetWidth) / 2;
  }, [ver]);
  useEffect(() => {
    if (!mensaje) return;
    const t = setTimeout(() => setMensaje(null), mensaje.error ? 7000 : 4000);
    return () => clearTimeout(t);
  }, [mensaje]);

  // La cantidad de cada filtro respeta lo que se está buscando
  const base = useMemo(() => buscar(prendas, consulta).filter((p) => !categoria || p.categoria === categoria), [prendas, consulta, categoria]);
  const lista = useMemo(() => (ver === 'rechazadas' ? [] : ordenar(base.filter((p) => pasaFiltro(p, ver)), orden)), [base, ver, orden]);
  const filtros: { id: Ver; nombre: string; n: number }[] = FILTROS.filter((f) => f.fijo || f.id === ver || prendas.some((p) => pasaFiltro(p, f.id))).map((f) => ({
    id: f.id,
    nombre: f.nombre,
    n: base.filter((p) => pasaFiltro(p, f.id)).length,
  }));
  if (rechazadas.length) filtros.push({ id: 'rechazadas', nombre: 'Rechazadas', n: rechazadas.length });
  const categorias = CATEGORIAS.filter((c) => c.slug === categoria || prendas.some((p) => p.categoria === c.slug));

  const pocasVisitas = prendas.filter((p) => p.pocaVisibilidad && sePuedeRepublicar(p));
  const conVisitas = prendas.some((p) => p.visitas !== null);
  const administrables = lista.filter(seAdministra);
  const marcadas = elegidas ? administrables.filter((p) => elegidas.has(p.id)) : [];
  const paraRepublicar = marcadas.filter(sePuedeRepublicar);
  const paraPausar = marcadas.filter(sePuedePausar);
  const todasMarcadas = administrables.length > 0 && marcadas.length === administrables.length;

  const ejecutar = (ids: string[], tarea: () => Promise<{ texto: string; error?: boolean }>) => {
    setOcupadas(ids);
    start(async () => {
      try {
        setMensaje(await tarea());
      } catch {
        setMensaje({ texto: 'No pudimos guardar el cambio. Revisá tu conexión y probá de nuevo.', error: true });
      }
      setOcupadas([]);
      router.refresh();
    });
  };
  const una = (p: MiPrenda, ok: string, accion: () => Promise<{ error?: string }>) =>
    ejecutar([p.id], async () => {
      const { error } = await accion();
      return error ? { texto: error, error: true } : { texto: ok };
    });

  const alAccionar = (p: MiPrenda, accion: AccionPrenda) => {
    if (accion === 'eliminar') return setDialogo({ tipo: 'eliminar', prenda: p });
    if (accion === 'republicar') return una(p, 'Republicada: ya está al principio del catálogo.', () => republicarPrenda(p.id));
    if (accion === 'pausar') return una(p, 'Pausada: no se ve hasta que la reactives.', () => cambiarEstadoPrenda(p.id, 'pausada'));
    if (accion === 'reactivar') return una(p, 'Reactivada: ya se ve en el catálogo.', () => cambiarEstadoPrenda(p.id, 'activa'));
    if (!puedeDestacar && !p.destacada) return setDialogo({ tipo: 'plan' });
    una(p, p.destacada ? 'Ya no está destacada.' : 'Destacada.', () => destacarPrenda(p.id, !p.destacada));
  };

  const enLote = (filas: MiPrenda[], hacer: (ids: string[]) => Promise<{ hechas: number; error?: string }>, hecho: (n: number) => string) =>
    ejecutar(filas.map((p) => p.id), async () => {
      const { hechas, error } = await hacer(filas.map((p) => p.id));
      const faltaron = filas.length - hechas;
      if (hechas > 0) setElegidas(null);
      if (!faltaron) return { texto: hecho(hechas) };
      return { texto: `${hechas ? `${hecho(hechas)} ` : ''}No se ${faltaron === 1 ? 'pudo cambiar 1' : `pudieron cambiar ${faltaron}`}${error ? `: ${error}` : '.'}`, error: true };
    });

  const alternar = (id: string) =>
    setElegidas((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  const elegirPocasVisitas = () => {
    setTexto('');
    setCategoria('');
    cambiarVer('pocas-visitas');
    setElegidas(new Set(pocasVisitas.map((p) => p.id)));
  };

  return (
    <>
      <div className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Buscar en mis prendas</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-violeta" aria-hidden />
          {/* 16px: con letra más chica el iPhone hace zoom al tocar el campo */}
          <input
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setLimite(POR_TANDA);
              if (ver === 'rechazadas') cambiarVer('todas');
            }}
            placeholder="Nombre, código o categoría"
            className="campo !h-11 rounded-full !pl-11 !pr-11 !text-[16px]"
          />
          {texto && (
            <button type="button" onClick={() => setTexto('')} aria-label="Borrar la búsqueda" className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-carbon-500">
              <X className="h-5 w-5" />
            </button>
          )}
        </label>
        <button
          type="button"
          onClick={() => setPanel(!panel)}
          aria-expanded={panel}
          aria-controls="filtros-prendas"
          aria-label="Filtrar por categoría y estado"
          className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-full border ${panel ? 'border-violeta bg-violeta text-white' : 'border-violeta-200 bg-white text-violeta'}`}
        >
          <SlidersHorizontal className="h-5 w-5" />
          {categoria && !panel && <span className="absolute right-0 top-0 h-3 w-3 rounded-full bg-violeta ring-2 ring-fondo" aria-hidden />}
        </button>
      </div>

      {panel && (
        <div id="filtros-prendas" className="tarjeta mt-2 grid grid-cols-2 gap-3 p-3.5">
          <Selector etiqueta="Categoría" valor={categoria} onCambio={(v) => { setCategoria(v); setLimite(POR_TANDA); if (ver === 'rechazadas') cambiarVer('todas'); }} opciones={[{ id: '', nombre: 'Todas' }, ...categorias.map((c) => ({ id: c.slug, nombre: c.nombre }))]} />
          <Selector etiqueta="Estado" valor={ver} onCambio={(v) => cambiarVer(v as Ver)} opciones={filtros} />
        </div>
      )}

      <div className="sin-scroll relative -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Filtrar por estado">
        {filtros.map((f) => (
          <button
            key={f.id}
            ref={ver === f.id ? chipActivo : undefined}
            type="button"
            aria-pressed={ver === f.id}
            onClick={() => cambiarVer(f.id)}
            className={`chip h-10 shrink-0 whitespace-nowrap px-3.5 text-[13px] ${ver === f.id ? 'chip-activo' : ''}`}
          >
            {f.nombre} <b className={ver === f.id ? '' : 'text-violeta'}>{f.n}</b>
          </button>
        ))}
      </div>

      {ver === 'rechazadas' ? (
        <ul className="mt-3 space-y-3">
          {rechazadas.map((p) => (
            <li key={p.id} className="tarjeta flex gap-3 p-3">
              <img src={urlFoto(p.foto)} alt="" className="aspect-[4/5] w-[clamp(88px,27vw,120px)] shrink-0 self-start rounded-xl bg-lavanda object-cover" />
              <div className="min-w-0 flex-1">
                <h2 className="mb-1 break-words text-[15px] font-bold leading-snug text-tinta">{p.titulo}</h2>
                <Etiqueta tono="error">Rechazada</Etiqueta>
                <p className="mt-2 break-words text-[13px] text-tinta">{p.motivo}</p>
                <Link href="/vender/publicar" className="mt-1 inline-flex min-h-11 items-center text-[13px] font-bold text-violeta underline">Publicar de nuevo</Link>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="mb-1 mt-1.5 flex items-center justify-between gap-2">
            <label className="relative flex h-11 min-w-0 items-center gap-1.5 text-[13px] font-bold text-violeta-700">
              <ArrowUpDown className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
              <span className="truncate">{ORDENES.find((o) => o.id === orden)?.nombre}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
              <select aria-label="Ordenar por" value={orden} onChange={(e) => setOrden(e.target.value as OrdenId)} className="absolute inset-0 h-full w-full cursor-pointer text-[16px] opacity-0">
                {ORDENES.filter((o) => conVisitas || !o.id.endsWith('visitas')).map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
              </select>
            </label>
            {administrables.length > 0 && (
              <div className="flex shrink-0 items-center">
                {elegidas && (
                  <button type="button" className="h-11 px-2 text-[13px] font-bold text-violeta" onClick={() => setElegidas(todasMarcadas ? new Set() : new Set(administrables.map((p) => p.id)))}>
                    {todasMarcadas ? 'Ninguna' : `Todas (${administrables.length})`}
                  </button>
                )}
                <button type="button" aria-pressed={!!elegidas} onClick={() => setElegidas(elegidas ? null : new Set())} className="-mr-1 flex h-11 items-center gap-1.5 px-1 text-[13px] font-bold text-violeta">
                  {elegidas ? 'Cancelar' : <><ListChecks className="h-5 w-5" aria-hidden /> Seleccionar varias</>}
                </button>
              </div>
            )}
          </div>

          {rechazadas.length > 0 && ver === 'todas' && !elegidas && (
            <button type="button" onClick={() => cambiarVer('rechazadas')} className="mb-3 block w-full rounded-2xl bg-error-bg p-3 text-left text-[13px] font-semibold text-error">
              {rechazadas.length === 1 ? 'Rechazamos 1 publicación' : `Rechazamos ${rechazadas.length} publicaciones`}. Tocá para ver el motivo.
            </button>
          )}
          {pocasVisitas.length > 1 && !elegidas && (ver === 'todas' || ver === 'publicadas' || ver === 'pocas-visitas') && !texto && !categoria && (
            <div className="mb-3 flex items-center gap-2.5 rounded-2xl border border-violeta-200 bg-violeta-50 py-1.5 pl-3 pr-1.5">
              <Lightbulb className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
              <p className="min-w-0 flex-1 text-[13px] leading-snug text-violeta-700"><b>{pocasVisitas.length} prendas con pocas visitas.</b> Republicalas para que suban.</p>
              <button type="button" onClick={elegirPocasVisitas} className="h-11 shrink-0 rounded-xl bg-violeta px-3.5 text-[13px] font-bold text-white">Elegirlas</button>
            </div>
          )}

          {lista.length ? (
            <ul className="space-y-3">
              {lista.slice(0, limite).map((p) => (
                <TarjetaMiPrenda
                  key={p.id}
                  p={p}
                  inventario={inventario}
                  ocupada={pendiente && ocupadas.includes(p.id)}
                  seleccion={elegidas && { marcada: elegidas.has(p.id), alternar: () => alternar(p.id) }}
                  onAccion={(a) => !pendiente && alAccionar(p, a)}
                />
              ))}
            </ul>
          ) : (
            <div className="tarjeta p-5 text-center text-sm text-carbon-500">
              {texto || categoria ? 'Ninguna prenda coincide con lo que buscás.' : `No tenés prendas en «${filtros.find((f) => f.id === ver)?.nombre}».`}
              {(texto || categoria || ver !== 'todas') && (
                <button type="button" className="mx-auto mt-1 flex h-11 items-center font-bold text-violeta underline" onClick={() => { setTexto(''); setCategoria(''); cambiarVer('todas'); }}>
                  Ver todas mis prendas
                </button>
              )}
            </div>
          )}
          {lista.length > limite && (
            <button type="button" className="btn-secundario mt-3 w-full" onClick={() => setLimite(limite + POR_TANDA)}>
              Ver más ({lista.length - limite})
            </button>
          )}
        </>
      )}

      {/* Lugar para que la barra de selección no tape la última tarjeta */}
      {elegidas && <div className="h-28" aria-hidden />}
      {(elegidas || mensaje) && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(100px+env(safe-area-inset-bottom))] z-30 px-3 md:bottom-6">
          <div className="pointer-events-auto mx-auto max-w-xl space-y-2">
            <div role="status">
              {mensaje && (
                <p className={`flex items-center gap-2 rounded-2xl py-1 pl-4 pr-1 text-[13px] font-semibold text-white shadow-flotante ${mensaje.error ? 'bg-error' : 'bg-tinta'}`}>
                  <span className="min-w-0 flex-1 py-1.5">{mensaje.texto}</span>
                  <button type="button" onClick={() => setMensaje(null)} aria-label="Cerrar" className="grid h-10 w-10 shrink-0 place-items-center"><X className="h-4 w-4" /></button>
                </p>
              )}
            </div>
            {elegidas && ver !== 'rechazadas' && (
              <div className="rounded-3xl border border-violeta-200 bg-white p-3 shadow-flotante">
                <p className="mb-2 px-1 text-[12.5px] leading-snug text-carbon-500" aria-live="polite">
                  <b className="text-tinta">{marcadas.length ? `${cuantas(marcadas.length)} ${marcadas.length === 1 ? 'elegida' : 'elegidas'}.` : 'Tocá las prendas que quieras elegir.'}</b>
                  {marcadas.length > paraRepublicar.length && ' Las pausadas y las republicadas hace menos de 24 h no se republican.'}
                </p>
                <div className="flex gap-2">
                  <button type="button" className="btn-primario h-11 flex-1 px-2 text-[14px]" disabled={pendiente || !paraRepublicar.length} onClick={() => enLote(paraRepublicar, republicarPrendas, (n) => `${cuantas(n)}: ${n === 1 ? 'republicada' : 'republicadas'}.`)}>
                    <RefreshCw className={`h-4 w-4 ${pendiente ? 'animate-spin' : ''}`} aria-hidden /> Republicar{paraRepublicar.length > 0 && ` (${paraRepublicar.length})`}
                  </button>
                  <button type="button" className="btn-secundario h-11 flex-1 px-2 text-[14px]" disabled={pendiente || !paraPausar.length} onClick={() => enLote(paraPausar, pausarPrendas, (n) => `${cuantas(n)}: ${n === 1 ? 'pausada' : 'pausadas'}.`)}>
                    <Pause className="h-4 w-4" aria-hidden /> Pausar{paraPausar.length > 0 && ` (${paraPausar.length})`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {dialogo && (
        <Dialogo titulo={dialogo.tipo === 'eliminar' ? '¿Eliminar esta prenda?' : 'Destacar viene con los planes pagos'} onCerrar={() => setDialogo(null)}>
          {dialogo.tipo === 'eliminar' ? (
            <>
              <p className="text-[14px] leading-snug text-carbon-500"><b className="break-words text-tinta">{dialogo.prenda.titulo}</b> deja de verse en el catálogo y sale de tu lista. Si solo querés esconderla un tiempo, pausala.</p>
              <div className="mt-4 flex gap-2">
                <button type="button" autoFocus className="btn-secundario flex-1 px-2" onClick={() => setDialogo(null)}>Cancelar</button>
                <button
                  type="button"
                  className="btn flex-1 bg-error px-2 text-white"
                  onClick={() => {
                    const p = dialogo.prenda;
                    setDialogo(null);
                    una(p, 'Prenda eliminada.', () => cambiarEstadoPrenda(p.id, 'retirada'));
                  }}
                >
                  Eliminar
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-[14px] leading-snug text-carbon-500">Los productos destacados salen en la franja de Destacados de Explorar y primeros en tu tienda.</p>
              <div className="mt-4 flex gap-2">
                <button type="button" autoFocus className="btn-secundario flex-1 px-2" onClick={() => setDialogo(null)}>Ahora no</button>
                <Link href="/vender/suscripcion" className="btn-primario flex-1 px-2">Ver planes</Link>
              </div>
            </>
          )}
        </Dialogo>
      )}
    </>
  );
}

function Selector({ etiqueta, valor, opciones, onCambio }: { etiqueta: string; valor: string; opciones: { id: string; nombre: string }[]; onCambio: (v: string) => void }) {
  return (
    <label className="min-w-0">
      <span className="etiqueta-campo">{etiqueta}</span>
      <select value={valor} onChange={(e) => onCambio(e.target.value)} className="campo !h-11 !px-3 !text-[16px]">
        {opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
      </select>
    </label>
  );
}

function Dialogo({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  });
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-carbon/40 sm:items-center" role="alertdialog" aria-modal="true" aria-labelledby="dialogo-titulo" onClick={onCerrar}>
      <div className="w-full max-w-md rounded-t-[28px] bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-[28px]" onClick={(e) => e.stopPropagation()}>
        <h2 id="dialogo-titulo" className="mb-1.5 text-lg font-extrabold text-tinta">{titulo}</h2>
        {children}
      </div>
    </div>
  );
}
