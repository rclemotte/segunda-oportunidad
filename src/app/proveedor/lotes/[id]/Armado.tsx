'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Trash2 } from 'lucide-react';
import { gs, parseGs } from '@/lib/format';
import { DIMENSIONES_REGLA, textoRegla, type Lote, type LoteItem, type Paquete, type Regla } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { borrarPaquete, borrarRegla, guardarPaquete, guardarRegla } from '../../actions';

const desc = (i: LoteItem) => [i.marca, i.modelo, i.talle, i.color].filter(Boolean).join(' · ') || i.sku;

/** Surtidos predefinidos y reglas de composición (lote editable). */
export function Armado({ lote, items, paquetes, reglas }: { lote: Lote; items: LoteItem[]; paquetes: Paquete[]; reglas: Regla[] }) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [error, setError] = useState('');
  const detallado = lote.inventario === 'detallado';
  const conSurtidos = lote.divide_paquetes || lote.solo_surtidos;
  const conReglas = lote.compradores_eligen && !lote.solo_surtidos && detallado;

  // Nuevo surtido
  const [nombre, setNombre] = useState('');
  const [garantizado, setGarantizado] = useState('');
  const [unidades, setUnidades] = useState('');
  const [cantidad, setCantidad] = useState('');
  const [neto, setNeto] = useState(0);
  const [comp, setComp] = useState<Record<string, number>>({});
  const totalComp = Object.values(comp).reduce((a, b) => a + (b || 0), 0);

  // Nueva regla
  const [dimension, setDimension] = useState<string>('talle');
  const [valor, setValor] = useState('');
  const [minimo, setMinimo] = useState('');
  const [maximo, setMaximo] = useState('');
  const valores = useMemo(() => {
    const k = dimension as keyof LoteItem;
    return Array.from(new Set(items.map((i) => String(i[k] ?? '')).filter(Boolean))).sort();
  }, [dimension, items]);

  function correr(f: () => Promise<{ error?: string }>, despues?: () => void) {
    setError('');
    start(async () => {
      const r = await f();
      if (r.error) setError(r.error);
      else despues?.();
      router.refresh();
    });
  }

  if (!conSurtidos && !conReglas) return null;

  return (
    <section className="grid gap-4 lg:grid-cols-2">
      {conSurtidos && (
        <div className="tarjeta space-y-3 p-5 text-sm">
          <h2 className="text-lg font-extrabold text-violeta">Surtidos predefinidos</h2>
          <p className="text-carbon-500">Paquetes armados por vos. El comprador ve lo que garantizás en cada uno antes de pagar.</p>
          {paquetes.map((p) => (
            <div key={p.id} className="flex items-start justify-between gap-2 rounded-2xl bg-fondo p-3">
              <div>
                <p className="font-bold">{p.nombre} · {p.unidades} prendas · {p.cantidad} paquetes</p>
                {p.garantizado && <p className="text-carbon-500">{p.garantizado}</p>}
                {p.neto_gs != null && <p className="text-carbon-500">Pedís {gs(p.neto_gs)} por paquete</p>}
              </div>
              <button aria-label="Borrar surtido" className="p-1.5 text-error" disabled={pendiente} onClick={() => correr(() => borrarPaquete(lote.id, p.id))}><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          <div className="space-y-2 rounded-2xl border border-carbon/10 p-3">
            <p className="font-bold text-violeta">Nuevo surtido</p>
            <input className="campo" placeholder="Nombre (ej.: Mix invierno x 20)" maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} />
            <input className="campo" placeholder="Qué garantizás (ej.: 50% camperas, talles S a XL)" maxLength={500} value={garantizado} onChange={(e) => setGarantizado(e.target.value)} />
            {detallado ? (
              <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl bg-fondo p-2">
                {items.map((i) => (
                  <label key={i.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{desc(i)} <span className="text-carbon-500">({i.cantidad - i.reservada - i.vendida})</span></span>
                    <input className="campo h-8 w-16 text-right" inputMode="numeric" placeholder="0" value={comp[i.id] || ''}
                      onChange={(e) => setComp({ ...comp, [i.id]: Number(e.target.value.replace(/\D/g, '')) })} />
                  </label>
                ))}
              </div>
            ) : (
              <input className="campo" inputMode="numeric" placeholder="Prendas por paquete" value={unidades} onChange={(e) => setUnidades(e.target.value.replace(/\D/g, ''))} />
            )}
            <div className="grid grid-cols-2 gap-2">
              <input className="campo" inputMode="numeric" placeholder="Cantidad de paquetes" value={cantidad} onChange={(e) => setCantidad(e.target.value.replace(/\D/g, ''))} />
              <input className="campo" inputMode="numeric" placeholder="Precio neto por paquete (opcional)" value={neto ? neto.toLocaleString('es-PY').replace(/,/g, '.') : ''} onChange={(e) => setNeto(parseGs(e.target.value))} />
            </div>
            {detallado && <p className="text-[12px] text-carbon-500">{totalComp} prendas por paquete. Sin precio, se usa el de cada variante.</p>}
            <button className="btn-primario h-10 px-4 text-sm" disabled={pendiente} onClick={() => correr(
              () => guardarPaquete({ loteId: lote.id, nombre, garantizado, unidades: Number(unidades), cantidad: Number(cantidad), netoGs: neto || null,
                composicion: Object.entries(comp).map(([item, c]) => ({ item, cantidad: c })) }),
              () => { setNombre(''); setGarantizado(''); setUnidades(''); setCantidad(''); setNeto(0); setComp({}); },
            )}>
              {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Agregar surtido
            </button>
          </div>
        </div>
      )}
      {conReglas && (
        <div className="tarjeta space-y-3 p-5 text-sm">
          <h2 className="text-lg font-extrabold text-violeta">Reglas de composición</h2>
          <p className="text-carbon-500">Cuando el comprador elige prendas, su pedido tiene que respetar estas proporciones. Así nadie se lleva solo lo más atractivo.</p>
          {reglas.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 rounded-2xl bg-fondo p-3">
              <span>{textoRegla(r)}</span>
              <button aria-label="Borrar regla" className="p-1.5 text-error" disabled={pendiente} onClick={() => correr(() => borrarRegla(lote.id, r.id))}><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-carbon/10 p-3">
            <select className="campo" value={dimension} onChange={(e) => { setDimension(e.target.value); setValor(''); }}>
              {DIMENSIONES_REGLA.map((d) => <option key={d.valor} value={d.valor}>{d.nombre}</option>)}
            </select>
            <select className="campo" value={valor} onChange={(e) => setValor(e.target.value)}>
              <option value="">Elegí…</option>
              {valores.map((v) => <option key={v}>{v}</option>)}
            </select>
            <input className="campo" inputMode="numeric" placeholder="Mínimo %" value={minimo} onChange={(e) => setMinimo(e.target.value.replace(/[^\d]/g, ''))} />
            <input className="campo" inputMode="numeric" placeholder="Máximo %" value={maximo} onChange={(e) => setMaximo(e.target.value.replace(/[^\d]/g, ''))} />
            <button className="btn-primario col-span-2 h-10 px-4 text-sm" disabled={pendiente}
              onClick={() => correr(() => guardarRegla(lote.id, dimension, valor, Number(minimo) || 0, maximo === '' ? 100 : Number(maximo)), () => { setValor(''); setMinimo(''); setMaximo(''); })}>
              Agregar regla
            </button>
          </div>
        </div>
      )}
      {error && <div className="lg:col-span-2"><Aviso tipo="error">{error}</Aviso></div>}
    </section>
  );
}
