'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { FileText, Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { emitirFactura } from '@/app/vender/facturacion/actions';

export function FormFactura({ ventaId, ruc: rucInicial, nombre: nombreInicial }: { ventaId: string; ruc: string; nombre: string }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [ruc, setRuc] = useState(rucInicial);
  const [nombre, setNombre] = useState(nombreInicial);
  const [direccion, setDireccion] = useState('');
  const [condicion, setCondicion] = useState('contado');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();

  if (!abierto) {
    return (
      <button type="button" className="btn-primario h-11 flex-1" onClick={() => setAbierto(true)}>
        <FileText className="h-4 w-4" /> Hacer factura
      </button>
    );
  }

  return (
    <section className="tarjeta w-full space-y-3 p-4">
      <h2 className="font-extrabold text-violeta">Factura</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className="etiqueta-campo">RUC o CI (vacío = sin nombre)</span>
          <input className="campo" value={ruc} maxLength={14} onChange={(e) => setRuc(e.target.value)} placeholder="80012345-6" />
        </label>
        <label>
          <span className="etiqueta-campo">Nombre o razón social</span>
          <input className="campo" value={nombre} maxLength={120} onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label>
          <span className="etiqueta-campo">Dirección (opcional)</span>
          <input className="campo" value={direccion} maxLength={200} onChange={(e) => setDireccion(e.target.value)} />
        </label>
        <label>
          <span className="etiqueta-campo">Condición</span>
          <select className="campo" value={condicion} onChange={(e) => setCondicion(e.target.value)}>
            <option value="contado">Contado</option>
            <option value="credito">Crédito</option>
          </select>
        </label>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-lima h-11 flex-1"
          disabled={pendiente}
          onClick={() =>
            start(async () => {
              setError('');
              const r = await emitirFactura({ ventaId, ruc, razonSocial: nombre, direccion, condicion });
              if (r.error || !r.id) return setError(r.error ?? 'No pudimos emitir la factura');
              router.push(`/vender/facturas/${r.id}?nueva=1`);
            })
          }
        >
          {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Emitir factura
        </button>
        <button type="button" className="btn-secundario h-11 px-4" onClick={() => setAbierto(false)}>Cancelar</button>
      </div>
    </section>
  );
}
