'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { CamposUbicacion, ElegirPreferencias } from '@/components/ElegirPreferencias';
import type { Preferencias } from '@/lib/catalogo';
import { guardarPreferencias } from './actions';

export function FormPreferencias({ departamento, ciudad, inicial }: { departamento: string; ciudad: string; inicial: Preferencias }) {
  const [prefs, setPrefs] = useState(inicial);
  const [estado, enviar] = useFormState(guardarPreferencias, undefined);
  return (
    <form action={enviar} className="tarjeta space-y-5 p-5">
      <section>
        <p className="mb-2 font-extrabold text-violeta">Dónde estás</p>
        <CamposUbicacion departamento={departamento} ciudad={ciudad} />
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
