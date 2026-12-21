'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { CamposUbicacion, ElegirPreferencias } from '@/components/ElegirPreferencias';
import type { Preferencias } from '@/lib/catalogo';
import { limitesFecha } from '@/lib/edad';
import { GENEROS } from '@/lib/genero';
import { guardarPreferencias } from './actions';

export function FormPreferencias({
  departamento,
  ciudad,
  fechaNacimiento,
  genero,
  inicial,
}: {
  departamento: string;
  ciudad: string;
  fechaNacimiento: string;
  genero: string;
  inicial: Preferencias;
}) {
  const [prefs, setPrefs] = useState(inicial);
  const [estado, enviar] = useFormState(guardarPreferencias, undefined);
  return (
    <form action={enviar} className="tarjeta space-y-5 p-5">
      <section>
        <p className="mb-2 font-extrabold text-violeta">Dónde estás</p>
        <CamposUbicacion departamento={departamento} ciudad={ciudad} />
      </section>
      <section>
        <label className="block">
          <span className="etiqueta-campo">Fecha de nacimiento (opcional)</span>
          <input name="fecha_nacimiento" type="date" className="campo" autoComplete="bday" defaultValue={fechaNacimiento} min={limitesFecha().min} max={limitesFecha().max} />
          <span className="mt-1 block text-[12px] text-carbon-500">No la ve nadie más: solo el equipo de Pasamanos.</span>
        </label>
        <label className="mt-3 block">
          <span className="etiqueta-campo">Género (opcional)</span>
          <select name="genero" className="campo" defaultValue={genero}>
            <option value="">Sin elegir</option>
            {GENEROS.map((g) => (
              <option key={g.valor} value={g.valor}>{g.nombre}</option>
            ))}
          </select>
        </label>
      </section>
      <ElegirPreferencias valor={prefs} onCambio={setPrefs} />
      {estado?.error && <Aviso tipo="error">{estado.error}</Aviso>}
      {estado?.ok && <Aviso tipo="ok">Guardamos tus preferencias.</Aviso>}
      <Boton />
    </form>
  );
}

function Boton() {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primario w-full" disabled={pending}>
      {pending && <Loader2 className="h-5 w-5 animate-spin" />} Guardar
    </button>
  );
}
