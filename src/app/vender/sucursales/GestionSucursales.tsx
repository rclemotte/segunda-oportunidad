'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2, Pencil, Plus, Store } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { guardarCasaCentral, guardarSucursal, transferirStock } from './actions';

export type Sucursal = { id: string; nombre: string; direccion: string; ciudad: string; telefono: string; activa: boolean };
export type ProductoStock = { id: string; titulo: string; talle: string; stock: number; reparto: Record<string, number> };

const VACIA = { id: null as string | null, nombre: '', direccion: '', ciudad: '', telefono: '', activa: true };

export function GestionSucursales({
  casaCentral,
  sucursales,
  productos,
  maximo,
}: {
  casaCentral: string;
  sucursales: Sucursal[];
  productos: ProductoStock[];
  maximo: number;
}) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [form, setForm] = useState<typeof VACIA | null>(null);
  const [central, setCentral] = useState(casaCentral);
  const [editCentral, setEditCentral] = useState(false);

  const activas = sucursales.filter((s) => s.activa);
  const lugares = [{ id: '', nombre: casaCentral }, ...activas.map((s) => ({ id: s.id, nombre: s.nombre }))];
  const enLugar = (p: ProductoStock, lugar: string) =>
    lugar ? p.reparto[lugar] ?? 0 : p.stock - Object.values(p.reparto).reduce((a, b) => a + b, 0);

  const [prenda, setPrenda] = useState('');
  const [desde, setDesde] = useState('');
  const [hacia, setHacia] = useState(activas[0]?.id ?? '');
  const [cantidad, setCantidad] = useState('1');
  const [q, setQ] = useState('');
  const elegido = productos.find((p) => p.id === prenda);
  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (t ? productos.filter((p) => `${p.titulo} ${p.talle}`.toLowerCase().includes(t)) : productos).slice(0, 200);
  }, [q, productos]);

  const correr = (fn: () => Promise<{ error?: string }>, mensaje: string, despues?: () => void) =>
    start(async () => {
      setError('');
      setOk('');
      const r = await fn();
      if (r.error) return setError(r.error);
      setOk(mensaje);
      despues?.();
      router.refresh();
    });

  return (
    <div className="space-y-6">
      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">{ok}</Aviso>}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="tarjeta p-4 text-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-extrabold text-violeta"><Store className="h-4 w-4" /> {casaCentral}</p>
            <Etiqueta tono="violeta">Principal</Etiqueta>
          </div>
          <p className="mt-1 text-carbon-500">Las ventas online salen de acá.</p>
          {editCentral ? (
            <div className="mt-2 flex gap-2">
              <input className="campo h-10" value={central} maxLength={60} onChange={(e) => setCentral(e.target.value)} />
              <button className="btn-primario h-10 px-3 text-sm" disabled={pendiente} onClick={() => correr(() => guardarCasaCentral(central), 'Nombre guardado', () => setEditCentral(false))}>
                Guardar
              </button>
            </div>
          ) : (
            <button className="mt-2 text-[13px] font-bold text-violeta" onClick={() => setEditCentral(true)}>Cambiar nombre</button>
          )}
        </div>
        {sucursales.map((s) => (
          <div key={s.id} className={`tarjeta p-4 text-sm ${s.activa ? '' : 'opacity-60'}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="font-extrabold text-violeta">{s.nombre}</p>
              {!s.activa && <Etiqueta tono="gris">Cerrada</Etiqueta>}
            </div>
            <p className="mt-1 text-carbon-500">{[s.direccion, s.ciudad, s.telefono].filter(Boolean).join(' · ') || 'Sin dirección'}</p>
            <button className="mt-2 flex items-center gap-1 text-[13px] font-bold text-violeta" onClick={() => setForm({ ...s })}>
              <Pencil className="h-3.5 w-3.5" /> Editar
            </button>
          </div>
        ))}
        {activas.length < maximo && !form && (
          <button className="tarjeta flex min-h-28 flex-col items-center justify-center gap-1 border-2 border-dashed border-violeta/30 p-4 text-sm font-bold text-violeta" onClick={() => setForm({ ...VACIA })}>
            <Plus className="h-5 w-5" /> Agregar sucursal
          </button>
        )}
      </section>

      {form && (
        <section className="tarjeta space-y-3 p-5">
          <h2 className="font-extrabold text-violeta">{form.id ? 'Editar sucursal' : 'Nueva sucursal'}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input className="campo" placeholder="Nombre (ej. Shopping del Sol)" maxLength={60} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
            <input className="campo" placeholder="Teléfono" maxLength={30} value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} />
            <input className="campo" placeholder="Dirección" maxLength={200} value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} />
            <input className="campo" placeholder="Ciudad" maxLength={60} value={form.ciudad} onChange={(e) => setForm({ ...form, ciudad: e.target.value })} />
          </div>
          {form.id && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.activa} onChange={(e) => setForm({ ...form, activa: e.target.checked })} /> Abierta (desmarcá para cerrarla; antes pasá su mercadería a otro lugar)
            </label>
          )}
          <div className="flex gap-2">
            <button className="btn-primario h-11 px-5" disabled={pendiente} onClick={() => correr(() => guardarSucursal(form), 'Sucursal guardada', () => setForm(null))}>
              {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
            </button>
            <button className="btn-secundario h-11 px-5" onClick={() => setForm(null)}>Cancelar</button>
          </div>
        </section>
      )}

      {activas.length > 0 && (
        <section className="tarjeta space-y-3 p-5">
          <h2 className="font-extrabold text-violeta">Pasar mercadería</h2>
          <div className="grid gap-3 md:grid-cols-[2fr_1fr_auto_1fr_100px]">
            <select className="campo" value={prenda} onChange={(e) => setPrenda(e.target.value)}>
              <option value="">Elegí el producto</option>
              {productos.map((p) => (
                <option key={p.id} value={p.id}>{p.titulo}{p.talle ? ` · ${p.talle}` : ''}</option>
              ))}
            </select>
            <select className="campo" value={desde} onChange={(e) => setDesde(e.target.value)}>
              {lugares.map((l) => (
                <option key={l.id} value={l.id}>De: {l.nombre}{elegido ? ` (${enLugar(elegido, l.id)})` : ''}</option>
              ))}
            </select>
            <ArrowRight className="hidden h-5 w-5 self-center text-violeta md:block" />
            <select className="campo" value={hacia} onChange={(e) => setHacia(e.target.value)}>
              {lugares.map((l) => (
                <option key={l.id} value={l.id}>A: {l.nombre}{elegido ? ` (${enLugar(elegido, l.id)})` : ''}</option>
              ))}
            </select>
            <input className="campo" inputMode="numeric" value={cantidad} onChange={(e) => setCantidad(e.target.value.replace(/\D/g, ''))} />
          </div>
          <button
            className="btn-lima h-11 px-6"
            disabled={pendiente || !prenda}
            onClick={() => correr(() => transferirStock(prenda, desde || null, hacia || null, Number(cantidad) || 0), 'Listo, la mercadería ya está en su nuevo lugar')}
          >
            {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Pasar
          </button>
        </section>
      )}

      {activas.length > 0 && productos.length > 0 && (
        <section className="tarjeta overflow-x-auto p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-extrabold text-violeta">Stock por sucursal</h2>
            <input className="campo h-10 w-full sm:w-64" placeholder="Buscar producto" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-left text-[12px] text-carbon-500">
              <tr className="border-b border-carbon/10">
                <th className="p-2">Producto</th>
                {lugares.map((l) => <th key={l.id} className="p-2 text-right">{l.nombre}</th>)}
                <th className="p-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {filtrados.map((p) => (
                <tr key={p.id}>
                  <td className="p-2">{p.titulo}{p.talle ? <span className="text-carbon-500"> · {p.talle}</span> : null}</td>
                  {lugares.map((l) => <td key={l.id} className="p-2 text-right">{enLugar(p, l.id) || '—'}</td>)}
                  <td className="p-2 text-right font-bold">{p.stock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
