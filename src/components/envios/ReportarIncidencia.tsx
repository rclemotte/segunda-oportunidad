'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { TIPOS_INCIDENCIA } from '@/lib/envios';
import { reportarIncidencia } from '@/app/incidencias/actions';

/** Formulario para abrir un expediente. `partes`: solo los tipos que pueden reportar vendedor y comprador. */
export function ReportarIncidencia({ pedidoId, partes = false, abierto = false }: { pedidoId: string; partes?: boolean; abierto?: boolean }) {
  const router = useRouter();
  const tipos = Object.entries(TIPOS_INCIDENCIA).filter(([, v]) => !partes || v.partes);
  const [ver, setVer] = useState(abierto);
  const [tipo, setTipo] = useState(tipos[0]?.[0] ?? 'otro');
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [pendiente, start] = useTransition();

  if (!ver)
    return (
      <button type="button" onClick={() => setVer(true)} className="chip">
        <AlertTriangle className="mr-1 h-4 w-4" /> Registrar incidencia
      </button>
    );

  return (
    <div className="space-y-2 rounded-xl bg-fondo p-2 text-sm">
      <div className="flex flex-wrap gap-2">
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="campo h-10 w-56" aria-label="Tipo de incidencia">
          {tipos.map(([k, v]) => <option key={k} value={k}>{v.nombre}</option>)}
        </select>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} placeholder="Qué pasó" className="campo h-10 min-w-[12rem] flex-1" />
        <button
          type="button"
          disabled={pendiente || !texto.trim()}
          onClick={() => {
            setError('');
            start(async () => {
              const r = await reportarIncidencia(pedidoId, tipo, texto);
              if (r.error) setError(r.error);
              else {
                setTexto('');
                setOk(true);
              }
              router.refresh();
            });
          }}
          className="btn-primario h-10 px-4"
        >
          {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Registrar
        </button>
      </div>
      {TIPOS_INCIDENCIA[tipo]?.suspende && <p className="text-[12px] text-alerta">Este tipo suspende la liquidación de la venta hasta que Pasamanos lo resuelva.</p>}
      {ok && <p className="text-[12px] font-bold text-ok">Listo: avisamos a las partes y a Pasamanos.</p>}
      {error && <p className="text-error">{error}</p>}
    </div>
  );
}
