'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PUBLICOS, TIPOS_PRODUCTO } from '@/lib/financieras';
import { Aviso } from '@/components/ui/Aviso';
import { guardarProducto } from '../actions';

export type ProductoForm = {
  id: string; entidad_id: string; tipo: string; titulo: string; descripcion: string; requisitos: string; publico: string[];
  enlace_url: string; codigo_referido: string; param_referido: string; param_seguimiento: string; autorizado: boolean;
  remunerado: boolean; remuneracion: string; estado: string; desde: string | null; hasta: string | null; orden: number;
};

export function FormProducto({ entidades, inicial, entidadInicial }: { entidades: { id: string; nombre: string }[]; inicial?: ProductoForm; entidadInicial?: string }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [remunerado, setRemunerado] = useState(inicial?.remunerado ?? false);

  async function enviar(f: FormData) {
    setError('');
    setGuardando(true);
    const r = await guardarProducto(f);
    setGuardando(false);
    if (r.error) return setError(r.error);
    router.push('/admin/financieras/productos');
    router.refresh();
  }

  return (
    <form action={enviar} className="tarjeta max-w-3xl space-y-5 p-5">
      <h2 className="text-lg font-extrabold text-violeta">{inicial ? 'Editar producto' : 'Nuevo producto de una entidad'}</h2>
      {inicial && <input type="hidden" name="id" value={inicial.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Entidad">
          <select name="entidad_id" required defaultValue={inicial?.entidad_id ?? entidadInicial ?? ''} className="campo">
            <option value="" disabled>Elegí…</option>
            {entidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </select>
        </Campo>
        <Campo label="Tipo de producto">
          <select name="tipo" defaultValue={inicial?.tipo ?? 'credito_comercial'} className="campo">
            {Object.entries(TIPOS_PRODUCTO).map(([k, v]) => <option key={k} value={k}>{v.nombre}</option>)}
          </select>
        </Campo>
        <div className="sm:col-span-2">
          <Campo label="Título que ve el público"><input name="titulo" required defaultValue={inicial?.titulo} className="campo" placeholder="Crédito para tu negocio hasta 24 meses" /></Campo>
        </div>
      </div>
      <Campo label="Descripción"><textarea name="descripcion" rows={3} defaultValue={inicial?.descripcion} className="campo" placeholder="Qué ofrece, montos y plazos según la entidad" /></Campo>
      <Campo label="Requisitos"><textarea name="requisitos" rows={2} defaultValue={inicial?.requisitos} className="campo" placeholder="Cédula, RUC, antigüedad…" /></Campo>
      <div>
        <span className="etiqueta-campo">Para quién</span>
        <div className="flex flex-wrap gap-3 text-sm">
          {Object.entries(PUBLICOS).map(([k, v]) => (
            <label key={k} className="flex items-center gap-2">
              <input type="checkbox" name="publico" value={k} defaultChecked={(inicial?.publico ?? ['comerciantes']).includes(k)} className="h-4 w-4 accent-violeta" /> {v}
            </label>
          ))}
        </div>
        <p className="mt-1 text-[12px] text-carbon-500">Compradores: página Beneficios · Tiendas: Pasamanos Emprende · Proveedores: panel del proveedor.</p>
      </div>

      <fieldset className="space-y-3 rounded-2xl bg-lavanda/30 p-4">
        <legend className="px-1 text-sm font-extrabold text-violeta">Enlace oficial y referido</legend>
        <Campo label="Enlace oficial de la entidad (https://…)"><input name="enlace_url" defaultValue={inicial?.enlace_url} className="campo" placeholder="https://www.entidad.com.py/creditos" /></Campo>
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo label="Código de referido de Pasamanos"><input name="codigo_referido" defaultValue={inicial?.codigo_referido} className="campo" placeholder="PASAMANOS" /></Campo>
          <Campo label="Nombre del parámetro del código"><input name="param_referido" defaultValue={inicial?.param_referido} className="campo" placeholder="ref" /></Campo>
          <Campo label="Parámetro de seguimiento (opcional)"><input name="param_seguimiento" defaultValue={inicial?.param_seguimiento} className="campo" placeholder="subid" /></Campo>
        </div>
        <p className="text-[12px] text-carbon-500">
          Así queda el enlace: enlace?ref=PASAMANOS&amp;subid=PM123. El número PM123 es la derivación: si la entidad te informa cuáles se
          concretaron, las marcás como confirmadas. Usá solo los parámetros que la entidad te indicó.
        </p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="autorizado" defaultChecked={inicial?.autorizado} className="h-4 w-4 accent-violeta" />
          La entidad autorizó este enlace y este texto
        </label>
      </fieldset>

      <fieldset className="space-y-3 rounded-2xl bg-lavanda/30 p-4">
        <legend className="px-1 text-sm font-extrabold text-violeta">Interno</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="remunerado" checked={remunerado} onChange={(e) => setRemunerado(e.target.checked)} className="h-4 w-4 accent-violeta" />
          La entidad le paga a Pasamanos por cliente derivado
        </label>
        {remunerado && <Campo label="Cuánto paga"><input name="remuneracion" defaultValue={inicial?.remuneracion} className="campo" placeholder="Gs 20.000 por cuenta abierta" /></Campo>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo label="Desde"><input type="date" name="desde" defaultValue={inicial?.desde ?? ''} className="campo" /></Campo>
          <Campo label="Hasta"><input type="date" name="hasta" defaultValue={inicial?.hasta ?? ''} className="campo" /></Campo>
          <Campo label="Orden (menor primero)"><input name="orden" inputMode="numeric" defaultValue={inicial?.orden ?? 0} className="campo" /></Campo>
        </div>
      </fieldset>

      {!inicial && <p className="text-[12px] text-carbon-500">Se guarda como borrador. Lo publicás desde la lista cuando tenga enlace y autorización.</p>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button disabled={guardando} className="btn-primario w-full">{guardando ? 'Guardando…' : 'Guardar producto'}</button>
    </form>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="etiqueta-campo">{label}</span>
      {children}
    </label>
  );
}
