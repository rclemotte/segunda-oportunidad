'use client';

import { useRef, useState, useTransition } from 'react';
import { Aviso } from '@/components/ui/Aviso';
import { guardarIngresoReferido } from '../actions';

export function FormIngreso({ entidades, productos }: { entidades: { id: string; nombre: string }[]; productos: { id: string; titulo: string; entidad_id: string }[] }) {
  const [error, setError] = useState('');
  const [entidad, setEntidad] = useState(entidades[0]?.id ?? '');
  const [pendiente, iniciar] = useTransition();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={ref}
      action={(f) =>
        iniciar(async () => {
          const r = await guardarIngresoReferido(f);
          setError(r.error ?? '');
          if (!r.error) ref.current?.reset();
        })
      }
      className="grid gap-3 rounded-2xl bg-lavanda/30 p-4 sm:grid-cols-3"
    >
      <label className="block">
        <span className="etiqueta-campo">Entidad</span>
        <select name="entidad_id" value={entidad} onChange={(e) => setEntidad(e.target.value)} className="campo">
          {entidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="etiqueta-campo">Producto (opcional)</span>
        <select name="producto_id" className="campo" defaultValue="">
          <option value="">Varios / sin producto</option>
          {productos.filter((p) => p.entidad_id === entidad).map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="etiqueta-campo">Mes que liquida</span>
        <input type="month" name="periodo" required className="campo" />
      </label>
      <label className="block">
        <span className="etiqueta-campo">Clientes nuevos</span>
        <input name="clientes" inputMode="numeric" className="campo" placeholder="0" />
      </label>
      <label className="block">
        <span className="etiqueta-campo">Monto (Gs)</span>
        <input name="monto_gs" inputMode="numeric" required className="campo" placeholder="200.000" />
      </label>
      <label className="block">
        <span className="etiqueta-campo">N.º de factura</span>
        <input name="factura" className="campo" />
      </label>
      <label className="block sm:col-span-2">
        <span className="etiqueta-campo">Nota</span>
        <input name="nota" className="campo" />
      </label>
      <button disabled={pendiente || !entidades.length} className="btn-primario self-end">{pendiente ? 'Guardando…' : 'Anotar ingreso'}</button>
      {error && <div className="sm:col-span-3"><Aviso tipo="error">{error}</Aviso></div>}
    </form>
  );
}
