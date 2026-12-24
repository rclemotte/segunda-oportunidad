'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Pencil, Plus, X } from 'lucide-react';
import { GUSTOS, TALLES_ZAPATO, type FechaEspecial } from '@/lib/clientes';
import { TALLES_LETRA } from '@/lib/catalogo';
import { Aviso } from '@/components/ui/Aviso';
import { Hoja } from '@/components/ui/Hoja';
import { borrarCliente, guardarCliente, type DatosCliente, type FichaCliente } from './actions';

export type ClienteCompleto = DatosCliente & FichaCliente;
const VACIO: ClienteCompleto = { nombre: '', telefono: '', ci_ruc: '', email: '', ciudad: '', notas: '', telefono2: '', cumple: '', fechas: [], talles_ropa: [], talles_calzado: [], preferencias: [], acepta_promos: true };
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const dos = (n: number | string) => String(n).padStart(2, '0');
const diasDe = (mes: string) => (mes ? new Date(2024, Number(mes), 0).getDate() : 31);

/** `completa` falso si la 0108 no corrió: se guardan solo los datos de contacto */
export function BotonCliente({ id, inicial, completa, abrir = false }: { id?: string; inicial?: ClienteCompleto; completa: boolean; abrir?: boolean }) {
  const [abierta, setAbierta] = useState(abrir);
  return (
    <>
      <button type="button" className={id ? 'btn-secundario w-full' : 'btn w-full bg-lima text-violeta-800 hover:bg-lima-600'} onClick={() => setAbierta(true)}>
        {id ? <Pencil className="h-4 w-4" aria-hidden /> : <Plus className="h-5 w-5" strokeWidth={3} aria-hidden />} {id ? 'Editar' : 'Agregar cliente'}
      </button>
      <Hoja titulo={id ? 'Editar cliente' : 'Nuevo cliente'} abierta={abierta} cerrar={() => setAbierta(false)}>
        <FormCliente id={id} inicial={inicial} completa={completa} listo={() => setAbierta(false)} />
      </Hoja>
    </>
  );
}

