'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ImagePlus, Loader2 } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { urlFoto } from '@/lib/storage';
import { INTEGRACION, TARJETAS_COMUNES, TIPOS_ENTIDAD } from '@/lib/financieras';
import { Aviso } from '@/components/ui/Aviso';
import { guardarEntidad } from './actions';

export type EntidadForm = {
  id: string; nombre: string; tipo: string; logo_path: string | null; logo_autorizado: boolean; tarjetas: string[]; procesadoras: string[];
  convenio: string; condiciones: string; convenio_desde: string | null; convenio_hasta: string | null;
  costo_procesamiento_pct: number; costo_financiero_pct: number; acreditacion_dias: number;
  contacto_nombre: string; contacto_telefono: string; contacto_email: string; sitio_url: string; integracion: string; notas: string;
};

export function FormEntidad({ usuarioId, inicial }: { usuarioId: string; inicial?: EntidadForm }) {
  const router = useRouter();
  const [logo, setLogo] = useState(inicial?.logo_path ?? '');
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function subirLogo(lista: FileList | null) {
    const a = lista?.[0];
    if (!a) return;
    setSubiendo(true);
    setError('');
    const destino = `${usuarioId}/entidad-${idAleatorio()}.jpg`;
    const { error } = await crearClienteNavegador()
      .storage.from('prendas')
      .upload(destino, await comprimirImagen(a, 600, 0.9), { contentType: 'image/jpeg', cacheControl: '31536000' });
    setSubiendo(false);
    if (error) return setError('No pudimos subir el logo: ' + error.message);
    setLogo(destino);
  }

  async function enviar(f: FormData) {
    setError('');
    setGuardando(true);
    f.set('logo_path', logo);
    const r = await guardarEntidad(f);
    setGuardando(false);
    if (r.error) return setError(r.error);
    router.push('/admin/financieras');
    router.refresh();
  }

  return (
    <form action={enviar} className="tarjeta max-w-3xl space-y-5 p-5">
      <h2 className="text-lg font-extrabold text-violeta">{inicial ? `Editar ${inicial.nombre}` : 'Nueva entidad financiera'}</h2>
      {inicial && <input type="hidden" name="id" value={inicial.id} />}

      <div className="flex items-center gap-4">
        <label className="flex h-20 w-20 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-violeta/30 bg-lavanda/40 text-violeta">
          {subiendo ? (
            <Loader2 className="h-6 w-6 animate-spin" />
          ) : logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={urlFoto(logo)} alt="Logo" className="h-full w-full object-contain" />
          ) : (
            <ImagePlus className="h-6 w-6" />
          )}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => subirLogo(e.target.files)} />
        </label>
        <div className="space-y-1 text-sm">
          <p className="font-bold">Logotipo</p>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="logo_autorizado" defaultChecked={inicial?.logo_autorizado} className="h-4 w-4 accent-violeta" />
            La entidad autorizó usar su logo
          </label>
          <p className="text-[12px] text-carbon-500">Sin esa autorización el logo no se muestra al público (solo el nombre).</p>
          {logo && <button type="button" className="text-[12px] font-bold text-error" onClick={() => setLogo('')}>Quitar logo</button>}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Nombre comercial"><input name="nombre" required defaultValue={inicial?.nombre} className="campo" placeholder="Cooperativa Universitaria" /></Campo>
        <Campo label="Tipo de entidad">
          <select name="tipo" defaultValue={inicial?.tipo ?? 'banco'} className="campo">
            {Object.entries(TIPOS_ENTIDAD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
        <Campo label="Tarjetas habilitadas (separadas por coma)">
          <input name="tarjetas" defaultValue={inicial?.tarjetas.join(', ')} className="campo" list="tarjetas-comunes" placeholder="Visa, Mastercard, Cabal" />
          <datalist id="tarjetas-comunes">{TARJETAS_COMUNES.map((t) => <option key={t} value={t} />)}</datalist>
        </Campo>
        <Campo label="Procesadoras compatibles (separadas por coma)">
          <input name="procesadoras" defaultValue={inicial?.procesadoras.join(', ')} className="campo" placeholder="Bancard" />
        </Campo>
        <Campo label="Estado de la integración">
          <select name="integracion" defaultValue={inicial?.integracion ?? 'sin_contacto'} className="campo">
            {Object.entries(INTEGRACION).map(([k, v]) => <option key={k} value={k}>{v.nombre}</option>)}
          </select>
        </Campo>
        <Campo label="Enlace oficial (https://…)"><input name="sitio_url" defaultValue={inicial?.sitio_url} className="campo" placeholder="https://www.ejemplo.com.py" /></Campo>
      </div>

      <fieldset className="space-y-3 rounded-2xl bg-lavanda/30 p-4">
        <legend className="px-1 text-sm font-extrabold text-violeta">Convenio y costos (interno)</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo label="Convenio desde"><input type="date" name="convenio_desde" defaultValue={inicial?.convenio_desde ?? ''} className="campo" /></Campo>
          <Campo label="Convenio hasta"><input type="date" name="convenio_hasta" defaultValue={inicial?.convenio_hasta ?? ''} className="campo" /></Campo>
          <Campo label="Plazo de acreditación (días)"><input name="acreditacion_dias" inputMode="numeric" defaultValue={inicial?.acreditacion_dias ?? 0} className="campo" /></Campo>
          <Campo label="Costo de procesamiento (%)"><input name="costo_procesamiento_pct" inputMode="decimal" defaultValue={inicial?.costo_procesamiento_pct ?? 0} className="campo" /></Campo>
          <Campo label="Costo financiero (%)"><input name="costo_financiero_pct" inputMode="decimal" defaultValue={inicial?.costo_financiero_pct ?? 0} className="campo" /></Campo>
        </div>
        <Campo label="Convenios vigentes"><textarea name="convenio" rows={2} defaultValue={inicial?.convenio} className="campo" placeholder="Qué firmamos, número de contrato, etc." /></Campo>
        <Campo label="Condiciones comerciales"><textarea name="condiciones" rows={2} defaultValue={inicial?.condiciones} className="campo" /></Campo>
      </fieldset>

      <fieldset className="space-y-3 rounded-2xl bg-lavanda/30 p-4">
        <legend className="px-1 text-sm font-extrabold text-violeta">Contacto comercial (interno)</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo label="Nombre"><input name="contacto_nombre" defaultValue={inicial?.contacto_nombre} className="campo" /></Campo>
          <Campo label="Teléfono"><input name="contacto_telefono" defaultValue={inicial?.contacto_telefono} className="campo" /></Campo>
          <Campo label="Email"><input name="contacto_email" type="email" defaultValue={inicial?.contacto_email} className="campo" /></Campo>
        </div>
        <Campo label="Notas"><textarea name="notas" rows={2} defaultValue={inicial?.notas} className="campo" /></Campo>
      </fieldset>

      {error && <Aviso tipo="error">{error}</Aviso>}
      <button disabled={guardando || subiendo} className="btn-primario w-full">{guardando ? 'Guardando…' : 'Guardar entidad'}</button>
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
