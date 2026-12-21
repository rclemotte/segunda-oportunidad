'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bike, MapPin, X } from 'lucide-react';

const CLAVE = 'pasamanos-ubicacion-mas-tarde';

/**
 * Ventana que pide marcar la ubicación de retiro a los vendedores que no tienen el pin
 * (se registraron antes de 0039). Aparece al entrar a Vender o a Publicar; "Más tarde"
 * la esconde hasta que cierre la pestaña o la app, y vuelve a salir en la próxima visita.
 * El aviso fijo del panel de Vender sigue a la vista hasta que la marque.
 */
export function PedirUbicacion({ volver = '/vender' }: { volver?: string }) {
  const [abierta, setAbierta] = useState(false);

  useEffect(() => {
    try {
      if (!sessionStorage.getItem(CLAVE)) setAbierta(true);
    } catch {
      setAbierta(true);
    }
  }, []);

  function masTarde() {
    try {
      sessionStorage.setItem(CLAVE, '1');
    } catch {}
    setAbierta(false);
  }

  if (!abierta) return null;
  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-tinta/50 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="pedir-ubicacion-titulo">
      <div className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
        <button type="button" onClick={masTarde} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full text-carbon-500 hover:bg-violeta-50" aria-label="Cerrar">
          <X className="h-5 w-5" />
        </button>
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-violeta-50 text-violeta">
          <MapPin className="h-6 w-6" />
        </span>
        <h2 id="pedir-ubicacion-titulo" className="mt-3 text-xl font-extrabold text-tinta">
          Marcá dónde retiramos tus ventas
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-carbon-600">
          Sumamos envíos más rápidos. Para que los compradores que están cerca de vos puedan elegir <b>Moto Bolt, Uber Envíos o Entrega en mano</b>, necesitamos el
          punto de tu casa o tienda en el mapa.
        </p>
        <p className="mt-2 flex items-center gap-1.5 text-[13px] font-bold text-violeta-700">
          <Bike className="h-4 w-4 shrink-0" /> Sin el punto, esas opciones no aparecen en tus prendas.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <Link href={`/vender/ubicacion?volver=${encodeURIComponent(volver)}`} className="btn-primario w-full">
            <MapPin className="h-4 w-4" /> Marcar mi ubicación (1 minuto)
          </Link>
          <button type="button" className="btn-secundario w-full" onClick={masTarde}>
            Más tarde
          </button>
        </div>
      </div>
    </div>
  );
}
