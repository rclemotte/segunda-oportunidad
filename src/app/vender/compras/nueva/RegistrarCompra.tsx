'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ChevronRight, Loader2, PackagePlus, Pencil, Plus, Trash2, Truck, UserPlus } from 'lucide-react';
import type { Proveedor } from '@/lib/compras';
import { gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { hoyPy, MEDIOS_PAGO } from '@/lib/ventaLocal';
import { Aviso } from '@/components/ui/Aviso';
import { CampoGs } from '@/components/ui/CampoGs';
import { Hoja } from '@/components/ui/Hoja';
import { Buscador, Chips } from '@/components/ui/Selectores';
import { SalioDeCaja } from '@/components/vendedor/Pagos';
import { registrarCompra, type RenglonCompra } from '../actions';
import { FormProveedor } from '../FormProveedor';
import { FormProductoNuevo, Margen, PRODUCTO_VACIO, unidadesDe, type ProductoNuevo } from './FormProductoNuevo';
import { textoTalle } from '@/lib/catalogo';

export type ProductoCompra = { id: string; titulo: string; talle: string; color: string; stock: number; foto: string | null; precio: number; costo: number; sku: string; codigo: string };
type Linea = { tipo: 'existente'; id: string; p: ProductoCompra; cantidad: number; costo: number; precio: number } | { tipo: 'nuevo'; id: string; n: ProductoNuevo };

const unid = (l: Linea) => (l.tipo === 'nuevo' ? unidadesDe(l.n) : l.cantidad);
const monto = (l: Linea) => unid(l) * (l.tipo === 'nuevo' ? l.n.costo : l.costo);
const PAGOS = [
  { v: 'todo', label: 'Ya la pagué' },
  { v: 'parte', label: 'Pagué una parte' },
  { v: 'nada', label: 'La debo' },
] as const;

const deProducto = (p: ProductoCompra): Linea => ({ tipo: 'existente', id: p.id, p, cantidad: 1, costo: p.costo, precio: p.precio });

export function RegistrarCompra({ productos, proveedores: iniciales, cajaAbierta, productoInicial }: { productos: ProductoCompra[]; proveedores: Proveedor[]; cajaAbierta: boolean; productoInicial?: string }) {
  const router = useRouter();
  const [proveedores, setProveedores] = useState(iniciales);
  const [proveedorId, setProveedorId] = useState('');
  const [fecha, setFecha] = useState(() => hoyPy());
  const [factura, setFactura] = useState('');
  const [nota, setNota] = useState('');
  const [lineas, setLineas] = useState<Linea[]>(() => productos.filter((p) => p.id === productoInicial).map(deProducto));
  const [hoja, setHoja] = useState<'' | 'proveedor' | 'producto'>('');
  const [nuevo, setNuevo] = useState<{ id: string | null; inicial: ProductoNuevo } | null>(null);
  const [pago, setPago] = useState<(typeof PAGOS)[number]['v']>('todo');
  const [parte, setParte] = useState(0);
  const [medio, setMedio] = useState('efectivo');
  const [deCaja, setDeCaja] = useState(cajaAbierta);
  const [vence, setVence] = useState(() => hoyPy(30));
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();

  const total = lineas.reduce((s, l) => s + monto(l), 0);
  const unidades = lineas.reduce((s, l) => s + unid(l), 0);
  const pagado = pago === 'todo' ? total : pago === 'parte' ? parte : 0;
  const proveedor = proveedores.find((p) => p.id === proveedorId);

  const agregar = (p: ProductoCompra) => {
    setError('');
    setLineas((ls) => (ls.some((l) => l.id === p.id) ? ls.map((l) => (l.id === p.id && l.tipo === 'existente' ? { ...l, cantidad: l.cantidad + 1 } : l)) : [...ls, deProducto(p)]));
    setHoja('');
  };
  const cambiar = (id: string, c: { cantidad?: number; costo?: number; precio?: number }) => setLineas((ls) => ls.map((l) => (l.id === id && l.tipo === 'existente' ? { ...l, ...c } : l)));

  const registrar = () =>
    start(async () => {
      setError('');
      const falta = lineas.find((l) => l.tipo === 'existente' && (!l.cantidad || !l.costo));
      if (falta) return setError(`Completá la cantidad y el costo de "${falta.tipo === 'existente' ? falta.p.titulo : ''}".`);
      if (pago === 'parte' && (!parte || parte >= total)) return setError('Lo que pagaste tiene que ser menor que el total. Si pagaste todo, elegí "Ya la pagué".');
      if (pago !== 'todo' && !proveedorId) return setError('Si queda algo por pagar, elegí el proveedor.');
      const items = lineas.flatMap<RenglonCompra>((l) =>
        l.tipo === 'existente'
          ? [{ prenda_id: l.p.id, cantidad: l.cantidad, costo_gs: l.costo, precio_gs: l.precio && l.precio !== l.p.precio ? l.precio : null }]
          : renglonesDe(l.id, l.n),
      );
      const r = await registrarCompra({ items, proveedorId: proveedorId || null, fecha, pagoGs: pagado, medio, deCaja: deCaja && cajaAbierta && medio === 'efectivo', vence: pago === 'todo' ? null : vence, factura, nota });
      if (r.error || !r.id) return setError(r.error ?? 'No pudimos registrar la compra');
      router.replace(`/vender/compras/${r.id}?nueva=1`);
    });

  return (
    <div className="space-y-5">
      <section aria-labelledby="proveedor">
        <h2 id="proveedor" className="mb-2 text-[15px] font-extrabold text-tinta">Proveedor {pago === 'todo' && <span className="text-[12.5px] font-semibold text-carbon-500">(opcional)</span>}</h2>
        <button type="button" onClick={() => setHoja('proveedor')} className="tarjeta flex min-h-[48px] w-full items-center gap-3 rounded-2xl px-3.5 py-2 text-left">
          <Truck className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-[14px]">
            {proveedor ? <b className="text-tinta">{proveedor.nombre}</b> : <span className="text-carbon-500">Elegir o agregar proveedor</span>}
            {proveedor?.telefono && <span className="text-carbon-500"> · {proveedor.telefono}</span>}
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
        </button>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="block min-w-0"><span className="etiqueta-campo">Fecha</span><input type="date" className="campo min-w-0 px-3 text-[16px]" value={fecha} max={hoyPy()} onChange={(e) => setFecha(e.target.value)} /></label>
          <label className="block min-w-0"><span className="etiqueta-campo">Factura (opcional)</span><input className="campo min-w-0 px-3 text-[16px]" value={factura} maxLength={40} onChange={(e) => setFactura(e.target.value)} placeholder="Número" /></label>
        </div>
      </section>

      <section aria-labelledby="productos">
        <h2 id="productos" className="mb-2 text-[15px] font-extrabold text-tinta">Qué compraste {unidades > 0 && <span className="text-[12.5px] font-semibold text-carbon-500">({unidades} unid.)</span>}</h2>
        {lineas.length > 0 && (
          <ul className="tarjeta mb-2 divide-y divide-violeta-100 rounded-2xl px-3">
            {lineas.map((l) => {
              const titulo = l.tipo === 'nuevo' ? l.n.titulo : l.p.titulo;
              return (
                <li key={l.id} className="py-3">
                  <div className="flex items-center gap-3">
                    {l.tipo === 'nuevo' || !l.p.foto ? (
                      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-lila text-violeta"><PackagePlus className="h-5 w-5" aria-hidden /></span>
                    ) : (
                      <img src={urlFoto(l.p.foto)} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-bold text-tinta">{titulo}</p>
                      <p className="truncate text-[12px] text-carbon-500">
                        {l.tipo === 'nuevo' ? `Nuevo · ${unid(l)} unid. a ${gs(l.n.costo)}` : `${textoTalle(l.p.talle)}${l.p.color ? ` · ${l.p.color}` : ''} · tenés ${l.p.stock}`}
                      </p>
                    </div>
                    {l.tipo === 'nuevo' && <button type="button" onClick={() => setNuevo({ id: l.id, inicial: l.n })} aria-label={`Editar ${titulo}`} className="grid h-10 w-9 shrink-0 place-items-center text-violeta"><Pencil className="h-4 w-4" /></button>}
                    <button type="button" onClick={() => setLineas((ls) => ls.filter((x) => x.id !== l.id))} aria-label={`Quitar ${titulo}`} className="-mr-2 grid h-10 w-9 shrink-0 place-items-center text-carbon-500"><Trash2 className="h-4 w-4" /></button>
                  </div>
                  {l.tipo === 'existente' && (
                    <>
                      <div className="mt-2 grid grid-cols-[0.7fr_1fr_1fr] gap-2">
                        <label className="min-w-0"><span className="mb-1 block text-[11.5px] text-carbon-500">Cantidad</span><input className={MINI} inputMode="numeric" value={l.cantidad || ''} onChange={(e) => cambiar(l.id, { cantidad: Math.min(99999, Number(e.target.value.replace(/\D/g, '')) || 0) })} placeholder="0" /></label>
                        <label className="min-w-0"><span className="mb-1 block text-[11.5px] text-carbon-500">Costo c/u</span><CampoGs valor={l.costo} cambiar={(costo) => cambiar(l.id, { costo })} className={MINI} /></label>
                        <label className="min-w-0"><span className="mb-1 block text-[11.5px] text-carbon-500">Precio de venta</span><CampoGs valor={l.precio} cambiar={(precio) => cambiar(l.id, { precio })} className={MINI} /></label>
                      </div>
                      <Margen costo={l.costo} precio={l.precio} />
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setHoja('producto')} disabled={!productos.length} className="btn-secundario min-w-0 px-2 text-[13.5px]"><Plus className="h-4 w-4 shrink-0" /> Ya lo tengo</button>
          <button type="button" onClick={() => setNuevo({ id: null, inicial: PRODUCTO_VACIO })} className="btn-secundario min-w-0 px-2 text-[13.5px]"><PackagePlus className="h-4 w-4 shrink-0" /> Producto nuevo</button>
        </div>
      </section>

      <section aria-labelledby="pago">
        <h2 id="pago" className="text-[15px] font-extrabold text-tinta">¿La pagaste?</h2>
        <Chips etiqueta="Pago de la compra" opciones={PAGOS} valor={pago} elegir={(v) => setPago(v as typeof pago)} />
        <div className="mt-3 space-y-3 empty:hidden">
          {pago === 'parte' && <label className="block"><span className="etiqueta-campo">Cuánto pagaste (Gs.)</span><CampoGs valor={parte} cambiar={setParte} className="campo text-[16px]" /></label>}
          {pago !== 'nada' && (
            <div>
              <span className="etiqueta-campo -mb-1">Cómo pagaste</span>
              <Chips etiqueta="Cómo pagaste" opciones={MEDIOS_PAGO} valor={medio} elegir={setMedio} />
              {medio === 'efectivo' && cajaAbierta && <div className="mt-2"><SalioDeCaja valor={deCaja} cambiar={setDeCaja} /></div>}
            </div>
          )}
          {pago !== 'todo' && (
            <label className="block">
              <span className="etiqueta-campo">Hasta cuándo tenés para pagar</span>
              <input type="date" className="campo min-w-0 text-[16px]" value={vence} min={fecha} onChange={(e) => setVence(e.target.value)} />
              <span className="mt-1 block text-[12px] text-carbon-500">Te avisamos 3 días antes y el mismo día.</span>
            </label>
          )}
        </div>
      </section>

      <label className="block"><span className="etiqueta-campo">Nota (opcional)</span><input className="campo text-[16px]" value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} /></label>

      <div className="space-y-3">
        <div className="rounded-2xl bg-lila px-4 py-3">
          <div className="flex items-center justify-between"><span className="text-[13.5px] font-semibold text-tinta">Total de la compra</span><span className="text-[19px] font-extrabold text-tinta">{gs(total)}</span></div>
          {pago !== 'todo' && total > pagado && <div className="mt-1 flex items-center justify-between text-[13px]"><span className="text-carbon-500">Queda por pagar</span><b className="text-violeta">{gs(total - pagado)}</b></div>}
        </div>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <button type="button" className="btn w-full bg-lima text-violeta-800 hover:bg-lima-600" onClick={registrar} disabled={pendiente || !lineas.length}>
          {pendiente ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" strokeWidth={3} />} Registrar compra
        </button>
      </div>

      <Hoja titulo="Proveedor" abierta={hoja === 'proveedor'} cerrar={() => setHoja('')}>
        <ElegirProveedor
          proveedores={proveedores}
          elegido={proveedorId}
          elegir={(id) => { setProveedorId(id); setHoja(''); }}
          creado={(p) => { setProveedores((ps) => [...ps, p].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))); setProveedorId(p.id); setHoja(''); }}
        />
      </Hoja>
      <Hoja titulo="Sumar stock a un producto" abierta={hoja === 'producto'} cerrar={() => setHoja('')}>
        <ElegirExistente productos={productos} elegir={agregar} />
      </Hoja>
      <Hoja titulo={nuevo?.id ? 'Editar producto' : 'Producto nuevo'} abierta={!!nuevo} cerrar={() => setNuevo(null)}>
        {nuevo && (
          <FormProductoNuevo
            inicial={nuevo.inicial}
            guardar={(n) => {
              const id = nuevo.id ?? `nuevo-${Date.now()}`;
              setLineas((ls) => (nuevo.id ? ls.map((l) => (l.id === id ? { tipo: 'nuevo', id, n } : l)) : [...ls, { tipo: 'nuevo', id, n }]));
              setError('');
              setNuevo(null);
            }}
          />
        )}
      </Hoja>
    </div>
  );
}

const MINI = 'h-11 w-full min-w-0 rounded-xl border border-violeta-200 bg-white px-2 text-right text-[16px] font-bold text-tinta outline-none focus:border-violeta';

/** Un renglón por talle y color. El SKU base se completa con el color y el talle para que no se repita. */
function renglonesDe(modelo: string, n: ProductoNuevo): RenglonCompra[] {
  const celdas = Object.entries(n.cantidades).filter(([, c]) => c > 0);
  return celdas.map(([clave, cantidad]) => {
    const [talle, color] = clave.split('|');
    const sku = !n.sku ? '' : celdas.length === 1 ? n.sku : [n.sku, color.slice(0, 3).toUpperCase(), talle.replace(/\s/g, '')].filter(Boolean).join('-');
    return { modelo, titulo: n.titulo.trim(), categoria: n.categoria, tipo: n.tipo, genero: n.genero, marca: n.marca.trim(), talle, color, sku, cantidad, costo_gs: n.costo, precio_gs: n.precio };
  });
}

function ElegirProveedor({ proveedores, elegido, elegir, creado }: { proveedores: Proveedor[]; elegido: string; elegir: (id: string) => void; creado: (p: Proveedor) => void }) {
  const [q, setQ] = useState('');
  const [nuevo, setNuevo] = useState(!proveedores.length);
  if (nuevo)
    return (
      <>
        <FormProveedor nombre={q} listo={creado} />
        {proveedores.length > 0 && <button type="button" className="btn mt-2 w-full text-violeta" onClick={() => setNuevo(false)}>Volver a la lista</button>}
      </>
    );
  const t = q.trim().toLowerCase();
  const lista = proveedores.filter((p) => !t || `${p.nombre} ${p.telefono}`.toLowerCase().includes(t)).slice(0, 50);
  return (
    <div className="space-y-3">
      {proveedores.length > 5 && <Buscador valor={q} cambiar={setQ} texto="Buscar proveedor" />}
      <button type="button" className="btn-secundario w-full" onClick={() => setNuevo(true)}><UserPlus className="h-4 w-4" /> Proveedor nuevo</button>
      <ul className="divide-y divide-violeta-100">
        {elegido && <li><button type="button" className="min-h-[48px] w-full text-left text-[14px] font-bold text-violeta" onClick={() => elegir('')}>Dejar la compra sin proveedor</button></li>}
        {lista.map((p) => (
          <li key={p.id}>
            <button type="button" className="flex min-h-[52px] w-full items-center gap-3 py-1.5 text-left" onClick={() => elegir(p.id)}>
              <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-bold">{p.nombre}</span><span className="block text-[12px] text-carbon-500">{p.telefono || 'Sin teléfono'}</span></span>
              {p.id === elegido && <Check className="h-5 w-5 shrink-0 text-violeta" aria-label="Elegido" />}
            </button>
          </li>
        ))}
      </ul>
      {!lista.length && <p className="text-[13px] text-carbon-500">Ningún proveedor coincide.</p>}
    </div>
  );
}

function ElegirExistente({ productos, elegir }: { productos: ProductoCompra[]; elegir: (p: ProductoCompra) => void }) {
  const [q, setQ] = useState('');
  const lista = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (t ? productos.filter((p) => `${p.titulo} ${p.sku} ${p.codigo} ${p.talle} ${p.color}`.toLowerCase().includes(t)) : productos).slice(0, 40);
  }, [q, productos]);
  return (
    <div className="space-y-3">
      <Buscador valor={q} cambiar={setQ} texto="Nombre, SKU, talle o código de barras" enter={() => {
        const p = productos.find((x) => x.codigo && x.codigo === q.trim()) ?? (lista.length === 1 ? lista[0] : null);
        if (p) elegir(p);
      }} />
      <ul className="divide-y divide-violeta-100">
        {lista.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => elegir(p)} className="flex w-full items-center gap-3 py-2.5 text-left">
              <img src={urlFoto(p.foto)} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" loading="lazy" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-bold">{p.titulo}</span>
                <span className="block truncate text-[12px] text-carbon-500">{textoTalle(p.talle)}{p.color && ` · ${p.color}`} · tenés {p.stock}</span>
              </span>
              <Plus className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {!lista.length && <p className="text-[13px] text-carbon-500">Ningún producto coincide.</p>}
    </div>
  );
}
