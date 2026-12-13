'use client';

import { useState, useTransition } from 'react';
import { Flag, Loader2 } from 'lucide-react';
import { MOTIVOS_DENUNCIA } from '@/lib/ads';
import { Aviso } from '@/components/ui/Aviso';
import { denunciarAnuncio } from '../actions';

export function FormDenuncia({ pieza }: { pieza: string }) {
  const [motivo, setMotivo] = useState('');
  const [detalle, setDetalle] = useState('');
  const [error, setError] = useState('');
  const [listo, setListo] = useState(false);
  const [pendiente, start] = useTransition();

  if (listo) return <Aviso tipo="ok">Gracias. Recibimos tu denuncia y la revisamos. Si el anuncio no cumple las reglas, lo sacamos.</Aviso>;
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        {MOTIVOS_DENUNCIA.map((m) => (
          <label key={m.id} className={`flex cursor-pointer items-center gap-2 rounded-2xl border p-3 text-sm ${motivo === m.id ? 'border-violeta bg-lavanda/50' : 'border-carbon/10'}`}>
            <input type="radio" name="motivo" value={m.id} checked={motivo === m.id} onChange={() => setMotivo(m.id)} />
            {m.nombre}
          </label>
        ))}
      </div>
      <label className="block">
        <span className="etiqueta-campo">Contanos más {motivo === 'otro' ? '' : '(opcional)'}</span>
        <textarea className="campo min-h-[90px]" maxLength={500} value={detalle} onChange={(e) => setDetalle(e.target.value)} />
      </label>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button
        className="btn-primario h-11 w-full"
        disabled={!motivo || pendiente}
        onClick={() =>
          start(async () => {
            setError('');
            const r = await denunciarAnuncio(pieza, motivo, detalle);
            if (r.error) setError(r.error);
            else setListo(true);
          })
        }
      >
        {pendiente ? <Loader2 className="h-5 w-5 animate-spin" /> : <><Flag className="h-4 w-4" /> Enviar denuncia</>}
      </button>
    </div>
  );
}
