'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Lock, LockOpen } from 'lucide-react';
import { gs, parseGs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { abrirCaja, cerrarCaja, movimientoCaja } from './actions';

type Turno = { id: string; abierta_en: string; monto_inicial_gs: number } | null;

/** Estado de la caja: abrir, ingresos/egresos y cierre con arqueo */
export function PanelCaja({ turno, esperado, ventasTurno, sucursalId }: { turno: Turno; esperado: number; ventasTurno: Record<string, number>; sucursalId: string | null }) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [modo, setModo] = useState<'' | 'abrir' | 'ingreso' | 'egreso' | 'cerrar'>('');
  const [monto, setMonto] = useState('');
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');

  const ejecutar = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      setError('');
      const r = await fn();
      if (r.error) return setError(r.error);
      setModo('');
      setMonto('');
      setTexto('');
      router.refresh();
    });

  const m = parseGs(monto);
  const formulario = modo && (
    <div className="mt-3 space-y-2 rounded-2xl bg-fondo p-3">
      <label className="block">
        <span className="etiqueta-campo">
          {modo === 'abrir' ? 'Efectivo con el que abrís' : modo === 'cerrar' ? 'Efectivo que contaste' : 'Monto'}
        </span>
        <input className="campo h-10" inputMode="numeric" value={m ? m.toLocaleString('es-PY').replace(/,/g, '.') : ''} onChange={(e) => setMonto(e.target.value)} placeholder="Gs." autoFocus />
      </label>
      {modo !== 'abrir' && (
        <input className="campo h-10" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={120} placeholder={modo === 'cerrar' ? 'Notas del cierre (opcional)' : 'Concepto (ej. bolsas, cambio)'} />
      )}
      {modo === 'cerrar' && monto !== '' && (
        <p className={`text-sm font-bold ${m - esperado === 0 ? 'text-ok' : 'text-alerta'}`}>
          {m - esperado === 0 ? 'Cuadra justo' : m > esperado ? `Sobran ${gs(m - esperado)}` : `Faltan ${gs(esperado - m)}`}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-primario h-10 flex-1 text-sm"
          disabled={pendiente}
          onClick={() =>
            ejecutar(() =>
              modo === 'abrir' ? abrirCaja(m, sucursalId) : modo === 'cerrar' ? cerrarCaja(m, texto, sucursalId) : movimientoCaja(modo, m, texto, sucursalId),
            )
          }
        >
          {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Confirmar
        </button>
        <button type="button" className="btn-secundario h-10 px-4 text-sm" onClick={() => setModo('')}>Cancelar</button>
      </div>
    </div>
  );

  if (!turno) {
    return (
      <section className="tarjeta p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm"><Lock className="h-4 w-4 text-carbon-500" /> <b>Caja cerrada.</b> Podés vender igual; abrila para llevar el arqueo del efectivo.</p>
          {!modo && <button type="button" className="btn-secundario h-9 px-4 text-sm" onClick={() => setModo('abrir')}>Abrir caja</button>}
        </div>
        {formulario}
        {error && <div className="mt-2"><Aviso tipo="error">{error}</Aviso></div>}
      </section>
    );
  }

  const totalTurno = Object.values(ventasTurno).reduce((s, v) => s + v, 0);
  return (
    <section className="tarjeta p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm">
          <p className="flex items-center gap-2 font-bold text-ok"><LockOpen className="h-4 w-4" /> Caja abierta</p>
          <p className="text-carbon-500">
            Vendido en este turno {gs(totalTurno)} · efectivo esperado en caja <b className="text-violeta">{gs(esperado)}</b>
          </p>
        </div>
        {!modo && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secundario h-9 px-3 text-sm" onClick={() => setModo('ingreso')}>+ Ingreso</button>
            <button type="button" className="btn-secundario h-9 px-3 text-sm" onClick={() => setModo('egreso')}>− Egreso</button>
            <button type="button" className="btn-primario h-9 px-3 text-sm" onClick={() => setModo('cerrar')}>Cerrar caja</button>
          </div>
        )}
      </div>
      {formulario}
      {error && <div className="mt-2"><Aviso tipo="error">{error}</Aviso></div>}
    </section>
  );
}
