'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { ajustarStockLote } from '../../actions';

type Item = { id: string; sku: string | null; marca: string | null; modelo: string | null; talle: string | null; color: string | null; cantidad: number; reservada: number; vendida: number };

/** El admin corrige el stock real (recuento, faltante del proveedor): queda registrado como diferencia. */
export function AjusteStock({ loteId, items, agrupado, total }: { loteId: string; items: Item[]; agrupado: boolean; total: number }) {
  const router = useRouter();
  const [item, setItem] = useState(agrupado ? '' : items[0]?.id ?? '');
  const actual = agrupado ? total : items.find((i) => i.id === item)?.cantidad ?? 0;
  const [cantidad, setCantidad] = useState('');
  const [motivo, setMotivo] = useState('');
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; t: string } | null>(null);
  const [p, start] = useTransition();
  if (!agrupado && !items.length) return null;
  return (
    <details className="tarjeta p-4 text-sm">
      <summary className="cursor-pointer font-bold text-violeta">Ajustar stock (recuento o faltante)</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end">
        {agrupado ? (
          <p className="text-carbon-500">Lote agrupado: hoy tiene <b>{total}</b> unidades.</p>
        ) : (
          <label><span className="etiqueta-campo">Ítem</span>
            <select className="campo" value={item} onChange={(e) => setItem(e.target.value)}>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {[i.sku, i.marca, i.modelo, i.talle, i.color].filter(Boolean).join(' · ')} — {i.cantidad} u.
                </option>
              ))}
            </select>
          </label>
        )}
        <label><span className="etiqueta-campo">Cantidad real</span>
          <input className="campo" inputMode="numeric" placeholder={String(actual)} value={cantidad} onChange={(e) => setCantidad(e.target.value.replace(/\D/g, ''))} />
        </label>
        <label><span className="etiqueta-campo">Motivo</span>
          <input className="campo" maxLength={300} placeholder="Recuento en depósito, faltante informado…" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </label>
        <button className="btn-primario h-11 px-4 text-sm" disabled={p || !cantidad} onClick={() => start(async () => {
          const r = await ajustarStockLote(loteId, item, cantidad, motivo);
          setMsg(r.error ? { tipo: 'error', t: r.error } : { tipo: 'ok', t: 'Stock ajustado. Quedó registrado en Reclamos y diferencias.' });
          if (!r.error) { setCantidad(''); setMotivo(''); }
          router.refresh();
        })}>{p && <Loader2 className="h-4 w-4 animate-spin" />} Guardar</button>
      </div>
      {msg && <div className="mt-3"><Aviso tipo={msg.tipo}>{msg.t}</Aviso></div>}
    </details>
  );
}
