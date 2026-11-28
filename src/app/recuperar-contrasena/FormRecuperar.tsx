'use client';

import Link from 'next/link';
import { useFormState, useFormStatus } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { Logo } from '@/components/Logo';
import { pedirRecuperacion } from './actions';

type Estado = { error?: string; ok?: string } | undefined;

export function FormRecuperar({ linkVencido }: { linkVencido: boolean }) {
  const [estado, enviar] = useFormState<Estado, FormData>(
    pedirRecuperacion as (s: Estado, fd: FormData) => Promise<Estado>,
    undefined,
  );

  return (
    <div className="contenedor flex max-w-md flex-col items-center pt-8 md:pt-14">
      <Logo />
      <div className="tarjeta mt-6 w-full p-6">
        <h1 className="text-2xl font-extrabold text-violeta">¿Olvidaste tu contraseña?</h1>
        <p className="mb-5 text-sm text-carbon-500">
          Escribí el email de tu cuenta y te mandamos un link para crear una nueva.
        </p>
        {estado?.ok ? (
          <Aviso tipo="ok">{estado.ok}</Aviso>
        ) : (
          <form action={enviar} className="space-y-3">
            {linkVencido && !estado?.error && (
              <Aviso tipo="alerta">El link ya no es válido o venció. Pedí uno nuevo.</Aviso>
            )}
            <label className="block">
              <span className="etiqueta-campo">Email</span>
              <input name="email" type="email" className="campo" autoComplete="email" required />
            </label>
            {estado?.error && <Aviso tipo="error">{estado.error}</Aviso>}
            <Boton />
          </form>
        )}
      </div>
      <p className="mt-5 text-sm text-carbon-500">
        ¿Te acordaste?{' '}
        <Link href="/ingresar" className="font-bold text-violeta">Ingresá</Link>
      </p>
    </div>
  );
}

function Boton() {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primario w-full" disabled={pending}>
      {pending && <Loader2 className="h-5 w-5 animate-spin" />}
      Mandarme el link
    </button>
  );
}
