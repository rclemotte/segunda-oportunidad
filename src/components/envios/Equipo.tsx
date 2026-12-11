'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, UserPlus } from 'lucide-react';
import { SUBROLES } from '@/lib/envios';
import { guardarPersona } from '@/app/transportadora/actions';

export type Persona = { perfil_id: string; nombre: string; email: string | null; subrol: string; activo: boolean };

/** Equipo de la transportadora: agregar por email, cambiar función, desactivar. */
export function Equipo({ personas }: { personas: Persona[] }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [subrol, setSubrol] = useState('operador');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();

  function guardar(mail: string, sub: string, activo: boolean, limpiar = false) {
    setError('');
    start(async () => {
      const r = await guardarPersona(mail, sub, activo);
      if (r.error) setError(r.error);
      else if (limpiar) setEmail('');
      router.refresh();
    });
  }

  return (
    <div className="space-y-3 text-sm">
      <ul className="divide-y divide-violeta/10 rounded-2xl bg-fondo">
        {!personas.length && <li className="p-3 text-carbon-500">Todavía no hay nadie. Agregá a la primera persona con su email de Pasamanos.</li>}
        {personas.map((p) => (
          <li key={p.perfil_id} className={`flex flex-wrap items-center gap-2 p-3 ${p.activo ? '' : 'opacity-60'}`}>
            <span className="mr-auto">
              <b>{p.nombre || p.email}</b>
              <span className="block text-[12px] text-carbon-500">{p.email}</span>
            </span>
            <select
              defaultValue={p.subrol}
              disabled={pendiente || !p.email}
              onChange={(e) => p.email && guardar(p.email, e.target.value, p.activo)}
              className="campo h-10 w-52"
              aria-label="Función"
            >
              {Object.entries(SUBROLES).map(([k, v]) => <option key={k} value={k}>{v.nombre}</option>)}
            </select>
            <button type="button" disabled={pendiente || !p.email} onClick={() => p.email && guardar(p.email, p.subrol, !p.activo)} className="btn-secundario h-10 px-3">
              {p.activo ? 'Desactivar' : 'Activar'}
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (email.trim()) guardar(email.trim(), subrol, true, true);
        }}
        className="flex flex-wrap gap-2"
      >
        <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="Email con el que se registró en Pasamanos" className="campo h-11 flex-1" />
        <select value={subrol} onChange={(e) => setSubrol(e.target.value)} className="campo h-11 w-52" aria-label="Función">
          {Object.entries(SUBROLES).map(([k, v]) => <option key={k} value={k}>{v.nombre}</option>)}
        </select>
        <button className="btn-primario h-11 px-4" disabled={pendiente}>
          {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Agregar
        </button>
      </form>
      {error && <p className="text-error">{error}</p>}
      <ul className="grid gap-1 text-[12px] text-carbon-500 sm:grid-cols-2">
        {Object.values(SUBROLES).map((s) => <li key={s.nombre}><b className="text-carbon">{s.nombre}:</b> {s.detalle}</li>)}
      </ul>
    </div>
  );
}
