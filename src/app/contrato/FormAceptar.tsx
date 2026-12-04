'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { aceptarContrato } from './actions';

export function FormAceptar({ version, volver }: { version: string; volver: string }) {
  const [estado, accion] = useFormState(aceptarContrato, undefined);
  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="volver" value={volver} />
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" name="acepto" required className="mt-1 h-5 w-5 shrink-0 accent-violeta" />
        <span>
          Leí y acepto el <b>Contrato de adhesión de Pasamanos (versión {version})</b>. Entiendo que sin aceptarlo no puedo comprar, vender, publicar ni contratar
          servicios.
        </span>
      </label>
      {estado?.error && <Aviso tipo="error">{estado.error}</Aviso>}
      <Boton />
      <p className="text-[12px] text-carbon-500">Guardamos la fecha y hora, tu IP, la sesión y la versión aceptada. Podés verlo y descargarlo en Mi cuenta → Contrato.</p>
    </form>
  );
}

function Boton() {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primario w-full" disabled={pending}>
      {pending && <Loader2 className="h-5 w-5 animate-spin" />} Aceptar y continuar
    </button>
  );
}
