'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Search, SlidersHorizontal, X } from 'lucide-react';
import { COLORES, ORIGENES_PRENDA, SISTEMAS_CALZADO, estadosPara, sistemaDeTalle } from '@/lib/catalogo';
import { marcasConocidas } from '@/lib/marcas';
import { parseGs } from '@/lib/format';
import { armarUrl, unir, valores, type ClaveMultiple, type ParamsBusqueda } from './filtros';

const ORDENES = [
  { valor: '', nombre: 'Más nuevos' },
  { valor: 'menor', nombre: 'Menor precio' },
  { valor: 'mayor', nombre: 'Mayor precio' },
];

const TOPES = [50000, 100000, 200000, 500000];

type Props = {
  actual: ParamsBusqueda;
  talles: string[];
  marcas: { marca: string; cantidad: number }[];
  /** Perfumes y Relojes: título del filtro de medida (ml o mm), en lugar de talle */
  medida?: string;
  /** Cuántos filtros del panel hay aplicados (para el número del botón) */
  activos: number;
};

/** Botón "Filtros" + hoja con marca, talle, color, estado, precio y orden. */
export function PanelFiltros({ actual, talles, medida, marcas, activos }: Props) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [f, setF] = useState<ParamsBusqueda>(actual);
  const [buscaMarca, setBuscaMarca] = useState('');
  // Calzados: los talles van por numeración (US, EUR, BR, CM)
  const esCalzado = talles.some((t) => sistemaDeTalle(t));
  const [sistema, setSistema] = useState(sistemaDeTalle(valores(actual.talle)[0] ?? '') ?? 'US');
  const tallesVisibles = esCalzado ? talles.filter((t) => sistemaDeTalle(t) === sistema) : talles;

  // Bloquea el scroll de la página mientras está abierto
  useEffect(() => {
    if (!abierto) return;
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    window.addEventListener('keydown', esc);
    return () => {
      document.body.style.overflow = antes;
      window.removeEventListener('keydown', esc);
    };
  }, [abierto]);

  const listaMarcas = useMemo(() => {
    const t = buscaMarca.trim().toLowerCase();
    const base = marcas.filter((m) => !t || m.marca.toLowerCase().includes(t));
    // Las marcas elegidas siempre visibles, aunque no estén entre las más publicadas
    const faltan = valores(f.marca)
      .filter((e) => !base.some((m) => m.marca.toLowerCase() === e.toLowerCase()))
      .map((marca) => ({ marca, cantidad: 0 }));
    return [...faltan, ...base];
  }, [marcas, buscaMarca, f.marca]);

  const alternar = (k: keyof ParamsBusqueda, v: string) => setF((x) => ({ ...x, [k]: x[k] === v ? undefined : v }));
  // Marca, talle, color, estado y origen: se pueden marcar varias opciones a la vez
  const elegido = (k: ClaveMultiple, v: string) => valores(f[k]).some((x) => x.toLowerCase() === v.toLowerCase());
  const alternarVarios = (k: ClaveMultiple, v: string) =>
    setF((x) => {
      const lista = valores(x[k]);
      const sigue = lista.filter((y) => y.toLowerCase() !== v.toLowerCase());
      return { ...x, [k]: unir(sigue.length < lista.length ? sigue : [...lista, v]) };
    });

  function aplicar() {
    const min = parseGs(f.min ?? '');
    const max = parseGs(f.max ?? '');
    const marcaLibre = !f.marca && buscaMarca.trim() ? buscaMarca.trim().replace(/,/g, ' ') : f.marca;
    router.push(
      armarUrl(f, {
        marca: marcaLibre || undefined,
        min: min ? String(min) : undefined,
        max: max ? String(max) : undefined,
      }),
      { scroll: false },
    );
    setAbierto(false);
  }

  function limpiar() {
    setF({ q: actual.q, categoria: actual.categoria, tipo: actual.tipo });
    setBuscaMarca('');
  }

  return (
    <>
      <button type="button" onClick={() => {
          // Al abrir, parte de lo que está aplicado
          setF(actual);
          setBuscaMarca('');
          setAbierto(true);
        }}
        className={`chip shrink-0 gap-1.5 ${activos ? 'chip-activo' : ''}`}>
        <SlidersHorizontal className="h-4 w-4" />
        Filtros
        {activos > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-lila px-1 text-[11px] font-extrabold text-violeta">{activos}</span>}
      </button>

      {abierto && (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:items-stretch md:justify-end" role="dialog" aria-modal="true" aria-label="Filtros">
          <button type="button" aria-label="Cerrar" className="absolute inset-0 bg-carbon/40" onClick={() => setAbierto(false)} />
          <div className="relative flex max-h-[88vh] w-full flex-col rounded-t-3xl bg-white md:h-full md:max-h-none md:w-[420px] md:rounded-none md:rounded-l-3xl">
            <div className="flex items-center justify-between border-b border-carbon/5 px-5 py-4">
              <div>
                <h2 className="text-lg font-extrabold text-tinta">Filtros</h2>
                <p className="text-[12px] text-carbon-500">Podés marcar varias opciones en cada filtro</p>
              </div>
              <button type="button" onClick={() => setAbierto(false)} className="grid h-9 w-9 place-items-center rounded-full bg-lavanda/60" aria-label="Cerrar">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
              <Seccion titulo="Ordenar por">
                {ORDENES.map((o) => (
                  <Chip key={o.valor} activo={(f.orden ?? '') === o.valor} onClick={() => setF((x) => ({ ...x, orden: o.valor || undefined }))}>
                    {o.nombre}
                  </Chip>
                ))}
              </Seccion>

              <div>
                <p className="etiqueta-campo">Marca</p>
                <label className="relative mb-2 block">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-carbon-300" />
                  <input
                    className="campo h-10 pl-10 text-sm"
                    value={buscaMarca}
                    onChange={(e) => setBuscaMarca(e.target.value)}
                    placeholder={`Buscar marca (${marcasConocidas(actual.categoria ?? '').slice(0, 2).join(', ') || 'Nike, Zara, Adidas'}…)`}
                  />
                </label>
                <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto">
                  {listaMarcas.map((m) => (
                    <Chip key={m.marca} activo={elegido('marca', m.marca)} onClick={() => alternarVarios('marca', m.marca)}>
                      {m.marca}
                      {m.cantidad > 0 && <span className="text-[11px] opacity-60">{m.cantidad}</span>}
                    </Chip>
                  ))}
                  {!listaMarcas.length && (
                    <p className="text-[13px] text-carbon-500">
                      {buscaMarca.trim() ? <>Ninguna publicada con ese nombre todavía. Igual podés aplicar para buscar “{buscaMarca.trim()}”.</> : 'Todavía no hay marcas cargadas.'}
                    </p>
                  )}
                </div>
              </div>

              <Seccion titulo={medida ?? 'Talle'}>
                {esCalzado && (
                  <div className="mb-1 flex w-full gap-1">
                    {SISTEMAS_CALZADO.map((x) => (
                      <button
                        key={x.codigo}
                        type="button"
                        onClick={() => setSistema(x.codigo)}
                        className={`rounded-full px-3 py-1 text-[13px] font-bold ${sistema === x.codigo ? 'bg-violeta text-white' : 'bg-lavanda text-violeta'}`}
                      >
                        {x.nombre}
                      </button>
                    ))}
                  </div>
                )}
                {tallesVisibles.map((t) => (
                  <Chip key={t} activo={elegido('talle', t)} onClick={() => alternarVarios('talle', t)}>{t}</Chip>
                ))}
              </Seccion>

              <Seccion titulo="Nuevo o usado">
                {ORIGENES_PRENDA.map((o) => (
                  <Chip key={o.valor} activo={elegido('origen', o.valor)} onClick={() => alternarVarios('origen', o.valor)}>{o.nombre}</Chip>
                ))}
              </Seccion>

              {actual.categoria !== 'perfumes' && (
                <div>
                  <p className="etiqueta-campo">Color</p>
                  <div className="flex flex-wrap gap-2">
                    {COLORES.map((c) => (
                      <button
                        key={c.valor}
                        type="button"
                        onClick={() => alternarVarios('color', c.valor)}
                        className={`chip gap-2 pl-2 ${elegido('color', c.valor) ? 'chip-activo' : ''}`}
                      >
                        <span className="h-5 w-5 rounded-full border border-carbon/15" style={{ background: c.hex }} />
                        {c.nombre}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <Seccion titulo="Estado">
                {estadosPara(actual.categoria ?? '').map((e) => (
                  <Chip key={e.valor} activo={elegido('estado', e.valor)} onClick={() => alternarVarios('estado', e.valor)}>{e.nombre}</Chip>
                ))}
                <Chip activo={f.sin_detalles === '1'} onClick={() => alternar('sin_detalles', '1')}>
                  {f.sin_detalles === '1' && <Check className="h-4 w-4" />} Sin detalles
                </Chip>
              </Seccion>

              <div>
                <p className="etiqueta-campo">Precio</p>
                <div className="grid grid-cols-2 gap-3">
                  <CampoGs placeholder="Desde" valor={f.min ?? ''} onChange={(v) => setF((x) => ({ ...x, min: v || undefined }))} />
                  <CampoGs placeholder="Hasta" valor={f.max ?? ''} onChange={(v) => setF((x) => ({ ...x, max: v || undefined }))} />
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {TOPES.map((m) => (
                    <Chip key={m} activo={!f.min && parseGs(f.max ?? '') === m} onClick={() => setF((x) => ({ ...x, min: undefined, max: parseGs(x.max ?? '') === m && !x.min ? undefined : String(m) }))}>
                      Hasta {m / 1000} mil
                    </Chip>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-3 border-t border-carbon/5 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <button type="button" onClick={limpiar} className="btn-secundario flex-1">Limpiar</button>
              <button type="button" onClick={aplicar} className="btn-primario flex-[2]">{medida ? 'Ver productos' : 'Ver prendas'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="etiqueta-campo">{titulo}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`chip gap-1.5 ${activo ? 'chip-activo' : ''}`}>
      {children}
    </button>
  );
}

function CampoGs({ valor, placeholder, onChange }: { valor: string; placeholder: string; onChange: (v: string) => void }) {
  const n = parseGs(valor);
  return (
    <label className="relative block">
      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[13px] font-bold text-carbon-500">Gs.</span>
      <input
        className="campo pl-11"
        inputMode="numeric"
        placeholder={placeholder}
        value={n ? n.toLocaleString('es-PY').replace(/,/g, '.') : ''}
        onChange={(e) => onChange(String(parseGs(e.target.value) || ''))}
      />
    </label>
  );
}
