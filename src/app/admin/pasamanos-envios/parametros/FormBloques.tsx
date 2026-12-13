'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { hora, type BloquePe } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { guardarParametros } from '../actions';

const CAMPOS: { k: keyof BloquePe; n: string }[] = [
  { k: 'retiro_desde', n: 'Retiro desde' },
  { k: 'retiro_hasta', n: 'Retiro hasta' },
  { k: 'entrega_desde', n: 'Entrega desde' },
  { k: 'entrega_hasta', n: 'Entrega hasta' },
  { k: 'corte', n: 'Corte' },
];

export function FormBloques({ bloques }: { bloques: BloquePe[] }) {
  const router = useRouter();
  const [b, setB] = useState(bloques.map((x) => ({ ...x, retiro_desde: hora(x.retiro_desde), retiro_hasta: hora(x.retiro_hasta), entrega_desde: hora(x.entrega_desde), entrega_hasta: hora(x.entrega_hasta), corte: hora(x.corte) })));
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    setError('');
    setOk(false);
    setGuardando(true);
    const r = await guardarParametros({ bloques: b });
    setGuardando(false);
    if (r.error) return setError(r.error);
    setOk(true);
    router.refresh();
  }

  const cambiar = (i: number, k: keyof BloquePe, v: string | boolean) => setB(b.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  return (
    <section className="tarjeta space-y-4 p-5">
      <h2 className="text-lg font-extrabold text-violeta">Bloques horarios</h2>
      <p className="text-[13px] text-carbon-500">
        A la hora de corte, los envíos pagados de ese día se agrupan solos en rutas. Los que se pagan después entran mientras no empiece el retiro.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="text-left text-[12px] text-carbon-500"><th className="py-2">Bloque</th>{CAMPOS.map((c) => <th key={c.k}>{c.n}</th>)}<th>Corte el día anterior</th><th>Activo</th></tr>
          </thead>
          <tbody>
            {b.map((x, i) => (
              <tr key={x.codigo} className="border-t border-carbon/5">
                <td className="py-2 font-bold text-violeta">{x.nombre}</td>
                {CAMPOS.map((c) => (
                  <td key={c.k} className="pr-2"><input type="time" className="campo h-9" value={String(x[c.k])} onChange={(e) => cambiar(i, c.k, e.target.value)} /></td>
                ))}
                <td><input type="checkbox" checked={x.corte_dia_anterior} onChange={(e) => cambiar(i, 'corte_dia_anterior', e.target.checked)} /></td>
                <td><input type="checkbox" checked={x.activo} onChange={(e) => cambiar(i, 'activo', e.target.checked)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Bloques guardados.</Aviso>}
      <button className="btn-primario h-11 px-5" onClick={guardar} disabled={guardando}>
        {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar bloques'}
      </button>
    </section>
  );
}
