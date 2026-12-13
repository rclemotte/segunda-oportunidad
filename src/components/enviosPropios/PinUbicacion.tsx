'use client';

import { useState } from 'react';
import { Loader2, LocateFixed } from 'lucide-react';
import { MapaPin } from '@/components/envios/Mapa';

/** Mapa con pin + botón "Usar mi ubicación". */
export function PinUbicacion({
  lat,
  lng,
  onChange,
  titulo = 'Ubicación en el mapa: mové el pin hasta la puerta',
}: {
  lat: number | null;
  lng: number | null;
  onChange: (lat: number, lng: number) => void;
  titulo?: string;
}) {
  const [ubicando, setUbicando] = useState(false);
  const [error, setError] = useState('');

  function usarMiUbicacion() {
    if (!navigator.geolocation) return setError('Tu navegador no comparte la ubicación.');
    setUbicando(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setUbicando(false);
        onChange(p.coords.latitude, p.coords.longitude);
      },
      () => {
        setUbicando(false);
        setError('No pudimos tomar tu ubicación. Mové el pin a mano.');
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  return (
    <div>
      <span className="etiqueta-campo">{titulo}</span>
      <MapaPin lat={lat} lng={lng} alto={240} onChange={onChange} />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className="btn-secundario h-10 px-3 text-sm" onClick={usarMiUbicacion} disabled={ubicando}>
          {ubicando ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />} Usar mi ubicación
        </button>
        {lat != null && lng != null ? (
          <span className="text-[12px] text-carbon-500">Pin marcado ✓</span>
        ) : (
          <span className="text-[12px] font-semibold text-alerta">Todavía no marcaste el pin</span>
        )}
        {error && <span className="text-[12px] text-error">{error}</span>}
      </div>
    </div>
  );
}
