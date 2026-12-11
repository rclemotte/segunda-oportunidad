'use client';

import { useEffect, useState } from 'react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { leerEscalones, leerTramos, resumirCotizacion, type Escalones, type LineaCotizada, type TramosMonto } from '@/lib/descuentos';

/** Promoción Multiplica vigente de las tiendas indicadas (0033; si la migración no corrió, los escalones de 0031). */
export function useDescuentos(idsVendedores: string[]) {
  const [escalones, setEscalones] = useState<Record<string, Escalones>>({});
  const [montos, setMontos] = useState<Record<string, TramosMonto>>({});
  const [listo, setListo] = useState(false);
  const clave = [...idsVendedores].sort().join(',');
  useEffect(() => {
    if (!clave) {
      setListo(true);
      return;
    }
    setListo(false);
    const supabase = crearClienteNavegador();
    const ids = clave.split(',');
    supabase
      .rpc('multiplica_tiendas', { p_vendedores: ids })
      .then(async ({ data, error }) => {
        const filas = error ? (await supabase.rpc('descuentos_cantidad', { p_vendedores: ids })).data : data;
        const r: Record<string, Escalones> = {};
        for (const d of (filas ?? []) as ({ vendedor_id: string; pct_2?: unknown } & Record<string, unknown>)[]) r[d.vendedor_id] = leerEscalones(d);
        // Aporte de Pasamanos (0034); si la migración no corrió, no hay
        const { data: pm } = await supabase.rpc('pm_oferta_tiendas', { p_vendedores: ids });
        for (const x of (pm ?? []) as { vendedor_id: string; pm_2: number; pm_3: number; pm_4: number; pm_minimo_gs: number }[]) {
          if (r[x.vendedor_id])
            r[x.vendedor_id].pm = { pct_2: Number(x.pm_2) || 0, pct_3: Number(x.pm_3) || 0, pct_4: Number(x.pm_4) || 0, minimo_gs: Number(x.pm_minimo_gs) || 0 };
        }
        // Descuento por monto mínimo (0035); si la migración no corrió, no hay
        const { data: mt } = await supabase.rpc('monto_tiendas', { p_vendedores: ids });
        const m: Record<string, TramosMonto> = {};
        for (const x of (mt ?? []) as ({ vendedor_id: string } & Record<string, unknown>)[]) {
          const t = leerTramos(x);
          if (t.tramos.length) m[x.vendedor_id] = t;
        }
        setEscalones(r);
        setMontos(m);
        setListo(true);
      });
  }, [clave]);
  return { escalones, montos, listo };
}

/**
 * Cotización del carrito hecha en la base (public.cotizar_carrito, 0033): precios vigentes, prendas que participan,
 * mínimo de cada tienda y descuento por prenda. Es el mismo cálculo que usa crear_compra.
 * `null` mientras carga o si la migración no corrió (en ese caso se usa el cálculo local).
 */
export function useCotizacion(idsPrendas: string[]) {
  const [cotizacion, setCotizacion] = useState<ReturnType<typeof resumirCotizacion> | null>(null);
  const [listo, setListo] = useState(false);
  const clave = [...idsPrendas].sort().join(',');
  useEffect(() => {
    if (!clave) {
      setCotizacion(null);
      setListo(true);
      return;
    }
    setListo(false);
    crearClienteNavegador()
      .rpc('cotizar_carrito', { p_prendas: clave.split(',') })
      .then(({ data, error }) => {
        setCotizacion(error ? null : resumirCotizacion((data ?? []) as LineaCotizada[]));
        setListo(true);
      });
  }, [clave]);
  return { cotizacion, listo };
}
