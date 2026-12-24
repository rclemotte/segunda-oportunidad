'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { HandCoins, Loader2, MessageCircle } from 'lucide-react';
import { gs } from '@/lib/format';
import { MEDIOS_PAGO } from '@/lib/ventaLocal';
import { Aviso } from '@/components/ui/Aviso';
import { CampoGs } from '@/components/ui/CampoGs';
import { Hoja } from '@/components/ui/Hoja';
import { anularCobro, marcarRecordada, registrarCobro } from './actions';

/** Botones de una deuda: recordar por WhatsApp y cobrar (todo, una cuota o un monto parcial) */
export function AccionesCobro({ ventaId, cuotaId, cliente, toca, saldo, whatsapp }: { ventaId: string; cuotaId: string; cliente: string; toca: number; saldo: number; whatsapp: string | null }) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  const [monto, setMonto] = useState(toca);
  const [medio, setMedio] = useState('efectivo');
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();

  const abrir = () => {
    setMonto(toca);
    setNota('');
    setError('');
    setAbierta(true);
  };
  const cobrar = () =>
    start(async () => {
      setError('');
      if (!monto) return setError('Escribí cuánto te pagó.');
      const r = await registrarCobro(ventaId, monto, medio, nota);
      if (r.error) return setError(r.error);
      setAbierta(false);
      router.refresh();
    });
  const atajo = (texto: string, v: number) => (
    <button type="button" aria-pressed={monto === v} className={`chip h-10 px-3 text-[13px] ${monto === v ? 'chip-activo' : ''}`} onClick={() => setMonto(v)}>{texto}</button>
  );

  return (
    <div className="flex gap-2">
      {whatsapp && (
        <a href={whatsapp} target="_blank" rel="noreferrer" onClick={() => void marcarRecordada(cuotaId)} className="btn-secundario h-11 min-w-0 flex-1 px-2 text-[13.5px]">
          <MessageCircle className="h-4 w-4 shrink-0" aria-hidden /> Recordar
        </a>
      )}
      <button type="button" className="btn-primario h-11 min-w-0 flex-1 px-2 text-[13.5px]" onClick={abrir}><HandCoins className="h-4 w-4 shrink-0" aria-hidden /> Cobrar</button>

      <Hoja titulo={`Cobrar a ${cliente}`} abierta={abierta} cerrar={() => setAbierta(false)}>
        <div className="space-y-4">
          <div>
            <label className="block"><span className="etiqueta-campo">Cuánto te pagó (Gs.)</span><CampoGs valor={monto} cambiar={setMonto} className="campo text-[20px] font-extrabold" /></label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {atajo(`Lo que toca · ${gs(toca)}`, toca)}
              {saldo !== toca && atajo(`Todo · ${gs(saldo)}`, saldo)}
            </div>
            {monto > 0 && monto < saldo && <p className="mt-2 text-[12.5px] text-carbon-500">Le van a quedar por pagar <b>{gs(saldo - monto)}</b>.</p>}
          </div>
          <div>
            <span className="etiqueta-campo">Cómo pagó</span>
            <div className="flex flex-wrap gap-1.5">
              {MEDIOS_PAGO.map((m) => (
                <button key={m.v} type="button" aria-pressed={medio === m.v} className={`chip h-10 px-3 text-[13px] ${medio === m.v ? 'chip-activo' : ''}`} onClick={() => setMedio(m.v)}>{m.label}</button>
              ))}
            </div>
          </div>
          <label className="block"><span className="etiqueta-campo">Nota (opcional)</span><input className="campo text-[16px]" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} /></label>
          {error && <Aviso tipo="error">{error}</Aviso>}
          <button type="button" className="btn w-full bg-lima text-violeta-800 hover:bg-lima-600" onClick={cobrar} disabled={pendiente || !monto}>
            {pendiente && <Loader2 className="h-5 w-5 animate-spin" />} Registrar cobro de {gs(monto)}
          </button>
        </div>
      </Hoja>
    </div>
  );
}

export function BotonAnularCobro({ id, monto }: { id: string; monto: number }) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  return (
    <button
      type="button"
      className="h-10 shrink-0 px-1 text-[12.5px] font-bold text-error disabled:opacity-50"
      disabled={pendiente}
      onClick={() =>
        confirm(`¿Anular el cobro de ${gs(monto)}? La cuota vuelve a quedar pendiente.`) &&
        start(async () => {
          const r = await anularCobro(id);
          if (r.error) alert(r.error);
          router.refresh();
        })
      }
    >
      Anular
    </button>
  );
}
