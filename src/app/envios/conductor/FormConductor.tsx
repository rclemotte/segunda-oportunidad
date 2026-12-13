'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { DEPARTAMENTOS } from '@/lib/catalogo';
import { BANCOS, type Conductor } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { guardarConductor } from '../actions';

export function FormConductor({ inicial, emailCuenta }: { inicial: Conductor | null; emailCuenta: string }) {
  const router = useRouter();
  const [d, setD] = useState({
    nombre: inicial?.nombre ?? '',
    apellido: inicial?.apellido ?? '',
    cedula: inicial?.cedula ?? '',
    fecha_nacimiento: inicial?.fecha_nacimiento ?? '',
    telefono: inicial?.telefono ?? '',
    email: inicial?.email || emailCuenta,
    domicilio: inicial?.domicilio ?? '',
    ciudad: inicial?.ciudad ?? '',
    departamento: inicial?.departamento || 'Central',
    banco: inicial?.banco ?? '',
    cuenta_numero: inicial?.cuenta_numero ?? '',
    cuenta_titular: inicial?.cuenta_titular ?? '',
    cuenta_ci: inicial?.cuenta_ci ?? '',
    referencias: inicial?.referencias ?? '',
  });
  const [acepta, setAcepta] = useState(!!inicial);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const bloqueadaCi = inicial?.estado === 'aprobado';
  const campo = (k: keyof typeof d) => ({
    value: d[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setD({ ...d, [k]: e.target.value }),
  });

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setOk(false);
    setGuardando(true);
    const r = await guardarConductor(d, acepta);
    setGuardando(false);
    if (r.error) return setError(r.error);
    setOk(true);
    router.refresh();
  }

  return (
    <form onSubmit={enviar} className={inicial ? 'space-y-4' : 'tarjeta space-y-4 p-5'}>
      {!inicial && <h2 className="text-lg font-extrabold text-violeta">Tus datos</h2>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="etiqueta-campo">Nombre *</span><input className="campo" required maxLength={60} {...campo('nombre')} /></label>
        <label><span className="etiqueta-campo">Apellido *</span><input className="campo" required maxLength={60} {...campo('apellido')} /></label>
        <label><span className="etiqueta-campo">Cédula *</span><input className="campo" required maxLength={20} inputMode="numeric" disabled={bloqueadaCi} {...campo('cedula')} /></label>
        <label><span className="etiqueta-campo">Fecha de nacimiento *</span><input className="campo" required type="date" {...campo('fecha_nacimiento')} /></label>
        <label><span className="etiqueta-campo">Celular (WhatsApp) *</span><input className="campo" required maxLength={30} inputMode="tel" {...campo('telefono')} /></label>
        <label><span className="etiqueta-campo">Email</span><input className="campo" type="email" maxLength={120} {...campo('email')} /></label>
        <label className="sm:col-span-2"><span className="etiqueta-campo">Domicilio *</span><input className="campo" required maxLength={200} {...campo('domicilio')} /></label>
        <label><span className="etiqueta-campo">Ciudad *</span><input className="campo" required maxLength={60} {...campo('ciudad')} /></label>
        <label><span className="etiqueta-campo">Departamento</span><select className="campo" {...campo('departamento')}>{DEPARTAMENTOS.map((x) => <option key={x}>{x}</option>)}</select></label>
      </div>
      <fieldset className="grid gap-3 rounded-2xl border border-carbon/10 p-4 sm:grid-cols-2">
        <legend className="px-1 text-[12px] font-bold text-carbon-500">Cuenta para cobrar (a tu nombre)</legend>
        <label><span className="etiqueta-campo">Banco *</span><select className="campo" required {...campo('banco')}><option value="">Elegí…</option>{BANCOS.map((b) => <option key={b}>{b}</option>)}</select></label>
        <label><span className="etiqueta-campo">Número de cuenta *</span><input className="campo" required maxLength={40} {...campo('cuenta_numero')} /></label>
        <label><span className="etiqueta-campo">Titular *</span><input className="campo" required maxLength={120} {...campo('cuenta_titular')} /></label>
        <label><span className="etiqueta-campo">Cédula del titular *</span><input className="campo" required maxLength={20} inputMode="numeric" {...campo('cuenta_ci')} /></label>
      </fieldset>
      <label className="block">
        <span className="etiqueta-campo">Referencias (opcional)</span>
        <textarea className="campo min-h-[80px] py-2" maxLength={500} placeholder="Nombre y celular de una o dos personas que te conozcan, o empresas donde trabajaste" {...campo('referencias')} />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} />
        <span>
          Leí y acepto las <Link href="/envios/condiciones/conductor" target="_blank" className="font-bold text-violeta underline">condiciones para conductores</Link> (borrador, en modo prueba).
        </span>
      </label>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">Guardado.</Aviso>}
      <button className="btn-primario h-12 w-full sm:w-auto sm:px-8" disabled={guardando}>
        {guardando ? <Loader2 className="h-5 w-5 animate-spin" /> : inicial ? 'Guardar cambios' : 'Continuar'}
      </button>
    </form>
  );
}
