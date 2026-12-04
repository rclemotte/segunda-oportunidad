import Link from 'next/link';
import { Package } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { ESTADOS_MAYORISTA, type PedidoMayorista } from '@/lib/mayoristas';
import { Titulo } from '@/components/ui/Titulo';
import { Kpi } from '@/components/ui/Kpi';
import { Vacio } from '@/components/ui/Vacio';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Aviso } from '@/components/ui/Aviso';
import { BotonAccion } from '@/app/admin/Boton';
import { cancelarPedidoMayorista } from '../actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis pedidos mayoristas' };

export default async function MisPedidosMayoristas({ searchParams }: { searchParams: { nuevo?: string } }) {
  const { supabase, user } = await requerirSesion('/mayoristas/pedidos');
  const { data } = await supabase
    .from('pedidos_mayoristas')
    .select('*')
    .eq('revendedor_id', user.id)
    .order('creado_en', { ascending: false })
    .limit(300);
  const pedidos = (data ?? []) as PedidoMayorista[];

  const enCurso = pedidos.filter((p) => ['nuevo', 'confirmado', 'en_camino'].includes(p.estado));
  const entregados = pedidos.filter((p) => p.estado === 'entregado');
  const ganado = entregados.reduce((a, p) => a + p.ganancia_gs, 0);
  const porGanar = enCurso.reduce((a, p) => a + p.ganancia_gs, 0);

  return (
    <div className="contenedor max-w-4xl pt-4 md:pt-8">
      <Titulo titulo="Mis pedidos mayoristas" volver="/mayoristas" />
      {searchParams.nuevo && <div className="mb-4"><Aviso tipo="ok">¡Pedido enviado! Te avisamos cuando salga a entregar.</Aviso></div>}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Ganancia cobrada" valor={gs(ganado)} nota={`${entregados.length} entregados`} />
        <Kpi titulo="Por ganar" valor={gs(porGanar)} nota={`${enCurso.length} en curso`} />
        <Kpi titulo="Pedidos" valor={String(pedidos.length)} />
        <Kpi titulo="Devueltos" valor={String(pedidos.filter((p) => p.estado === 'devuelto').length)} />
      </div>
      <p className="mb-4 text-[13px] text-carbon-500">
        La ganancia de los pedidos entregados pasa a tu saldo; la ves y la cobrás desde <Link href="/vender" className="font-bold text-violeta underline">tu panel de vendedor</Link>.
      </p>
      {pedidos.length ? (
        <ul className="space-y-3">
          {pedidos.map((p) => {
            const e = ESTADOS_MAYORISTA[p.estado] ?? { nombre: p.estado, tono: 'gris' as const };
            return (
              <li key={p.id} className="tarjeta flex gap-3 p-3">
                <img src={urlFoto(p.foto ?? '')} alt="" className="h-20 w-16 shrink-0 rounded-xl bg-lavanda object-cover" />
                <div className="min-w-0 flex-1 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <b>#{p.numero}</b>
                    <Etiqueta tono={e.tono}>{e.nombre}</Etiqueta>
                    <span className="text-[12px] text-carbon-500">{fecha(p.creado_en)}</span>
                  </div>
                  <p className="truncate font-bold">{p.cantidad} × {p.titulo}{p.talle ? ` · ${p.talle}` : ''}</p>
                  <p className="text-[13px] text-carbon-500">{p.cliente_nombre} · {p.ciudad} · cobrar {gs(p.total_cobrar_gs)}</p>
                  {p.motivo && <p className="text-[12px] text-error">{p.motivo}</p>}
                </div>
                <div className="flex shrink-0 flex-col items-end justify-between gap-2">
                  <b className={p.estado === 'entregado' ? 'text-ok' : p.estado === 'devuelto' || p.estado === 'cancelado' ? 'text-carbon-500 line-through' : 'text-violeta'}>
                    {gs(p.ganancia_gs)}
                  </b>
                  {p.estado === 'nuevo' && (
                    <BotonAccion accion={cancelarPedidoMayorista} args={[p.id]} texto="Cancelar" clase="btn-secundario h-9 px-3 text-[13px]" confirmar="¿Cancelar este pedido?" />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Vacio icono={Package} titulo="Todavía no hiciste pedidos" accion={{ href: '/mayoristas', label: 'Ver catálogo mayorista' }} />
      )}
    </div>
  );
}
