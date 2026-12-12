'use client';

import { useEffect, useState } from 'react';
import { crearClienteNavegador } from '@/lib/supabase/client';

/**
 * Pasamanos Club en el carrito (0036): qué tiendas tienen beneficio para socios, si el comprador es socio
 * los beneficios de envío de las Tiendas Club (0044) y si tiene un cupón por haber dejado el carrito. Si la migración no corrió, no hay nada.
 */
export type EnvioClub = { nombre: string; tipo: string; valor: number; minimo: number; metodos: string[] | null; departamentos: string[] | null; ciudades: string[] | null };

export function useClub(idsVendedores: string[]) {
  const [tiendas, setTiendas] = useState<Record<string, { pct: number; minimo: number }>>({});
  // Beneficios de envío de cada tienda (0044), del más fácil de alcanzar al más difícil
  const [envios, setEnvios] = useState<Record<string, EnvioClub[]>>({});
  const [socio, setSocio] = useState<boolean | null>(null);
  const [cupon, setCupon] = useState<string | null>(null);
  const clave = [...idsVendedores].sort().join(',');
  useEffect(() => {
    if (!clave) return;
    let vigente = true;
    const supabase = crearClienteNavegador();
    supabase.rpc('club_tiendas', { p_vendedores: clave.split(',') }).then(({ data }) => {
      if (!vigente) return;
      setTiendas(
        Object.fromEntries(((data ?? []) as { vendedor_id: string; pct: number; minimo_gs: number }[]).map((t) => [t.vendedor_id, { pct: Number(t.pct), minimo: Number(t.minimo_gs) || 0 }])),
      );
    });
    supabase.rpc('club_envio_tiendas', { p_vendedores: clave.split(',') }).then(({ data }) => {
      if (!vigente) return;
      const m: Record<string, EnvioClub[]> = {};
      for (const e of (data ?? []) as (EnvioClub & { vendedor_id: string; minimo_gs: number })[]) {
        (m[e.vendedor_id] ??= []).push({ ...e, valor: Number(e.valor), minimo: Number(e.minimo_gs) || 0 });
      }
      setEnvios(m);
    });
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user || !vigente) return setSocio(null);
      const { data: p } = await supabase.from('perfiles').select('club_socio').eq('id', data.user.id).maybeSingle();
      if (vigente) setSocio((p as { club_socio?: boolean } | null)?.club_socio === true);
      const { data: c } = await supabase.rpc('mi_cupon_carrito');
      if (vigente && typeof c === 'string' && c) setCupon(c);
    });
    return () => {
      vigente = false;
    };
  }, [clave]);
  return { tiendas, envios, socio, cupon };
}
