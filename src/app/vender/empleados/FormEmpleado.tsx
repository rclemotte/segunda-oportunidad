'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Pencil, Plus } from 'lucide-react';
import type { Empleado } from '@/lib/gastos';
import { Aviso } from '@/components/ui/Aviso';
import { CampoGs } from '@/components/ui/CampoGs';
import { Hoja } from '@/components/ui/Hoja';
import { Chips } from '@/components/ui/Selectores';
import { guardarEmpleado } from '../gastos/actions';

export function BotonEmpleado({ empleado }: { empleado?: Empleado }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button type="button" className={empleado ? 'btn-secundario w-full' : 'btn w-full bg-lima text-violeta-800 hover:bg-lima-600'} onClick={() => setAbierta(true)}>
        {empleado ? <Pencil className="h-4 w-4" /> : <Plus className="h-5 w-5" strokeWidth={3} />} {empleado ? 'Editar' : 'Agregar empleado'}
      </button>
      <Hoja titulo={empleado ? 'Editar empleado' : 'Nuevo empleado'} abierta={abierta} cerrar={() => setAbierta(false)}>
        <FormEmpleado empleado={empleado} listo={() => setAbierta(false)} />
      </Hoja>
    </>
  );
}

function FormEmpleado({ empleado: e, listo }: { empleado?: Empleado; listo: () => void }) {
  const router = useRouter();
  const [d, setD] = useState({ nombre: e?.nombre ?? '', cargo: e?.cargo ?? '', telefono: e?.telefono ?? '', sueldo: e?.sueldo_gs ?? 0, comision: e?.comision_pct ? String(e.comision_pct).replace('.', ',') : '', diaPago: String(e?.dia_pago ?? 31), ingreso: e?.ingreso ?? '', activo: e?.activo ?? true, notas: e?.notas ?? '' });
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const poner = (c: Partial<typeof d>) => setD((x) => ({ ...x, ...c }));
  const guardar = () =>
    start(async () => {
      if (!d.nombre.trim()) return setError('Escribí el nombre.');
      const r = await guardarEmpleado(e?.id ?? null, { ...d, comision: Number(d.comision.replace(',', '.')) || 0, diaPago: Number(d.diaPago) });
      if (r.error) return setError(r.error);
      listo();
      router.refresh();
    });
  return (
    <div className="space-y-3">
      <label className="block"><span className="etiqueta-campo">Nombre</span><input className="campo text-[16px]" value={d.nombre} maxLength={80} onChange={(x) => poner({ nombre: x.target.value })} /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0"><span className="etiqueta-campo">Puesto</span><input className="campo min-w-0 text-[16px]" value={d.cargo} maxLength={60} onChange={(x) => poner({ cargo: x.target.value })} placeholder="Ventas" /></label>
        <label className="min-w-0"><span className="etiqueta-campo">Celular</span><input className="campo min-w-0 text-[16px]" inputMode="tel" value={d.telefono} maxLength={30} onChange={(x) => poner({ telefono: x.target.value })} /></label>
      </div>
      <div className="grid grid-cols-[1.5fr_1fr] gap-2">
        <label className="min-w-0"><span className="etiqueta-campo">Sueldo mensual (Gs.)</span><CampoGs valor={d.sueldo} cambiar={(sueldo) => poner({ sueldo })} className="campo min-w-0 text-[16px]" /></label>
        <label className="min-w-0"><span className="etiqueta-campo">Comisión (%)</span><input className="campo min-w-0 text-[16px]" inputMode="decimal" value={d.comision} onChange={(x) => poner({ comision: x.target.value.replace(/[^\d.,]/g, '').slice(0, 5) })} placeholder="0" /></label>
      </div>
      <p className="text-[12px] text-carbon-500">La comisión es sobre el total de cada venta que le asignes.</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0"><span className="etiqueta-campo">Día de pago</span>
          <select className="campo min-w-0 text-[16px]" value={d.diaPago} onChange={(x) => poner({ diaPago: x.target.value })}>
            {Array.from({ length: 30 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
            <option value={31}>Fin de mes</option>
          </select>
        </label>
        <label className="min-w-0"><span className="etiqueta-campo">Empezó el</span><input type="date" className="campo min-w-0 px-3 text-[16px]" value={d.ingreso} onChange={(x) => poner({ ingreso: x.target.value })} /></label>
      </div>
      <p className="text-[12px] text-carbon-500">Si empezó este mes, el primer sueldo se calcula por los días trabajados.</p>
      {e && <div><span className="etiqueta-campo -mb-1">¿Sigue trabajando?</span><Chips etiqueta="Sigue trabajando" opciones={[{ v: 'si', label: 'Sí' }, { v: 'no', label: 'Ya no' }]} valor={d.activo ? 'si' : 'no'} elegir={(v) => poner({ activo: v === 'si' })} /></div>}
      <label className="block"><span className="etiqueta-campo">Notas (opcional)</span><textarea className="campo h-20 py-3 text-[16px]" value={d.notas} maxLength={1000} onChange={(x) => poner({ notas: x.target.value })} /></label>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="button" className="btn-primario w-full" onClick={guardar} disabled={pendiente}>{pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Guardar</button>
    </div>
  );
}
