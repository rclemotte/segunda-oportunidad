'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, X } from 'lucide-react';
import { useBarraCarrito } from './BarraCarrito';

const CLAVE = 'pm_franja_registro_cerrada';

/** Franja fija para visitantes sin cuenta: "Registrate gratis y empezá a vender". Se puede cerrar (vuelve en la próxima visita). */
export function FranjaRegistro() {
  const [visible, setVisible] = useState(false);
  const conBarraCarrito = useBarraCarrito();
  useEffect(() => {
    try {
      setVisible(sessionStorage.getItem(CLAVE) !== '1');
    } catch {
      setVisible(true);
    }
  }, []);
  if (!visible) return null;
  const cerrar = () => {
    try {
      sessionStorage.setItem(CLAVE, '1');
    } catch {
      /* modo privado */
    }
    setVisible(false);
  };
  return (
    // En el celular va justo arriba de la barra de abajo; en la computadora, abajo al centro.
    // Con prendas en el carrito, en el celular le deja el lugar a "Ver carrito".
    <div className={`fixed inset-x-3 bottom-[96px] z-30 md:inset-x-auto md:bottom-5 md:left-1/2 md:w-[640px] md:-translate-x-1/2 ${conBarraCarrito ? 'max-md:hidden' : ''}`}>
      <div className="mx-auto flex max-w-md items-center gap-2 rounded-2xl bg-violeta-900 py-2 pl-4 pr-2 text-white shadow-flotante md:max-w-none md:py-2.5 md:pl-5">
        <p className="min-w-0 flex-1 text-[13px] font-bold leading-tight md:text-[15px]">
          Registrate gratis <span className="font-semibold text-white/75">y empezá a vender</span>
        </p>
        <Link href="/registro" className="btn h-9 shrink-0 bg-lima px-3.5 text-[13px] font-extrabold text-tinta hover:bg-lima-600 md:h-10 md:px-5 md:text-sm">
          Registrarme <ArrowRight className="h-3.5 w-3.5" />
        </Link>
        <button type="button" onClick={cerrar} aria-label="Cerrar" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/10">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
