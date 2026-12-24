import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Package, Truck } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { ESTADOS_EN_ENVIO, ESTADOS_POR_COORDINAR } from '@/lib/panelVendedor';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { ListaVentas, type Venta } from '@/components/vendedor/ListaVentas';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis pedidos' };

const FILTROS = {
  todos: { nombre: 'Todos', estados: null },
  coordinar: { nombre: 'Para despachar', estados: ESTADOS_POR_COORDINAR },
  envios: { nombre: 'En envío', estados: ESTADOS_EN_ENVIO },
  entregados: { nombre: 'Entregados', estados: ['entregado'] },
} as const;
const LIMITE = 100;

/** Ventas del vendedor (antes estaban al final del panel). «Pedidos» y «Envíos» del panel abren esta lista filtrada. */
export default async function PedidosVendedor({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/pedidos');
  const { data: vendedor } = await supabase.from('vendedores').select('perfil_id').eq('perfil_id', user.id).maybeSingle();
  if (!vendedor) redirect('/vender');
  const ver = (searchParams.ver && searchParams.ver in FILTROS ? searchParams.ver : 'todos') as keyof typeof FILTROS;
  const { estados } = FILTROS[ver];

  let consulta = supabase
    .from('pedidos')
    .select('*, pedido_items(id, titulo, talle, foto)')
    .eq('vendedor_id', user.id)
    .neq('estado', 'pago_en_revision')
    .order('creado_en', { ascending: false })
    .limit(LIMITE);
  if (estados) consulta = consulta.in('estado', [...estados]);
  const [{ data }, { count: porDespachar }] = await Promise.all([
    consulta,
    supabase.from('pedidos').select('id', { count: 'exact', head: true }).eq('vendedor_id', user.id).in('estado', ESTADOS_POR_COORDINAR),
  ]);
  const ventas = (data ?? []) as Venta[];
  const envios = ver === 'envios';

  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <Titulo titulo={envios ? 'Envíos' : 'Pedidos'} subtitulo={envios ? 'Retiros y entregas en curso de tus ventas' : 'Tus ventas y en qué paso está cada una'} volver="/vender" />
      <nav className="sin-scroll -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" aria-label="Filtrar pedidos">
        {(Object.keys(FILTROS) as (keyof typeof FILTROS)[]).map((k) => (
          <Link key={k} href={k === 'todos' ? '/vender/pedidos' : `/vender/pedidos?ver=${k}`} aria-current={k === ver ? 'page' : undefined} className={`chip shrink-0 ${k === ver ? 'chip-activo' : ''}`}>
            {FILTROS[k].nombre}
          </Link>
        ))}
      </nav>
      {!!porDespachar && !envios && ver !== 'entregados' && (
        <div className="mb-4">
          <Aviso tipo="info">
            <b>Tenés {porDespachar} {porDespachar === 1 ? 'venta' : 'ventas'} para despachar.</b> Logística te va a escribir por WhatsApp para saber en qué horario pasar a retirar.
          </Aviso>
        </div>
      )}
      {ventas.length ? (
        <ListaVentas ventas={ventas} />
      ) : ver === 'todos' ? (
        <Vacio icono={Package} titulo="Todavía no vendiste" texto="Las prendas con buenas fotos se venden más rápido." accion={{ href: '/vender/publicar', label: 'Publicar una prenda' }} />
      ) : (
        <Vacio icono={envios ? Truck : Package} titulo={`No hay pedidos en «${FILTROS[ver].nombre}»`} texto="Cuando haya novedades, las ves acá." />
      )}
      {ventas.length === LIMITE && <p className="mt-4 text-center text-[13px] text-carbon-500">Se muestran los {LIMITE} pedidos más recientes.</p>}
    </div>
  );
}
