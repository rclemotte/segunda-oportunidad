'use client';

import { ArrowLeftRight, Check, Gift, ShoppingBag, Store } from 'lucide-react';
import { gs } from '@/lib/format';
import { ComoVender } from './ComoVender';

export type OpcionPlan = {
  codigo: string;
  nombre: string;
  precio_gs: number;
  comision_pct: number;
  descripcion: string;
  beneficios: string[];
  /** Este plan trae la prueba gratis */
  prueba: boolean;
  /** Mensualidad gratis por promoción hasta este día (31/03), o null */
  gratisHasta: string | null;
};

export type Uso = 'comprar' | 'vender' | 'ambos';

const USOS: { valor: Uso; titulo: string; texto: string; icono: typeof Store }[] = [
  { valor: 'comprar', titulo: 'Comprar', texto: 'Creás tu cuenta y ya podés comprar. Vender lo activás cuando quieras.', icono: ShoppingBag },
  { valor: 'vender', titulo: 'Vender', texto: 'Publicás tus prendas y cobrás cuando se venden.', icono: Store },
  { valor: 'ambos', titulo: 'Comprar y vender', texto: 'Las dos cosas con la misma cuenta: comprás y publicás lo tuyo.', icono: ArrowLeftRight },
];

export type OpcionesPerfil = { planes: OpcionPlan[]; diasSuscripcion: number; diasPrueba: number };

/** Paso 2 del registro: comprar, vender o las dos cosas; para vender se elige uno de los planes visibles. */
export function ElegirPerfil({
  opciones,
  uso,
  onUso,
  plan,
  onPlan,
}: {
  opciones: OpcionesPerfil;
  uso: Uso;
  onUso: (u: Uso) => void;
  plan: string;
  onPlan: (codigo: string) => void;
}) {
  const { planes, diasSuscripcion, diasPrueba } = opciones;
  const vende = uso !== 'comprar';
  const elegido = vende ? planes.find((p) => p.codigo === plan) : undefined;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        {USOS.map((u) => (
          <Tarjeta key={u.valor} activa={uso === u.valor} onClick={() => onUso(u.valor)}>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-lavanda text-violeta">
              <u.icono className="h-5 w-5" />
            </span>
            <span className="flex-1">
              <span className="block font-extrabold text-violeta">{u.titulo}</span>
              <span className="block text-[12px] leading-snug text-carbon-500">{u.texto}</span>
            </span>
          </Tarjeta>
        ))}
      </div>

      {vende && (
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-[13px] font-extrabold uppercase tracking-wide text-violeta">
            <Store className="h-4 w-4" /> Para vender, elegí tu plan
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            {planes.map((p) => {
              const conPrueba = p.prueba && diasPrueba > 0 && p.precio_gs > 0;
              return (
                <Tarjeta key={p.codigo} activa={plan === p.codigo} onClick={() => onPlan(p.codigo)} columna>
                  <span className="flex w-full items-start justify-between gap-2">
                    <span className="text-lg font-extrabold text-violeta">{p.nombre}</span>
                    {conPrueba && (
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-lila px-2 py-0.5 text-[11px] font-extrabold text-violeta">
                        <Gift className="h-3 w-3" /> {diasPrueba} días gratis
                      </span>
                    )}
                  </span>
                  <span className="block text-xl font-extrabold text-carbon">
                    {p.gratisHasta ? `Gratis hasta el ${p.gratisHasta}` : p.precio_gs ? gs(p.precio_gs) : 'Gratis'}
                    {p.precio_gs > 0 && (
                      <span className="text-[12px] font-bold text-carbon-500">
                        {p.gratisHasta ? ` · después ${gs(p.precio_gs)}` : ''} / {diasSuscripcion} días
                      </span>
                    )}
                  </span>
                  <span className="block text-[13px] font-bold text-violeta">{p.comision_pct}% de comisión por venta</span>
                  {p.descripcion && <span className="block text-[12px] text-carbon-500">{p.descripcion}</span>}
                  <ul className="mt-1 space-y-1">
                    {p.beneficios.slice(1, 5).map((b) => (
                      <li key={b} className="flex items-start gap-1.5 text-[12px] text-carbon">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" />
                        {b}
                      </li>
                    ))}
                  </ul>
                </Tarjeta>
              );
            })}
          </div>
        </div>
      )}

      {elegido && (
        <p className="rounded-2xl bg-lavanda px-4 py-3 text-[13px] text-violeta">
          {elegido.gratisHasta ? (
            <>
              Después de crear la cuenta completás tus datos de vendedor (cédula, WhatsApp y cuenta de cobro) y activás el plan <b>{elegido.nombre}</b>{' '}
              gratis hasta el {elegido.gratisHasta}, sin transferencia.
            </>
          ) : elegido.precio_gs > 0 ? (
            <>
              Después de crear la cuenta completás tus datos de vendedor (cédula, WhatsApp y cuenta de cobro) y activás el plan <b>{elegido.nombre}</b> con una
              transferencia
              {elegido.prueba && diasPrueba > 0 ? (
                <>
                  {' '}
                  o empezando la <b>prueba gratis de {diasPrueba} días</b>
                </>
              ) : null}
              .
            </>
          ) : (
            <>
              Después de crear la cuenta completás tus datos de vendedor (cédula, WhatsApp y cuenta de cobro) y ya podés publicar. Sin pagar nada: solo la
              comisión cuando vendés.
            </>
          )}
        </p>
      )}

      {elegido && <ComoVender comisionPct={elegido.comision_pct} nombrePlan={elegido.nombre} />}
    </div>
  );
}

function Tarjeta({ activa, onClick, columna, children }: { activa: boolean; onClick: () => void; columna?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activa}
      className={`relative flex w-full gap-3 rounded-2xl border-2 p-4 text-left transition ${columna ? 'flex-col items-start gap-1' : 'items-center'} ${
        activa ? 'border-violeta bg-lavanda/40' : 'border-carbon-300/40 bg-white hover:border-violeta/40'
      }`}
    >
      {children}
      {activa && (
        <span className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-violeta text-white">
          <Check className="h-4 w-4" />
        </span>
      )}
    </button>
  );
}
