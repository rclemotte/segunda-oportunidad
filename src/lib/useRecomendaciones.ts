'use client';

import { useEffect, useState } from 'react';
import { crearClienteNavegador } from '@/lib/supabase/client';

export type Recomendada = {
  id: string;
  vendedor_id: string;
  vendedor_alias: string | null;
  titulo: string;
  talle: string;
  tipo: string | null;
  genero: string | null;
  precio_gs: number;
  precio_lista_gs: number | null;
  descuento_pct: number | null;
  fotos: string[];
  multiplica: boolean | null;
};

export type Preferencias = { talles: string[]; intereses: string[]; generos: string[] };

/**
 * Prendas activas de las tiendas del carrito (para "Sumá de esta tienda", spec §12) y los talles e intereses
 * del comprador (0025), si inició sesión. Lee la vista `catalogo`, que ya oculta lo vencido y lo suspendido.
 */
export function useRecomendaciones(idsVendedores: string[]) {
  const [prendas, setPrendas] = useState<Recomendada[]>([]);
  const [prefs, setPrefs] = useState<Preferencias>({ talles: [], intereses: [], generos: [] });
  const clave = [...idsVendedores].sort().join(',');
  useEffect(() => {
    if (!clave) return;
    let vigente = true;
    const supabase = crearClienteNavegador();
    supabase
      .from('catalogo')
      .select('id, vendedor_id, vendedor_alias, titulo, talle, tipo, genero, precio_gs, precio_lista_gs, descuento_pct, fotos, multiplica')
      .in('vendedor_id', clave.split(','))
      .eq('estado', 'activa')
      .gt('stock', 0)
      .order('publicada_en', { ascending: false })
      .limit(240)
      .then(({ data }) => vigente && setPrendas((data ?? []) as Recomendada[]));
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user || !vigente) return;
      const { data: p } = await supabase.from('perfiles').select('talles_ropa, talles_calzado, intereses, generos').eq('id', data.user.id).maybeSingle();
      if (p && vigente)
        setPrefs({
          talles: [...((p.talles_ropa as string[]) ?? []), ...((p.talles_calzado as string[]) ?? [])],
          intereses: (p.intereses as string[]) ?? [],
          generos: (p.generos as string[]) ?? [],
        });
    });
    return () => {
      vigente = false;
    };
  }, [clave]);
  return { prendas, prefs };
}

/**
 * Orden de las recomendaciones de una tienda:
 * 1) las que solas completan lo que falta (mínimo de la tienda, aporte de Pasamanos o el próximo tramo por monto),
 * 2) su talle (del perfil o de lo que ya tiene en el carrito), 3) lo que le interesa, 4) cerca de lo que falta.
 */
export function ordenarRecomendadas(lista: Recomendada[], falta: number, prefs: Preferencias, tallesCarrito: string[]) {
  const talles = new Set([...prefs.talles, ...tallesCarrito].map((t) => t.toLowerCase()));
  const intereses = new Set(prefs.intereses);
  const generos = new Set(prefs.generos);
  const puntos = (p: Recomendada) => {
    const ayuda = falta > 0 && p.precio_gs >= falta;
    const talle = talles.has(p.talle.toLowerCase());
    const interes = (p.tipo && intereses.has(p.tipo)) || (p.genero && generos.has(p.genero));
    return { ayuda, talle, interes: !!interes, rango: (ayuda ? 0 : 4) + (talle ? 0 : 2) + (interes ? 0 : 1) };
  };
  return lista
    .map((p) => ({ p, ...puntos(p) }))
    .sort((a, b) => {
      if (a.rango !== b.rango) return a.rango - b.rango;
      if (falta > 0) return a.ayuda ? a.p.precio_gs - b.p.precio_gs : b.p.precio_gs - a.p.precio_gs;
      return 0;
    });
}
