'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { docActual, type DocLogistica, type DocRequerido, type TipoVehiculo, type Vehiculo } from '@/lib/enviosPropios';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { SubirDocumento } from '@/components/enviosPropios/SubirDocumento';
import { FormVehiculo } from './FormVehiculo';

const EST = { pendiente: { n: 'En revisión', t: 'alerta' }, aprobado: { n: 'Aprobado', t: 'ok' }, rechazado: { n: 'Para corregir', t: 'error' } } as const;

export function Vehiculos({
  vehiculos,
  tipos,
  reqs,
  docs,
  usuarioId,
}: {
  vehiculos: Vehiculo[];
  tipos: TipoVehiculo[];
  reqs: DocRequerido[];
  docs: DocLogistica[];
  usuarioId: string;
}) {
  const [editando, setEditando] = useState<string | null>(vehiculos.length ? null : 'nuevo');
  const nombreTipo = (c: string) => tipos.find((t) => t.codigo === c)?.nombre ?? c;

  return (
    <section className="tarjeta space-y-3 p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-violeta">Tus vehículos</h2>
        {!editando && vehiculos.filter((v) => v.activo).length < 3 && (
          <button type="button" className="btn-secundario h-9 px-3 text-[13px]" onClick={() => setEditando('nuevo')}><Plus className="h-4 w-4" /> Agregar</button>
        )}
      </div>
      {editando === 'nuevo' && <FormVehiculo tipos={tipos} onListo={vehiculos.length ? () => setEditando(null) : undefined} />}
      {vehiculos.map((v) => (
        <div key={v.id} className="space-y-2 rounded-2xl border border-carbon/10 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2 text-sm">
            <div>
              <p className="font-bold text-violeta">{nombreTipo(v.tipo)} · {v.marca} {v.modelo} {v.anio ?? ''}</p>
              <p className="text-carbon-500">Matrícula {v.matricula}{v.color ? ` · ${v.color}` : ''}</p>
              {v.estado === 'rechazado' && v.motivo && <p className="text-[12px] font-semibold text-error">Corregir: {v.motivo}</p>}
            </div>
            <div className="flex items-center gap-2">
              <Etiqueta tono={EST[v.estado].t}>{EST[v.estado].n}</Etiqueta>
              {editando !== v.id && <button type="button" className="text-[13px] font-bold text-violeta" onClick={() => setEditando(v.id)}>Editar</button>}
            </div>
          </div>
          {editando === v.id && <FormVehiculo tipos={tipos} inicial={v} onListo={() => setEditando(null)} />}
          <div className="space-y-2">
            {reqs.map((r) => (
              <SubirDocumento key={r.tipo} req={r} actual={docActual(docs, r.tipo, v.id)} usuarioId={usuarioId} duenoId={v.id} />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
