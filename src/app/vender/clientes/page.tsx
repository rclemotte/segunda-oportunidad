import Link from 'next/link';
import { ChevronRight, Megaphone, MessageCircle, Search, Users } from 'lucide-react';
import { cargarClientes, enDias, proximaFecha, textoSaludo, type ClienteCrm } from '@/lib/clientes';
import { sesionCompras } from '@/lib/compras';
import { gs } from '@/lib/format';
import { mensajesDeClientes, traerTodas } from '@/lib/panelVendedor';
import { diaMes } from '@/lib/ventaLocal';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { SinPlan } from '@/components/vendedor/SinPlan';
import { BotonWhatsapp } from './BotonWhatsapp';
import { BotonCliente } from './FormCliente';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Clientes' };

const ORDENES = [
  { v: 'nombre', label: 'A–Z' },
  { v: 'total', label: 'Más compraron' },
  { v: 'reciente', label: 'Compra reciente' },
];
const MOSTRAR = 100;

export default async function Clientes({ searchParams }: { searchParams: { q?: string; orden?: string; ver?: string; nuevo?: string } }) {
  const { supabase, user, vendedor, incluido } = await sesionCompras('/vender/clientes');
  const mensajes = await mensajesDeClientes(supabase);
  if (!incluido)
    return (
      <>
        {mensajes > 0 && <div className="contenedor max-w-3xl pt-4"><MensajesSinLeer n={mensajes} /></div>}
        <SinPlan titulo="Clientes" texto="Guardá a quienes te compran por cualquier canal, con sus talles, gustos, fechas especiales e historial." />
      </>
    );

  const crm = await cargarClientes(supabase);
  // Sin la 0108 queda la agenda con los datos de contacto
  const todos: ClienteCrm[] =
    crm ??
    (await traerTodas<ClienteCrm>((a, b) => supabase.from('clientes').select('id, nombre, telefono, ciudad, creado_en').eq('vendedor_id', user.id).order('nombre').order('id').range(a, b))).map((c) => ({
      ...c, talles_ropa: [], talles_calzado: [], preferencias: [], acepta_promos: true, compras: 0, total_gs: 0, ultima: null, debe_gs: 0, dias_cumple: null, fecha_nombre: null, dias_fecha: null, saludado: false, inactivo: false, contactado_en: null,
    }));

  const conFecha = todos.filter((c) => proximaFecha(c)).sort((a, b) => proximaFecha(a)!.dias - proximaFecha(b)!.dias);
  const inactivos = todos.filter((c) => c.inactivo).sort((a, b) => b.total_gs - a.total_gs);
  const deudores = todos.filter((c) => c.debe_gs > 0).sort((a, b) => b.debe_gs - a.debe_gs);
  const filtros = [
    { v: 'todos', label: 'Todos', lista: todos },
    { v: 'fechas', label: 'Fechas', lista: conFecha },
    { v: 'inactivos', label: 'Sin comprar', lista: inactivos },
    { v: 'deben', label: 'Te deben', lista: deudores },
  ];
  const ver = filtros.find((f) => f.v === searchParams.ver) ?? filtros[0];
  const orden = ORDENES.find((o) => o.v === searchParams.orden)?.v ?? 'nombre';
  const q = (searchParams.q ?? '').trim().toLowerCase();
  let lista = ver.lista.filter((c) => !q || [c.nombre, c.telefono, c.ciudad, ...c.talles_ropa, ...c.preferencias].join(' ').toLowerCase().includes(q));
  if (ver.v === 'todos' && orden === 'total') lista = [...lista].sort((a, b) => b.total_gs - a.total_gs);
  if (ver.v === 'todos' && orden === 'reciente') lista = [...lista].sort((a, b) => (b.ultima ?? '').localeCompare(a.ultima ?? ''));

  const compraron = todos.filter((c) => c.compras > 0).length;
  const volvieron = todos.filter((c) => c.compras > 1).length;
  const url = (p: Record<string, string>) => `/vender/clientes?${new URLSearchParams({ ...(ver.v !== 'todos' && { ver: ver.v }), ...(q && { q }), ...p })}`;

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Clientes" subtitulo="Los que te compran por cualquier canal" volver="/vender" />
      <MensajesSinLeer n={mensajes} />
      {!crm && <div className="mb-3"><Aviso tipo="alerta">Por ahora ves solo los datos de contacto. Las compras y las fechas vuelven en unos minutos.</Aviso></div>}

      {todos.length > 0 && crm && (
        <dl className="tarjeta mb-3 grid grid-cols-3 divide-x divide-violeta-100 p-3.5 text-center">
          {[['Clientes', todos.length], ['Compraron', compraron], ['Volvieron', volvieron]].map(([t, v]) => (
            <div key={t}><dt className="text-[11.5px] text-carbon-500">{t}</dt><dd className="text-[18px] font-extrabold text-tinta">{v}</dd></div>
          ))}
        </dl>
      )}
      <div className={`grid gap-2 ${crm && todos.length ? 'grid-cols-2' : ''}`}>
        <BotonCliente completa={!!crm} abrir={!!searchParams.nuevo} />
        {crm && todos.length > 0 && <Link href="/vender/clientes/promocion" className="btn-secundario px-2"><Megaphone className="h-4 w-4 shrink-0" aria-hidden /> Mandar promo</Link>}
      </div>

      {todos.length > 0 && (
        <>
          <form action="/vender/clientes" className="mt-4">
            {ver.v !== 'todos' && <input type="hidden" name="ver" value={ver.v} />}
            <label className="relative block">
              <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-carbon-500" aria-hidden />
              <input name="q" defaultValue={searchParams.q} className="campo pl-10 text-[16px]" placeholder="Nombre, celular, talle o gusto" aria-label="Buscar cliente" enterKeyHint="search" />
            </label>
          </form>
          <nav className="mt-3 flex flex-wrap gap-1.5" aria-label="Qué clientes ver">
            {filtros.filter((f) => f.v === 'todos' || f.lista.length || f.v === ver.v).map((f) => (
              <Link key={f.v} href={f.v === 'todos' ? '/vender/clientes' : `/vender/clientes?ver=${f.v}`} scroll={false} aria-current={ver.v === f.v ? 'true' : undefined} className={`chip h-10 px-3 text-[12.5px] ${ver.v === f.v ? 'chip-activo' : ''}`}>{f.label} ({f.lista.length})</Link>
            ))}
          </nav>
        </>
      )}
      {ver.v === 'inactivos' && <p className="mt-3 text-[13px] text-carbon-500">Hace más de 60 días que no te compran. Primero, los que más gastaron.</p>}
      {ver.v === 'fechas' && <p className="mt-3 text-[13px] text-carbon-500">Cumpleaños y fechas de los próximos 7 días.</p>}
      {ver.v === 'todos' && crm && todos.length > 5 && (
        <nav className="mt-2 flex gap-4 text-[12.5px]" aria-label="Ordenar">
          {ORDENES.map((o) => <Link key={o.v} href={url({ orden: o.v })} scroll={false} aria-current={orden === o.v ? 'true' : undefined} className={`flex h-9 items-center ${orden === o.v ? 'font-bold text-violeta' : 'text-carbon-500'}`}>{o.label}</Link>)}
        </nav>
      )}

      {lista.length ? (
        <ul className="tarjeta mt-3 divide-y divide-violeta-100 px-3.5">
          {lista.slice(0, MOSTRAR).map((c) => <Fila key={c.id} c={c} ver={ver.v} tienda={vendedor.alias} />)}
        </ul>
      ) : (
        <div className="mt-4">
          <Vacio icono={Users} titulo={todos.length ? 'Ningún cliente coincide' : 'Todavía no cargaste clientes'} texto={todos.length ? 'Probá con otra búsqueda.' : 'También podés agregarlos al registrar una venta.'} />
        </div>
      )}
      {lista.length > MOSTRAR && <p className="mt-2 text-[12.5px] text-carbon-500">Se muestran {MOSTRAR} de {lista.length}. Usá el buscador para encontrar a los demás.</p>}
    </div>
  );
}

