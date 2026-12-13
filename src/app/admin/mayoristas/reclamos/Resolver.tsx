'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { gs } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { resolverReclamoLote } from '../actions';

const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;

/** Resolver un reclamo de lote: qué se hizo, qué cobra el proveedor y qué se le devuelve al comprador. */
export function Resolver({ id, montoProveedor, totalComprador, sugerido, puedeCancelar }: {
  id: string; montoProveedor: number; totalComprador: number; sugerido: number; puedeCancelar: boolean;
}) {
  const router = useRouter();
  const [resolucion, setResolucion] = useState('');
  const [pago, setPago] = useState<'pagar' | 'descontar' | 'no_pagar'>(sugerido ? 'descontar' : 'pagar');
  const [descuento, setDescuento] = useState(sugerido ? String(sugerido) : '');
  const [compensacion, setCompensacion] = useState('');
  const [cancelar, setCancelar] = useState(false);
  const [error, setError] = useState('');
  const [p, start] = useTransition();

  const enviar = (estado: string) => start(async () => {
    setError('');
    const r = await resolverReclamoLote({
      id, estado, resolucion,
      pago: estado === 'en_gestion' ? '' : estado === 'descartada' ? 'pagar' : cancelar ? 'no_pagar' : pago,
      descuento: estado === 'resuelta' && !cancelar && pago === 'descontar' ? num(descuento) : 0,
      compensacion: estado === 'resuelta' && !cancelar ? num(compensacion) : 0,
      cancelar: estado === 'resuelta' && cancelar,
    });
    if (r.error) return setError(r.error);
    router.refresh();
  });

  return (
    <div className="space-y-3 rounded-2xl bg-fondo p-3">
      <label className="block"><span className="etiqueta-campo">Qué se hizo / qué se acordó</span>
        <textarea className="campo min-h-[70px]" maxLength={800} value={resolucion} onChange={(e) => setResolucion(e.target.value)}
          placeholder="Ej.: faltaron 3 buzos; se le devuelve al comprador la parte proporcional y se le descuenta al proveedor." />
      </label>
      {puedeCancelar && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={cancelar} onChange={(e) => setCancelar(e.target.checked)} />
          <span>Cancelar el pedido y devolverle todo al comprador ({gs(totalComprador)}). El proveedor no cobra.</span>
        </label>
      )}
      {!cancelar && (
        <div className="grid gap-3 sm:grid-cols-3">
          <label><span className="etiqueta-campo">Pago al proveedor ({gs(montoProveedor)})</span>
            <select className="campo" value={pago} onChange={(e) => setPago(e.target.value as typeof pago)}>
              <option value="pagar">Pagarle completo</option>
              <option value="descontar">Descontarle una parte</option>
              <option value="no_pagar">No pagarle</option>
            </select>
          </label>
          {pago === 'descontar' && (
            <label><span className="etiqueta-campo">Descuento al proveedor (Gs)</span>
              <input className="campo" inputMode="numeric" value={descuento} onChange={(e) => setDescuento(e.target.value.replace(/\D/g, ''))} />
            </label>
          )}
          <label><span className="etiqueta-campo">Devolución al comprador (Gs)</span>
            <input className="campo" inputMode="numeric" placeholder="0" value={compensacion} onChange={(e) => setCompensacion(e.target.value.replace(/\D/g, ''))} />
          </label>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="btn-acento h-10 px-4 text-sm" disabled={p} onClick={() => enviar('resuelta')}>{p && <Loader2 className="h-4 w-4 animate-spin" />} Resolver</button>
        <button className="btn-secundario h-10 px-4 text-sm" disabled={p} onClick={() => enviar('en_gestion')}>Marcar en gestión</button>
        <button className="btn-secundario h-10 px-4 text-sm text-error" disabled={p} onClick={() => enviar('descartada')}>Descartar</button>
      </div>
      <p className="text-[12px] text-carbon-500">La devolución al comprador la transferís vos; acá queda anotada y se le avisa. Al descartar, el proveedor cobra completo.</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
