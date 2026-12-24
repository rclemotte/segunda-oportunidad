import { notFound } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { FormPrenda } from '../../publicar/FormPrenda';
import { BotonRepublicar } from '../BotonRepublicar';
import { horasParaRepublicar, textoVencimiento } from '@/lib/publicacion';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Editar prenda' };

export default async function EditarPrenda({ params }: { params: { id: string } }) {
  const { supabase, user } = await requerirSesion('/vender/prendas');
  const [{ data: p }, { data: vendedor }, { data: inv }] = await Promise.all([
    supabase.from('prendas').select('*').eq('id', params.id).eq('vendedor_id', user.id).maybeSingle(),
    supabase.from('vendedores').select('plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle(),
    supabase.from('inventario').select('sku, costo_gs').eq('prenda_id', params.id).maybeSingle(),
  ]);
  if (!p) notFound();
  const { plan, comision } = await planDelVendedor(supabase, vendedor);
  // Una agotada (vendida) se puede editar para reponer stock si el plan tiene inventario
  const bloqueada = p.estado === 'reservada' || (p.estado === 'vendida' && !plan.inventario);

  // Entró al inventario con una compra y todavía no se publicó (0106)
  const sinPublicar = !p.fotos?.length;

  return (
    <div className="contenedor max-w-2xl pt-4 md:pt-8">
      <Titulo titulo={sinPublicar ? 'Publicar producto' : 'Editar prenda'} volver={sinPublicar ? `/vender/inventario/${p.id}` : '/vender/prendas'} />
      {bloqueada ? (
        <Aviso tipo="alerta">Esta prenda ya está {p.estado}: no se puede editar.</Aviso>
      ) : (
        <>
          {!sinPublicar && (p.estado === 'activa' || p.estado === 'pausada') && (
            <BotonRepublicar
              id={p.id}
              esperaHoras={horasParaRepublicar(p.publicada_en)}
              texto={`${plan.vence_publicacion && p.estado === 'activa' ? `${textoVencimiento(p.publicada_en, plan.dias_publicacion)}. ` : ''}¿Sigue disponible? Republicala y sube al principio del catálogo${plan.vence_publicacion ? ` por ${plan.dias_publicacion} días más` : ''}. Se puede una vez por día.`}
            />
          )}
          {sinPublicar && (
            <div className="mb-4">
              <Aviso tipo="info">Ya está en tu inventario. Subile fotos, revisá los datos y tocá «Guardar cambios» para que se vea en Pasamanos.</Aviso>
            </div>
          )}
          {p.estado === 'vendida' && (
            <div className="mb-4">
              <Aviso tipo="info">Este producto está agotado. Cargá stock y guardá para volver a publicarlo.</Aviso>
            </div>
          )}
          <FormPrenda
            usuarioId={user.id}
            comisionPct={comision}
            inventario={plan.inventario}
            nombrePlan={plan.nombre}
            inicial={{
              id: p.id,
              titulo: p.titulo,
              descripcion: p.descripcion,
              categoria: p.categoria,
              tipo: p.tipo ?? '',
              genero: p.genero ?? '',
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
              sku: inv?.sku ?? '',
              costoGs: inv?.costo_gs ?? null,
            }}
          />
        </>
      )}
    </div>
  );
}
