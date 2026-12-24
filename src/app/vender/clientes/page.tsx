import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChevronRight, Lock, MessageCircle, Search, Users } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { planDelVendedor } from '@/lib/planes';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { mensajesDeClientes } from '@/lib/panelVendedor';
import { FormCliente } from './FormCliente';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Clientes' };

type Cliente = { id: string; nombre: string; telefono: string; ciudad: string; creado_en: string };
type Resumen = { compras: number; total: number; ultima: string };

const ORDENES = [
  { v: 'nombre', label: 'A–Z' },
  { v: 'total', label: 'Más compraron' },
  { v: 'reciente', label: 'Compra reciente' },
  { v: 'inactivos', label: 'Sin comprar hace 60 días' },
] as const;

export default async function Clientes({ searchParams }: { searchParams: { q?: string; orden?: string; nuevo?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/clientes');
  const { data: vendedor } = await supabase.from('vendedores').select('plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor) redirect('/vender');
  const [{ plan }, mensajes] = await Promise.all([planDelVendedor(supabase, vendedor), mensajesDeClientes(supabase)]);
  if (!plan.punto_venta) {
    return (
      <div className="contenedor max-w-3xl pt-4 md:pt-8">
        <Titulo titulo="Clientes" volver="/vender" />
        <MensajesSinLeer n={mensajes} />
        <Vacio
          icono={Lock}
          titulo="Tus clientes, en el plan Profesional"
          texto="Guardá a quienes te compran en el local, por Instagram o WhatsApp, con notas e historial de compras."
          accion={{ href: '/vender/suscripcion?plan=pro', label: 'Ver plan Profesional' }}
        />
      </div>
    );
  }

  const [{ data: cData }, { data: vData }] = await Promise.all([
    supabase.from('clientes').select('id, nombre, telefono, ciudad, creado_en').eq('vendedor_id', user.id).order('nombre').limit(2000),
    supabase.from('ventas_locales').select('cliente_id, total_gs, creado_en').eq('vendedor_id', user.id).not('cliente_id', 'is', null).is('anulada_en', null).limit(10000),
  ]);

  const resumen = new Map<string, Resumen>();
  for (const v of vData ?? []) {
    const r = resumen.get(v.cliente_id) ?? { compras: 0, total: 0, ultima: '' };
    r.compras += 1;
    r.total += v.total_gs;
    if (v.creado_en > r.ultima) r.ultima = v.creado_en;
    resumen.set(v.cliente_id, r);
  }

  const todos = (cData ?? []) as Cliente[];
  const q = (searchParams.q ?? '').trim().toLowerCase();
  const orden = ORDENES.find((o) => o.v === searchParams.orden)?.v ?? 'nombre';
  const hace60 = new Date(Date.now() - 60 * 86400_000).toISOString();
  let lista = todos.filter((c) => !q || `${c.nombre} ${c.telefono} ${c.ciudad}`.toLowerCase().includes(q));
  const res = (id: string) => resumen.get(id) ?? { compras: 0, total: 0, ultima: '' };
  if (orden === 'total') lista = [...lista].sort((a, b) => res(b.id).total - res(a.id).total);
  if (orden === 'reciente') lista = [...lista].sort((a, b) => res(b.id).ultima.localeCompare(res(a.id).ultima));
  if (orden === 'inactivos') lista = lista.filter((c) => res(c.id).ultima && res(c.id).ultima < hace60);

  const conCompras = todos.filter((c) => res(c.id).compras > 0).length;
  const recurrentes = todos.filter((c) => res(c.id).compras > 1).length;
  const totalClientes = Array.from(resumen.values()).reduce((s, r) => s + r.total, 0);

  return (
    <div className="contenedor max-w-4xl pt-4 md:pt-8">
      <Titulo titulo="Clientes" subtitulo="Quienes te compran en el local, Instagram o WhatsApp" volver="/vender" />
      <MensajesSinLeer n={mensajes} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Clientes" valor={String(todos.length)} />
        <Kpi titulo="Compraron" valor={String(conCompras)} />
        <Kpi titulo="Volvieron a comprar" valor={String(recurrentes)} nota={conCompras ? `${Math.round((recurrentes / conCompras) * 100)}%` : undefined} />
        <Kpi titulo="Total comprado" valor={gs(totalClientes)} />
      </div>

      {searchParams.nuevo ? (
        <div className="mt-5">
          <h2 className="mb-2 text-lg font-extrabold text-tinta">Nuevo cliente</h2>
          <FormCliente />
        </div>
      ) : (
        <form action="/vender/clientes" className="mt-5 flex flex-wrap items-center gap-2">
          <label className="relative min-w-[200px] flex-1">
            <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-carbon-500" />
            <input name="q" defaultValue={searchParams.q} className="campo h-10 pl-10" placeholder="Buscar por nombre, celular o ciudad" />
          </label>
          <input type="hidden" name="orden" value={orden} />
          <Link href="/vender/clientes?nuevo=1" className="btn-acento h-10 px-4 text-sm">Nuevo cliente</Link>
        </form>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {ORDENES.map((o) => (
          <Link key={o.v} href={`/vender/clientes?orden=${o.v}${q ? `&q=${encodeURIComponent(q)}` : ''}`} className={`chip ${orden === o.v ? 'chip-activo' : ''}`}>
            {o.label}
          </Link>
        ))}
      </div>

      {lista.length ? (
        <ul className="mt-4 space-y-2">
          {lista.map((c) => {
            const r = res(c.id);
            return (
              <li key={c.id}>
                <Link href={`/vender/clientes/${c.id}`} className="tarjeta flex items-center gap-3 p-3 text-sm transition hover:bg-lavanda/40">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-lavanda font-extrabold uppercase text-violeta">{c.nombre.trim().charAt(0)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{c.nombre}</span>
                    <span className="text-[12px] text-carbon-500">
                      {[c.telefono, c.ciudad].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-extrabold text-violeta">{gs(r.total)}</span>
                    <span className="text-[11px] text-carbon-500">
                      {r.compras ? `${r.compras} ${r.compras === 1 ? 'compra' : 'compras'} · última ${fecha(r.ultima)}` : 'sin compras'}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-4">
          <Vacio icono={Users} titulo={todos.length ? 'Ningún cliente coincide' : 'Todavía no cargaste clientes'} texto="También los podés agregar al cobrar en el punto de venta." />
        </div>
      )}
    </div>
  );
}

/** Lo que cuenta la insignia de Clientes en el panel: mensajes sin leer de compradores */
function MensajesSinLeer({ n }: { n: number }) {
  if (!n) return null;
  return (
    <Link href="/mensajes?ver=ventas" className="tarjeta mb-4 flex items-center gap-3 p-3.5 text-sm font-bold text-violeta">
      <MessageCircle className="h-5 w-5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{n === 1 ? 'Tenés 1 mensaje sin leer de un comprador' : `Tenés ${n} mensajes sin leer de compradores`}</span>
      <ChevronRight className="h-5 w-5 shrink-0" aria-hidden />
    </Link>
  );
}
