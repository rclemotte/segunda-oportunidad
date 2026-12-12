'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Pause, Play, Plus, UserPlus, X } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { gs, parseGs } from '@/lib/format';
import { pts } from '@/lib/club';
import { activarCampanaReferido, guardarCampanaReferido } from '@/app/vender/club/actions';

export type CampanaReferido = {
  id: string;
  nombre: string;
  vendedor_id: string | null;
  alias?: string | null;
  compra_min_gs: number;
  premio_nuevo_pts: number;
  premio_invita_pts: number;
  presupuesto_pts: number | null;
  max_por_invitador: number | null;
  hasta: string | null;
  activo: boolean;
  premiados?: number;
  usados_pts?: number;
};

const miles = (n: number) => (n ? n.toLocaleString('es-PY').replace(/,/g, '.') : '');

/** Campañas "Invitá a una amiga" (0047): la tienda las paga en puntos de su tienda; el admin, con presupuesto de Pasamanos */
export function CampanasReferido({ campanas, admin = false, puedeCrear = true }: { campanas: CampanaReferido[]; admin?: boolean; puedeCrear?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState(admin ? 'Invitá a una amiga' : 'Traé a tu amiga');
  const [nuevo, setNuevo] = useState('10000');
  const [invita, setInvita] = useState('10000');
  const [minimo, setMinimo] = useState('100000');
  const [presupuesto, setPresupuesto] = useState('');
  const [max, setMax] = useState('');
  const [hasta, setHasta] = useState('');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const router = useRouter();

  const correr = (f: () => Promise<{ error?: string }>, cerrar = false) =>
    start(async () => {
      setError('');
      const r = await f();
      if (r.error) return setError(r.error);
      if (cerrar) setAbierto(false);
      router.refresh();
    });

  return (
    <section className="tarjeta space-y-4 p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-violeta text-lima">
          <UserPlus className="h-6 w-6" />
        </span>
        <div className="flex-1">
          <h2 className="text-lg font-extrabold text-violeta">{admin ? 'Referidos' : 'Invitá y premiá'}</h2>
          <p className="text-sm text-carbon-500">
            {admin
              ? 'Campañas de invitación. Las de Pasamanos salen del presupuesto que pongas acá y sus puntos valen en cualquier tienda; las de las tiendas las pagan ellas.'
              : 'Cuando una clienta nueva llega con el código de una socia y hace su primera compra en tu tienda, las dos ganan puntos para usar en tu tienda. Los pagás vos: se descuentan de esa venta. Nunca por registrarse.'}
          </p>
        </div>
        {puedeCrear && !abierto && (
          <button className="btn-secundario h-10 shrink-0 px-4 text-sm" onClick={() => setAbierto(true)}>
            <Plus className="h-4 w-4" /> Nueva
          </button>
        )}
      </div>

      {campanas.length > 0 && (
        <ul className="divide-y divide-carbon/5 text-sm">
          {campanas.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-violeta">
                  {c.nombre}
                  {admin && <span className="font-normal text-carbon-500"> · {c.vendedor_id ? c.alias ?? 'Tienda' : 'Pasamanos'}</span>}
                </span>
                <span className="block text-[12px] text-carbon-500">
                  Amiga nueva {pts(c.premio_nuevo_pts)} · quien invita {pts(c.premio_invita_pts)}
                  {c.compra_min_gs ? ` · compra desde ${gs(c.compra_min_gs)}` : ''}
                  {c.max_por_invitador ? ` · hasta ${c.max_por_invitador} por socia` : ''}
                  {c.hasta ? ` · hasta el ${new Date(c.hasta).toLocaleDateString('es-PY')}` : ''}
                  {` · ${c.premiados ?? 0} premiadas`}
                  {c.presupuesto_pts ? ` · usado ${pts(c.usados_pts ?? 0)} de ${pts(c.presupuesto_pts)}` : ''}
                </span>
              </span>
              {(admin || c.vendedor_id) && (
                <button
                  className={`chip ${c.activo ? 'chip-activo' : ''}`}
                  disabled={pendiente}
                  onClick={() => correr(() => activarCampanaReferido(c.id, !c.activo))}
                  aria-label={c.activo ? 'Pausar' : 'Activar'}
                >
                  {c.activo ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {c.activo ? 'Activa' : 'Pausada'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!campanas.length && !abierto && <p className="text-sm text-carbon-500">Todavía no hay campañas de invitación.</p>}

      {abierto && (
        <div className="space-y-3 rounded-2xl bg-fondo p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-carbon">Nueva campaña{admin ? ' de Pasamanos' : ''}</p>
            <button className="grid h-8 w-8 place-items-center rounded-full bg-white" onClick={() => setAbierto(false)} aria-label="Cerrar">
              <X className="h-4 w-4" />
            </button>
          </div>
          <label className="block">
            <span className="etiqueta-campo">Nombre</span>
            <input className="campo" value={nombre} onChange={(e) => setNombre(e.target.value.slice(0, 60))} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <Num etiqueta="Puntos para la amiga nueva" valor={nuevo} onChange={setNuevo} />
            <Num etiqueta="Puntos para quien invita" valor={invita} onChange={setInvita} />
            <Num etiqueta={admin ? 'Compra mínima (Gs.)' : 'Compra mínima en tu tienda (Gs.)'} valor={minimo} onChange={setMinimo} />
            <Num etiqueta={admin ? 'Presupuesto total en puntos' : 'Presupuesto en puntos (opcional)'} valor={presupuesto} onChange={setPresupuesto} placeholder={admin ? 'Obligatorio' : 'Sin límite'} />
            <Num etiqueta="Máximo por socia que invita (opcional)" valor={max} onChange={setMax} placeholder="Sin límite" />
            <label>
              <span className="etiqueta-campo">Termina (opcional)</span>
              <input type="date" className="campo" value={hasta} onChange={(e) => setHasta(e.target.value)} />
            </label>
          </div>
          <p className="text-[12px] text-carbon-500">
            Cada invitación premiada cuesta {pts(parseGs(nuevo) + parseGs(invita))}
            {admin ? ', a cargo de Pasamanos.' : ` (= ${gs(parseGs(nuevo) + parseGs(invita))} que se descuentan de esa venta).`} Los puntos quedan pendientes hasta 7 días
            después de que la amiga recibe su compra; si la cancela o la devuelve, se anulan.
          </p>
          {error && <Aviso tipo="error">{error}</Aviso>}
          <button
            className="btn-primario w-full"
            disabled={pendiente}
            onClick={() =>
              correr(
                () =>
                  guardarCampanaReferido(null, {
                    nombre,
                    premio_nuevo_pts: parseGs(nuevo),
                    premio_invita_pts: parseGs(invita),
                    compra_min_gs: parseGs(minimo),
                    presupuesto_pts: parseGs(presupuesto),
                    max_por_invitador: parseGs(max),
                    hasta,
                    pasamanos: admin,
                  }),
                true,
              )
            }
          >
            {pendiente && <Loader2 className="h-5 w-5 animate-spin" />} Activar campaña
          </button>
        </div>
      )}
      {error && !abierto && <Aviso tipo="error">{error}</Aviso>}
    </section>
  );
}

function Num({ etiqueta, valor, onChange, placeholder }: { etiqueta: string; valor: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label>
      <span className="etiqueta-campo">{etiqueta}</span>
      <input className="campo" inputMode="numeric" value={miles(parseGs(valor))} onChange={(e) => onChange(String(parseGs(e.target.value) || ''))} placeholder={placeholder} />
    </label>
  );
}
