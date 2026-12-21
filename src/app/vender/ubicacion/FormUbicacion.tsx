'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, LocateFixed, MapPin } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { MapaPin } from '@/components/envios/Mapa';
import { coordsDeLink } from '@/lib/envios';
import { guardarUbicacionRetiro } from './actions';

export function FormUbicacion({
  inicial,
  volver,
}: {
  inicial: { lat: number | null; lng: number | null; link: string; direccion: string; referencia: string; horarios: string };
  volver: string;
}) {
  const router = useRouter();
  const desdeLink = inicial.lat == null ? coordsDeLink(inicial.link) : null;
  const [lat, setLat] = useState<number | null>(inicial.lat ?? desdeLink?.lat ?? null);
  const [lng, setLng] = useState<number | null>(inicial.lng ?? desdeLink?.lng ?? null);
  const [direccion, setDireccion] = useState(inicial.direccion);
  const [referencia, setReferencia] = useState(inicial.referencia);
  const [horarios, setHorarios] = useState(inicial.horarios);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [ubicando, setUbicando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  function usarMiUbicacion() {
    if (!navigator.geolocation) return setError('Tu navegador no comparte la ubicación: mové el pin a mano o pegá un link de Google Maps.');
    setUbicando(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude);
        setLng(pos.coords.longitude);
        setUbicando(false);
      },
      () => {
        setError('No pudimos tomar tu ubicación. Activá el permiso, mové el pin a mano o pegá un link de Google Maps.');
        setUbicando(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function guardar() {
    setError('');
    if (lat == null || lng == null) return setError('Marcá en el mapa la puerta de tu casa o tienda (o tocá "Usar mi ubicación").');
    setGuardando(true);
    const r = await guardarUbicacionRetiro({ lat, lng, direccion, referencia, horarios });
    if (r.error) {
      setError(r.error);
      setGuardando(false);
      return;
    }
    router.push(volver.includes('?') ? `${volver}&ubicacion=1` : `${volver}?ubicacion=1`);
    router.refresh();
  }

  return (
    <section className="tarjeta space-y-4 p-5">
      <div>
        <span className="etiqueta-campo">1. Mové el pin hasta tu puerta</span>
        <p className="mb-2 text-[12px] text-carbon-500">Si estás en tu casa o en tu tienda, tocá &quot;Usar mi ubicación&quot;. Podés acercar el mapa con dos dedos.</p>
        <MapaPin
          lat={lat}
          lng={lng}
          alto={280}
          onChange={(a, b) => {
            setLat(a);
            setLng(b);
          }}
        />
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <button type="button" className="btn-secundario h-11 px-3 text-sm" onClick={usarMiUbicacion} disabled={ubicando}>
            {ubicando ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />} Usar mi ubicación
          </button>
          <input
            className="campo h-11 sm:flex-1"
            value={link}
            onChange={(e) => {
              setLink(e.target.value);
              const c = coordsDeLink(e.target.value);
              if (c) {
                setLat(c.lat);
                setLng(c.lng);
              }
            }}
            placeholder="o pegá un link de Google Maps"
          />
        </div>
        {lat != null && lng != null && (
          <p className="mt-1 flex items-center gap-1 text-[12px] font-bold text-ok">
            <MapPin className="h-3.5 w-3.5" /> Punto marcado
          </p>
        )}
      </div>
      <label className="block">
        <span className="etiqueta-campo">2. Dirección</span>
        <input className="campo" value={direccion} onChange={(e) => setDireccion(e.target.value)} placeholder="Calle, número y barrio" maxLength={200} />
      </label>
      <label className="block">
        <span className="etiqueta-campo">Referencia (opcional)</span>
        <input className="campo" value={referencia} onChange={(e) => setReferencia(e.target.value)} placeholder="Casa de rejas verdes, frente a la plaza…" maxLength={200} />
      </label>
      <label className="block">
        <span className="etiqueta-campo">3. Días y horarios en que pueden retirar</span>
        <input className="campo" value={horarios} onChange={(e) => setHorarios(e.target.value)} placeholder="Ej. Lunes a viernes de 8 a 17, sábados de 8 a 12" maxLength={120} />
      </label>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="button" className="btn-primario w-full" onClick={guardar} disabled={guardando}>
        {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />} Guardar mi ubicación
      </button>
      <Aviso tipo="protegido">Tu dirección queda con nosotros. El comprador ve el punto de retiro solo después de pagar, si elige Moto Bolt, Uber o Entrega en mano.</Aviso>
    </section>
  );
}
