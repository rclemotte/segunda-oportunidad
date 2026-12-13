'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import type { RutaDisponible } from '@/lib/enviosPropios';
import { aceptarRuta } from './actions';

/** Elegir vehículo y aceptar. Si otro conductor la tomó antes, avisa. */
export function Aceptar({ ruta }: { ruta: RutaDisponible }) {
  const aptos = ruta.vehiculos.filter((v) => !v.motivo);
  const [vehiculo, setVehiculo] = useState(aptos[0]?.id ?? '');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const router = useRouter();

  if (!aptos.length) {
    const motivo = ruta.vehiculos[0]?.motivo ?? 'Necesitás un vehículo aprobado con sus documentos al día';
    return <p className="rounded-xl bg-carbon/5 p-3 text-[13px] text-carbon-500">No la podés tomar: {motivo}.</p>;
  }
  return (
    <div className="space-y-2">
      {aptos.length > 1 && (
        <select className="campo h-10" value={vehiculo} onChange={(e) => setVehiculo(e.target.value)}>
          {aptos.map((v) => <option key={v.id} value={v.id}>{v.nombre}</option>)}
        </select>
      )}
      {error && <p className="text-[13px] font-semibold text-error">{error}</p>}
      <button
        className="btn-primario h-11 w-full"
        disabled={pendiente}
        onClick={() => {
          if (!confirm(`¿Aceptás la ruta ${ruta.codigo}? Te comprometés a hacer el retiro en el horario.`)) return;
          setError('');
          start(async () => {
            const r = await aceptarRuta(ruta.id, vehiculo);
            if (r.error) setError(r.error);
            router.refresh();
          });
        }}
      >
        {pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Aceptar ruta'}
      </button>
    </div>
  );
}
