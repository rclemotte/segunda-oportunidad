'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Pause, Play, Ticket, Timer, Trash2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { gs, parseGs } from '@/lib/format';
import { alternarCuponTienda, cambiarCampana, crearCampana, crearCuponTienda } from '../actions';

type R = Promise<{ error?: string }>;

function useAccion() {
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [pendiente, start] = useTransition();
  const router = useRouter();
  const correr = (f: () => R, okTexto = '') =>
    start(async () => {
      setError('');
      setOk('');
      const r = await f();
      if (r.error) return setError(r.error);
      setOk(okTexto);
      router.refresh();
    });
  return { error, ok, pendiente, correr };
}

const miles = (x: string) => (parseGs(x) ? parseGs(x).toLocaleString('es-PY').replace(/,/g, '.') : '');
const fechaPy = (iso: string) =>
  new Date(iso).toLocaleString('es-PY', { timeZone: 'America/Asuncion', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export type CampanaFila = { id: string; tipo: 'flash' | 'liquidacion'; nombre: string; pct: number; desde: string | null; hasta: string | null; dias_min: number | null; prendas: string[] | null; activo: boolean };
type PrendaMin = { id: string; titulo: string; precio: number };

/** Ofertas flash y liquidación por antigüedad (0036) */
export function Campanas({ campanas, prendas }: { campanas: CampanaFila[]; prendas: PrendaMin[] }) {
  const [tipo, setTipo] = useState<'flash' | 'liquidacion'>('flash');
  const [pct, setPct] = useState('20');
  const hoy = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const [desde, setDesde] = useState(`${hoy}T18:00`);
  const [hasta, setHasta] = useState(`${hoy}T22:00`);
  const [dias, setDias] = useState('60');
  const [todas, setTodas] = useState(true);
  const [elegidas, setElegidas] = useState<string[]>([]);
  const a = useAccion();
  const ahora = Date.now();
  const estado = (c: CampanaFila) =>
    !c.activo ? 'Pausada' : c.tipo === 'flash' ? (new Date(c.desde!).getTime() > ahora ? 'Programada' : new Date(c.hasta!).getTime() <= ahora ? 'Terminada' : 'Corriendo') : 'Corriendo';

  return (
    <section className="tarjeta space-y-4 p-5">
      <Encabezado icono={Timer} titulo="Ofertas flash y liquidación" texto="Un % de descuento por unas horas (flash, con cuenta regresiva en la publicación) o automático para las prendas que llevan muchos días publicadas (liquidación). Lo pagás vos." />

      {campanas.length > 0 && (
        <ul className="divide-y divide-carbon/5 text-sm">
          {campanas.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2.5">
              <span className="flex-1">
                <span className="block font-bold">
                  {c.tipo === 'flash' ? 'Flash' : 'Liquidación'} −{c.pct}%{c.nombre ? ` · ${c.nombre}` : ''}
                </span>
                <span className="block text-[12px] text-carbon-500">
                  {c.tipo === 'flash' ? `${fechaPy(c.desde!)} a ${fechaPy(c.hasta!)}` : `Prendas con más de ${c.dias_min} días`} ·{' '}
                  {c.prendas?.length ? `${c.prendas.length} prendas` : 'toda la tienda'} · <b>{estado(c)}</b>
                </span>
              </span>
              <button className="grid h-9 w-9 place-items-center rounded-full text-violeta hover:bg-lavanda" onClick={() => a.correr(() => cambiarCampana(c.id, c.activo ? 'pausar' : 'activar'))} aria-label={c.activo ? 'Pausar' : 'Activar'}>
                {c.activo ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <button className="grid h-9 w-9 place-items-center rounded-full text-carbon-300 hover:bg-error-bg hover:text-error" onClick={() => a.correr(() => cambiarCampana(c.id, 'borrar'))} aria-label="Borrar">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-3 rounded-2xl bg-fondo p-4">
        <p className="text-sm font-bold text-carbon">Nueva campaña</p>
        <div className="grid grid-cols-2 gap-2">
          {(['flash', 'liquidacion'] as const).map((t) => (
            <button key={t} type="button" className={`chip justify-center ${tipo === t ? 'chip-activo' : ''}`} onClick={() => setTipo(t)}>
              {t === 'flash' ? 'Oferta flash' : 'Liquidación'}
            </button>
          ))}
        </div>
        <label className="block w-28">
          <span className="etiqueta-campo">Descuento</span>
          <div className="relative">
            <input className="campo pr-8" inputMode="numeric" value={pct} onChange={(e) => setPct(e.target.value.replace(/\D/g, '').slice(0, 2))} />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-carbon-500">%</span>
          </div>
        </label>
        {tipo === 'flash' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="etiqueta-campo">Empieza</span>
              <input type="datetime-local" className="campo" value={desde} onChange={(e) => setDesde(e.target.value)} />
            </label>
            <label>
              <span className="etiqueta-campo">Termina</span>
              <input type="datetime-local" className="campo" value={hasta} onChange={(e) => setHasta(e.target.value)} />
            </label>
          </div>
        ) : (
          <label className="block">
            <span className="etiqueta-campo">Prendas publicadas hace más de</span>
            <div className="relative w-40">
              <input className="campo pr-12" inputMode="numeric" value={dias} onChange={(e) => setDias(e.target.value.replace(/\D/g, '').slice(0, 4))} />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-carbon-500">días</span>
            </div>
            <span className="mt-1 block text-[12px] text-carbon-500">Queda encendida: cada prenda entra sola cuando cumple esos días.</span>
          </label>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-violeta" checked={todas} onChange={(e) => setTodas(e.target.checked)} /> Toda la tienda
        </label>
        {!todas && (
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl bg-white p-2">
            {prendas.map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-violeta"
                  checked={elegidas.includes(p.id)}
                  onChange={(e) => setElegidas((x) => (e.target.checked ? [...x, p.id] : x.filter((y) => y !== p.id)))}
                />
                <span className="flex-1 truncate">{p.titulo}</span>
                <span className="text-carbon-500">{gs(p.precio)}</span>
              </label>
            ))}
          </div>
        )}
        {a.error && <Aviso tipo="error">{a.error}</Aviso>}
        <button
          className="btn-primario w-full"
          disabled={a.pendiente || (!todas && !elegidas.length)}
          onClick={() =>
            a.correr(() => crearCampana({ tipo, nombre: '', pct: Number(pct) || 0, desde, hasta, diasMin: Number(dias) || 0, prendas: todas ? [] : elegidas }))
          }
        >
          {a.pendiente && <Loader2 className="h-5 w-5 animate-spin" />} {tipo === 'flash' ? 'Programar oferta flash' : 'Activar liquidación'}
        </button>
      </div>
    </section>
  );
}

export type CuponFila = {
  id: string;
  codigo: string;
  tipo: 'pct' | 'monto';
  valor: number;
  minimo_gs: number;
  hasta: string | null;
  usos_max: number | null;
  solo_club: boolean;
  activo: boolean;
  usos: number;
  para?: string;
  compras_min?: number | null;
  plantilla?: boolean;
  dias_validez?: number | null;
  emitir_desde_gs?: number | null;
  emitidos?: number;
};

/** Cupones de la tienda (0036): los paga la tienda y valen solo para sus prendas */
export function CuponesTienda({ cupones }: { cupones: CuponFila[] }) {
  const [codigo, setCodigo] = useState('');
  const [tipo, setTipo] = useState<'pct' | 'monto'>('pct');
  const [valor, setValor] = useState('10');
  const [minimo, setMinimo] = useState('');
  const [hasta, setHasta] = useState('');
  const [usos, setUsos] = useState('');
  const [soloClub, setSoloClub] = useState(false);
  const [modo, setModo] = useState<'codigo' | 'proxima'>('codigo');
  const [para, setPara] = useState<'todos' | 'primera_tienda' | 'recurrentes'>('todos');
  const [comprasMin, setComprasMin] = useState('1');
  const [dias, setDias] = useState('30');
  const [emitirDesde, setEmitirDesde] = useState('');
  const a = useAccion();
  return (
    <section className="tarjeta space-y-4 p-5">
      <Encabezado icono={Ticket} titulo="Cupones de tu tienda" texto="Creá un código para compartir en tus redes o con tus clientas. Vale solo para tus prendas, una vez por persona, y lo pagás vos." />
      {cupones.length > 0 && (
        <ul className="divide-y divide-carbon/5 text-sm">
          {cupones.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2.5">
              <span className="flex-1">
                <span className="block font-extrabold tracking-wide text-violeta">{c.plantilla ? 'Cupón para la próxima compra' : c.codigo}</span>
                <span className="block text-[12px] text-carbon-500">
                  {c.tipo === 'pct' ? `${c.valor}% OFF` : `${gs(c.valor)} OFF`}
                  {c.minimo_gs ? ` desde ${gs(c.minimo_gs)}` : ''}
                  {c.para === 'primera_tienda' ? ' · primera compra en tu tienda' : ''}
                  {c.para === 'recurrentes' ? ` · clientas con ${c.compras_min ?? 1}+ compras` : ''}
                  {c.solo_club ? ' · solo socios' : ''}
                  {c.plantilla
                    ? ` · se regala al entregar${c.emitir_desde_gs ? ` pedidos desde ${gs(c.emitir_desde_gs)}` : ''}, vale ${c.dias_validez ?? 30} días · ${c.emitidos ?? 0} regalados`
                    : ` · usado ${c.usos}${c.usos_max ? ` de ${c.usos_max}` : ''} ${c.usos === 1 ? 'vez' : 'veces'}`}
                </span>
              </span>
              <button className={`chip ${c.activo ? 'chip-activo' : ''}`} onClick={() => a.correr(() => alternarCuponTienda(c.id, !c.activo))}>
                {c.activo ? 'Activo' : 'Pausado'}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-3 rounded-2xl bg-fondo p-4">
        <p className="text-sm font-bold text-carbon">Nuevo cupón</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`chip ${modo === 'codigo' ? 'chip-activo' : ''}`} onClick={() => setModo('codigo')}>
            Código para compartir
          </button>
          <button type="button" className={`chip ${modo === 'proxima' ? 'chip-activo' : ''}`} onClick={() => setModo('proxima')}>
            Para la próxima compra
          </button>
        </div>
        {modo === 'codigo' ? (
          <>
            <label className="block">
              <span className="etiqueta-campo">Código</span>
              <input className="campo uppercase" value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 30))} placeholder="MARI10" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className="etiqueta-campo">Para quién</span>
                <select className="campo" value={para} onChange={(e) => setPara(e.target.value as typeof para)}>
                  <option value="todos">Cualquier compradora</option>
                  <option value="primera_tienda">Primera compra en tu tienda</option>
                  <option value="recurrentes">Clientas que ya te compraron</option>
                </select>
              </label>
              {para === 'recurrentes' && (
                <label>
                  <span className="etiqueta-campo">Compras recibidas (mínimo)</span>
                  <input className="campo" inputMode="numeric" value={comprasMin} onChange={(e) => setComprasMin(e.target.value.replace(/\D/g, '').slice(0, 2))} />
                </label>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="text-[12px] text-carbon-500">
              Cada vez que se entrega un pedido tuyo, la compradora recibe un cupón personal para volver a comprarte (le llega un aviso). Lo pagás vos.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className="etiqueta-campo">Vale por (días)</span>
                <input className="campo" inputMode="numeric" value={dias} onChange={(e) => setDias(e.target.value.replace(/\D/g, '').slice(0, 3))} />
              </label>
              <label>
                <span className="etiqueta-campo">Regalar en pedidos desde (opcional)</span>
                <input className="campo" inputMode="numeric" value={miles(emitirDesde)} onChange={(e) => setEmitirDesde(e.target.value)} placeholder="Gs. 0" />
              </label>
            </div>
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label>
            <span className="etiqueta-campo">Tipo</span>
            <select className="campo" value={tipo} onChange={(e) => setTipo(e.target.value as 'pct' | 'monto')}>
              <option value="pct">Porcentaje</option>
              <option value="monto">Monto fijo</option>
            </select>
          </label>
          <label>
            <span className="etiqueta-campo">{tipo === 'pct' ? 'Descuento (%)' : 'Descuento (Gs.)'}</span>
            <input className="campo" inputMode="numeric" value={tipo === 'pct' ? valor : miles(valor)} onChange={(e) => setValor(tipo === 'pct' ? e.target.value.replace(/\D/g, '').slice(0, 2) : String(parseGs(e.target.value)))} />
          </label>
          <label>
            <span className="etiqueta-campo">Compra mínima (opcional)</span>
            <input className="campo" inputMode="numeric" value={miles(minimo)} onChange={(e) => setMinimo(e.target.value)} placeholder="Gs. 0" />
          </label>
          <label>
            <span className="etiqueta-campo">{modo === 'proxima' ? 'Dejar de regalar el (opcional)' : 'Vence (opcional)'}</span>
            <input type="date" className="campo" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </label>
          {modo === 'codigo' && (
            <label>
              <span className="etiqueta-campo">Usos máximos (opcional)</span>
              <input className="campo" inputMode="numeric" value={usos} onChange={(e) => setUsos(e.target.value.replace(/\D/g, '').slice(0, 5))} placeholder="Sin límite" />
            </label>
          )}
          <label className="flex items-end gap-2 pb-3 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-violeta" checked={soloClub} onChange={(e) => setSoloClub(e.target.checked)} /> Solo socios del Club
          </label>
        </div>
        {a.error && <Aviso tipo="error">{a.error}</Aviso>}
        {a.ok && <Aviso tipo="ok">{a.ok}</Aviso>}
        <button
          className="btn-primario w-full"
          disabled={a.pendiente || (modo === 'codigo' && codigo.length < 3)}
          onClick={() =>
            a.correr(
              () =>
                crearCuponTienda({
                  codigo,
                  tipo,
                  valor: Number(valor) || 0,
                  minimoGs: parseGs(minimo),
                  hasta,
                  usosMax: Number(usos) || 0,
                  soloClub,
                  para,
                  comprasMin: Number(comprasMin) || 1,
                  proxima: modo === 'proxima',
                  diasValidez: Number(dias) || 30,
                  emitirDesdeGs: parseGs(emitirDesde),
                }),
              modo === 'proxima' ? 'Listo: desde ahora cada pedido entregado regala un cupón para volver a comprarte.' : `Cupón ${codigo} creado. Compartilo con tus clientas.`,
            )
          }
        >
          {a.pendiente && <Loader2 className="h-5 w-5 animate-spin" />} Crear cupón
        </button>
      </div>
    </section>
  );
}

function Encabezado({ icono: Icono, titulo, texto }: { icono: typeof Ticket; titulo: string; texto: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-violeta text-lima">
        <Icono className="h-6 w-6" />
      </span>
      <div className="flex-1">
        <h2 className="text-lg font-extrabold text-violeta">{titulo}</h2>
        <p className="text-sm text-carbon-500">{texto}</p>
      </div>
    </div>
  );
}
