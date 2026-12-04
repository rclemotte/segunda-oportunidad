'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Minus, Plus, Search, Trash2, UserPlus, X } from 'lucide-react';
import { gs, parseGs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { Aviso } from '@/components/ui/Aviso';
import { CANALES, MEDIOS_PAGO } from '@/lib/ventaLocal';
import { registrarVenta } from './actions';
import { guardarCliente } from '../clientes/actions';

export type ProductoPV = { id: string; titulo: string; talle: string; precio_gs: number; stock: number; foto: string | null; sku: string };
export type ClientePV = { id: string; nombre: string; telefono: string };
type Linea = ProductoPV & { cantidad: number; precio: number };

export function PuntoVenta({ productos, clientes: clientesIniciales, sucursalId }: { productos: ProductoPV[]; clientes: ClientePV[]; sucursalId: string | null }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [clientes, setClientes] = useState(clientesIniciales);
  const [clienteId, setClienteId] = useState('');
  const [nuevo, setNuevo] = useState<{ nombre: string; telefono: string } | null>(null);
  const [medio, setMedio] = useState('efectivo');
  const [canal, setCanal] = useState('local');
  const [descuento, setDescuento] = useState('');
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();

  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase();
    const lista = t ? productos.filter((p) => `${p.titulo} ${p.sku} ${p.talle}`.toLowerCase().includes(t)) : productos;
    return lista.slice(0, 40);
  }, [q, productos]);

  const subtotal = lineas.reduce((s, l) => s + l.cantidad * l.precio, 0);
  const desc = Math.min(parseGs(descuento), subtotal);
  const total = subtotal - desc;

  function agregar(p: ProductoPV) {
    setError('');
    setLineas((ls) => {
      const ya = ls.find((l) => l.id === p.id);
      if (ya) return ls.map((l) => (l.id === p.id ? { ...l, cantidad: Math.min(l.cantidad + 1, p.stock) } : l));
      return [...ls, { ...p, cantidad: 1, precio: p.precio_gs }];
    });
  }

  const cambiar = (id: string, c: Partial<Linea>) => setLineas((ls) => ls.map((l) => (l.id === id ? { ...l, ...c } : l)));

  const crearCliente = () =>
    start(async () => {
      if (!nuevo?.nombre.trim()) return setError('Escribí el nombre del cliente');
      const r = await guardarCliente(null, { nombre: nuevo.nombre, telefono: nuevo.telefono, ci_ruc: '', email: '', ciudad: '', notas: '' });
      if (r.error || !r.id) return setError(r.error ?? 'No pudimos guardar el cliente');
      setClientes((cs) => [...cs, { id: r.id!, nombre: nuevo.nombre.trim(), telefono: nuevo.telefono.trim() }].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')));
      setClienteId(r.id);
      setNuevo(null);
    });

  const cobrar = () =>
    start(async () => {
      setError('');
      if (!lineas.length) return setError('Agregá al menos un producto');
      const r = await registrarVenta({
        items: lineas.map((l) => ({ prenda_id: l.id, cantidad: l.cantidad, precio_gs: l.precio })),
        medioPago: medio,
        clienteId: clienteId || null,
        descuentoGs: desc,
        canal,
        nota,
        sucursalId,
      });
      if (r.error || !r.id) return setError(r.error ?? 'No pudimos registrar la venta');
      router.push(`/vender/caja/venta/${r.id}?nueva=1`);
      router.refresh();
    });

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <section className="tarjeta p-4">
        <label className="relative block">
          <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-carbon-500" />
          <input className="campo pl-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto por nombre, SKU o talle" autoFocus />
        </label>
        {filtrados.length ? (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {filtrados.map((p) => {
              const enCarrito = lineas.find((l) => l.id === p.id)?.cantidad ?? 0;
              const agotado = enCarrito >= p.stock;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => agregar(p)}
                    disabled={agotado}
                    className="flex w-full items-center gap-3 rounded-2xl border border-carbon/5 p-2 text-left transition hover:bg-lavanda/40 disabled:opacity-40"
                  >
                    <img src={urlFoto(p.foto)} alt="" className="h-14 w-11 shrink-0 rounded-lg object-cover" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{p.titulo}</span>
                      <span className="block text-[12px] text-carbon-500">
                        Talle {p.talle} · {p.stock - enCarrito} disp.{p.sku ? ` · ${p.sku}` : ''}
                      </span>
                      <span className="text-sm font-extrabold text-violeta">{gs(p.precio_gs)}</span>
                    </span>
                    <Plus className="h-5 w-5 shrink-0 text-violeta" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-carbon-500">No encontramos productos con stock. Cargalos en Inventario.</p>
        )}
      </section>

      <section className="tarjeta space-y-4 p-4 lg:sticky lg:top-4 lg:self-start">
        <h2 className="font-extrabold text-violeta">Venta</h2>
        {lineas.length ? (
          <ul className="space-y-2">
            {lineas.map((l) => (
              <li key={l.id} className="rounded-2xl bg-fondo p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 truncate text-sm font-bold">{l.titulo}</p>
                  <button type="button" onClick={() => setLineas((ls) => ls.filter((x) => x.id !== l.id))} aria-label="Quitar" className="text-carbon-500">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-white text-violeta disabled:opacity-40" disabled={l.cantidad <= 1} onClick={() => cambiar(l.id, { cantidad: l.cantidad - 1 })} aria-label="Restar">
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-8 text-center text-sm font-bold">{l.cantidad}</span>
                    <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-white text-violeta disabled:opacity-40" disabled={l.cantidad >= l.stock} onClick={() => cambiar(l.id, { cantidad: l.cantidad + 1 })} aria-label="Sumar">
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <label className="flex items-center gap-1 text-[12px] text-carbon-500">
                    c/u Gs.
                    <input
                      className="h-8 w-24 rounded-lg border border-carbon/10 bg-white px-2 text-right text-sm font-bold"
                      inputMode="numeric"
                      value={l.precio ? l.precio.toLocaleString('es-PY').replace(/,/g, '.') : ''}
                      onChange={(e) => cambiar(l.id, { precio: parseGs(e.target.value) })}
                    />
                  </label>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-carbon-500">Tocá un producto para agregarlo.</p>
        )}

        <div>
          <p className="etiqueta-campo">Cliente (opcional)</p>
          {nuevo ? (
            <div className="space-y-2 rounded-2xl bg-fondo p-3">
              <input className="campo h-10" value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="Nombre" maxLength={80} />
              <input className="campo h-10" value={nuevo.telefono} onChange={(e) => setNuevo({ ...nuevo, telefono: e.target.value })} placeholder="Celular (opcional)" maxLength={30} />
              <div className="flex gap-2">
                <button type="button" className="btn-primario h-9 flex-1 text-sm" onClick={crearCliente} disabled={pendiente}>Guardar cliente</button>
                <button type="button" className="btn-secundario h-9 px-3" onClick={() => setNuevo(null)} aria-label="Cancelar"><X className="h-4 w-4" /></button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <select className="campo h-10 flex-1" value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
                <option value="">Sin cliente</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}{c.telefono ? ` · ${c.telefono}` : ''}
                  </option>
                ))}
              </select>
              <button type="button" className="btn-secundario h-10 px-3" onClick={() => setNuevo({ nombre: '', telefono: '' })} aria-label="Nuevo cliente">
                <UserPlus className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        <div>
          <p className="etiqueta-campo">Cobro</p>
          <div className="flex flex-wrap gap-1.5">
            {MEDIOS_PAGO.map((m) => (
              <button key={m.v} type="button" className={`chip ${medio === m.v ? 'chip-activo' : ''}`} onClick={() => setMedio(m.v)}>{m.label}</button>
            ))}
          </div>
        </div>
        <div>
          <p className="etiqueta-campo">Dónde se vendió</p>
          <div className="flex flex-wrap gap-1.5">
            {CANALES.map((c) => (
              <button key={c.v} type="button" className={`chip ${canal === c.v ? 'chip-activo' : ''}`} onClick={() => setCanal(c.v)}>{c.label}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label>
            <span className="etiqueta-campo">Descuento (Gs.)</span>
            <input className="campo h-10" inputMode="numeric" value={parseGs(descuento) ? parseGs(descuento).toLocaleString('es-PY').replace(/,/g, '.') : ''} onChange={(e) => setDescuento(e.target.value)} placeholder="0" />
          </label>
          <label>
            <span className="etiqueta-campo">Nota</span>
            <input className="campo h-10" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} placeholder="Opcional" />
          </label>
        </div>

        <dl className="space-y-1 border-t border-carbon/5 pt-3 text-sm">
          <div className="flex justify-between"><dt className="text-carbon-500">Subtotal</dt><dd>{gs(subtotal)}</dd></div>
          {desc > 0 && <div className="flex justify-between"><dt className="text-carbon-500">Descuento</dt><dd>−{gs(desc)}</dd></div>}
          <div className="flex justify-between text-lg font-extrabold text-violeta"><dt>Total</dt><dd>{gs(total)}</dd></div>
          <p className="text-[12px] text-carbon-500">Las ventas fuera de Pasamanos no pagan comisión.</p>
        </dl>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <button type="button" className="btn-lima h-12 w-full" onClick={cobrar} disabled={pendiente || !lineas.length}>
          {pendiente && <Loader2 className="h-5 w-5 animate-spin" />} Cobrar {gs(total)}
        </button>
      </section>
    </div>
  );
}
