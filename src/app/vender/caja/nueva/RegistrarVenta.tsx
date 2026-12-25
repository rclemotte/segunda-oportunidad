'use client';

import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Banknote, CalendarDays, Check, ChevronRight, CreditCard, Facebook, Instagram, Link2, Loader2, MessageCircle, Minus, PackagePlus, Plus,
  Store, Trash2, UserPlus, UserRound, type LucideIcon,
} from 'lucide-react';
import { Logo } from '@/components/Logo';
import { gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { Aviso } from '@/components/ui/Aviso';
import { Buscador, Chips } from '@/components/ui/Selectores';
import { CampoGs } from '@/components/ui/CampoGs';
import { Hoja } from '@/components/ui/Hoja';
import { CANALES, diaMes, FRECUENCIAS, hoyPy, MEDIOS_PAGO, planDeCuotas, type Frecuencia } from '@/lib/ventaLocal';
import { registrarVenta } from '../actions';
import { guardarCliente } from '../../clientes/actions';
import { textoTalle } from '@/lib/catalogo';

export type ProductoPV = { id: string; titulo: string; talle: string; precio_gs: number; stock: number; foto: string | null; sku: string; codigo?: string };
export type ClientePV = { id: string; nombre: string; telefono: string };
/** `libre`: producto que no está cargado en Pasamanos (no descuenta stock) */
type Linea = ProductoPV & { cantidad: number; precio: number; libre?: boolean; costo?: number };

const ICONO_CANAL: Record<string, LucideIcon> = { local: Store, instagram: Instagram, whatsapp: MessageCircle, facebook: Facebook, otro: Link2 };
const FORMAS = [
  { v: 'contado', label: 'Contado', icono: Banknote },
  { v: 'tarjeta', label: 'Tarjeta', icono: CreditCard },
  { v: 'credito', label: 'Crédito (cuotas)', icono: CalendarDays },
] as const;
const MEDIOS_CONTADO = MEDIOS_PAGO.filter((m) => m.v !== 'tarjeta');
const CUOTAS = [1, 2, 3, 6, 12];

export function RegistrarVenta({ productos, clientes: clientesIniciales, clienteInicial, empleados }: { productos: ProductoPV[]; clientes: ClientePV[]; clienteInicial?: string; empleados: { id: string; nombre: string }[] }) {
  const router = useRouter();
  const [canal, setCanal] = useState('local');
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [clientes, setClientes] = useState(clientesIniciales);
  const [clienteId, setClienteId] = useState(clientesIniciales.some((c) => c.id === clienteInicial) ? clienteInicial! : '');
  const [hoja, setHoja] = useState<'' | 'cliente' | 'producto'>('');
  const [forma, setForma] = useState<(typeof FORMAS)[number]['v']>('contado');
  const [medio, setMedio] = useState('efectivo');
  const [cuotas, setCuotas] = useState(3);
  const [frecuencia, setFrecuencia] = useState<Frecuencia>('mensual');
  const [primera, setPrimera] = useState(() => hoyPy(30));
  const [entrega, setEntrega] = useState(0);
  const [entregaMedio, setEntregaMedio] = useState('efectivo');
  const [descuento, setDescuento] = useState(0);
  const [nota, setNota] = useState('');
  const [empleadoId, setEmpleadoId] = useState('');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();

  const subtotal = lineas.reduce((s, l) => s + l.cantidad * l.precio, 0);
  const desc = Math.min(descuento, subtotal);
  const total = subtotal - desc;
  const cliente = clientes.find((c) => c.id === clienteId);
  const plan = planDeCuotas(total - entrega, cuotas, primera, frecuencia);

  function agregar(p: ProductoPV) {
    setError('');
    setLineas((ls) => {
      const ya = ls.find((l) => l.id === p.id);
      if (ya) return ls.map((l) => (l.id === p.id ? { ...l, cantidad: Math.min(l.cantidad + 1, p.stock) } : l));
      return [...ls, { ...p, cantidad: 1, precio: p.precio_gs }];
    });
    setHoja('');
  }
  const cambiar = (id: string, c: Partial<Linea>) => setLineas((ls) => ls.map((l) => (l.id === id ? { ...l, ...c } : l)));

  const registrar = () =>
    start(async () => {
      setError('');
      if (!lineas.length) return setError('Agregá al menos un producto.');
      if (forma === 'credito') {
        if (!clienteId) return setError('Para vender en cuotas elegí el cliente.');
        if (entrega >= total) return setError('La entrega inicial tiene que ser menor que el total. Si pagó todo, elegí Contado.');
        if (!plan.length) return setError('Revisá la fecha de la primera cuota.');
      }
      const r = await registrarVenta({
        items: lineas.map((l) =>
          l.libre
            ? { titulo: l.titulo, cantidad: l.cantidad, precio_gs: l.precio, costo_gs: l.costo || null }
            : { prenda_id: l.id, cantidad: l.cantidad, precio_gs: l.precio },
        ),
        medioPago: forma === 'contado' ? medio : forma,
        clienteId: clienteId || null,
        descuentoGs: desc,
        canal,
        nota,
        empleadoId: empleadoId || null,
        credito: forma === 'credito' ? { cuotas, primerVence: primera, frecuencia, entregaGs: entrega, entregaMedio } : null,
      });
      if (r.error || !r.id) return setError(r.error ?? 'No pudimos registrar la venta');
      router.push(`/vender/caja/venta/${r.id}?nueva=1`);
      router.refresh();
    });

  return (
    <div className="space-y-5">
      <section aria-labelledby="canal">
        <h2 id="canal" className="mb-2 text-[15px] font-extrabold text-tinta">¿Dónde realizaste la venta?</h2>
        <div className="grid grid-cols-3 gap-2">
          {CANALES.map((c) => (
            <Opcion key={c.v} icono={ICONO_CANAL[c.v]} activa={canal === c.v} elegir={() => setCanal(c.v)}>{c.label}</Opcion>
          ))}
        </div>
      </section>

      {canal === 'pasamanos' ? (
        <div className="space-y-3">
          <Aviso tipo="ok" titulo="Estas ventas se registran solas">
            Lo que te compran en Pasamanos ya descuenta stock y suma en tus números. Si lo cargaras acá, contaría dos veces.
          </Aviso>
          <Link href="/vender/pedidos" className="btn-primario w-full">Ver mis ventas de Pasamanos</Link>
        </div>
      ) : (
        <>
          <section aria-labelledby="cliente">
            <h2 id="cliente" className="mb-2 text-[15px] font-extrabold text-tinta">
              Cliente {forma !== 'credito' && <span className="text-[12.5px] font-semibold text-carbon-500">(opcional)</span>}
            </h2>
            <button type="button" onClick={() => setHoja('cliente')} className="tarjeta flex min-h-[48px] w-full items-center gap-3 rounded-2xl px-3.5 py-2 text-left">
              <UserRound className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-[14px]">
                {cliente ? <b className="text-tinta">{cliente.nombre}</b> : <span className="text-carbon-500">Elegir o agregar cliente</span>}
                {cliente?.telefono && <span className="text-carbon-500"> · {cliente.telefono}</span>}
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
            </button>
          </section>

          <section aria-labelledby="productos">
            <h2 id="productos" className="mb-2 text-[15px] font-extrabold text-tinta">Productos {lineas.length > 0 && `(${lineas.length})`}</h2>
            {lineas.length > 0 && (
              <ul className="tarjeta mb-2 divide-y divide-violeta-100 rounded-2xl px-3">
                {lineas.map((l) => (
                  <li key={l.id} className="py-3">
                    <div className="flex items-start gap-3">
                      {l.libre ? (
                        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-lila text-violeta"><PackagePlus className="h-6 w-6" aria-hidden /></span>
                      ) : (
                        <img src={urlFoto(l.foto)} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-bold text-tinta">{l.titulo}</p>
                        <p className="text-[12px] text-carbon-500">{l.libre ? 'No descuenta stock' : `${textoTalle(l.talle)} · quedan ${l.stock}`}</p>
                      </div>
                      <button type="button" onClick={() => setLineas((ls) => ls.filter((x) => x.id !== l.id))} aria-label={`Quitar ${l.titulo}`} className="-mr-2 -mt-1 grid h-10 w-10 shrink-0 place-items-center text-carbon-500">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex items-center">
                        <Paso etiqueta="Restar" icono={Minus} apagado={l.cantidad <= 1} tocar={() => cambiar(l.id, { cantidad: l.cantidad - 1 })} />
                        <span className="w-9 text-center text-[15px] font-extrabold" aria-label={`Cantidad ${l.cantidad}`}>{l.cantidad}</span>
                        <Paso etiqueta="Sumar" icono={Plus} apagado={!l.libre && l.cantidad >= l.stock} tocar={() => cambiar(l.id, { cantidad: l.cantidad + 1 })} />
                      </div>
                      <label className="flex items-center gap-1.5 text-[12px] text-carbon-500">
                        c/u Gs.
                        <CampoGs valor={l.precio} cambiar={(precio) => cambiar(l.id, { precio })} className="h-10 w-28 rounded-xl border border-violeta-200 bg-white px-2.5 text-right text-[16px] font-bold text-tinta outline-none focus:border-violeta" />
                      </label>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => setHoja('producto')} className="btn-secundario w-full"><Plus className="h-5 w-5" /> Agregar producto</button>
          </section>

          <section aria-labelledby="pago">
            <h2 id="pago" className="mb-2 text-[15px] font-extrabold text-tinta">Forma de pago</h2>
            <div className="grid grid-cols-3 gap-2">
              {FORMAS.map((f) => (
                <Opcion key={f.v} icono={f.icono} activa={forma === f.v} elegir={() => setForma(f.v)}>{f.label}</Opcion>
              ))}
            </div>
            {forma === 'contado' && <Chips etiqueta="Medio de pago" opciones={MEDIOS_CONTADO} valor={medio} elegir={setMedio} />}
            {forma === 'credito' && (
              <div className="tarjeta mt-2.5 space-y-3.5 rounded-2xl p-3.5">
                <div>
                  <span className="etiqueta-campo">Cantidad de cuotas</span>
                  <div className="flex gap-1.5">
                    {CUOTAS.map((n) => (
                      <button key={n} type="button" aria-pressed={cuotas === n} onClick={() => setCuotas(n)} className={`h-11 min-w-0 flex-1 rounded-xl border text-[14px] font-bold ${cuotas === n ? 'border-violeta bg-violeta text-white' : 'border-violeta-200 bg-white text-tinta'}`}>{n}</button>
                    ))}
                    <input
                      aria-label="Otra cantidad de cuotas"
                      className={`h-11 w-14 rounded-xl border text-center text-[16px] font-bold outline-none focus:border-violeta ${CUOTAS.includes(cuotas) ? 'border-violeta-200' : 'border-violeta bg-violeta-50'}`}
                      inputMode="numeric"
                      placeholder="Otra"
                      value={CUOTAS.includes(cuotas) || !cuotas ? '' : cuotas}
                      onChange={(e) => setCuotas(Math.min(36, Number(e.target.value.replace(/\D/g, '')) || 0))}
                    />
                  </div>
                </div>
                {cuotas > 1 && <Chips etiqueta="Cada cuánto paga" opciones={FRECUENCIAS} valor={frecuencia} elegir={(v) => setFrecuencia(v as Frecuencia)} />}
                <label className="block">
                  <span className="etiqueta-campo">{cuotas > 1 ? 'Vence la primera cuota' : 'Vence'}</span>
                  <input type="date" className="campo min-w-0 text-[16px]" value={primera} min={hoyPy()} max={hoyPy(366)} onChange={(e) => setPrimera(e.target.value)} />
                </label>
                <label className="block">
                  <span className="etiqueta-campo">Entrega inicial (opcional)</span>
                  <CampoGs valor={entrega} cambiar={setEntrega} className="campo text-[16px]" />
                </label>
                {entrega > 0 && <Chips etiqueta="La entrega la pagó con" opciones={MEDIOS_PAGO} valor={entregaMedio} elegir={setEntregaMedio} />}
                {plan.length > 0 && (
                  <ul className="rounded-xl bg-lila/60 px-3 py-2 text-[13px]" aria-label="Plan de cuotas">
                    {plan.slice(0, 4).map((c) => (
                      <li key={c.numero} className="flex justify-between py-0.5"><span className="text-carbon-500">Cuota {c.numero} · {diaMes(c.vence)}</span><b>{gs(c.monto)}</b></li>
                    ))}
                    {plan.length > 4 && <li className="py-0.5 text-carbon-500">y {plan.length - 4} cuotas más, hasta el {diaMes(plan[plan.length - 1].vence)}</li>}
                  </ul>
                )}
              </div>
            )}
          </section>

          {empleados.length > 0 && (
            <section aria-labelledby="vendio">
              <h2 id="vendio" className="text-[15px] font-extrabold text-tinta">¿Quién vendió?</h2>
              <Chips etiqueta="Quién vendió" opciones={[{ v: '', label: 'Yo' }, ...empleados.map((e) => ({ v: e.id, label: e.nombre }))]} valor={empleadoId} elegir={setEmpleadoId} />
            </section>
          )}

          <details className="tarjeta group rounded-2xl">
            <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-3.5 text-[14px] font-bold text-violeta [&::-webkit-details-marker]:hidden">
              <span className="flex-1">Descuento y nota</span>
              {desc > 0 && <span className="text-carbon-500">−{gs(desc)}</span>}
              <ChevronRight className="h-5 w-5 transition-transform group-open:rotate-90" aria-hidden />
            </summary>
            <div className="space-y-3 px-3.5 pb-3.5">
              <label className="block"><span className="etiqueta-campo">Descuento (Gs.)</span><CampoGs valor={descuento} cambiar={setDescuento} className="campo text-[16px]" /></label>
              <label className="block"><span className="etiqueta-campo">Nota</span><input className="campo text-[16px]" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} placeholder="Opcional" /></label>
            </div>
          </details>

          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-2xl bg-lila px-4 py-3">
              <span className="text-[13.5px] font-semibold text-tinta">Total de la venta</span>
              <span className="text-[19px] font-extrabold text-tinta">{gs(total)}</span>
            </div>
            {error && <Aviso tipo="error">{error}</Aviso>}
            <button type="button" className="btn w-full bg-lima text-violeta-800 hover:bg-lima-600" onClick={registrar} disabled={pendiente || !lineas.length}>
              {pendiente ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" strokeWidth={3} />} Registrar venta
            </button>
            <p className="text-center text-[12px] text-carbon-500">Las ventas fuera de Pasamanos no pagan comisión.</p>
          </div>
        </>
      )}

      <Hoja titulo="Cliente" abierta={hoja === 'cliente'} cerrar={() => setHoja('')}>
        <ElegirCliente
          clientes={clientes}
          elegido={clienteId}
          elegir={(id) => { setClienteId(id); setHoja(''); }}
          creado={(c) => { setClientes((cs) => [...cs, c].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))); setClienteId(c.id); setHoja(''); }}
        />
      </Hoja>
      <Hoja titulo="Agregar producto" abierta={hoja === 'producto'} cerrar={() => setHoja('')}>
        <ElegirProducto
          productos={productos}
          enVenta={(id) => lineas.find((l) => l.id === id)?.cantidad ?? 0}
          elegir={agregar}
          libre={(titulo, precio, costo) => {
            setLineas((ls) => [...ls, { id: `libre-${Date.now()}`, titulo, talle: '', precio_gs: precio, stock: 0, foto: null, sku: '', cantidad: 1, precio, costo, libre: true }]);
            setHoja('');
          }}
        />
      </Hoja>
    </div>
  );
}

function Opcion({ icono: Icono, activa, elegir, children }: { icono?: LucideIcon; activa: boolean; elegir: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={elegir}
      aria-pressed={activa}
      className={`flex h-[76px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border px-1 text-center text-[12.5px] font-bold leading-tight transition active:scale-95 ${
        activa ? 'border-violeta bg-degrade-violeta text-white shadow-flotante' : 'border-violeta-200 bg-white text-tinta'
      }`}
    >
      {/* Sin ícono propio = Pasamanos: va el isotipo */}
      {Icono ? <Icono className={`h-6 w-6 shrink-0 ${activa ? '' : 'text-violeta'}`} strokeWidth={1.9} aria-hidden /> : <Logo conTexto={false} className="!h-6" />}
      {children}
    </button>
  );
}

function Paso({ etiqueta, icono: Icono, apagado, tocar }: { etiqueta: string; icono: LucideIcon; apagado: boolean; tocar: () => void }) {
  return (
    <button type="button" className="grid h-10 w-10 place-items-center rounded-full bg-lila text-violeta disabled:opacity-40" disabled={apagado} onClick={tocar} aria-label={etiqueta}>
      <Icono className="h-4 w-4" />
    </button>
  );
}

function ElegirCliente({ clientes, elegido, elegir, creado }: { clientes: ClientePV[]; elegido: string; elegir: (id: string) => void; creado: (c: ClientePV) => void }) {
  const [q, setQ] = useState('');
  const [nuevo, setNuevo] = useState(!clientes.length);
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [error, setError] = useState('');
  const [pendiente, start] = useTransition();
  const t = q.trim().toLowerCase();
  const lista = clientes.filter((c) => !t || `${c.nombre} ${c.telefono}`.toLowerCase().includes(t)).slice(0, 50);

  const crear = () =>
    start(async () => {
      if (!nombre.trim()) return setError('Escribí el nombre del cliente.');
      const r = await guardarCliente(null, { nombre, telefono, ci_ruc: '', email: '', ciudad: '', notas: '' });
      if (r.error || !r.id) return setError(r.error ?? 'No pudimos guardar el cliente');
      creado({ id: r.id, nombre: nombre.trim(), telefono: telefono.trim() });
    });

  if (nuevo)
    return (
      <div className="space-y-3">
        <label className="block"><span className="etiqueta-campo">Nombre</span><input className="campo text-[16px]" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} autoFocus /></label>
        <label className="block"><span className="etiqueta-campo">Celular (para mandarle recordatorios)</span><input className="campo text-[16px]" inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} maxLength={30} placeholder="0981 123 456" /></label>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <button type="button" className="btn-primario w-full" onClick={crear} disabled={pendiente}>{pendiente && <Loader2 className="h-4 w-4 animate-spin" />} Guardar cliente</button>
        {clientes.length > 0 && <button type="button" className="btn w-full text-violeta" onClick={() => setNuevo(false)}>Volver a la lista</button>}
      </div>
    );

  return (
    <div className="space-y-3">
      <Buscador valor={q} cambiar={setQ} texto="Buscar por nombre o celular" />
      <button type="button" className="btn-secundario w-full" onClick={() => { setNombre(q); setNuevo(true); }}><UserPlus className="h-4 w-4" /> Cliente nuevo</button>
      <ul className="divide-y divide-violeta-100">
        {elegido && <li><button type="button" className="min-h-[48px] w-full text-left text-[14px] font-bold text-violeta" onClick={() => elegir('')}>Dejar la venta sin cliente</button></li>}
        {lista.map((c) => (
          <li key={c.id}>
            <button type="button" className="flex min-h-[52px] w-full items-center gap-3 py-1.5 text-left" onClick={() => elegir(c.id)}>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-lila font-extrabold uppercase text-violeta" aria-hidden>{c.nombre.trim().charAt(0)}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-bold">{c.nombre}</span><span className="block text-[12px] text-carbon-500">{c.telefono || 'Sin celular'}</span></span>
              {c.id === elegido && <Check className="h-5 w-5 shrink-0 text-violeta" aria-label="Elegido" />}
            </button>
          </li>
        ))}
      </ul>
      {!lista.length && <p className="text-[13px] text-carbon-500">Ningún cliente coincide.</p>}
    </div>
  );
}

function ElegirProducto({ productos, enVenta, elegir, libre }: { productos: ProductoPV[]; enVenta: (id: string) => number; elegir: (p: ProductoPV) => void; libre: (titulo: string, precio: number, costo: number) => void }) {
  const [q, setQ] = useState('');
  const [aMano, setAMano] = useState(!productos.length);
  const [titulo, setTitulo] = useState('');
  const [precio, setPrecio] = useState(0);
  const [costo, setCosto] = useState(0);
  const lista = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (t ? productos.filter((p) => `${p.titulo} ${p.sku} ${p.codigo ?? ''} ${p.talle}`.toLowerCase().includes(t)) : productos).slice(0, 40);
  }, [q, productos]);

  if (aMano)
    return (
      <div className="space-y-3">
        <p className="text-[13px] text-carbon-500">Para lo que vendiste y no tenés cargado en tu inventario. Suma en tus ventas, pero no descuenta stock.</p>
        <label className="block"><span className="etiqueta-campo">Qué vendiste</span><input className="campo text-[16px]" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} placeholder="Ej. Cinto de cuero" autoFocus /></label>
        <div className="grid grid-cols-2 gap-2">
          <label><span className="etiqueta-campo">Precio (Gs.)</span><CampoGs valor={precio} cambiar={setPrecio} className="campo text-[16px]" /></label>
          <label><span className="etiqueta-campo">Costo (opcional)</span><CampoGs valor={costo} cambiar={setCosto} className="campo text-[16px]" /></label>
        </div>
        <button type="button" className="btn-primario w-full" disabled={!titulo.trim() || !precio} onClick={() => libre(titulo.trim(), precio, costo)}>Agregar a la venta</button>
        {productos.length > 0 && <button type="button" className="btn w-full text-violeta" onClick={() => setAMano(false)}>Volver a mis productos</button>}
      </div>
    );

  return (
    <div className="space-y-3">
      <Buscador valor={q} cambiar={setQ} texto="Nombre, SKU, talle o código de barras" enter={() => {
        // Los lectores de código de barras escriben el número y mandan Enter
        const p = productos.find((x) => x.codigo && x.codigo === q.trim()) ?? (lista.length === 1 ? lista[0] : null);
        if (p && p.stock > enVenta(p.id)) elegir(p);
      }} />
      <button type="button" className="btn-secundario w-full" onClick={() => { setTitulo(q); setAMano(true); }}><PackagePlus className="h-4 w-4" /> No está en mi inventario</button>
      <ul className="divide-y divide-violeta-100">
        {lista.map((p) => {
          const quedan = p.stock - enVenta(p.id);
          return (
            <li key={p.id}>
              <button type="button" disabled={quedan < 1} onClick={() => elegir(p)} className="flex w-full items-center gap-3 py-2.5 text-left disabled:opacity-40">
                <img src={urlFoto(p.foto)} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" loading="lazy" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-bold">{p.titulo}</span>
                  <span className="block truncate text-[12px] text-carbon-500">{textoTalle(p.talle)} · {quedan} disp.{p.sku && ` · ${p.sku}`}</span>
                </span>
                <b className="shrink-0 text-[13.5px] text-violeta">{gs(p.precio_gs)}</b>
              </button>
            </li>
          );
        })}
      </ul>
      {!lista.length && <p className="text-[13px] text-carbon-500">Ningún producto con stock coincide.</p>}
    </div>
  );
}
