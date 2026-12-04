'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { borrarCliente, guardarCliente, type DatosCliente } from './actions';

const VACIO: DatosCliente = { nombre: '', telefono: '', ci_ruc: '', email: '', ciudad: '', notas: '' };

export function FormCliente({ id, inicial }: { id?: string; inicial?: DatosCliente }) {
  const router = useRouter();
  const [d, setD] = useState<DatosCliente>(inicial ?? VACIO);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [pendiente, start] = useTransition();
  const campo = (k: keyof DatosCliente) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) });

  const guardar = () =>
    start(async () => {
      setError('');
      setOk(false);
      const r = await guardarCliente(id ?? null, d);
      if (r.error) return setError(r.error);
      if (id) {
        setOk(true);
        router.refresh();
      } else {
        router.push(`/vender/clientes/${r.id}`);
      }
    });

  const borrar = () =>
    id &&
    confirm('¿Borrar este cliente? Sus ventas quedan registradas, pero sin cliente.') &&
    start(async () => {
      const r = await borrarCliente(id);
      if (r.error) return setError(r.error);
      router.push('/vender/clientes');
      router.refresh();
    });

  return (
    <div className="tarjeta space-y-3 p-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="etiqueta-campo">Nombre</span><input className="campo" maxLength={80} {...campo('nombre')} placeholder="Nombre y apellido" /></label>
        <label><span className="etiqueta-campo">Celular</span><input className="campo" maxLength={30} inputMode="tel" {...campo('telefono')} placeholder="0981 123 456" /></label>
        <label><span className="etiqueta-campo">CI / RUC</span><input className="campo" maxLength={20} {...campo('ci_ruc')} /></label>
        <label><span className="etiqueta-campo">Email</span><input className="campo" maxLength={120} type="email" {...campo('email')} /></label>
        <label className="sm:col-span-2"><span className="etiqueta-campo">Ciudad</span><input className="campo" maxLength={60} {...campo('ciudad')} /></label>
      </div>
      <label className="block">
        <span className="etiqueta-campo">Notas (talles, gustos, lo que pidió…)</span>
        <textarea className="campo h-24 py-3" maxLength={1000} {...campo('notas')} placeholder="Ej. Talle M, le gustan los jeans tiro alto. Avisarle cuando entre mercadería." />
      </label>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Guardado.</Aviso>}
      <div className="flex gap-2">
        <button type="button" className="btn-primario h-11 flex-1" onClick={guardar} disabled={pendiente}>
          {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} {id ? 'Guardar cambios' : 'Agregar cliente'}
        </button>
        {id && <button type="button" className="btn-peligro h-11 px-4 text-sm" onClick={borrar} disabled={pendiente}>Borrar</button>}
      </div>
    </div>
  );
}
