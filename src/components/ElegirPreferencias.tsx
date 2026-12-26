'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { ErrorCampo } from '@/components/ui/ErrorCampo';
import { DEPARTAMENTOS, GENEROS_PERFIL, INTERESES, SISTEMAS_CALZADO, TALLES_ROPA_PERFIL, type Preferencias } from '@/lib/catalogo';

function alternar(lista: string[], v: string) {
  return lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v];
}

function Chips({ opciones, elegidos, onCambio }: { opciones: { valor: string; nombre: string }[]; elegidos: string[]; onCambio: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {opciones.map((o) => {
        const on = elegidos.includes(o.valor);
        return (
          <button
            key={o.valor}
            type="button"
            aria-pressed={on}
            onClick={() => onCambio(alternar(elegidos, o.valor))}
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[13px] font-semibold transition ${
              on ? 'border-violeta-600 bg-violeta-600 text-white' : 'border-carbon/10 bg-white text-carbon hover:bg-lavanda'
            }`}
          >
            {on && <Check className="h-3.5 w-3.5" />}
            {o.nombre}
          </button>
        );
      })}
    </div>
  );
}

/** Departamento y ciudad (obligatorios en el registro). Los inputs llevan name para viajar con el formulario. */
export function CamposUbicacion({ departamento, ciudad, errores }: { departamento?: string; ciudad?: string; errores?: Record<string, string> }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="block">
        <span className="etiqueta-campo">Departamento</span>
        <select name="departamento" className="campo" defaultValue={departamento ?? ''} required aria-invalid={!!errores?.departamento}>
          <option value="" disabled>
            Elegí
          </option>
          {DEPARTAMENTOS.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <ErrorCampo texto={errores?.departamento} />
      </label>
      <label className="block">
        <span className="etiqueta-campo">Ciudad</span>
        <input name="ciudad" className="campo" defaultValue={ciudad ?? ''} placeholder="Ej. San Lorenzo" autoComplete="address-level2" maxLength={60} required aria-invalid={!!errores?.ciudad} />
        <ErrorCampo texto={errores?.ciudad} />
      </label>
    </div>
  );
}

/**
 * Talles e intereses (pedido de Ángel): todo opcional. Se manda como JSON en el campo `preferencias`.
 */
export function ElegirPreferencias({ valor, onCambio }: { valor: Preferencias; onCambio: (p: Preferencias) => void }) {
  const sistemaInicial = SISTEMAS_CALZADO.find((s) => valor.talles_calzado.some((t) => t.startsWith(`${s.codigo} `)))?.codigo ?? 'EUR';
  const [sistema, setSistema] = useState<string>(sistemaInicial);
  const set = (k: keyof Preferencias) => (v: string[]) => onCambio({ ...valor, [k]: v });
  const talles = SISTEMAS_CALZADO.find((s) => s.codigo === sistema)?.talles ?? [];
  const grupos = [
    { titulo: 'Ropa', grupo: 'ropa' },
    { titulo: 'Calzado', grupo: 'calzado' },
    { titulo: 'Accesorios', grupo: 'accesorio' },
    { titulo: 'Perfumes', grupo: 'perfume' },
    { titulo: 'Relojes', grupo: 'reloj' },
  ];

  return (
    <div className="space-y-5">
      <input type="hidden" name="preferencias" value={JSON.stringify(valor)} />
      <section>
        <p className="etiqueta-campo">¿Para quién buscás?</p>
        <Chips opciones={[...GENEROS_PERFIL]} elegidos={valor.generos} onCambio={set('generos')} />
      </section>
      <section>
        <p className="etiqueta-campo">Tu talle de ropa</p>
        <Chips opciones={TALLES_ROPA_PERFIL.map((t) => ({ valor: t, nombre: t }))} elegidos={valor.talles_ropa} onCambio={set('talles_ropa')} />
      </section>
      <section>
        <div className="mb-1 flex items-center justify-between gap-2">
          <p className="etiqueta-campo !mb-0">Tu número de calzado</p>
          <div className="flex gap-1 rounded-full bg-lavanda p-0.5 text-[12px] font-bold">
            {SISTEMAS_CALZADO.filter((s) => s.codigo !== 'CM').map((s) => (
              <button
                key={s.codigo}
                type="button"
                onClick={() => setSistema(s.codigo)}
                className={`rounded-full px-2.5 py-1 ${sistema === s.codigo ? 'bg-white text-violeta shadow-tarjeta' : 'text-carbon-500'}`}
              >
                {s.nombre}
              </button>
            ))}
          </div>
        </div>
        <Chips
          opciones={talles.map((t) => ({ valor: t, nombre: t.replace(`${sistema} `, '') }))}
          elegidos={valor.talles_calzado}
          onCambio={set('talles_calzado')}
        />
        {valor.talles_calzado.length > 0 && (
          <p className="mt-1.5 text-[12px] text-carbon-500">Elegiste: {valor.talles_calzado.join(', ')}</p>
        )}
      </section>
      <section className="space-y-3">
        <p className="etiqueta-campo !mb-0">¿Qué te interesa?</p>
        {grupos.map((g) => (
          <div key={g.grupo}>
            <p className="mb-1.5 text-[12px] font-bold uppercase tracking-wide text-carbon-300">{g.titulo}</p>
            <Chips
              opciones={INTERESES.filter((t) => t.grupo === g.grupo).map((t) => ({ valor: t.valor, nombre: t.nombre }))}
              elegidos={valor.intereses}
              onCambio={set('intereses')}
            />
          </div>
        ))}
      </section>
    </div>
  );
}
