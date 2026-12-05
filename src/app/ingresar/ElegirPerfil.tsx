'use client';

import { Check, Gift, ShoppingBag, Store } from 'lucide-react';
import { gs } from '@/lib/format';

export type OpcionPlan = {
  codigo: string;
  nombre: string;
  precio_gs: number;
  comision_pct: number;
  descripcion: string;
  beneficios: string[];
  /** Este plan trae la prueba gratis */
  prueba: boolean;
};

export type OpcionesPerfil = { planes: OpcionPlan[]; diasSuscripcion: number; diasPrueba: number };

/** Paso 2 del registro: solo comprar, o vender con uno de los planes visibles. */
export function ElegirPerfil({ opciones, valor, onCambiar }: { opciones: OpcionesPerfil; valor: string; onCambiar: (v: string) => void }) {
  const { planes, diasSuscripcion, diasPrueba } = opciones;
  const elegido = planes.find((p) => p.codigo === valor);

  return (
    <div className="space-y-4">
      <Tarjeta activa={valor === 'comprador'} onClick={() => onCambiar('comprador')}>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-lavanda text-violeta">
          <ShoppingBag className="h-5 w-5" />
        </span>
        <span className="flex-1">
          <span className="block font-extrabold text-violeta">Solo quiero comprar</span>
          <span className="block text-[13px] text-carbon-500">Creás tu cuenta y listo. Si más adelante querés vender, lo activás desde Mi cuenta.</span>
        </span>
      </Tarjeta>

      <div>
        <p className="mb-2 flex items-center gap-1.5 text-[13px] font-extrabold uppercase tracking-wide text-violeta">
          <Store className="h-4 w-4" /> Quiero vender: elegí tu plan
        </p>
        <div className="grid gap-3 md:grid-cols-3">
          {planes.map((p) => {
            const conPrueba = p.prueba && diasPrueba > 0 && p.precio_gs > 0;
            return (
              <Tarjeta key={p.codigo} activa={valor === p.codigo} onClick={() => onCambiar(p.codigo)} columna>
                <span className="flex w-full items-start justify-between gap-2">
                  <span className="text-lg font-extrabold text-violeta">{p.nombre}</span>
                  {conPrueba && (
                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-lima px-2 py-0.5 text-[11px] font-extrabold text-violeta">
                      <Gift className="h-3 w-3" /> {diasPrueba} días gratis
                    </span>
                  )}
                </span>
                <span className="block text-xl font-extrabold text-carbon">
                  {p.precio_gs ? gs(p.precio_gs) : 'Gratis'}
                  {p.precio_gs > 0 && <span className="text-[12px] font-bold text-carbon-500"> / {diasSuscripcion} días</span>}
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

      {elegido && (
        <p className="rounded-2xl bg-lavanda px-4 py-3 text-[13px] text-violeta">
          {elegido.precio_gs > 0 ? (
            <>
              Después de crear la cuenta completás tus datos de vendedor (cédula, WhatsApp y cuenta de cobro) y activás el plan <b>{elegido.nombre}</b> con una
              transferencia{elegido.prueba && diasPrueba > 0 ? <> o empezando la <b>prueba gratis de {diasPrueba} días</b></> : null}.
            </>
          ) : (
            <>
              Después de crear la cuenta completás tus datos de vendedor (cédula, WhatsApp y cuenta de cobro) y ya podés publicar. Sin pagar nada: solo la comisión
              cuando vendés.
            </>
          )}
        </p>
      )}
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
