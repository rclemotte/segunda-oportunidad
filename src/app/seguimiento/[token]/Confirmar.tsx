'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { PinUbicacion } from '@/components/enviosPropios/PinUbicacion';
import { confirmarUbicacion } from './actions';

export function ConfirmarUbicacion({
  token, lat, lng, referencia, disponibilidad, moverPin, confirmada,
}: { token: string; lat: number | null; lng: number | null; referencia: string; disponibilidad: string; moverPin: boolean; confirmada: boolean }) {
  const router = useRouter();
  const [p, setP] = useState({ lat, lng });
  const [ref, setRef] = useState(referencia);
  const [disp, setDisp] = useState(disponibilidad);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    setError('');
    setOk(false);
    if (moverPin && p.lat == null) return setError('Marcá en el mapa dónde recibís.');
    setGuardando(true);
    const r = await confirmarUbicacion(token, moverPin ? p.lat : null, moverPin ? p.lng : null, ref, disp);
    setGuardando(false);
    if (r.error) return setError(r.error);
    setOk(true);
    router.refresh();
  }

  return (
    <section className="tarjeta space-y-3 p-5">
      <h2 className="text-lg font-extrabold text-violeta">{confirmada ? 'Tu ubicación' : 'Confirmá dónde y cuándo recibís'}</h2>
      {moverPin ? (
        <PinUbicacion lat={p.lat} lng={p.lng} onChange={(a, b) => setP({ lat: a, lng: b })} titulo="Mové el pin hasta tu puerta" />
      ) : (
        <p className="text-[13px] text-carbon-500">El envío ya está pago: si la ubicación está mal, escribile a la tienda.</p>
      )}
      <label className="block"><span className="etiqueta-campo">Referencia para encontrarte</span><input className="campo" maxLength={200} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Casa de rejas negras, timbre 2…" /></label>
      <label className="block"><span className="etiqueta-campo">¿Cuándo podés recibir?</span><input className="campo" maxLength={200} value={disp} onChange={(e) => setDisp(e.target.value)} placeholder="Ej. de lunes a viernes después de las 14" /></label>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">¡Gracias! Le avisamos a la tienda.</Aviso>}
      <button type="button" className="btn-primario h-12 w-full sm:w-auto sm:px-8" disabled={guardando} onClick={guardar}>
        {guardando ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Confirmar'}
      </button>
    </section>
  );
}
