'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { Logo } from '@/components/Logo';
import { actualizarContrasena } from './actions';

type Estado = { error?: string } | undefined;

export function FormNueva({ email }: { email: string }) {
  const [estado, enviar] = useFormState<Estado, FormData>(
    actualizarContrasena as (s: Estado, fd: FormData) => Promise<Estado>,
    undefined,
  );

  return (
    <div className="contenedor flex max-w-md flex-col items-center pt-8 md:pt-14">
      <Logo />
      <div className="tarjeta mt-6 w-full p-6">
        <h1 className="text-2xl font-extrabold text-violeta">Nueva contraseña</h1>
        <p className="mb-5 text-sm text-carbon-500">Para la cuenta {email}.</p>
        <form action={enviar} className="space-y-3">
          <input type="email" name="email" value={email} autoComplete="username" readOnly hidden />
          <label className="block">
            <span className="etiqueta-campo">Nueva contraseña</span>
            <input name="password" type="password" className="campo" autoComplete="new-password" minLength={8} required />
          </label>
          <label className="block">
            <span className="etiqueta-campo">Repetila</span>
            <input name="repetir" type="password" className="campo" autoComplete="new-password" minLength={8} required />
          </label>
          {estado?.error && <Aviso tipo="error">{estado.error}</Aviso>}
          <Boton />
        </form>
      </div>
    </div>
  );
}

function Boton() {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primario w-full" disabled={pending}>
      {pending && <Loader2 className="h-5 w-5 animate-spin" />}
      Guardar contraseña
    </button>
  );
}
