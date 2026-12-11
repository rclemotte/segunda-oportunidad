import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirAdmin } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { Aviso } from '@/components/ui/Aviso';
import { FormPrenda } from '@/app/vender/publicar/FormPrenda';

export const metadata = { title: 'Editar publicación' };

/** Admin → Prendas → Editar: el admin corrige la publicación de cualquier vendedor */
export default async function EditarPrendaAdmin({ params }: { params: { id: string } }) {
  const { supabase, user } = await requerirAdmin();
  const { data: p } = await supabase.from('prendas').select('*').eq('id', params.id).maybeSingle();
  if (!p) notFound();
  const { data: vendedor } = await supabase.from('vendedores').select('alias, plan, plan_vence_en').eq('perfil_id', p.vendedor_id).maybeSingle();
  const { plan, comision } = await planDelVendedor(supabase, vendedor);
  // Reservada o vendida: hay un pedido en curso o cerrado, no se toca
  const bloqueada = p.estado === 'reservada' || p.estado === 'vendida';

  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <Link href="/admin/prendas" className="text-sm font-bold text-violeta underline">← Volver a Prendas</Link>
        <h2 className="mt-2 text-lg font-extrabold text-violeta">Editar publicación</h2>
        <p className="text-sm text-carbon-500">
          De {vendedor?.alias ?? 'vendedor sin tienda'} · plan {plan.nombre} · estado {p.estado}
          {p.moderacion === 'revisar' ? ' · fotos en revisión' : ''}. Los cambios se guardan sobre su publicación.
        </p>
      </div>
      {bloqueada ? (
        <Aviso tipo="alerta">Esta prenda está {p.estado}: tiene un pedido, así que no se puede editar.</Aviso>
      ) : (
        <FormPrenda
          usuarioId={user.id}
          comisionPct={comision}
          inventario={plan.inventario}
          nombrePlan={plan.nombre}
          modoAdmin
          inicial={{
            id: p.id,
            titulo: p.titulo,
            descripcion: p.descripcion,
            categoria: p.categoria,
            tipo: p.tipo ?? '',
            talle: p.talle,
            marca: p.marca,
            color: p.color,
            origen: p.origen ?? 'segunda_mano',
            estadoPrenda: p.estado_prenda,
            detalles: p.detalles ?? [],
            detallesNota: p.detalles_nota ?? '',
            precioGs: p.precio_lista_gs ?? p.precio_gs,
              descuentoPct: p.descuento_pct ?? 0,
              descuentoActivo: !!p.descuento_activo,
              multiplica: p.multiplica !== false,
            precioOriginalGs: p.precio_original_gs,
            fotos: p.fotos,
            stock: p.stock ?? 1,
          }}
        />
      )}
    </div>
  );
}
