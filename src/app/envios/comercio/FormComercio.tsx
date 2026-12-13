'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { CATEGORIAS_ESTANDAR, VENDE_POR, VOLUMENES, type Comercio } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { PinUbicacion } from '@/components/enviosPropios/PinUbicacion';
import { guardarComercio } from '../actions';

function alternar(lista: string[], id: string) {
  return lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id];
}

export function FormComercio({ inicial, zonas }: { inicial: Comercio | null; zonas: string[] }) {
  const router = useRouter();
  const [d, setD] = useState({
    nombre: inicial?.nombre ?? '',
    razon_social: inicial?.razon_social ?? '',
    ruc: inicial?.ruc ?? '',
    representante: inicial?.representante ?? '',
    telefono: inicial?.telefono ?? '',
    email: inicial?.email ?? '',
    direccion: inicial?.direccion ?? '',
    ciudad: inicial?.ciudad ?? '',
    departamento: inicial?.departamento || zonas[0] || 'Central',
    referencia: inicial?.referencia ?? '',
    horarios_atencion: inicial?.horarios_atencion ?? '',
    horarios_retiro: inicial?.horarios_retiro ?? '',
    volumen_estimado: inicial?.volumen_estimado ?? '',
    fact_razon_social: inicial?.fact_razon_social ?? '',
    fact_ruc: inicial?.fact_ruc ?? '',
    fact_email: inicial?.fact_email ?? '',
  });
  const [lat, setLat] = useState<number | null>(inicial?.lat ?? null);
  const [lng, setLng] = useState<number | null>(inicial?.lng ?? null);
  const [categorias, setCategorias] = useState<string[]>(inicial?.categorias ?? []);
  const [vendePor, setVendePor] = useState<string[]>(inicial?.vende_por ?? []);
  const [acepta, setAcepta] = useState(!!inicial);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const campo = (k: keyof typeof d) => ({
    value: d[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD({ ...d, [k]: e.target.value }),
  });

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setOk(false);
    if (lat == null || lng == null) return setError('Marcá en el mapa dónde retiramos los paquetes.');
    if (!categorias.length) return setError('Elegí al menos una categoría de productos.');
    setGuardando(true);
    const r = await guardarComercio({ ...d, lat, lng, categorias, vende_por: vendePor }, acepta);
    setGuardando(false);
    if (r.error) return setError(r.error);
    setOk(true);
    router.refresh();
  }

  return (
    <form onSubmit={enviar} className={inicial ? 'space-y-4' : 'tarjeta space-y-4 p-5'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="etiqueta-campo">Nombre comercial *</span><input className="campo" required maxLength={80} {...campo('nombre')} /></label>
        <label><span className="etiqueta-campo">Razón social</span><input className="campo" maxLength={120} {...campo('razon_social')} /></label>
        <label><span className="etiqueta-campo">RUC (si tenés)</span><input className="campo" maxLength={20} placeholder="80012345-6" {...campo('ruc')} /></label>
        <label><span className="etiqueta-campo">Representante *</span><input className="campo" required maxLength={120} placeholder="Nombre y apellido" {...campo('representante')} /></label>
        <label><span className="etiqueta-campo">Celular (WhatsApp) *</span><input className="campo" required maxLength={30} inputMode="tel" {...campo('telefono')} /></label>
        <label><span className="etiqueta-campo">Email</span><input className="campo" type="email" maxLength={120} {...campo('email')} /></label>
      </div>

      <fieldset className="grid gap-3 rounded-2xl border border-carbon/10 p-4 sm:grid-cols-2">
        <legend className="px-1 text-[12px] font-bold text-carbon-500">Dónde retiramos los paquetes</legend>
        <label className="sm:col-span-2"><span className="etiqueta-campo">Dirección *</span><input className="campo" required maxLength={200} {...campo('direccion')} /></label>
        <label><span className="etiqueta-campo">Ciudad *</span><input className="campo" required maxLength={60} {...campo('ciudad')} /></label>
        <label>
          <span className="etiqueta-campo">Departamento *</span>
          <select className="campo" {...campo('departamento')}>{zonas.map((z) => <option key={z}>{z}</option>)}</select>
        </label>
        <label className="sm:col-span-2"><span className="etiqueta-campo">Referencia</span><input className="campo" maxLength={200} placeholder="Local con toldo verde, al lado de la farmacia…" {...campo('referencia')} /></label>
        <label><span className="etiqueta-campo">Horario de atención</span><input className="campo" maxLength={200} placeholder="Lunes a sábado de 8 a 18" {...campo('horarios_atencion')} /></label>
        <label><span className="etiqueta-campo">Horario para retirar paquetes *</span><input className="campo" required maxLength={200} placeholder="Lunes a viernes de 9 a 12" {...campo('horarios_retiro')} /></label>
        <div className="sm:col-span-2">
          <PinUbicacion lat={lat} lng={lng} onChange={(a, b) => { setLat(a); setLng(b); }} />
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-2xl border border-carbon/10 p-4">
        <legend className="px-1 text-[12px] font-bold text-carbon-500">Qué enviás</legend>
        <div>
          <span className="etiqueta-campo">Categorías de productos * (por ahora solo de bajo riesgo)</span>
          <div className="flex flex-wrap gap-2">
            {CATEGORIAS_ESTANDAR.map((c) => (
              <button type="button" key={c.id} onClick={() => setCategorias(alternar(categorias, c.id))} className={`chip ${categorias.includes(c.id) ? 'chip-activo' : ''}`}>{c.nombre}</button>
            ))}
          </div>
        </div>
        <div>
          <span className="etiqueta-campo">¿Dónde vendés?</span>
          <div className="flex flex-wrap gap-2">
            {VENDE_POR.map((c) => (
              <button type="button" key={c.id} onClick={() => setVendePor(alternar(vendePor, c.id))} className={`chip ${vendePor.includes(c.id) ? 'chip-activo' : ''}`}>{c.nombre}</button>
            ))}
          </div>
        </div>
        <label className="block max-w-xs">
          <span className="etiqueta-campo">Envíos estimados</span>
          <select className="campo" {...campo('volumen_estimado')}>
            <option value="">Elegí…</option>
            {VOLUMENES.map((v) => <option key={v}>{v}</option>)}
          </select>
        </label>
        <Aviso tipo="info">No aceptamos celulares, joyas, electrónica de valor, dinero, armas ni productos prohibidos mientras no tengamos seguro.</Aviso>
      </fieldset>

      <fieldset className="grid gap-3 rounded-2xl border border-carbon/10 p-4 sm:grid-cols-3">
        <legend className="px-1 text-[12px] font-bold text-carbon-500">Datos para la factura (opcional)</legend>
        <label><span className="etiqueta-campo">Razón social</span><input className="campo" maxLength={120} {...campo('fact_razon_social')} /></label>
        <label><span className="etiqueta-campo">RUC</span><input className="campo" maxLength={20} {...campo('fact_ruc')} /></label>
        <label><span className="etiqueta-campo">Email para facturas</span><input className="campo" type="email" maxLength={120} {...campo('fact_email')} /></label>
      </fieldset>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} />
        <span>
          Leí y acepto las <Link href="/envios/condiciones/comercio" target="_blank" className="font-bold text-violeta underline">condiciones de Pasamanos Envíos para comercios</Link> (borrador, en modo prueba).
        </span>
      </label>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Guardado. {inicial ? '' : 'Te avisamos cuando revisemos tu comercio.'}</Aviso>}
      <button className="btn-primario h-12 w-full sm:w-auto sm:px-8" disabled={guardando}>
        {guardando ? <Loader2 className="h-5 w-5 animate-spin" /> : inicial ? 'Guardar cambios' : 'Enviar solicitud'}
      </button>
    </form>
  );
}
