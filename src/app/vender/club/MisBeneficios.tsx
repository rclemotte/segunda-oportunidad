'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Calculator, Clock, Coins, Loader2, Pause, Pencil, Percent, Play, Plus, Search, Sparkles, Trash2, Truck, X } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { CATEGORIAS, DEPARTAMENTOS, nombreCategoria } from '@/lib/catalogo';
import { gs, parseGs } from '@/lib/format';
import { envioQuePagaLaTienda, esEnvio, estadoBeneficio, simularVenta, textoBeneficio, type BeneficioClub, type TipoBeneficio } from '@/lib/club';
import { cambiarBeneficio, guardarBeneficio, type DatosBeneficio } from './actions';

export type UsoBeneficio = { usos: number; descuento: number; ventas: number; compradores: number };
type PrendaMin = { id: string; titulo: string; talle: string; precio: number; categoria: string };
export type TarifaFija = { codigo: string; nombre: string; precio_gs: number };
type Clase = 'descuento' | 'envio' | 'anticipado' | 'puntos';
const claseDe = (t: string): Clase => (esEnvio(t) ? 'envio' : t === 'anticipado' ? 'anticipado' : t === 'cashback' ? 'puntos' : 'descuento');
/** Tope del cashback (ajustes.club_cashback_max_pct) */
const MAX_CASHBACK = 20;

/** Más de esto pasa por el admin (ajustes.club_aprobacion_pct) */
const LIMITE_APROBACION = 40;
const CATS = CATEGORIAS.filter((c) => !['premium', 'ofertas'].includes(c.slug));

const dia = (x: string | null) => (x ? new Date(new Date(x).getTime() - 3 * 3600_000).toISOString().slice(0, 10) : '');
const miles = (n: number) => (n ? n.toLocaleString('es-PY').replace(/,/g, '.') : '');

