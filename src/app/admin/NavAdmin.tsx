'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Banknote, ChevronDown, ChevronRight, Menu, Megaphone, Shirt, ShoppingBag, Sun, Truck, X, type LucideIcon } from 'lucide-react';
import { MENU_ADMIN, ubicar, type Grupo, type Seccion } from './menu';

const ICONOS: Record<string, LucideIcon> = { hoy: Sun, ventas: ShoppingBag, envios: Truck, catalogo: Shirt, marketing: Megaphone, plata: Banknote };

function useUbicacion() {
  const ruta = usePathname();
  const params = useSearchParams();
  return { ruta, ubicacion: ubicar(ruta, new URLSearchParams(params?.toString() ?? '')) };
}

const visibles = (socio: boolean) =>
  MENU_ADMIN.map((g) => ({ ...g, secciones: g.secciones.filter((s) => socio || !s.soloSocios) })).filter((g) => g.secciones.length);

/** Lista de grupos desplegables (la misma en el lateral de escritorio y en el panel del celular) */
function Grupos({ socio, alElegir }: { socio: boolean; alElegir?: () => void }) {
  const { ubicacion } = useUbicacion();
  const actual = ubicacion?.grupo.id ?? 'hoy';
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set([actual]));
  useEffect(() => {
    setAbiertos((a) => (a.has(actual) ? a : new Set(a).add(actual)));
  }, [actual]);
  const alternar = (id: string) =>
    setAbiertos((a) => {
      const n = new Set(a);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <ul className="space-y-1">
      {visibles(socio).map((g: Grupo) => {
        const Icono = ICONOS[g.id] ?? Sun;
        const abierto = abiertos.has(g.id);
        const esActual = g.id === actual;
        return (
          <li key={g.id}>
            <button
              type="button"
              onClick={() => alternar(g.id)}
              aria-expanded={abierto}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-extrabold transition ${
                esActual ? 'text-violeta-700' : 'text-tinta hover:bg-violeta-50'
              }`}
            >
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${esActual ? 'bg-violeta text-white' : 'bg-lavanda text-violeta'}`}>
                <Icono className="h-4 w-4" strokeWidth={2.4} />
              </span>
              <span className="flex-1">{g.label}</span>
              <ChevronDown className={`h-4 w-4 text-carbon-300 transition ${abierto ? 'rotate-180' : ''}`} />
            </button>
            {abierto && (
              <ul className="mb-2 ml-[26px] space-y-0.5 border-l-2 border-violeta-100 pl-3 pt-0.5">
                {g.secciones.map((s: Seccion) => {
                  const activa = ubicacion?.seccion === s;
                  return (
                    <li key={s.label}>
                      <Link
                        href={s.href}
                        onClick={alElegir}
                        target={s.externo ? '_blank' : undefined}
                        className={`flex items-center justify-between rounded-lg px-3 py-2 text-[14px] transition ${
                          activa ? 'bg-violeta-500 font-bold text-white' : 'font-semibold text-carbon hover:bg-violeta-50'
                        }`}
                      >
                        {s.label}
                        {s.externo && <span className="text-[12px] text-carbon-300">↗</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Menú del admin: lateral fijo en escritorio, botón "☰ Secciones" en el celular */
export function NavAdmin({ socio = false }: { socio?: boolean }) {
  const { ruta, ubicacion } = useUbicacion();
  const [abierto, setAbierto] = useState(false);
  useEffect(() => setAbierto(false), [ruta]);
  useEffect(() => {
    document.body.style.overflow = abierto ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [abierto]);

  return (
    <>
      <aside className="hidden md:block">
        <nav aria-label="Secciones del admin" className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pb-6 pr-1">
          <Grupos socio={socio} />
        </nav>
      </aside>

      <div className="md:hidden">
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="flex w-full items-center gap-3 rounded-2xl border border-violeta-200 bg-white px-4 py-3 text-left shadow-tarjeta"
        >
          <Menu className="h-5 w-5 text-violeta" />
          <span className="font-extrabold text-violeta">Secciones</span>
          {ubicacion && (
            <span className="ml-auto flex min-w-0 items-center gap-1 truncate text-[13px] font-semibold text-carbon-500">
              {ubicacion.grupo.label}
              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate text-tinta">{ubicacion.seccion.label}</span>
            </span>
          )}
        </button>

        {abierto && (
          <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Secciones del admin">
            <button type="button" aria-label="Cerrar" className="absolute inset-0 bg-tinta/40" onClick={() => setAbierto(false)} />
            <div className="relative ml-auto flex h-full w-[86%] max-w-sm flex-col bg-fondo shadow-flotante">
              <div className="flex items-center justify-between border-b border-violeta-100 bg-white px-4 py-3">
                <span className="text-lg font-extrabold text-tinta">Secciones</span>
                <button
                  type="button"
                  onClick={() => setAbierto(false)}
                  className="grid h-10 w-10 place-items-center rounded-full bg-lavanda text-violeta"
                  aria-label="Cerrar"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3">
                <Grupos socio={socio} alElegir={() => setAbierto(false)} />
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

/** Encabezado de la sección actual con sus sub-pestañas (arriba de cada página del admin) */
export function SubPestanas() {
  const { ubicacion } = useUbicacion();
  if (!ubicacion) return null;
  const { grupo, seccion, sub } = ubicacion;
  return (
    <div className="mb-5 space-y-3">
      <div>
        <p className="text-[12px] font-bold uppercase tracking-wide text-violeta-400">{grupo.label}</p>
        <h2 className="text-2xl font-extrabold text-tinta">{seccion.label}</h2>
      </div>
      {seccion.subs && seccion.subs.length > 1 && (
        <nav
          aria-label={`Pestañas de ${seccion.label}`}
          className="sin-scroll -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
        >
          {seccion.subs.map((s) => (
            <Link key={s.href} href={s.href} target={s.externo ? '_blank' : undefined} className={`chip shrink-0 ${sub === s ? 'chip-activo' : ''}`}>
              {s.label}
              {s.externo && ' ↗'}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
