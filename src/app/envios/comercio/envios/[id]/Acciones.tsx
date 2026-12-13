'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, Loader2, MessageCircle } from 'lucide-react';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Aviso } from '@/components/ui/Aviso';
import { PinUbicacion } from '@/components/enviosPropios/PinUbicacion';
import { cancelarEnvio, editarDestino, recotizar } from '../actions';

export function MensajesTienda({ telefono, mensajes, link }: { telefono: string; mensajes: { id: string; texto: string; msg: string }[]; link: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {mensajes.map((m) => (
          <a key={m.id} href={linkWhatsapp(telefono, m.msg) ?? '#'} target="_blank" rel="noreferrer" className="btn-secundario h-10 px-3 text-[13px]">
            <MessageCircle className="h-4 w-4" /> {m.texto}
          </a>
        ))}
      </div>
      <button
        type="button"
        className="flex items-center gap-1.5 text-[13px] font-bold text-violeta"
        onClick={async () => { await navigator.clipboard.writeText(link); setCopiado(true); }}
      >
        <Copy className="h-4 w-4" /> {copiado ? 'Enlace copiado' : 'Copiar enlace de seguimiento'}
      </button>
    </div>
  );
}

export function AccionesEnvio({ id, estado, lat, lng, cotizable }: { id: string; estado: string; lat: number | null; lng: number | null; cotizable: boolean }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState('');
  const [moverPin, setMoverPin] = useState(false);
  const [pin, setPin] = useState<{ lat: number | null; lng: number | null }>({ lat, lng });

  async function correr(nombre: string, f: () => Promise<{ error?: string }>) {
    setError('');
    setCargando(nombre);
    const r = await f();
    setCargando('');
    if (r.error) setError(r.error);
    router.refresh();
  }

  const puedeCancelar = ['sin_ubicacion', 'cotizado', 'pago_pendiente', 'pagado'].includes(estado);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {cotizable && (
          <button type="button" className="btn-acento h-10 px-4 text-[13px]" disabled={!!cargando} onClick={() => correr('cot', () => recotizar(id))}>
            {cargando === 'cot' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Cotizar de nuevo'}
          </button>
        )}
        {['sin_ubicacion', 'cotizado'].includes(estado) && (
          <button type="button" className="btn-secundario h-10 px-3 text-[13px]" onClick={() => setMoverPin(!moverPin)}>{moverPin ? 'Cerrar mapa' : 'Cambiar ubicación de entrega'}</button>
        )}
        {puedeCancelar && (
          <button
            type="button"
            className="btn-secundario h-10 px-3 text-[13px] text-error"
            disabled={!!cargando}
            onClick={() => {
              const m = prompt(estado === 'pagado' ? '¿Por qué lo cancelás? Te devolvemos lo que pagaste por este envío.' : '¿Por qué lo cancelás?');
              if (m) correr('cancelar', () => cancelarEnvio(id, m));
            }}
          >
            Cancelar envío
          </button>
        )}
      </div>
      {moverPin && (
        <div className="space-y-2">
          <PinUbicacion lat={pin.lat} lng={pin.lng} onChange={(a, b) => setPin({ lat: a, lng: b })} />
          <button type="button" className="btn-primario h-10 px-4 text-[13px]" disabled={pin.lat == null || !!cargando}
            onClick={() => correr('pin', async () => { const r = await editarDestino(id, { dest_lat: pin.lat, dest_lng: pin.lng }); if (!r.error) setMoverPin(false); return r; })}>
            {cargando === 'pin' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar y cotizar'}
          </button>
        </div>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
