'use client';

import { useState, useTransition } from 'react';
import { Loader2 } from 'lucide-react';
import type { Proveedor } from '@/lib/compras';
import { Aviso } from '@/components/ui/Aviso';
import { guardarProveedor } from './actions';

export function FormProveedor({ inicial, nombre = '', listo }: { inicial?: Proveedor; nombre?: string; listo: (p: Proveedor) => void }) {
  const [d, setD] = useState({ nombre: inicial?.nombre ?? nombre, telefono: inicial?.telefono ?? '', ruc: inicial?.ruc ?? '', notas: inicial?.notas ?? '' });
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const campo = (k: keyof typeof d) => ({ className: 'campo text-[16px]', value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) });
  const guardar = () =>
    start(async () => {
      setError('');
      const r = await guardarProveedor(inicial?.id ?? null, d);
      if (r.error || !r.id) return setError(r.error ?? 'No pudimos guardar el proveedor');
      listo({ id: r.id, ...d, nombre: d.nombre.trim() });
    });
  return (
    <div className="space-y-3">
      <label className="block"><span className="etiqueta-campo">Nombre</span><input {...campo('nombre')} maxLength={80} autoFocus placeholder="Ej. Calzados XYZ" /></label>
      <label className="block"><span className="etiqueta-campo">Celular o teléfono</span><input {...campo('telefono')} inputMode="tel" maxLength={30} placeholder="0981 123 456" /></label>
      <label className="block"><span className="etiqueta-campo">RUC (opcional)</span><input {...campo('ruc')} maxLength={20} /></label>
      <label className="block"><span className="etiqueta-campo">Notas (opcional)</span><textarea {...campo('notas')} className="campo h-20 py-3 text-[16px]" maxLength={1000} placeholder="Qué te vende, días de entrega, contacto…" /></label>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="button" className="btn-primario w-full" onClick={guardar} disabled={pendiente}>{pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Guardar proveedor</button>
    </div>
  );
}
