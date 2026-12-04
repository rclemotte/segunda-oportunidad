'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Pencil, Plus } from 'lucide-react';
import type { DatosFiscales, Talonario } from '@/lib/facturacion';
import { fechaCorta } from '@/lib/facturacion';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { guardarDatosFiscales, guardarTalonario } from './actions';

const DATOS_VACIOS: DatosFiscales = { razon_social: '', ruc: '', nombre_fantasia: '', actividad: '', direccion: '', telefono: '', email: '' };
const hoy = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

type FormTal = {
  id: string | null;
  sucursalId: string;
  tipo: string;
  timbrado: string;
  vigenciaDesde: string;
  vigenciaHasta: string;
  establecimiento: string;
  punto: string;
  numeroDesde: string;
  numeroHasta: string;
  proximo: string;
  activo: boolean;
};

export function ConfigFacturacion({
  datos,
  talonarios,
  lugares,
}: {
  datos: DatosFiscales | null;
  talonarios: Talonario[];
  lugares: { id: string; nombre: string }[];
}) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [d, setD] = useState<DatosFiscales>(datos ?? DATOS_VACIOS);
  const [t, setT] = useState<FormTal | null>(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const nombreLugar = (id: string | null) => lugares.find((l) => l.id === (id ?? ''))?.nombre ?? '—';

  const correr = (fn: () => Promise<{ error?: string }>, msg: string, despues?: () => void) =>
    start(async () => {
      setError('');
      setOk('');
      const r = await fn();
      if (r.error) return setError(r.error);
      setOk(msg);
      despues?.();
      router.refresh();
    });

  const campo = (k: keyof DatosFiscales, ph: string, max: number, clase = '') => (
    <label className={clase}>
      <span className="etiqueta-campo">{ph}</span>
      <input className="campo" maxLength={max} value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} />
    </label>
  );

  const editar = (x: Talonario | null) =>
    setT(
      x
        ? {
            id: x.id,
            sucursalId: x.sucursal_id ?? '',
            tipo: x.tipo,
            timbrado: x.timbrado,
            vigenciaDesde: x.vigencia_desde,
            vigenciaHasta: x.vigencia_hasta,
            establecimiento: x.establecimiento,
            punto: x.punto_expedicion,
            numeroDesde: String(x.numero_desde),
            numeroHasta: String(x.numero_hasta),
            proximo: String(x.proximo),
            activo: x.activo,
          }
        : { id: null, sucursalId: '', tipo: 'preimpreso', timbrado: '', vigenciaDesde: hoy(), vigenciaHasta: '', establecimiento: '001', punto: '001', numeroDesde: '1', numeroHasta: '50', proximo: '1', activo: true },
    );

  return (
    <div className="space-y-6">
      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">{ok}</Aviso>}

      <section className="tarjeta space-y-3 p-5">
        <h2 className="font-extrabold text-violeta">Datos fiscales</h2>
        <p className="text-[13px] text-carbon-500">Salen en el encabezado de tus facturas. Son privados: no los ve nadie más.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {campo('razon_social', 'Razón social o nombre', 120)}
          {campo('ruc', 'RUC (ej. 80012345-6)', 12)}
          {campo('nombre_fantasia', 'Nombre de fantasía (opcional)', 80)}
          {campo('actividad', 'Actividad económica (ej. Venta de prendas de vestir)', 120)}
          {campo('direccion', 'Dirección', 200)}
          {campo('telefono', 'Teléfono', 30)}
          {campo('email', 'Email (opcional)', 120)}
        </div>
        <button className="btn-primario h-11 px-6" disabled={pendiente} onClick={() => correr(() => guardarDatosFiscales(d), 'Datos fiscales guardados')}>
          {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Guardar datos
        </button>
      </section>

      <section className="tarjeta space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-extrabold text-violeta">Talonarios</h2>
          {!t && <button className="btn-secundario h-10 px-4 text-sm" onClick={() => editar(null)}><Plus className="h-4 w-4" /> Cargar talonario</button>}
        </div>
        <p className="text-[13px] text-carbon-500">Uno activo por lugar. El número de factura es establecimiento-punto-número, por ejemplo 001-001-0000123.</p>

        {talonarios.length > 0 && (
          <ul className="divide-y divide-carbon/5 text-sm">
            {talonarios.map((x) => {
              const vencido = x.vigencia_hasta < hoy();
              const agotado = x.proximo > x.numero_hasta;
              return (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="font-bold">
                      Timbrado {x.timbrado} · {x.establecimiento}-{x.punto_expedicion} · {nombreLugar(x.sucursal_id)}
                    </p>
                    <p className="text-[12px] text-carbon-500">
                      {x.tipo === 'preimpreso' ? 'Preimpreso' : 'Autoimpresor'} · vigente del {fechaCorta(x.vigencia_desde)} al {fechaCorta(x.vigencia_hasta)} · números {x.numero_desde} a{' '}
                      {x.numero_hasta} · próximo <b>{x.proximo}</b>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {vencido ? <Etiqueta tono="error">Vencido</Etiqueta> : agotado ? <Etiqueta tono="error">Agotado</Etiqueta> : x.activo ? <Etiqueta tono="ok">Activo</Etiqueta> : <Etiqueta tono="gris">Inactivo</Etiqueta>}
                    <button className="text-violeta" onClick={() => editar(x)} aria-label="Editar"><Pencil className="h-4 w-4" /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {t && (
          <div className="space-y-3 rounded-2xl bg-fondo p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <label>
                <span className="etiqueta-campo">Tipo</span>
                <select className="campo" value={t.tipo} onChange={(e) => setT({ ...t, tipo: e.target.value })}>
                  <option value="preimpreso">Factura preimpresa (talonario de imprenta)</option>
                  <option value="autoimpresor">Autoimpresor (la imprimo yo)</option>
                </select>
              </label>
              <label>
                <span className="etiqueta-campo">Lugar</span>
                <select className="campo" value={t.sucursalId} onChange={(e) => setT({ ...t, sucursalId: e.target.value })}>
                  {lugares.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
                </select>
              </label>
              <label>
                <span className="etiqueta-campo">Timbrado (8 números)</span>
                <input className="campo" inputMode="numeric" maxLength={8} value={t.timbrado} onChange={(e) => setT({ ...t, timbrado: e.target.value.replace(/\D/g, '') })} />
              </label>
              <label>
                <span className="etiqueta-campo">Vigente desde</span>
                <input type="date" className="campo" value={t.vigenciaDesde} onChange={(e) => setT({ ...t, vigenciaDesde: e.target.value })} />
              </label>
              <label>
                <span className="etiqueta-campo">Vigente hasta</span>
                <input type="date" className="campo" value={t.vigenciaHasta} onChange={(e) => setT({ ...t, vigenciaHasta: e.target.value })} />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label>
                  <span className="etiqueta-campo">Establec.</span>
                  <input className="campo" inputMode="numeric" maxLength={3} value={t.establecimiento} onChange={(e) => setT({ ...t, establecimiento: e.target.value.replace(/\D/g, '') })} />
                </label>
                <label>
                  <span className="etiqueta-campo">Punto exp.</span>
                  <input className="campo" inputMode="numeric" maxLength={3} value={t.punto} onChange={(e) => setT({ ...t, punto: e.target.value.replace(/\D/g, '') })} />
                </label>
              </div>
              <label>
                <span className="etiqueta-campo">Número desde</span>
                <input className="campo" inputMode="numeric" value={t.numeroDesde} onChange={(e) => setT({ ...t, numeroDesde: e.target.value.replace(/\D/g, '') })} />
              </label>
              <label>
                <span className="etiqueta-campo">Número hasta</span>
                <input className="campo" inputMode="numeric" value={t.numeroHasta} onChange={(e) => setT({ ...t, numeroHasta: e.target.value.replace(/\D/g, '') })} />
              </label>
              <label>
                <span className="etiqueta-campo">Próximo número a usar</span>
                <input className="campo" inputMode="numeric" value={t.proximo} onChange={(e) => setT({ ...t, proximo: e.target.value.replace(/\D/g, '') })} />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={t.activo} onChange={(e) => setT({ ...t, activo: e.target.checked })} /> Activo (reemplaza al talonario activo de ese lugar)
            </label>
            <div className="flex gap-2">
              <button
                className="btn-primario h-11 px-6"
                disabled={pendiente}
                onClick={() =>
                  correr(
                    () =>
                      guardarTalonario({
                        ...t,
                        sucursalId: t.sucursalId || null,
                        numeroDesde: Number(t.numeroDesde) || 1,
                        numeroHasta: Number(t.numeroHasta) || 1,
                        proximo: Number(t.proximo) || 1,
                      }),
                    'Talonario guardado',
                    () => setT(null),
                  )
                }
              >
                {pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Guardar talonario
              </button>
              <button className="btn-secundario h-11 px-5" onClick={() => setT(null)}>Cancelar</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
