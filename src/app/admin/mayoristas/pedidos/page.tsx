import Link from 'next/link';
import { MessageCircle, Package } from 'lucide-react';
import { requerirLogistica } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { linkWhatsapp } from '@/lib/whatsapp';
import { ESTADOS_MAYORISTA, SIGUIENTES, type PedidoMayorista } from '@/lib/mayoristas';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Vacio } from '@/components/ui/Vacio';
import { BotonAccion } from '../../Boton';
import { avanzarPedidoMayorista } from '../actions';
import { textoTalle } from '@/lib/catalogo';

export const dynamic = 'force-dynamic';

const FILTROS = [
  { k: 'curso', nombre: 'En curso', estados: ['nuevo', 'confirmado', 'en_camino'] },
  { k: 'entregado', nombre: 'Entregados', estados: ['entregado'] },
  { k: 'cerrado', nombre: 'Devueltos y cancelados', estados: ['devuelto', 'cancelado'] },
];

export default async function PedidosMayoristasAdmin({ searchParams }: { searchParams: { f?: string } }) {
  const { supabase } = await requerirLogistica();
  const filtro = FILTROS.find((f) => f.k === searchParams.f) ?? FILTROS[0];
  const { data } = await supabase
    .from('pedidos_mayoristas')
    .select('*')
    .in('estado', filtro.estados)
    .order('creado_en', { ascending: filtro.k === 'curso' })
    .limit(300);
  const pedidos = (data ?? []) as PedidoMayorista[];

  const ids = Array.from(new Set(pedidos.map((p) => p.revendedor_id)));
  const { data: vend } = ids.length
    ? await supabase.from('vendedores').select('perfil_id, alias').in('perfil_id', ids)
    : { data: [] as { perfil_id: string; alias: string }[] };
  const alias = new Map((vend ?? []).map((v) => [v.perfil_id, v.alias]));

  return (
    <div className="space-y-4">
      <Link href="/admin/mayoristas" className="text-sm font-bold text-violeta">← Mayoristas</Link>
      <div className="flex flex-wrap gap-2">
        {FILTROS.map((f) => (
          <Link key={f.k} href={`/admin/mayoristas/pedidos?f=${f.k}`} className={`chip ${filtro.k === f.k ? 'chip-activo' : ''}`}>{f.nombre}</Link>
        ))}
      </div>
      {pedidos.length ? (
        <ul className="space-y-3">
          {pedidos.map((p) => {
            const e = ESTADOS_MAYORISTA[p.estado] ?? { nombre: p.estado, tono: 'gris' as const };
            const texto = `Hola ${p.cliente_nombre}, te escribimos de Pasamanos por tu pedido de ${p.titulo}${p.talle ? ` (${p.talle})` : ''}. Total a pagar al recibir: ${gs(p.total_cobrar_gs)}.`;
            return (
              <li key={p.id} className="tarjeta grid gap-3 p-4 text-sm md:grid-cols-[auto_1fr_auto]">
                <img src={urlFoto(p.foto ?? '')} alt="" className="h-24 w-20 rounded-xl bg-lavanda object-cover" />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <b>#{p.numero}</b>
                    <Etiqueta tono={e.tono}>{e.nombre}</Etiqueta>
                    <span className="text-[12px] text-carbon-500">{fecha(p.creado_en)} · revende {alias.get(p.revendedor_id) ?? '—'}</span>
                  </div>
                  <p className="font-bold">{p.cantidad} × {p.titulo}{p.talle ? ` · ${textoTalle(p.talle)}` : ''}</p>
                  <p>
                    <b>{p.cliente_nombre}</b> · {p.cliente_telefono}
                    <br />
                    {p.direccion}, {p.ciudad}{p.departamento ? ` (${p.departamento})` : ''}
                  </p>
                  {p.notas && <p className="text-carbon-500">Nota: {p.notas}</p>}
                  {p.motivo && <p className="text-error">{p.motivo}</p>}
                  <p className="text-[13px]">
                    Cobrar <b className="text-violeta">{gs(p.total_cobrar_gs)}</b> · mayorista {gs(p.precio_mayorista_gs * p.cantidad)} · envío {gs(p.envio_gs)} · ganancia revendedor {gs(p.ganancia_gs)}
                  </p>
                </div>
                <div className="flex flex-wrap items-start gap-2 md:flex-col md:items-end">
                  <a href={linkWhatsapp(p.cliente_telefono, texto) ?? undefined} target="_blank" rel="noreferrer" className="btn-secundario h-9 px-3 text-[13px]">
                    <MessageCircle className="h-4 w-4" /> Cliente
                  </a>
                  {(SIGUIENTES[p.estado] ?? []).map((s) => (
                    <BotonAccion
                      key={s.estado}
                      accion={avanzarPedidoMayorista}
                      args={[p.id, s.estado]}
                      texto={s.label}
                      clase={s.peligro ? 'btn-secundario h-9 px-3 text-[13px] text-error' : 'btn-primario h-9 px-3 text-[13px]'}
                      pedirTexto={s.peligro ? 'Motivo' : undefined}
                      confirmar={s.estado === 'entregado' ? `¿Confirmás que se entregó y se cobró ${gs(p.total_cobrar_gs)}?` : undefined}
                    />
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Vacio icono={Package} titulo="No hay pedidos acá" />
      )}
    </div>
  );
}
