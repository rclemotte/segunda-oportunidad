'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { DEPARTAMENTOS } from '@/lib/catalogo';
import type { Proveedor } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { solicitarProveedor } from './actions';

export function FormProveedor({ inicial, textoBoton = 'Enviar solicitud' }: { inicial?: Proveedor | null; textoBoton?: string }) {
  const router = useRouter();
  const [d, setD] = useState({
    nombre: inicial?.nombre ?? '',
    razonSocial: inicial?.razon_social ?? '',
    ruc: inicial?.ruc ?? '',
    telefono: inicial?.telefono ?? '',
    email: inicial?.email ?? '',
    rubro: inicial?.rubro ?? '',
    depDireccion: inicial?.deposito_direccion ?? '',
    depCiudad: inicial?.deposito_ciudad ?? '',
    depDepartamento: inicial?.deposito_departamento ?? 'Central',
    depReferencia: inicial?.deposito_referencia ?? '',
  });
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const campo = (k: keyof typeof d) => ({ value: d[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD({ ...d, [k]: e.target.value }) });

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setOk(false);
    setGuardando(true);
    const r = await solicitarProveedor(d);
    setGuardando(false);
    if (r.error) return setError(r.error);
    setOk(true);
    router.refresh();
  }

  return (
    <form onSubmit={enviar} className="tarjeta space-y-4 p-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className="etiqueta-campo">Nombre comercial *</span>
          <input className="campo" required maxLength={80} {...campo('nombre')} />
        </label>
        <label>
          <span className="etiqueta-campo">Razón social</span>
          <input className="campo" maxLength={120} {...campo('razonSocial')} />
        </label>
        <label>
          <span className="etiqueta-campo">RUC *</span>
          <input className="campo" required maxLength={20} placeholder="80012345-6" {...campo('ruc')} />
        </label>
        <label>
          <span className="etiqueta-campo">Celular (WhatsApp) *</span>
          <input className="campo" required maxLength={30} inputMode="tel" {...campo('telefono')} />
        </label>
        <label>
          <span className="etiqueta-campo">Email de contacto</span>
          <input className="campo" type="email" maxLength={120} {...campo('email')} />
        </label>
        <label>
          <span className="etiqueta-campo">¿Qué sos?</span>
          <input className="campo" maxLength={120} placeholder="Importador, distribuidor, fábrica, tienda…" {...campo('rubro')} />
        </label>
      </div>
      <fieldset className="grid gap-3 rounded-2xl border border-carbon/10 p-4 sm:grid-cols-2">
        <legend className="px-1 text-[12px] font-bold text-carbon-500">Depósito (de donde se retiran los paquetes)</legend>
        <label className="sm:col-span-2">
          <span className="etiqueta-campo">Dirección *</span>
          <input className="campo" required maxLength={200} {...campo('depDireccion')} />
        </label>
        <label>
          <span className="etiqueta-campo">Ciudad *</span>
          <input className="campo" required maxLength={60} {...campo('depCiudad')} />
        </label>
        <label>
          <span className="etiqueta-campo">Departamento</span>
          <select className="campo" {...campo('depDepartamento')}>
            {DEPARTAMENTOS.map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <label className="sm:col-span-2">
          <span className="etiqueta-campo">Referencia</span>
          <input className="campo" maxLength={200} placeholder="Portón negro, al lado de…" {...campo('depReferencia')} />
        </label>
        <p className="text-[12px] text-carbon-500 sm:col-span-2">
          La dirección es solo para la transportadora. Los compradores no ven tus datos ni pueden retirar en tu depósito.
        </p>
      </fieldset>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Datos guardados.</Aviso>}
      <button className="btn-acento h-12 w-full sm:w-auto sm:px-8" disabled={guardando}>
        {guardando && <Loader2 className="h-5 w-5 animate-spin" />} {textoBoton}
      </button>
    </form>
  );
}
