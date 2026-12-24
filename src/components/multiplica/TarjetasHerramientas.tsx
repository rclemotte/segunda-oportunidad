'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ChevronRight, ListChecks, Loader2, Pause, Pencil, Play, Plus } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { Marca } from '@/components/vendedor/Herramientas';
import { estadoHerramienta, HERRAMIENTAS, type Herramienta, type Promo } from '@/lib/multiplica';
import { Hoja, useAccion } from './Controles';
import { EstadoPill, IconoLila, ICONOS } from './Piezas';
import { alternar } from './ListaPromos';

const ACCION = 'flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap text-[13.5px] font-bold text-violeta transition hover:bg-violeta-50 disabled:opacity-50';

/** Las cuatro herramientas: tocar la tarjeta abre su configuración; abajo, los accesos según lo que ya tenga cargado. */
export function TarjetasHerramientas({ promos, bloqueada, alertas }: { promos: Promo[]; bloqueada: Herramienta | null; alertas: Herramienta[] }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {HERRAMIENTAS.map((h) => (
        <Tarjeta key={h.id} h={h} suyas={promos.filter((p) => p.herramienta === h.id)} bloqueada={bloqueada === h.id} alerta={alertas.includes(h.id)} />
      ))}
    </ul>
  );
}

function Tarjeta({ h, suyas, bloqueada, alerta }: { h: (typeof HERRAMIENTAS)[number]; suyas: Promo[]; bloqueada: boolean; alerta: boolean }) {
  const a = useAccion();
  const estado = estadoHerramienta(suyas, h.id);
  const activas = suyas.filter((p) => p.estado === 'activa').length;
  const unica = h.id === 'cantidad' || h.id === 'monto' ? suyas[0] : undefined;
  return (
    <li className="tarjeta flex min-w-0 flex-col overflow-hidden">
      <Link href={bloqueada ? '/vender/suscripcion' : h.href} className="flex flex-1 items-center gap-3 p-3.5 transition active:bg-violeta-50">
        <span className="relative">
          <IconoLila icono={ICONOS[h.id]} />
          {alerta && <Marca insignia={{ tipo: 'alerta' }} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[clamp(15px,4.2vw,16.5px)] font-extrabold leading-tight text-tinta">{h.titulo}</span>
          <span className="mt-0.5 block text-[12.5px] leading-snug text-carbon-500">{bloqueada ? 'Tu plan no incluye esta promoción.' : h.texto}</span>
          <span className="mt-2 flex"><EstadoPill estado={estado} texto={bloqueada ? 'Ver planes' : h.id === 'cupones' && activas ? `${activas} ${activas === 1 ? 'activo' : 'activos'}` : h.id === 'cupones' ? 'Inactivos' : undefined} /></span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-tinta" aria-hidden />
      </Link>
      {a.error && <div className="px-3.5 pb-3"><Aviso tipo="error">{a.error}</Aviso></div>}
      {!bloqueada && suyas.length > 0 && (
        <div className="flex divide-x divide-violeta-100 border-t border-violeta-100">
          {unica ? (
            <>
              <Link href={h.href} className={ACCION}><Pencil className="h-4 w-4" aria-hidden /> Editar</Link>
              {unica.estado !== 'terminada' && (
                <button type="button" className={ACCION} disabled={a.pendiente} onClick={() => a.correr(() => alternar(unica))}>
                  {a.pendiente ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : unica.encendida ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
                  {unica.encendida ? 'Pausar' : 'Activar'}
                </button>
              )}
            </>
          ) : (
            <>
              <Link href={h.href} className={ACCION}><Plus className="h-4 w-4" aria-hidden /> {h.id === 'cupones' ? 'Nuevo' : 'Nueva'}</Link>
              <Link href={`${h.href}#lista`} className={ACCION}><ListChecks className="h-4 w-4" aria-hidden /> Administrar ({suyas.length})</Link>
            </>
          )}
        </div>
      )}
    </li>
  );
}

/** Botón grande que abre las cuatro opciones */
export function CrearPromocion({ bloqueada }: { bloqueada: Herramienta | null }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button type="button" className="btn-primario mt-4 h-[52px] w-full rounded-2xl text-[16px]" onClick={() => setAbierta(true)}>
        <Plus className="h-5 w-5" strokeWidth={2.6} aria-hidden /> Crear promoción
      </button>
      {abierta && (
        <Hoja titulo="¿Qué promoción querés crear?" onCerrar={() => setAbierta(false)}>
          <ul className="space-y-1">
            {HERRAMIENTAS.filter((h) => h.id !== bloqueada).map((h) => (
              <li key={h.id}>
                <Link href={h.href} className="-mx-2 flex items-center gap-3 rounded-2xl p-2 active:bg-violeta-50">
                  <IconoLila icono={ICONOS[h.id]} chico />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold leading-tight text-tinta">{h.titulo}</span>
                    <span className="block text-[12.5px] leading-snug text-carbon-500">{h.texto}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Hoja>
      )}
    </>
  );
}
