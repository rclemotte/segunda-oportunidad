import Link from 'next/link';
import { Lock, Plus, Truck, Users } from 'lucide-react';
import { CAMPOS_COMPRA, debeCompra, sesionCompras, type Compra } from '@/lib/compras';
import { gs } from '@/lib/format';
import { traerTodas } from '@/lib/panelVendedor';
import { hoyPy } from '@/lib/ventaLocal';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { Pestanas } from '../inventario/Pestanas';
import { ListaCompras } from './ListaCompras';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Compras y proveedores' };

export default async function Compras({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase, user, incluido } = await sesionCompras('/vender/compras');
  if (!incluido)
    return (
      <div className="contenedor max-w-3xl pt-4 md:pt-8">
        <Titulo titulo="Compras y proveedores" volver="/vender" />
        <Vacio icono={Lock} titulo="Tus compras, en el plan Profesional" texto="Registrá la mercadería que comprás: suma stock, calcula tu margen y te avisa cuándo tenés que pagarle al proveedor." accion={{ href: '/vender/suscripcion?plan=pro', label: 'Ver plan Profesional' }} />
      </div>
    );

  let falla = false;
  const compras = await traerTodas<Compra>(async (a, b) => {
    const r = await supabase.from('compras_mercaderia').select(CAMPOS_COMPRA).eq('vendedor_id', user.id).order('fecha', { ascending: false }).order('numero', { ascending: false }).range(a, b);
    falla ||= !!r.error;
    return r;
  });
  const hoy = hoyPy();
  const deudas = compras.filter((c) => debeCompra(c) > 0).sort((a, b) => (a.vence_el ?? '').localeCompare(b.vence_el ?? ''));
  const vencido = deudas.filter((c) => c.vence_el && c.vence_el < hoy).reduce((s, c) => s + debeCompra(c), 0);
  const delMes = compras.filter((c) => !c.anulada_en && c.fecha.slice(0, 7) === hoy.slice(0, 7)).reduce((s, c) => s + c.total_gs, 0);
  const soloDeudas = searchParams.ver === 'deudas';
  const lista = soloDeudas ? deudas : compras;
  const MOSTRAR = 100;

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo="Compras y proveedores" subtitulo="La mercadería que entra a tu tienda" volver="/vender" />
      <Pestanas activa="compras" compras />
      {falla && <div className="mb-3"><Aviso tipo="alerta">No pudimos cargar tus compras. Probá de nuevo en unos minutos.</Aviso></div>}

      <section className="rounded-[24px] bg-degrade-violeta p-4 text-white shadow-flotante" aria-label="Resumen de compras">
        <p className="text-[12.5px] text-white/75">Tenés que pagar</p>
        <p className="text-[clamp(24px,7vw,32px)] font-extrabold leading-tight">{gs(deudas.reduce((s, c) => s + debeCompra(c), 0))}</p>
        <dl className="mt-3 grid grid-cols-2 divide-x divide-white/20 border-t border-white/20 pt-3 text-center">
          {[['Vencido', gs(vencido)], ['Comprado este mes', gs(delMes)]].map(([t, v]) => (
            <div key={t} className="min-w-0 px-1"><dt className="text-[11.5px] text-white/75">{t}</dt><dd className="whitespace-nowrap text-[clamp(13px,3.8vw,16px)] font-extrabold">{v}</dd></div>
          ))}
        </dl>
      </section>

      <Link href="/vender/compras/nueva" className="btn mt-3 w-full bg-lima text-violeta-800 hover:bg-lima-600"><Plus className="h-5 w-5" strokeWidth={3} /> Registrar compra</Link>
      <Link href="/vender/compras/proveedores" className="btn-secundario mt-2 w-full"><Users className="h-4 w-4" /> Mis proveedores</Link>

      <nav className="mt-5 flex gap-1.5" aria-label="Filtrar compras">
        {[{ v: '', label: 'Todas', n: compras.length }, { v: 'deudas', label: 'Por pagar', n: deudas.length }].map((x) => {
          const activo = soloDeudas === (x.v === 'deudas');
          return <Link key={x.v} href={`/vender/compras${x.v && `?ver=${x.v}`}`} scroll={false} aria-current={activo ? 'true' : undefined} className={`chip h-10 px-3.5 text-[13px] ${activo ? 'chip-activo' : ''}`}>{x.label} ({x.n})</Link>;
        })}
      </nav>
      <div className="mt-3">
        {lista.length ? (
          <ListaCompras compras={lista.slice(0, MOSTRAR)} />
        ) : (
          <Vacio icono={Truck} titulo={soloDeudas ? 'No le debés a nadie' : 'Todavía no registraste compras'} texto={soloDeudas ? undefined : 'Al registrar una compra se suma el stock y, si no la pagaste toda, queda acá con su vencimiento.'} />
        )}
        {lista.length > MOSTRAR && <p className="mt-2 text-[12.5px] text-carbon-500">Se muestran las últimas {MOSTRAR}.</p>}
      </div>
    </div>
  );
}
