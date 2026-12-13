'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { TIPOS_SINIESTRO } from '@/lib/enviosPropios';
import { gs, parseGs } from '@/lib/format';
import { SubirArchivos } from '@/components/enviosPropios/SubirArchivos';
import { reportarSiniestro } from '../actions';

/** El comercio avisa que algo salió mal con el envío (extravío, daño, faltante…). Abre un reclamo para el admin. */
export function ReportarProblema({ id, codigo, usuarioId, valor }: { id: string; codigo: string; usuarioId: string; valor: number }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [tipo, setTipo] = useState('dano');
  const [texto, setTexto] = useState('');
  const [monto, setMonto] = useState('');
  const [fotos, setFotos] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();

  if (!abierto) return <button className="text-[13px] font-bold text-error underline" onClick={() => setAbierto(true)}>Reportar un problema con este envío</button>;
  return (
    <div className="space-y-3 rounded-xl bg-lavanda p-4 text-sm">
      <p className="font-bold text-violeta">¿Qué pasó con {codigo}?</p>
      <select className="campo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
        {Object.entries(TIPOS_SINIESTRO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <textarea className="campo min-h-[80px]" placeholder="Contanos qué pasó, cuándo y qué te dijo el destinatario" value={texto} onChange={(e) => setTexto(e.target.value)} />
      <div>
        <input className="campo" inputMode="numeric" placeholder="¿Cuánto reclamás? (Gs)" value={monto} onChange={(e) => setMonto(e.target.value)} />
        <p className="mt-1 text-[12px] text-carbon-500">Como máximo el valor que declaraste: {gs(valor)}.</p>
      </div>
      <SubirArchivos bucket="envios" usuarioId={usuarioId} prefijo={`reclamo-${codigo}`} rutas={fotos} onChange={setFotos} max={4} texto="Fotos (paquete, daño, lo que tengas)" />
      {error && <p className="font-semibold text-error">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-secundario h-10 px-4" onClick={() => setAbierto(false)}>Cancelar</button>
        <button className="btn-primario h-10 flex-1" disabled={pendiente || texto.trim().length < 10} onClick={() => start(async () => {
          const r = await reportarSiniestro(id, tipo, texto, parseGs(monto), fotos);
          if (r.error) setError(r.error);
          else { setAbierto(false); router.refresh(); }
        })}>{pendiente ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Enviar reclamo'}</button>
      </div>
    </div>
  );
}
