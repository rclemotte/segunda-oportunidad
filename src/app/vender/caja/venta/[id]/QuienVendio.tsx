'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { asignarEmpleado } from '../../actions';

/** Cambiar quién hizo la venta después de registrarla */
export function QuienVendio({ ventaId, empleados, actual }: { ventaId: string; empleados: { id: string; nombre: string }[]; actual: string | null }) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  return (
    <label className="tarjeta mb-3 flex min-h-[52px] items-center gap-3 px-4 print:hidden">
      <span className="flex-1 text-[14px] font-bold text-tinta">Vendió</span>
      <select
        className="h-11 max-w-[60%] bg-transparent text-right text-[16px] text-violeta outline-none"
        value={actual ?? ''}
        disabled={pendiente}
        onChange={(e) => {
          const id = e.target.value || null;
          start(async () => {
            const r = await asignarEmpleado(ventaId, id);
            if (r.error) alert(r.error);
            router.refresh();
          });
        }}
      >
        <option value="">Yo</option>
        {empleados.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
      </select>
    </label>
  );
}
