'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { gs } from '@/lib/format';
import { horaPy, type CampanaFila } from '@/lib/multiplica';
import { CampoPct, Interruptor, Segmentos, useAccion } from '@/components/multiplica/Controles';
import { CAMPO_FECHA } from '@/components/multiplica/Piezas';
import { crearCampana, editarCampana } from '../../actions';

type PrendaMin = { id: string; titulo: string; precio: number };
type Tipo = CampanaFila['tipo'];

/** Oferta flash o liquidación por antigüedad (0036): crear una nueva o editar una que ya existe. La paga el vendedor. */
export function FormCampana({ prendas, editar, sugerido }: { prendas: PrendaMin[]; editar?: CampanaFila; sugerido: { tipo: Tipo; dias?: string; pct?: string } }) {
  const hoy = horaPy(new Date().toISOString()).slice(0, 10);
  const [tipo, setTipo] = useState<Tipo>(editar?.tipo ?? sugerido.tipo);
  const [nombre, setNombre] = useState(editar?.nombre ?? '');
  const [pct, setPct] = useState(editar ? String(Number(editar.pct)) : sugerido.pct ?? '20');
  const [desde, setDesde] = useState(editar?.desde ? horaPy(editar.desde) : `${hoy}T18:00`);
  const [hasta, setHasta] = useState(editar?.hasta ? horaPy(editar.hasta) : `${hoy}T22:00`);
  const [dias, setDias] = useState(editar?.dias_min ? String(editar.dias_min) : sugerido.dias ?? '60');
  const [todas, setTodas] = useState(!editar?.prendas?.length);
  const [elegidas, setElegidas] = useState<string[]>(editar?.prendas ?? []);
  const a = useAccion();
  // Prendas elegidas que ya no están a la venta: siguen en la promoción por si vuelven
  const fuera = elegidas.filter((id) => !prendas.some((p) => p.id === id)).length;

  const guardar = () => {
    const datos = { tipo, nombre, pct: Number(pct) || 0, desde, hasta, diasMin: Number(dias) || 0, prendas: todas ? [] : elegidas };
    a.correr(
      () => (editar ? editarCampana(editar.id, datos) : crearCampana(datos)),
      editar ? 'Guardamos los cambios.' : tipo === 'flash' ? 'Listo: programamos tu oferta flash.' : 'Listo: tu liquidación ya está activa.',
    );
  };

  return (
    <section className="tarjeta space-y-4 p-4 md:p-5">
      <p className="text-[13.5px] leading-snug text-carbon-500">
        {tipo === 'flash'
          ? 'Un % de descuento por unas horas, con cuenta regresiva en la publicación. Dura como máximo 7 días. Lo pagás vos.'
          : 'Un % de descuento automático para las prendas que llevan muchos días publicadas. Lo pagás vos.'}
      </p>
      {!editar && (
        <Segmentos etiqueta="Tipo de promoción" valor={tipo} onCambio={setTipo} opciones={[{ id: 'flash', nombre: 'Oferta flash' }, { id: 'liquidacion', nombre: 'Liquidación' }]} />
      )}
      <label className="block">
        <span className="etiqueta-campo">Nombre (opcional)</span>
        <input className="campo" value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} placeholder={tipo === 'flash' ? 'Oferta flash' : 'Liquidación'} />
      </label>
      <div className={`grid gap-3 ${tipo === 'liquidacion' ? 'grid-cols-[minmax(0,2fr)_minmax(0,3fr)]' : ''}`}>
        <CampoPct etiqueta="Descuento" valor={pct} onCambio={setPct} />
        {tipo === 'liquidacion' && (
          <label className="block min-w-0">
            <span className="etiqueta-campo">Publicadas hace más de</span>
            <span className="relative block">
              <input className="campo !pr-12" inputMode="numeric" value={dias} onChange={(e) => setDias(e.target.value.replace(/\D/g, '').slice(0, 4))} />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-carbon-500">días</span>
            </span>
          </label>
        )}
      </div>
      {tipo === 'flash' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block min-w-0">
            <span className="etiqueta-campo">Empieza</span>
            <input type="datetime-local" className={CAMPO_FECHA} value={desde} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label className="block min-w-0">
            <span className="etiqueta-campo">Termina</span>
            <input type="datetime-local" className={CAMPO_FECHA} value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </label>
        </div>
      ) : (
        <p className="-mt-2 text-[12.5px] leading-snug text-carbon-500">Queda encendida: cada prenda entra sola cuando cumple esos días.</p>
      )}

      <Interruptor titulo="Toda la tienda" texto={todas ? undefined : `${elegidas.length} ${elegidas.length === 1 ? 'prenda elegida' : 'prendas elegidas'}${fuera ? ` (${fuera} fuera de venta)` : ''}`} valor={todas} onCambio={setTodas} />
      {!todas && (
        <ul className="max-h-72 divide-y divide-violeta-100 overflow-y-auto rounded-2xl border border-violeta-100 px-3">
          {prendas.map((p) => (
            <li key={p.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-[13.5px]">
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-violeta"
                  checked={elegidas.includes(p.id)}
                  onChange={(e) => setElegidas((x) => (e.target.checked ? [...x, p.id] : x.filter((y) => y !== p.id)))}
                />
                <span className="min-w-0 flex-1 truncate font-semibold">{p.titulo}</span>
                <span className="shrink-0 text-carbon-500">{gs(p.precio)}</span>
              </label>
            </li>
          ))}
          {!prendas.length && <li className="py-3 text-[13.5px] text-carbon-500">No tenés prendas activas.</li>}
        </ul>
      )}
      {a.error && <Aviso tipo="error">{a.error}</Aviso>}
      {a.ok && <Aviso tipo="ok">{a.ok}</Aviso>}
      <button type="button" className="btn-primario w-full" disabled={a.pendiente || (!todas && !elegidas.length)} onClick={guardar}>
        {a.pendiente && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} {editar ? 'Guardar cambios' : tipo === 'flash' ? 'Programar oferta flash' : 'Activar liquidación'}
      </button>
      {editar && <Link href="/vender/multiplica/ofertas" className="flex h-11 items-center justify-center text-[14px] font-bold text-violeta">Crear una nueva</Link>}
    </section>
  );
}
