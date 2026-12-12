'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { gs, parseGs } from '@/lib/format';
import { registrarReserva } from '../../actions';

/** Botón de un toque para registrar un movimiento sugerido (fondo inicial, aporte del mes, compensación). */
export function RegistrarSugerido({ tipo, monto, concepto, incidencia = null, periodo = null, texto }: {
  tipo: 'aporte' | 'uso'; monto: number; concepto: string; incidencia?: string | null; periodo?: string | null; texto: string;
}) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pendiente || monto <= 0}
      onClick={() =>
        start(async () => {
          const r = await registrarReserva(tipo, monto, concepto, incidencia, periodo, '');
          if (r.error) alert(r.error);
          router.refresh();
        })
      }
      className="btn-primario h-10 px-4 text-sm"
    >
      {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} {texto} {gs(monto)}
    </button>
  );
}

export function FormReserva() {
  const router = useRouter();
  const [tipo, setTipo] = useState('aporte');
  const [monto, setMonto] = useState('');
  const [concepto, setConcepto] = useState('');
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError('');
        start(async () => {
          const r = await registrarReserva(tipo, parseGs(monto) * (tipo === 'ajuste' && monto.trim().startsWith('-') ? -1 : 1), concepto, null, null, nota);
          if (r.error) setError(r.error);
          else { setMonto(''); setConcepto(''); setNota(''); }
          router.refresh();
        });
      }}
      className="grid gap-2 text-sm sm:grid-cols-[130px_150px_1fr_auto]"
    >
      <select className="campo h-11" value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo">
        <option value="aporte">Aporte</option>
        <option value="uso">Uso</option>
        <option value="ajuste">Ajuste (±)</option>
      </select>
      <input className="campo h-11" inputMode="numeric" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="Monto Gs" required />
      <input className="campo h-11" value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Concepto (ej. paquete dañado compra #1150)" required />
      <button className="btn-primario h-11 px-5" disabled={pendiente}>{pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Registrar</button>
      <input className="campo h-10 sm:col-span-4" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota (opcional)" />
      {error && <p className="text-error sm:col-span-4">{error}</p>}
    </form>
  );
}
