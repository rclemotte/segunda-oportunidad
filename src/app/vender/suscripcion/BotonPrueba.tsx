'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Gift, Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { activarPrueba } from './actions';

export function BotonPrueba({ dias, plan, comision, posVenta }: { dias: number; plan: string; comision: number; posVenta: boolean }) {
  const [pendiente, start] = useTransition();
  const [error, setError] = useState('');
  const router = useRouter();
  return (
    <section className="tarjeta space-y-3 p-5">
      <h2 className="flex items-center gap-2 text-lg font-extrabold text-violeta">
        <Gift className="h-5 w-5" /> Probá gratis el plan {plan} por {dias} días
      </h2>
      <p className="text-sm text-carbon-500">
        Activá el plan {plan} sin pagar nada: tienda propia con tu link, inventario{posVenta ? ', punto de venta, caja y clientes' : ''}, productos destacados y {comision}% de comisión. Al terminar la prueba, si no confirmás la suscripción, vuelve al plan Ocasional. La prueba se usa una sola vez.
      </p>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button
        className="btn-lima h-12 w-full"
        disabled={pendiente}
        onClick={() =>
          start(async () => {
            const r = await activarPrueba();
            if (r.error) setError(r.error);
            else router.replace('/vender/suscripcion?prueba=1');
            router.refresh();
          })
        }
      >
        {pendiente ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
        Empezar prueba gratis
      </button>
    </section>
  );
}