function FormCliente({ id, inicial, completa, listo }: { id?: string; inicial?: ClienteCompleto; completa: boolean; listo: () => void }) {
  const router = useRouter();
  const [d, setD] = useState<ClienteCompleto>(inicial ?? VACIO);
  const [gusto, setGusto] = useState('');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const poner = (c: Partial<ClienteCompleto>) => setD((x) => ({ ...x, ...c }));
  const campo = (k: keyof DatosCliente | 'telefono2') => ({ className: 'campo min-w-0 text-[16px]', value: d[k], onChange: (e: { target: { value: string } }) => poner({ [k]: e.target.value }) });
  const agregarGusto = () => {
    if (gusto.trim() && !d.preferencias.includes(gusto.trim())) poner({ preferencias: [...d.preferencias, gusto.trim()] });
    setGusto('');
  };

  const guardar = () =>
    start(async () => {
      setError('');
      if (!d.nombre.trim()) return setError('Escribí el nombre del cliente.');
      const incompleta = [d.cumple, ...d.fechas.map((f) => f.dia)].some((x) => x && !/^\d{2}-\d{2}$/.test(x));
      if (incompleta || d.fechas.some((f) => !f.dia)) return setError('Elegí el día y el mes de cada fecha.');
      // Lo que quedó escrito sin tocar "Agregar" también cuenta
      const preferencias = gusto.trim() ? [...d.preferencias, gusto] : d.preferencias;
      const r = await guardarCliente(id ?? null, d, completa ? { ...d, preferencias } : undefined);
      if (r.error) return setError(r.error);
      listo();
      if (id) router.refresh();
      else router.push(`/vender/clientes/${r.id}`);
    });

  const borrar = () =>
    id &&
    confirm('¿Borrar este cliente? Sus ventas quedan registradas, pero sin cliente.') &&
    start(async () => {
      const r = await borrarCliente(id);
      if (r.error) return setError(r.error);
      router.push('/vender/clientes');
      router.refresh();
    });

  return (
    <div className="space-y-3">
      <label className="block"><span className="etiqueta-campo">Nombre</span><input maxLength={80} {...campo('nombre')} placeholder="Nombre y apellido" /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0"><span className="etiqueta-campo">WhatsApp</span><input maxLength={30} inputMode="tel" {...campo('telefono')} placeholder="0981 123 456" /></label>
        {completa && <label className="min-w-0"><span className="etiqueta-campo">Otro teléfono</span><input maxLength={30} inputMode="tel" {...campo('telefono2')} /></label>}
      </div>
      {completa && (
        <>
          <div><span className="etiqueta-campo">Cumpleaños</span><DiaMes etiqueta="Cumpleaños" valor={d.cumple} cambiar={(cumple) => poner({ cumple })} /></div>
          {d.fechas.map((f, i) => <Fecha key={i} n={i + 1} f={f} cambiar={(x) => poner({ fechas: d.fechas.map((y, j) => (j === i ? x : y)) })} quitar={() => poner({ fechas: d.fechas.filter((_, j) => j !== i) })} />)}
          {d.fechas.length < 6 && (
            <button type="button" className="flex h-10 items-center gap-1.5 text-[13.5px] font-bold text-violeta" onClick={() => poner({ fechas: [...d.fechas, { nombre: d.fechas.length ? '' : 'Aniversario', dia: '' }] })}>
              <Plus className="h-4 w-4" aria-hidden /> Aniversario u otra fecha
            </button>
          )}
          <Varios titulo="Talle de ropa" opciones={TALLES_LETRA} elegidos={d.talles_ropa} cambiar={(talles_ropa) => poner({ talles_ropa })} />
          <Varios titulo="Calzado" opciones={TALLES_ZAPATO} elegidos={d.talles_calzado} cambiar={(talles_calzado) => poner({ talles_calzado })} />
          <Varios titulo="Qué le gusta" opciones={GUSTOS} elegidos={d.preferencias} cambiar={(preferencias) => poner({ preferencias })} />
          <div className="flex gap-2">
            <input className="campo min-w-0 flex-1 text-[16px]" value={gusto} maxLength={40} onChange={(e) => setGusto(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregarGusto(); } }} placeholder="Otro: una marca, un color…" aria-label="Otro gusto" />
            <button type="button" className="btn-secundario shrink-0 px-4" onClick={agregarGusto}>Sumar</button>
          </div>
        </>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0"><span className="etiqueta-campo">Ciudad</span><input maxLength={60} {...campo('ciudad')} /></label>
        <label className="min-w-0"><span className="etiqueta-campo">CI o RUC</span><input maxLength={20} {...campo('ci_ruc')} /></label>
      </div>
      <label className="block"><span className="etiqueta-campo">Email</span><input maxLength={120} type="email" {...campo('email')} /></label>
      <label className="block"><span className="etiqueta-campo">Notas</span><textarea maxLength={1000} {...campo('notas')} className="campo h-20 py-3 text-[16px]" placeholder="Ej. avisarle cuando entre mercadería" /></label>
      {completa && (
        <label className="flex min-h-[44px] items-center gap-3 text-[14px]">
          <input type="checkbox" className="h-5 w-5 accent-violeta" checked={d.acepta_promos} onChange={(e) => poner({ acepta_promos: e.target.checked })} /> Quiere recibir promociones
        </label>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="button" className="btn-primario w-full" onClick={guardar} disabled={pendiente}>{pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Guardar</button>
      {id && <button type="button" className="btn-peligro w-full" onClick={borrar} disabled={pendiente}>Borrar cliente</button>}
    </div>
  );
}

/** Día y mes, sin año */
function DiaMes({ etiqueta, valor, cambiar }: { etiqueta: string; valor: string; cambiar: (v: string) => void }) {
  const [mes = '', dia = ''] = valor.split('-');
  const poner = (m: string, x: string) => cambiar(m || x ? `${m}-${x && m && Number(x) > diasDe(m) ? dos(diasDe(m)) : x}` : '');
  return (
    <div className="grid grid-cols-[1fr_1.6fr] gap-2">
      <select className="campo min-w-0 text-[16px]" aria-label={`${etiqueta}: día`} value={dia} onChange={(e) => poner(mes, e.target.value)}>
        <option value="">Día</option>
        {Array.from({ length: diasDe(mes) }, (_, i) => <option key={i} value={dos(i + 1)}>{i + 1}</option>)}
      </select>
      <select className="campo min-w-0 text-[16px]" aria-label={`${etiqueta}: mes`} value={mes} onChange={(e) => poner(e.target.value, dia)}>
        <option value="">Mes</option>
        {MESES.map((m, i) => <option key={m} value={dos(i + 1)}>{m}</option>)}
      </select>
    </div>
  );
}

function Fecha({ n, f, cambiar, quitar }: { n: number; f: FechaEspecial; cambiar: (f: FechaEspecial) => void; quitar: () => void }) {
  return (
    <div className="space-y-2 rounded-2xl bg-fondo p-3">
      <div className="flex gap-2">
        <input className="campo min-w-0 flex-1 text-[16px]" value={f.nombre} maxLength={40} onChange={(e) => cambiar({ ...f, nombre: e.target.value })} placeholder="Qué se festeja" aria-label={`Fecha ${n}: qué se festeja`} />
        <button type="button" className="grid h-12 w-11 shrink-0 place-items-center rounded-full text-carbon-500" onClick={quitar} aria-label={`Quitar fecha ${n}`}><X className="h-5 w-5" /></button>
      </div>
      <DiaMes etiqueta={`Fecha ${n}`} valor={f.dia} cambiar={(dia) => cambiar({ ...f, dia })} />
    </div>
  );
}

/** Pastillas de elección múltiple; lo que se cargó a mano también aparece */
function Varios({ titulo, opciones, elegidos, cambiar }: { titulo: string; opciones: string[]; elegidos: string[]; cambiar: (v: string[]) => void }) {
  const todas = [...opciones, ...elegidos.filter((e) => !opciones.includes(e))];
  return (
    <div role="group" aria-label={titulo}>
      <span className="etiqueta-campo">{titulo}</span>
      <div className="flex flex-wrap gap-1.5">
        {todas.map((o) => {
          const si = elegidos.includes(o);
          return <button key={o} type="button" aria-pressed={si} className={`chip h-10 min-w-[42px] justify-center px-3 text-[13px] ${si ? 'chip-activo' : ''}`} onClick={() => cambiar(si ? elegidos.filter((e) => e !== o) : [...elegidos, o])}>{o}</button>;
        })}
      </div>
    </div>
  );
}
