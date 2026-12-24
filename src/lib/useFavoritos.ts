'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { compararCarritos } from '@/lib/carrito';
import { guardar, leer } from '@/lib/guardado';

const CLAVE = 'so-favoritos';
/** Últimos favoritos en que este navegador y la cuenta coincidían (misma idea que el carrito, ver compararCarritos) */
const CLAVE_BASE = 'so-favoritos-base';
type Base = { usuario: string; ids: string[] };

/**
 * Favoritos de la persona. Siempre quedan en este navegador; con sesión además se guardan en la cuenta (0104),
 * así se ven en todos sus dispositivos. Sin sesión, o si la migración no corrió, siguen solo acá.
 */
export function useFavoritos(usuario: string | null) {
  const [favoritos, setFavoritos] = useState<string[]>([]);
  const [listo, setListo] = useState(false);
  const [sincronizado, setSincronizado] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const enviando = useRef(false);
  const deOtraPestana = useRef<string[] | null>(null);

  useEffect(() => {
    setFavoritos(leer(CLAVE, []));
    setListo(true);
  }, []);

  useEffect(() => {
    // Lo que llegó de otra pestaña no se vuelve a escribir: podría pisar un cambio más nuevo de esa pestaña
    if (listo && deOtraPestana.current !== favoritos) guardar(CLAVE, favoritos);
  }, [favoritos, listo]);

  useEffect(() => {
    const releer = () => {
      const nuevos = leer<string[]>(CLAVE, []);
      deOtraPestana.current = nuevos;
      setFavoritos(nuevos);
    };
    const alCambiar = (e: StorageEvent) => {
      if (e.key === CLAVE) releer();
    };
    // Al volver a la página se compara de nuevo: pudieron cambiar en otra pestaña o en otro dispositivo
    const alVolver = () => {
      if (document.visibilityState !== 'visible') return;
      releer();
      setSincronizado(null);
    };
    window.addEventListener('storage', alCambiar);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.removeEventListener('storage', alCambiar);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, []);

  // 1. Traer los de la cuenta y unirlos con los de este navegador
  useEffect(() => {
    if (!listo || !usuario || sincronizado === usuario) return;
    let vigente = true;
    const previa = leer<Base | null>(CLAVE_BASE, null);
    const base = previa?.usuario === usuario ? previa.ids : null;
    // Los que eran de otra cuenta usada en este mismo navegador no pasan a esta
    const ajenos = new Set(previa && previa.usuario !== usuario ? previa.ids : []);
    crearClienteNavegador()
      .rpc('mis_favoritos')
      .then(({ data, error }) => {
        if (!vigente || error) return;
        const cuenta = (data ?? []) as string[];
        setFavoritos((f) => {
          const propios = f.filter((id) => !ajenos.has(id));
          const { sumar, sacar } = compararCarritos(propios, cuenta, base);
          if (!sumar.length && !sacar.length && propios.length === f.length) return f;
          return [...propios.filter((id) => !sacar.includes(id)), ...sumar];
        });
        guardar(CLAVE_BASE, { usuario, ids: cuenta } satisfies Base);
        setSincronizado(usuario);
      });
    return () => {
      vigente = false;
    };
  }, [listo, usuario, sincronizado]);

  // 2. Mandar a la cuenta lo que se marcó o desmarcó acá
  useEffect(() => {
    if (!usuario || sincronizado !== usuario) return;
    const t = setTimeout(() => {
      const base = leer<Base | null>(CLAVE_BASE, null);
      if (enviando.current || base?.usuario !== usuario) return;
      const agregar = favoritos.filter((id) => !base.ids.includes(id));
      const quitar = base.ids.filter((id) => !favoritos.includes(id));
      if (!agregar.length && !quitar.length) return;
      enviando.current = true;
      crearClienteNavegador()
        .rpc('cambiar_favoritos', { p_agregar: agregar, p_quitar: quitar })
        .then(({ error }) => {
          enviando.current = false;
          if (error) return;
          guardar(CLAVE_BASE, { usuario, ids: favoritos } satisfies Base);
          // Si cambió algo mientras se guardaba, sale en la próxima vuelta
          setVuelta((v) => v + 1);
        });
    }, 400);
    return () => clearTimeout(t);
  }, [favoritos, usuario, sincronizado, vuelta]);

  const alternarFavorito = useCallback((id: string) => setFavoritos((f) => (f.includes(id) ? f.filter((x) => x !== id) : [id, ...f])), []);

  return { favoritos, alternarFavorito, favoritosEnCuenta: !!usuario && sincronizado === usuario };
}
