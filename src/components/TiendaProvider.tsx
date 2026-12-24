'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ItemCarrito } from '@/lib/tipos';
import { usePathname } from 'next/navigation';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { marcarEmbudo } from '@/lib/embudo';
import { compararCarritos } from '@/lib/carrito';

type Tienda = {
  carrito: ItemCarrito[];
  agregar: (item: ItemCarrito) => void;
  quitar: (id: string) => void;
  vaciar: () => void;
  enCarrito: (id: string) => boolean;
  favoritos: string[];
  alternarFavorito: (id: string) => void;
  esFavorito: (id: string) => boolean;
  listo: boolean;
};

const Ctx = createContext<Tienda | null>(null);

function leer<T>(clave: string, porDefecto: T): T {
  try {
    const v = localStorage.getItem(clave);
    return v ? (JSON.parse(v) as T) : porDefecto;
  } catch {
    return porDefecto;
  }
}

function guardar(clave: string, valor: unknown) {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    /* modo privado: no persiste */
  }
}

/** Último carrito en que este navegador y la cuenta coincidían (ver compararCarritos) */
type BaseCarrito = { usuario: string; ids: string[] };
const CLAVE_BASE = 'so-carrito-base';

export function TiendaProvider({ children }: { children: React.ReactNode }) {
  const [carrito, setCarrito] = useState<ItemCarrito[]>([]);
  const [favoritos, setFavoritos] = useState<string[]>([]);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    setCarrito(leer('so-carrito', []));
    setFavoritos(leer('so-favoritos', []));
    setListo(true);
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  // Lo que llegó de otra pestaña no se vuelve a escribir: podría pisar un cambio más nuevo de esa pestaña
  const deOtraPestana = useRef<ItemCarrito[] | null>(null);
  useEffect(() => {
    if (listo && deOtraPestana.current !== carrito) guardar('so-carrito', carrito);
  }, [carrito, listo]);

  // Otra pestaña abierta cambió el carrito: esta muestra lo mismo
  useEffect(() => {
    const alCambiar = (e: StorageEvent) => {
      if (e.key !== 'so-carrito') return;
      const nuevo = leer<ItemCarrito[]>('so-carrito', []);
      deOtraPestana.current = nuevo;
      setCarrito(nuevo);
    };
    window.addEventListener('storage', alCambiar);
    return () => window.removeEventListener('storage', alCambiar);
  }, []);

  useEffect(() => {
    if (listo) guardar('so-favoritos', favoritos);
  }, [favoritos, listo]);

  // Precio vigente de cada prenda del carrito para este usuario:
  // si el vendedor aceptó su oferta, el de la oferta; si venció o cambió, el publicado.
  const ids = carrito.map((i) => i.id).join(',');
  const ruta = usePathname();
  const revisar = ruta === '/carrito' || ruta === '/checkout';
  useEffect(() => {
    if (!listo || !ids) return;
    let vigente = true;
    const supabase = crearClienteNavegador();
    supabase.rpc('precios_vigentes', { p_prendas: ids.split(',') }).then(({ data, error }) => {
      if (!vigente || error || !data) return;
      const precios = new Map((data as { id: string; precio_gs: number }[]).map((p) => [p.id, Number(p.precio_gs)]));
      setCarrito((c) =>
        c.some((i) => precios.has(i.id) && precios.get(i.id) !== i.precio_gs)
          ? c.map((i) => (precios.has(i.id) ? { ...i, precio_gs: precios.get(i.id)! } : i))
          : c,
      );
    });
    return () => {
      vigente = false;
    };
  }, [ids, listo, revisar]);

  // Carrito guardado en la base (0035) para quien inició sesión: se recupera en otro dispositivo
  // y permite medir carritos abandonados y conversión. Si la migración no corrió, sigue solo en el navegador.
  const [usuario, setUsuario] = useState<string | null>(null);
  const [sincronizado, setSincronizado] = useState<string | null>(null);
  useEffect(() => {
    if (!listo) return;
    const supabase = crearClienteNavegador();
    supabase.auth.getUser().then(({ data }) => setUsuario(data.user?.id ?? null));
    const { data } = supabase.auth.onAuthStateChange((_e, sesion) => setUsuario(sesion?.user?.id ?? null));
    return () => data.subscription.unsubscribe();
  }, [listo]);

  // Al volver a la página se compara de nuevo: pudo cambiar el carrito en otro dispositivo
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === 'visible') setSincronizado(null);
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, []);

  useEffect(() => {
    if (!listo || !usuario || sincronizado === usuario) return;
    let vigente = true;
    const supabase = crearClienteNavegador();
    (async () => {
      // La base se lee antes de consultar la cuenta: un guardado en curso puede cambiarla mientras tanto
      const previa = leer<BaseCarrito | null>(CLAVE_BASE, null);
      const base = previa?.usuario === usuario ? previa.ids : null;
      const { data: guardados, error } = await supabase.rpc('mi_carrito');
      // Si falla no se guarda nada en la cuenta: se compara en la próxima visita
      if (!vigente || error) return;
      const cuenta = (guardados ?? []) as string[];
      const { sumar } = compararCarritos(carrito.map((i) => i.id), cuenta, base);
      let nuevos: ItemCarrito[] = [];
      if (sumar.length) {
        const { data, error: errorPrendas } = await supabase
          .from('catalogo')
          .select('id, titulo, precio_gs, talle, fotos, vendedor_id, vendedor_alias, estado, stock')
          .in('id', sumar);
        if (!vigente || errorPrendas) return;
        nuevos = ((data ?? []) as { id: string; titulo: string; precio_gs: number; talle: string; fotos: string[]; vendedor_id: string; vendedor_alias: string | null; estado: string; stock: number }[])
          .filter((p) => p.estado === 'activa' && p.stock > 0 && p.vendedor_id !== usuario)
          .map((p) => ({ id: p.id, titulo: p.titulo, precio_gs: p.precio_gs, talle: p.talle, foto: p.fotos?.[0] ?? '', vendedor_id: p.vendedor_id, vendedor_alias: p.vendedor_alias ?? '' }));
      }
      setCarrito((c) => {
        const sacar = new Set(compararCarritos(c.map((i) => i.id), cuenta, base).sacar);
        const agregadas = nuevos.filter((n) => !c.some((i) => i.id === n.id));
        return sacar.size || agregadas.length ? [...c.filter((i) => !sacar.has(i.id)), ...agregadas] : c;
      });
      guardar(CLAVE_BASE, { usuario, ids: cuenta } satisfies BaseCarrito);
      setSincronizado(usuario);
    })();
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, usuario, sincronizado]);

  useEffect(() => {
    if (!listo || !usuario || sincronizado !== usuario) return;
    const t = setTimeout(() => {
      const prendas = ids ? ids.split(',') : [];
      crearClienteNavegador()
        .rpc('guardar_carrito', { p_prendas: prendas })
        .then(({ error }) => {
          if (!error) guardar(CLAVE_BASE, { usuario, ids: prendas } satisfies BaseCarrito);
        });
    }, 400);
    return () => clearTimeout(t);
  }, [ids, listo, usuario, sincronizado]);

  const agregar = useCallback((item: ItemCarrito) => {
    setCarrito((c) => (c.some((i) => i.id === item.id) ? c : [...c, item]));
    marcarEmbudo('carrito');
    // Pasamanos Social (0075): si llegó por un enlace compartido, cuenta el carrito para esa tienda
    const ref = document.cookie.match(/(?:^|; )pm_ref=([a-zA-Z0-9]{8})/)?.[1];
    if (ref) crearClienteNavegador().rpc('enlace_carrito', { p_codigo: ref, p_prenda: item.id }).then(() => {}, () => {});
  }, []);
  const quitar = useCallback((id: string) => setCarrito((c) => c.filter((i) => i.id !== id)), []);
  const vaciar = useCallback(() => setCarrito([]), []);
  const alternarFavorito = useCallback(
    (id: string) => setFavoritos((f) => (f.includes(id) ? f.filter((x) => x !== id) : [id, ...f])),
    [],
  );

  const valor = useMemo<Tienda>(
    () => ({
      carrito,
      agregar,
      quitar,
      vaciar,
      enCarrito: (id) => carrito.some((i) => i.id === id),
      favoritos,
      alternarFavorito,
      esFavorito: (id) => favoritos.includes(id),
      listo,
    }),
    [carrito, favoritos, listo, agregar, quitar, vaciar, alternarFavorito],
  );

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useTienda() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useTienda fuera de TiendaProvider');
  return c;
}
