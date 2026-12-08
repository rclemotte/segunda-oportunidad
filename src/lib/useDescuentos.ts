'use client';

import { useEffect, useState } from 'react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { leerEscalones, type Escalones } from '@/lib/descuentos';

/** Escalones vigentes de las tiendas indicadas (respeta si el plan del vendedor lo permite). */
export function useDescuentos(idsVendedores: string[]) {
  const [escalones, setEscalones] = useState<Record<string, Escalones>>({});
  const [listo, setListo] = useState(false);
  const clave = [...idsVendedores].sort().join(',');
  useEffect(() => {
    if (!clave) {
      setListo(true);
      return;
    }
    setListo(false);
    crearClienteNavegador()
      .rpc('descuentos_cantidad', { p_vendedores: clave.split(',') })
      .then(({ data }) => {
        const r: Record<string, Escalones> = {};
        for (const d of (data ?? []) as { vendedor_id: string; pct_2: number; pct_3: number; pct_4?: number }[]) {
          r[d.vendedor_id] = leerEscalones(d);
        }
        setEscalones(r);
        setListo(true);
      });
  }, [clave]);
  return { escalones, listo };
}
