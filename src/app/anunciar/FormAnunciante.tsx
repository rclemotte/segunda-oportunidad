'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { TIPOS_ANUNCIANTE, type Anunciante } from '@/lib/ads';
import { Aviso } from '@/components/ui/Aviso';
import { guardarAnunciante } from './actions';

export function FormAnunciante({
  inicial,
  esVendedor,
  esProveedor,
  sugerido,
}: {
  inicial: Anunciante | null;
  esVendedor: boolean;
  esProveedor: boolean;
  sugerido: { nombre: string; telefono: string; email: string };
}) {
  const router = useRouter();
  const tipos = TIPOS_ANUNCIANTE.filter((t) => t.externo || (t.id === 'vendedor' && esVendedor) || (t.id === 'mayorista' && esProveedor));
  const [d, setD] = useState({
    tipo: (inicial?.tipo ?? (esVendedor ? 'vendedor' : esProveedor ? 'mayorista' : 'comercio')) as string,
    nombre: inicial?.nombre ?? sugerido.nombre,
    razon_social: inicial?.razon_social ?? '',
    ruc: inicial?.ruc ?? '',
    representante: inicial?.representante ?? '',
    telefono: inicial?.telefono ?? sugerido.telefono,
    email: inicial?.email ?? sugerido.email,
    sitio_web: inicial?.sitio_web ?? '',
    rubro: inicial?.rubro ?? '',
    fact_razon_social: inicial?.fact_razon_social ?? '',
    fact_ruc: inicial?.fact_ruc ?? '',
    fact_email: inicial?.fact_email ?? '',
  });
  const [acepta, setAcepta] = useState(!!inicial);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const externo = TIPOS_ANUNCIANTE.find((t) => t.id === d.tipo)?.externo ?? true;
  const campo = (k: keyof typeof d) => ({
    value: d[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD({ ...d, [k]: e.target.value }),
  });

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setOk(false);
    setGuardando(true);
    const r = await guardarAnunciante(d, acepta);
    setGuardando(false);
    if (r.error) return setError(r.error);
    setOk(true);
    router.refresh();
  }

  return (
    <form onSubmit={enviar} className={inicial ? 'space-y-4' : 'tarjeta space-y-4 p-5'}>
      <label className="block max-w-sm">
        <span className="etiqueta-campo">¿Quién anuncia? *</span>
        <select className="campo" {...campo('tipo')}>
          {tipos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
      </label>
      {!externo && (
        <Aviso tipo="ok">Como ya {d.tipo === 'vendedor' ? 'vendés' : 'sos proveedor'} en Pasamanos, tu cuenta de anunciante queda aprobada al instante.</Aviso>
      )}
      {externo && (
        <Aviso tipo="info">No hace falta vender en Pasamanos para anunciar. Revisamos tu solicitud y te avisamos por email (normalmente en el día).</Aviso>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="etiqueta-campo">{externo ? 'Nombre comercial o marca *' : 'Nombre que se muestra *'}</span><input className="campo" required maxLength={80} {...campo('nombre')} /></label>
        <label><span className="etiqueta-campo">Celular (WhatsApp) *</span><input className="campo" required maxLength={30} inputMode="tel" {...campo('telefono')} /></label>
        <label><span className="etiqueta-campo">Email</span><input className="campo" type="email" maxLength={120} {...campo('email')} /></label>
        {externo && (
          <>
            <label><span className="etiqueta-campo">Razón social</span><input className="campo" maxLength={120} {...campo('razon_social')} /></label>
            <label><span className="etiqueta-campo">RUC *</span><input className="campo" required maxLength={20} placeholder="80012345-6" {...campo('ruc')} /></label>
            <label><span className="etiqueta-campo">Representante *</span><input className="campo" required maxLength={120} placeholder="Nombre y apellido" {...campo('representante')} /></label>
            <label><span className="etiqueta-campo">Rubro</span><input className="campo" maxLength={120} placeholder="Indumentaria, banca, seguros…" {...campo('rubro')} /></label>
            <label><span className="etiqueta-campo">Sitio web</span><input className="campo" maxLength={200} placeholder="https://" {...campo('sitio_web')} /></label>
          </>
        )}
      </div>

      <fieldset className="grid gap-3 rounded-2xl border border-carbon/10 p-4 sm:grid-cols-3">
        <legend className="px-1 text-[12px] font-bold text-carbon-500">Datos para el comprobante (opcional)</legend>
        <label><span className="etiqueta-campo">Razón social</span><input className="campo" maxLength={120} {...campo('fact_razon_social')} /></label>
        <label><span className="etiqueta-campo">RUC</span><input className="campo" maxLength={20} {...campo('fact_ruc')} /></label>
        <label><span className="etiqueta-campo">Email para comprobantes</span><input className="campo" type="email" maxLength={120} {...campo('fact_email')} /></label>
      </fieldset>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} />
        <span>
          Leí y acepto las <Link href="/anunciar/condiciones" target="_blank" className="font-bold text-violeta underline">condiciones de Pasamanos Ads</Link>.
        </span>
      </label>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Guardado.</Aviso>}
      <button className="btn-primario h-12 w-full sm:w-auto sm:px-8" disabled={guardando}>
        {guardando ? <Loader2 className="h-5 w-5 animate-spin" /> : inicial ? 'Guardar cambios' : externo ? 'Enviar solicitud' : 'Empezar a anunciar'}
      </button>
    </form>
  );
}