export function MisBeneficios({
  beneficios,
  stats,
  prendas,
  comisionPct,
  puedeCrear,
  tarifas,
}: {
  beneficios: BeneficioClub[];
  stats: Record<string, UsoBeneficio>;
  prendas: PrendaMin[];
  comisionPct: number;
  puedeCrear: boolean;
  tarifas: TarifaFija[];
}) {
  const [editando, setEditando] = useState<BeneficioClub | 'nuevo' | null>(beneficios.length ? null : puedeCrear ? 'nuevo' : null);
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const router = useRouter();
  const accion = (id: string, a: 'pausar' | 'activar' | 'borrar') =>
    start(async () => {
      if (a === 'borrar' && !confirm('¿Borrar este beneficio?')) return;
      setError('');
      const r = await cambiarBeneficio(id, a);
      if (r.error) setError(r.error);
      router.refresh();
    });

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-violeta">
          <Sparkles className="h-5 w-5" /> Tus beneficios
        </h2>
        {puedeCrear && editando === null && (
          <button className="btn-primario h-10 px-4 text-sm" onClick={() => setEditando('nuevo')}>
            <Plus className="h-4 w-4" /> Nuevo beneficio
          </button>
        )}
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}

      {editando !== null && (
        <FormBeneficio
          key={editando === 'nuevo' ? 'nuevo' : editando.id}
          inicial={editando === 'nuevo' ? null : editando}
          prendas={prendas}
          comisionPct={comisionPct}
          tarifas={tarifas}
          onCerrar={() => setEditando(null)}
        />
      )}

      {beneficios.length === 0 && editando === null && <Aviso tipo="info">Todavía no creaste beneficios para los socios.</Aviso>}

      <ul className="space-y-3">
        {beneficios.map((b) => {
          const e = estadoBeneficio(b);
          const st = stats[b.id];
          return (
            <li key={b.id} className="tarjeta p-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-extrabold text-violeta">
                    {b.nombre}
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${e.clase}`}>{e.texto}</span>
                  </p>
                  <p className="text-sm font-bold text-carbon">{textoBeneficio(b)}</p>
                  <p className="text-[12px] text-carbon-500">
                    {alcanceTexto(b, tarifas)}
                    {b.tope_gs ? ` · tope ${gs(b.tope_gs)} por pedido` : ''}
                    {b.hasta ? ` · hasta el ${new Date(b.hasta).toLocaleDateString('es-PY')}` : ''}
                    {b.por_comprador ? ` · ${b.por_comprador} ${b.por_comprador === 1 ? 'vez' : 'veces'} por comprador` : ''}
                    {b.usos_max ? ` · máx. ${b.usos_max} usos` : ''}
                    {b.presupuesto_gs ? ` · presupuesto ${gs(b.presupuesto_gs)}` : ''}
                  </p>
                  {b.motivo && (b.estado === 'rechazada' || b.estado === 'pausada') && <p className="mt-1 text-[12px] font-semibold text-error">Pasamanos: {b.motivo}</p>}
                  {st && (
                    <p className="mt-1 text-[12px] text-carbon-500">
                      {st.usos} {st.usos === 1 ? 'pedido' : 'pedidos'} · {st.compradores} compradores · ventas {gs(st.ventas)} · {esEnvio(b.tipo) ? 'envíos pagados' : b.tipo === 'cashback' ? 'puntos regalados' : 'descuentos'} {gs(st.descuento)}
                      {b.presupuesto_gs ? ` · queda ${gs(Math.max(0, b.presupuesto_gs - st.descuento))}` : ''}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-1">
                  {puedeCrear && (
                    <button className="grid h-9 w-9 place-items-center rounded-full text-violeta hover:bg-lavanda" onClick={() => setEditando(b)} aria-label="Editar">
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                  {(b.estado === 'activa' || b.estado === 'pendiente') && (
                    <button className="grid h-9 w-9 place-items-center rounded-full text-violeta hover:bg-lavanda" disabled={pendiente} onClick={() => accion(b.id, 'pausar')} aria-label="Pausar">
                      <Pause className="h-4 w-4" />
                    </button>
                  )}
                  {puedeCrear && (b.estado === 'pausada' || b.estado === 'rechazada') && (
                    <button className="grid h-9 w-9 place-items-center rounded-full text-violeta hover:bg-lavanda" disabled={pendiente} onClick={() => accion(b.id, 'activar')} aria-label="Activar">
                      <Play className="h-4 w-4" />
                    </button>
                  )}
                  {!st && (
                    <button className="grid h-9 w-9 place-items-center rounded-full text-carbon-300 hover:bg-error-bg hover:text-error" disabled={pendiente} onClick={() => accion(b.id, 'borrar')} aria-label="Borrar">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function FormBeneficio({
  inicial: b,
  prendas,
  comisionPct,
  tarifas,
  onCerrar,
}: {
  inicial: BeneficioClub | null;
  prendas: PrendaMin[];
  comisionPct: number;
  tarifas: TarifaFija[];
  onCerrar: () => void;
}) {
  const [clase, setClase] = useState<Clase>(claseDe(b?.tipo ?? 'pct'));
  const [nombre, setNombre] = useState(b?.nombre ?? '');
  const [descripcion, setDescripcion] = useState(b?.descripcion ?? '');
  const [tipo, setTipo] = useState<TipoBeneficio>(b?.tipo ?? 'pct');
  const [metodos, setMetodos] = useState<string[]>(b?.metodos ?? []);
  const [deptos, setDeptos] = useState<string[]>(b?.departamentos ?? []);
  const [ciudades, setCiudades] = useState((b?.ciudades ?? []).join(', '));
  const [valor, setValor] = useState(b ? String(b.valor) : '10');
  const [minimo, setMinimo] = useState(b?.minimo_gs ? String(b.minimo_gs) : '');
  const [tope, setTope] = useState(b?.tope_gs ? String(b.tope_gs) : '');
  const [desde, setDesde] = useState(dia(b?.desde ?? null));
  const [hasta, setHasta] = useState(dia(b?.hasta ?? null));
  const [usos, setUsos] = useState(b?.usos_max ? String(b.usos_max) : '');
  const [porComprador, setPorComprador] = useState(b?.por_comprador ? String(b.por_comprador) : '');
  const [presupuesto, setPresupuesto] = useState(b?.presupuesto_gs ? String(b.presupuesto_gs) : '');
  const [categorias, setCategorias] = useState<string[]>(b?.categorias ?? []);
  const [alcance, setAlcance] = useState<'todo' | 'categorias' | 'productos'>(b?.prendas?.length ? 'productos' : b?.categorias?.length ? 'categorias' : 'todo');
  const [elegidas, setElegidas] = useState<string[]>(b?.prendas ?? []);
  const [busca, setBusca] = useState('');
  const [acMulti, setAcMulti] = useState(b?.acumula_multiplica ?? true);
  const [acIndiv, setAcIndiv] = useState(b?.acumula_individual ?? true);
  const [acClub, setAcClub] = useState(b?.acumula_club ?? false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [pendiente, start] = useTransition();
  const router = useRouter();

  const enGs = tipo === 'monto' || tipo === 'envio_fijo';
  const v = tipo === 'envio_gratis' ? 100 : enGs ? parseGs(valor) : Number(valor.replace(',', '.')) || 0;
  const min = parseGs(minimo);
  const necesitaAprobacion = tipo === 'pct' ? v > LIMITE_APROBACION : tipo === 'monto' ? min <= 0 || v * 100 > min * LIMITE_APROBACION : false;

  function cambiarClase(c: Clase) {
    setClase(c);
    setTipo(c === 'envio' ? 'envio_gratis' : c === 'anticipado' ? 'anticipado' : c === 'puntos' ? 'cashback' : 'pct');
    setValor(c === 'anticipado' ? '24' : c === 'envio' ? '' : c === 'puntos' ? '5' : '10');
  }

  // Simulador: una venta de ejemplo (por defecto la compra mínima o Gs. 300.000)
  const [venta, setVenta] = useState('');
  const [multi, setMulti] = useState('');
  const ventaN = parseGs(venta) || Math.max(min, 300000);
  const sim = simularVenta({ venta: ventaN, multiplica: parseGs(multi), tipo, valor: v, minimo: min, tope: parseGs(tope), comisionPct });
  const conProductos = clase === 'descuento' || clase === 'anticipado';
  // Cashback: sobre lo que paga el socio por los productos; lo respalda la tienda
  const pagaSim = Math.max(0, ventaN - parseGs(multi));
  let ptsSim = pagaSim >= min ? Math.floor((pagaSim * Math.min(v, MAX_CASHBACK)) / 100) : 0;
  if (parseGs(tope) > 0) ptsSim = Math.min(ptsSim, parseGs(tope));
  const comSim = Math.round((pagaSim * comisionPct) / 100);
  const tarifasSim = metodos.length ? tarifas.filter((t) => metodos.includes(t.codigo)) : tarifas;

  const filtradas = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return prendas.filter((p) => !t || p.titulo.toLowerCase().includes(t)).slice(0, 80);
  }, [prendas, busca]);

  function guardar() {
    const d: DatosBeneficio = {
      nombre,
      descripcion,
      tipo,
      valor: v,
      metodos: clase === 'envio' ? metodos : [],
      departamentos: clase === 'envio' ? deptos : [],
      ciudades: clase === 'envio' ? ciudades.split(',').map((c) => c.trim()).filter(Boolean) : [],
      prendas: conProductos && alcance === 'productos' ? elegidas : [],
      categorias: conProductos && alcance === 'categorias' ? categorias : [],
      minimo_gs: min,
      tope_gs: parseGs(tope),
      desde,
      hasta,
      usos_max: Number(usos) || 0,
      por_comprador: Number(porComprador) || 0,
      presupuesto_gs: parseGs(presupuesto),
      acumula_multiplica: acMulti,
      acumula_individual: acIndiv,
      acumula_club: acClub,
    };
    if (conProductos && alcance === 'productos' && !elegidas.length) return setError('Elegí al menos un producto.');
    if (conProductos && alcance === 'categorias' && !categorias.length) return setError('Elegí al menos una categoría.');
    start(async () => {
      setError('');
      setOk('');
      const r = await guardarBeneficio(b?.id ?? null, d);
      if (r.error) return setError(r.error);
      setOk(r.estado === 'pendiente' ? 'Guardado. Como supera el 40%, lo revisa Pasamanos antes de que empiece a correr.' : r.estado === 'pausada' ? 'Guardado (sigue pausado).' : 'Guardado: ya está corriendo para los socios.');
      router.refresh();
      setTimeout(onCerrar, 1500);
    });
  }

  return (
    <div className="tarjeta space-y-5 p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-extrabold text-violeta">{b ? 'Editar beneficio' : 'Nuevo beneficio Club'}</h3>
        <button className="grid h-9 w-9 place-items-center rounded-full bg-lavanda/60" onClick={onCerrar} aria-label="Cerrar">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid gap-3">
        <label>
          <span className="etiqueta-campo">Nombre de la promoción</span>
          <input className="campo" value={nombre} onChange={(e) => setNombre(e.target.value.slice(0, 60))} placeholder="10% para socios" />
        </label>
        <label>
          <span className="etiqueta-campo">Descripción (opcional)</span>
          <input className="campo" value={descripcion} onChange={(e) => setDescripcion(e.target.value.slice(0, 300))} placeholder="Válido en toda la tienda, solo para socios del Club" />
        </label>
      </div>

      <div>
        <p className="etiqueta-campo">Tipo de beneficio</p>
        <div className="flex flex-wrap gap-2">
          {([
            ['descuento', 'Descuento en el precio', Percent],
            ['envio', 'Envío para socios', Truck],
            ['anticipado', 'Acceso anticipado', Clock],
            ['puntos', 'Puntos (cashback)', Coins],
          ] as const).map(([c, txt, Icono]) => (
            <button key={c} type="button" onClick={() => cambiarClase(c)} className={`chip ${clase === c ? 'chip-activo' : ''}`}>
              <Icono className="h-4 w-4" /> {txt}
            </button>
          ))}
        </div>
      </div>

      {clase === 'descuento' && (
        <>
      <div>
        <p className="etiqueta-campo">Tipo de descuento</p>
        <div className="flex gap-2">
          {(['pct', 'monto'] as const).map((t) => (
            <button key={t} type="button" onClick={() => { setTipo(t); setValor(t === 'pct' ? '10' : ''); }} className={`chip ${tipo === t ? 'chip-activo' : ''}`}>
              {t === 'pct' ? 'Porcentaje (%)' : 'Monto fijo (Gs.)'}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label>
            <span className="etiqueta-campo">{tipo === 'pct' ? 'Descuento' : 'Descuento en Gs.'}</span>
            <div className="relative">
              {tipo === 'monto' && <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[15px] font-bold text-carbon-500">Gs.</span>}
              <input
                className={`campo ${tipo === 'monto' ? 'pl-12' : 'pr-8'}`}
                inputMode="numeric"
                value={tipo === 'monto' ? miles(parseGs(valor)) : valor}
                onChange={(e) => setValor(tipo === 'pct' ? e.target.value.replace(/[^\d.,]/g, '').slice(0, 4) : e.target.value)}
              />
              {tipo === 'pct' && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-carbon-500">%</span>}
            </div>
          </label>
          <CampoGs etiqueta={tipo === 'monto' ? 'Compra mínima (obligatoria)' : 'Compra mínima (opcional)'} valor={minimo} onChange={setMinimo} placeholder="300.000" />
          <CampoGs etiqueta="Tope por pedido (opcional)" valor={tope} onChange={setTope} placeholder="50.000" />
        </div>
        <p className="mt-1 text-[11px] text-carbon-500">La compra mínima se mide con las prendas que participan, después del descuento Multiplica.</p>
        {necesitaAprobacion && v > 0 && (
          <div className="mt-2">
            <Aviso tipo="alerta">Este beneficio supera el {LIMITE_APROBACION}%: lo revisa Pasamanos antes de que empiece a correr.</Aviso>
          </div>
        )}
      </div>

        </>
      )}
      {clase === 'envio' && (
        <>
      <div>
        <p className="etiqueta-campo">Qué le das al socio</p>
        <div className="flex flex-wrap gap-2">
          {([
            ['envio_gratis', 'Envío gratis'],
            ['envio_fijo', 'Envío a precio fijo'],
            ['envio_pct', 'Un % del envío'],
          ] as const).map(([t, txt]) => (
            <button key={t} type="button" onClick={() => { setTipo(t); setValor(''); }} className={`chip ${tipo === t ? 'chip-activo' : ''}`}>
              {txt}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {tipo === 'envio_fijo' && <CampoGs etiqueta="El socio paga" valor={valor} onChange={setValor} placeholder="10.000" />}
          {tipo === 'envio_pct' && (
            <label>
              <span className="etiqueta-campo">Vos pagás</span>
              <div className="relative">
                <input className="campo pr-8" inputMode="numeric" value={valor} onChange={(e) => setValor(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="50" />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-carbon-500">%</span>
              </div>
            </label>
          )}
          <CampoGs etiqueta="Compra mínima en tu tienda (opcional)" valor={minimo} onChange={setMinimo} placeholder="150.000" />
          <CampoGs etiqueta="Tope por pedido (opcional)" valor={tope} onChange={setTope} placeholder="Sin tope" />
        </div>
        <p className="mt-1 text-[11px] text-carbon-500">La compra mínima se mide con lo que paga el socio en tu tienda, ya con los descuentos. Bolt, Uber y la entrega en mano no entran: esos se pagan aparte.</p>
      </div>

      <div>
        <p className="etiqueta-campo">Formas de entrega (si no elegís ninguna, valen todas)</p>
        <div className="flex flex-wrap gap-2">
          {tarifas.map((t) => (
            <button
              key={t.codigo}
              type="button"
              onClick={() => setMetodos((x) => (x.includes(t.codigo) ? x.filter((y) => y !== t.codigo) : [...x, t.codigo]))}
              className={`chip ${metodos.includes(t.codigo) ? 'chip-activo' : ''}`}
            >
              {t.nombre} · {gs(t.precio_gs)}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="etiqueta-campo">Solo para envíos a (opcional)</p>
        <div className="flex flex-wrap gap-2">
          {DEPARTAMENTOS.map((d) => (
            <button key={d} type="button" onClick={() => setDeptos((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]))} className={`chip ${deptos.includes(d) ? 'chip-activo' : ''}`}>
              {d}
            </button>
          ))}
        </div>
        <label className="mt-3 block">
          <span className="etiqueta-campo">Ciudades (opcional, separadas por coma)</span>
          <input className="campo" value={ciudades} onChange={(e) => setCiudades(e.target.value.slice(0, 300))} placeholder="Luque, San Lorenzo, Fernando de la Mora" />
        </label>
      </div>

        </>
      )}
      {clase === 'anticipado' && (
        <>
      <div>
        <p className="etiqueta-campo">Cuánto tiempo son solo para socios</p>
        <div className="flex flex-wrap items-center gap-2">
          {[12, 24, 48, 72].map((h) => (
            <button key={h} type="button" onClick={() => setValor(String(h))} className={`chip ${Number(valor) === h ? 'chip-activo' : ''}`}>
              {h} horas
            </button>
          ))}
          <input className="campo h-10 w-28 text-sm" inputMode="numeric" value={valor} onChange={(e) => setValor(e.target.value.replace(/\D/g, '').slice(0, 3))} aria-label="Horas" />
          <span className="text-sm text-carbon-500">horas (máx. 168)</span>
        </div>
        <p className="mt-2 text-[12px] text-carbon-500">
          Durante ese tiempo los demás ven la prenda con el aviso &quot;Acceso anticipado Club&quot; y la hora en que se libera, pero solo los socios la pueden comprar.
          Con &quot;Todo lo nuevo&quot;, cuenta desde que publicás cada prenda; con productos elegidos, desde que empieza el beneficio.
        </p>
      </div>

        </>
      )}
      {clase === 'puntos' && (
        <>
      <div>
        <p className="etiqueta-campo">Cuánto devolvés en puntos</p>
        <div className="flex flex-wrap items-center gap-2">
          {[3, 5, 10, 15].map((x) => (
            <button key={x} type="button" onClick={() => setValor(String(x))} className={`chip ${Number(valor) === x ? 'chip-activo' : ''}`}>
              {x}%
            </button>
          ))}
          <div className="relative w-28">
            <input className="campo h-10 pr-8 text-sm" inputMode="numeric" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d.,]/g, '').slice(0, 4))} aria-label="Porcentaje" />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-carbon-500">%</span>
          </div>
          <span className="text-sm text-carbon-500">de la compra (máx. {MAX_CASHBACK}%)</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <CampoGs etiqueta="Compra mínima (opcional)" valor={minimo} onChange={setMinimo} placeholder="150.000" />
          <CampoGs etiqueta="Máximo de puntos por pedido (opcional)" valor={tope} onChange={setTope} placeholder="Sin tope" />
        </div>
        <p className="mt-2 text-[12px] text-carbon-500">
          1 punto = Gs. 1. El socio gana los puntos sobre lo que paga por tus productos (sin envío). Quedan pendientes hasta 7 días después de la entrega
          confirmada y después los puede usar en tu tienda: hasta el 10% de una compra de Gs. 100.000 o más, con al menos 5.000 puntos. Vencen a los 180 días.
          Si el pedido se cancela o se devuelve, los puntos se anulan.
        </p>
      </div>
        </>
      )}
      {conProductos && (
        <>
      <div>
        <p className="etiqueta-campo">{clase === 'anticipado' ? '¿Qué productos?' : '¿En qué productos?'}</p>
        <div className="flex flex-wrap gap-2">
          {([
            ['todo', clase === 'anticipado' ? 'Todo lo nuevo que publique' : 'Toda la tienda'],
            ['categorias', clase === 'anticipado' ? 'Lo nuevo de algunas categorías' : 'Por categoría'],
            ['productos', 'Productos elegidos'],
          ] as const).map(([k, t]) => (
            <button key={k} type="button" onClick={() => setAlcance(k)} className={`chip ${alcance === k ? 'chip-activo' : ''}`}>
              {t}
            </button>
          ))}
        </div>
        {alcance === 'categorias' && (
          <div className="mt-3 flex flex-wrap gap-2">
            {CATS.map((c) => (
              <button
                key={c.slug}
                type="button"
                onClick={() => setCategorias((x) => (x.includes(c.slug) ? x.filter((y) => y !== c.slug) : [...x, c.slug]))}
                className={`chip ${categorias.includes(c.slug) ? 'chip-activo' : ''}`}
              >
                {c.nombre}
              </button>
            ))}
          </div>
        )}
        {alcance === 'productos' && (
          <div className="mt-3 space-y-2">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-carbon-300" />
              <input className="campo h-10 pl-10 text-sm" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar producto" />
            </label>
            <ul className="max-h-60 divide-y divide-carbon/5 overflow-y-auto rounded-2xl border border-carbon/10 text-sm">
              {filtradas.map((p) => (
                <li key={p.id}>
                  <label className="flex items-center gap-3 px-3 py-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-violeta"
                      checked={elegidas.includes(p.id)}
                      onChange={() => setElegidas((x) => (x.includes(p.id) ? x.filter((y) => y !== p.id) : [...x, p.id]))}
                    />
                    <span className="flex-1 truncate">
                      {p.titulo} <span className="text-carbon-500">· {p.talle}</span>
                    </span>
                    <span className="font-bold">{gs(p.precio)}</span>
                  </label>
                </li>
              ))}
              {!filtradas.length && <li className="px-3 py-2 text-carbon-500">No hay productos con ese nombre.</li>}
            </ul>
            <p className="text-[12px] text-carbon-500">{elegidas.length} elegidos</p>
          </div>
        )}
      </div>

        </>
      )}
      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className="etiqueta-campo">Empieza (opcional)</span>
          <input type="date" className="campo" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label>
          <span className="etiqueta-campo">Termina (opcional)</span>
          <input type="date" className="campo" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        {clase !== 'anticipado' && (<>
        <label>
          <span className="etiqueta-campo">Usos máximos (opcional)</span>
          <input className="campo" inputMode="numeric" value={usos} onChange={(e) => setUsos(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Sin límite" />
        </label>
        <label>
          <span className="etiqueta-campo">Veces por comprador (opcional)</span>
          <input className="campo" inputMode="numeric" value={porComprador} onChange={(e) => setPorComprador(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="Sin límite" />
        </label>
        <CampoGs etiqueta={clase === 'puntos' ? 'Presupuesto total en puntos (opcional)' : 'Presupuesto total (opcional)'} valor={presupuesto} onChange={setPresupuesto} placeholder="Sin límite" />
        </>)}
      </div>

      {clase === 'descuento' && (
        <>
      <div className="space-y-2">
        <p className="etiqueta-campo">Se acumula con</p>
        <Interruptor valor={acMulti} onChange={setAcMulti} texto="Pasamanos Multiplica (descuento por llevar varias)" />
        <Interruptor valor={acIndiv} onChange={setAcIndiv} texto="Productos que ya tienen descuento propio" />
        <Interruptor valor={acClub} onChange={setAcClub} texto="Otros beneficios Club tuyos que también se acumulen" />
      </div>

      <section className="space-y-3 rounded-2xl bg-fondo p-4">
        <h4 className="flex items-center gap-2 font-extrabold text-violeta">
          <Calculator className="h-4 w-4" /> Cuánto recibirías
        </h4>
        <div className="grid grid-cols-2 gap-3">
          <CampoGs etiqueta="Venta de ejemplo" valor={venta} onChange={setVenta} placeholder={miles(Math.max(min, 300000))} />
          <CampoGs etiqueta="Descuento Multiplica (si hay)" valor={multi} onChange={setMulti} placeholder="0" />
        </div>
        <dl className="space-y-1 text-sm">
          <Fila t="Precio de los productos" v={gs(ventaN)} />
          {parseGs(multi) > 0 && <Fila t="− Pasamanos Multiplica" v={gs(parseGs(multi))} />}
          <Fila t="− Descuento Club" v={sim.alcanza ? gs(sim.club) : `No llega al mínimo de ${gs(min)}`} />
          <Fila t="Paga el comprador" v={gs(sim.paga)} fuerte />
          <Fila t={`− Comisión Pasamanos (${comisionPct}%)`} v={gs(sim.comision)} />
          <Fila t="Recibís" v={gs(sim.recibe)} fuerte />
        </dl>
        <p className="text-[11px] text-carbon-500">Ejemplo aproximado, sin envío. El descuento Club lo pagás vos: Pasamanos no lo cubre.</p>
      </section>

        </>
      )}
      {clase === 'envio' && (
        <>
      <section className="space-y-3 rounded-2xl bg-fondo p-4">
        <h4 className="flex items-center gap-2 font-extrabold text-violeta">
          <Calculator className="h-4 w-4" /> Cuánto pagás por cada envío
        </h4>
        {!tarifasSim.length && <p className="text-sm text-carbon-500">No hay formas de entrega con precio fijo activas.</p>}
        <dl className="space-y-1 text-sm">
          {tarifasSim.map((t) => {
            const tienda = envioQuePagaLaTienda(tipo, v, t.precio_gs, parseGs(tope));
            return <Fila key={t.codigo} t={`${t.nombre} (${gs(t.precio_gs)})`} v={`socio ${gs(t.precio_gs - tienda)} · vos ${gs(tienda)}`} />;
          })}
        </dl>
        <p className="text-[11px] text-carbon-500">Un envío por pedido. Lo que pagás se descuenta de lo que cobrás por esa venta; la transportadora cobra lo de siempre y Pasamanos no lo cubre.</p>
      </section>
        </>
      )}

      {clase === 'puntos' && (
      <section className="space-y-3 rounded-2xl bg-fondo p-4">
        <h4 className="flex items-center gap-2 font-extrabold text-violeta">
          <Calculator className="h-4 w-4" /> Cuánto recibirías
        </h4>
        <div className="grid grid-cols-2 gap-3">
          <CampoGs etiqueta="Venta de ejemplo" valor={venta} onChange={setVenta} placeholder={miles(Math.max(min, 300000))} />
          <CampoGs etiqueta="Descuento Multiplica (si hay)" valor={multi} onChange={setMulti} placeholder="0" />
        </div>
        <dl className="space-y-1 text-sm">
          <Fila t="Paga el socio por tus productos" v={gs(pagaSim)} fuerte />
          <Fila t={`− Comisión Pasamanos (${comisionPct}%)`} v={gs(comSim)} />
          <Fila t="− Puntos que regalás" v={pagaSim >= min ? gs(ptsSim) : `No llega al mínimo de ${gs(min)}`} />
          <Fila t="Recibís" v={gs(pagaSim - comSim - ptsSim)} fuerte />
        </dl>
        <p className="text-[11px] text-carbon-500">
          Los puntos se descuentan de lo que cobrás por esa venta y Pasamanos los guarda hasta que el socio los usa en tu tienda. Cuando los usa, cobrás la venta completa.
        </p>
      </section>
      )}

      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">{ok}</Aviso>}
      <button className="btn-primario w-full" disabled={pendiente} onClick={guardar}>
        {pendiente && <Loader2 className="h-5 w-5 animate-spin" />} {b ? 'Guardar cambios' : 'Publicar beneficio'}
      </button>
    </div>
  );
}

function Fila({ t, v, fuerte = false }: { t: string; v: string; fuerte?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${fuerte ? 'font-extrabold text-violeta' : 'text-carbon'}`}>
      <dt>{t}</dt>
      <dd>{v}</dd>
    </div>
  );
}

function Interruptor({ valor, onChange, texto }: { valor: boolean; onChange: (v: boolean) => void; texto: string }) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-2xl bg-fondo px-4 py-2.5 text-sm">
      <span>{texto}</span>
      <input type="checkbox" className="h-5 w-5 accent-violeta" checked={valor} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function CampoGs({ etiqueta, valor, onChange, placeholder }: { etiqueta: string; valor: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label>
      <span className="etiqueta-campo">{etiqueta}</span>
      <div className="relative">
        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[15px] font-bold text-carbon-500">Gs.</span>
        <input className="campo pl-12" inputMode="numeric" value={miles(parseGs(valor))} onChange={(e) => onChange(String(parseGs(e.target.value) || ''))} placeholder={placeholder} />
      </div>
    </label>
  );
}

function alcanceTexto(b: BeneficioClub, tarifas: TarifaFija[]) {
  if (esEnvio(b.tipo)) {
    const entregas = b.metodos?.length ? b.metodos.map((m) => tarifas.find((t) => t.codigo === m)?.nombre ?? m).join(', ') : 'Todas las entregas con precio fijo';
    const donde = [b.departamentos?.join(', '), b.ciudades?.join(', ')].filter(Boolean).join(' · ');
    return donde ? `${entregas} · ${donde}` : entregas;
  }
  if (b.tipo === 'cashback') return 'Toda la tienda · puntos para usar en tu tienda';
  if (b.tipo === 'anticipado') {
    return b.prendas?.length ? `${b.prendas.length} productos elegidos` : b.categorias?.length ? `Lo nuevo de ${b.categorias.map(nombreCategoria).join(', ')}` : 'Todo lo nuevo que publiques';
  }
  return b.prendas?.length ? `${b.prendas.length} productos` : b.categorias?.length ? b.categorias.map(nombreCategoria).join(', ') : 'Toda la tienda';
}
