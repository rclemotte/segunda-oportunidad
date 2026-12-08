'use client';

import { useEffect, useState } from 'react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import type { Escalones } from '@/lib/descuentos';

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
        for (const d of (data ?? []) as { vendedor_id: string; pct_2: number; pct_3: number }[]) {
          r[d.vendedor_id] = { pct_2: Number(d.pct_2) || 0, pct_3: Number(d.pct_3) || 0 };
        }
        setEscalones(r);
        setListo(true);
      });
  }, [clave]);
  return { escalones, listo };
}
