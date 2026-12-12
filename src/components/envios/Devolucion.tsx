'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, PackageCheck, Undo2 } from 'lucide-react';
import { DEPARTAMENTOS } from '@/lib/catalogo';
import { devolucionLista, devolucionRecibida } from '@/app/incidencias/actions';

type Datos = { direccion?: string; barrio?: string; referencia?: string; ciudad?: string; departamento?: string; telefono?: string; horarios?: string; mapa?: string };

/** El comprador confirma dónde retirar la devolución y que el paquete está listo. */
export function DevolucionComprador({ envioId, inicial }: { envioId: string; inicial: Datos }) {
  const router = useRouter();
  const [d, setD] = useState<Datos>({ ...inicial });
  const [bultos, setBultos] = useState('1');
  const [peso, setPeso] = useState('');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const set = (k: keyof Datos) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD({ ...d, [k]: e.target.value });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError('');
        start(async () => {
          const r = await devolucionLista(envioId, d as Record<string, string>, Number(bultos) || 1, Number(peso.replace(',', '.')) || 0, []);
          if (r.error) setError(r.error);
          router.refresh();
        });
      }}
      className="mt-3 space-y-3 text-sm"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2"><span className="etiqueta-campo">Dirección donde retiramos</span><input className="campo" value={d.direccion ?? ''} onChange={set('direccion')} placeholder="Calle y número" /></label>
        <label><span className="etiqueta-campo">Barrio</span><input className="campo" value={d.barrio ?? ''} onChange={set('barrio')} /></label>
        <label><span className="etiqueta-campo">Ciudad</span><input className="campo" value={d.ciudad ?? ''} onChange={set('ciudad')} /></label>
        <label>
          <span className="etiqueta-campo">Departamento</span>
          <select className="campo" value={d.departamento ?? ''} onChange={set('departamento')}>
            <option value="">Elegí…</option>
            {DEPARTAMENTOS.map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <label><span className="etiqueta-campo">Celular</span><input className="campo" value={d.telefono ?? ''} onChange={set('telefono')} /></label>
        <label className="sm:col-span-2"><span className="etiqueta-campo">Días y horarios para retirar</span><input className="campo" value={d.horarios ?? ''} onChange={set('horarios')} placeholder="Ej. lunes a viernes de 9 a 18" /></label>
        <label><span className="etiqueta-campo">Bultos</span><input className="campo" inputMode="numeric" value={bultos} onChange={(e) => setBultos(e.target.value.replace(/\D/g, '').slice(0, 2))} /></label>
        <label><span className="etiqueta-campo">Peso aproximado (kg)</span><input className="campo" inputMode="decimal" value={peso} onChange={(e) => setPeso(e.target.value)} placeholder="Ej.: 1,5" /></label>
      </div>
      {error && <p className="text-error">{error}</p>}
      <button className="btn-primario h-12 w-full sm:w-auto sm:px-6" disabled={pendiente}>
        {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />} Paquete listo: pedir el retiro
      </button>
    </form>
  );
}

/** El vendedor confirma que le llegó la devolución. */
export function DevolucionVendedor({ envioId }: { envioId: string }) {
  const router = useRouter();
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  return (
    <div className="mt-3 space-y-2 text-sm">
      <input value={nota} onChange={(e) => setNota(e.target.value)} className="campo" placeholder="¿Llegó todo bien? (opcional)" maxLength={300} />
      <button
        type="button"
        disabled={pendiente}
        onClick={() =>
          start(async () => {
            const r = await devolucionRecibida(envioId, nota);
            if (r.error) setError(r.error);
            router.refresh();
          })
        }
        className="btn-primario h-11 px-5"
      >
        {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackageCheck className="h-4 w-4" />} Recibí la devolución
      </button>
      {error && <p className="text-error">{error}</p>}
    </div>
  );
}