function Fila({ c, ver, tienda }: { c: ClienteCrm; ver: string; tienda: string }) {
  const f = proximaFecha(c);
  const motivo = ver === 'fechas' && f ? f.motivo : ver === 'inactivos' && c.acepta_promos ? 'inactivo' : null;
  const w = motivo && linkWhatsapp(c.telefono, textoSaludo(motivo, c.nombre, tienda, f?.dias));
  const escrito = motivo === 'inactivo' ? !!c.contactado_en && Date.now() - new Date(c.contactado_en).getTime() < 30 * 86400_000 : c.saludado;
  const nota = ver === 'fechas' && f ? `${f.nombre} ${enDias(f.dias)}` : ver === 'inactivos' ? `Última compra: ${diaMes(c.ultima!)} · ${gs(c.total_gs)}` : c.compras ? `${c.compras} ${c.compras === 1 ? 'compra' : 'compras'} · última ${diaMes(c.ultima!)}` : c.telefono || 'Sin compras';
  return (
    <li className="flex items-center gap-2">
      <Link href={`/vender/clientes/${c.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-lila font-extrabold uppercase text-violeta" aria-hidden>{c.nombre.trim().charAt(0)}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2 text-[14px] font-bold leading-tight text-tinta">
            <span className="line-clamp-2 min-w-0">{c.nombre}</span>
            {!motivo && (ver === 'deben' ? <span className="shrink-0 text-error">{gs(c.debe_gs)}</span> : c.total_gs > 0 && <span className="shrink-0">{gs(c.total_gs)}</span>)}
          </span>
          <span className="mt-0.5 block text-[12px] leading-snug text-carbon-500">{nota}{ver === 'todos' && f && !c.saludado && <b className="text-violeta"> · {f.nombre} {enDias(f.dias)}</b>}</span>
        </span>
        {!motivo && <ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden />}
      </Link>
      {motivo && (w ? <BotonWhatsapp href={w} clienteId={c.id} motivo={motivo} texto={motivo === 'inactivo' ? 'Escribir' : 'Saludar'} hecho={escrito} /> : <span className="shrink-0 text-[12px] text-carbon-500">Sin celular</span>)}
    </li>
  );
}

/** Lo que cuenta la insignia de Clientes en el panel: mensajes sin leer de compradores */
function MensajesSinLeer({ n }: { n: number }) {
  if (!n) return null;
  return (
    <Link href="/mensajes?ver=ventas" className="tarjeta mb-3 flex items-center gap-3 p-3.5 text-sm font-bold text-violeta">
      <MessageCircle className="h-5 w-5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{n === 1 ? 'Tenés 1 mensaje sin leer de un comprador' : `Tenés ${n} mensajes sin leer de compradores`}</span>
      <ChevronRight className="h-5 w-5 shrink-0" aria-hidden />
    </Link>
  );
}
