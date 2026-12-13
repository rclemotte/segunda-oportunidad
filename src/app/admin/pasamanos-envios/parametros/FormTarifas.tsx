'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import type { CategoriaPe, TramoPe } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { guardarTarifas } from '../actions';

const CLASES: Record<string, string> = { estandar: 'Estándar', especial: 'Especial', alto_valor: 'Alto valor', restringido: 'Restringido', prohibido: 'Prohibido' };

export function FormTarifas({ tramos, categorias }: { tramos: TramoPe[]; categorias: CategoriaPe[] }) {
  const router = useRouter();
  const [t, setT] = useState(tramos.map((x) => ({ hasta_km: String(x.hasta_km), precio_gs: String(x.precio_gs) })));
  const [c, setC] = useState(categorias);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const num = (v: string) => Number(v.replace(',', '.').replace(/[^\d.]/g, '')) || 0;

  async function guardar() {
    setError('');
    setOk(false);
    setGuardando(true);
    const r = await guardarTarifas(
      t.filter((x) => num(x.hasta_km) > 0).map((x) => ({ hasta_km: num(x.hasta_km), precio_gs: num(x.precio_gs) })),
      c.map((x) => ({ id: x.id, habilitada: x.habilitada })),
    );
    setGuardando(false);
    if (r.error) return setError(r.error);
    setOk(true);
    router.refresh();
  }

  return (
    <section className="tarjeta space-y-4 p-5">
      <h2 className="text-lg font-extrabold text-violeta">Tarifas por distancia (por calle)</h2>
      <p className="text-[13px] text-carbon-500">Hipótesis de trabajo: ajustalas con las pruebas reales. El precio queda fijo cuando la tienda genera el pago.</p>
      <div className="grid max-w-lg gap-2">
        {t.map((x, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            <span className="w-14 text-carbon-500">hasta</span>
            <input className="campo h-10 w-24" value={x.hasta_km} onChange={(e) => setT(t.map((y, j) => (j === i ? { ...y, hasta_km: e.target.value } : y)))} />
            <span className="text-carbon-500">km → Gs</span>
            <input className="campo h-10 w-32" value={x.precio_gs} onChange={(e) => setT(t.map((y, j) => (j === i ? { ...y, precio_gs: e.target.value } : y)))} />
            <button type="button" aria-label="Quitar" onClick={() => setT(t.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4 text-carbon-300" /></button>
          </div>
        ))}
        <button type="button" className="btn-secundario h-9 w-fit px-3 text-[13px]" onClick={() => setT([...t, { hasta_km: '', precio_gs: '' }])}><Plus className="h-4 w-4" /> Tramo</button>
      </div>
      <h3 className="pt-2 font-extrabold text-violeta">Categorías que se aceptan</h3>
      <p className="text-[13px] text-carbon-500">Alto valor, restringidos y prohibidos no se pueden habilitar hasta tener seguro y procedimiento.</p>
      <div className="flex flex-wrap gap-2">
        {c.map((x, i) => {
          const bloqueada = !['estandar', 'especial'].includes(x.clase);
          return (
            <button key={x.id} type="button" disabled={bloqueada} title={x.ejemplos}
              className={`chip ${x.habilitada ? 'chip-activo' : ''} ${bloqueada ? 'opacity-40' : ''}`}
              onClick={() => setC(c.map((y, j) => (j === i ? { ...y, habilitada: !y.habilitada } : y)))}>
              {x.nombre} · {CLASES[x.clase]}
            </button>
          );
        })}
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Tarifas y categorías guardadas.</Aviso>}
      <button type="button" className="btn-primario h-11 px-6" onClick={guardar} disabled={guardando}>{guardando ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Guardar tarifas'}</button>
    </section>
  );
}
