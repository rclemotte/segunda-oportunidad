import Link from 'next/link';
import { Plus, Shirt } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { AccionesPrenda } from './AccionesPrenda';
import { estaVencida, puedeRepublicar, textoVencimiento } from '@/lib/publicacion';
import { planDelVendedor } from '@/lib/planes';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis prendas' };

const TONO = { revision: 'alerta', vencida: 'alerta', activa: 'ok', pausada: 'gris', reservada: 'alerta', vendida: 'violeta', retirada: 'error', agotada: 'error' } as const;
const NOMBRE = { revision: 'En revisión', vencida: 'Vencida', activa: 'Publicada', pausada: 'Pausada', reservada: 'Reservada', vendida: 'Vendida', retirada: 'Retirada', agotada: 'Agotada' } as const;

export default async function MisPrendas({ searchParams }: { searchParams: { revision?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/prendas');
  const [{ data: prendas }, { data: vendedor }] = await Promise.all([
    supabase
      .from('prendas')
      .select('id, titulo, talle, precio_gs, fotos, estado, publicada_en, stock, destacada, moderacion')
      .eq('vendedor_id', user.id)
      .neq('estado', 'retirada')
      .order('publicada_en', { ascending: false }),
    supabase.from('vendedores').select('plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle(),
  ]);
  const { plan } = await planDelVendedor(supabase, vendedor);
  const vence = plan.vence_publicacion;
  const dias = plan.dias_publicacion;
  const destacadas = (prendas ?? []).filter((p) => p.destacada && (p.estado === 'activa' || p.estado === 'pausada')).length;
  const publicados = (prendas ?? []).filter((p) => ['activa', 'pausada', 'reservada'].includes(p.estado)).length;

  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <Titulo
        titulo="Mis prendas"
        subtitulo={`${publicados}${plan.max_productos ? ` de ${plan.max_productos}` : ''} publicadas · plan ${plan.nombre}`}
        volver="/vender"
      />
      {searchParams.revision === '1' && (
        <p className="mb-3 rounded-2xl bg-alerta-bg p-3 text-[13px] font-semibold text-alerta">
          Recibimos tu publicación. Como alguna foto no pasó la revisión automática, la mira una persona del equipo antes de mostrarla (suele ser en el día).
        </p>
      )}
      <Link href="/vender/ofertas" className="mb-3 inline-flex text-[13px] font-bold text-violeta underline">
        Ver ofertas de precio recibidas →
      </Link>
      <p className="mb-4 text-[13px] text-carbon-500">
        {vence ? (
          <>
            Con tu plan cada publicación se ve {dias} días. Cuando falten 2 días o menos podés republicarla: vuelve a contar {dias} días y sube al principio. Si vence, deja de verse hasta que la republiques.
            {dias < 15 && (
              <>
                {' '}
                <Link href="/vender/suscripcion" className="font-bold text-violeta underline">Con Habitual o Profesional duran 15 días.</Link>
              </>
            )}
          </>
        ) : (
          'Con tu plan las publicaciones no vencen.'
        )}
        {plan.max_destacados > 0 && (
          <> Tocá la estrella para destacar un producto: aparece en la franja de Destacados de Explorar (rota entre tiendas) y primero en tu tienda ({destacadas} de {plan.max_destacados} destacados).</>
        )}
      </p>
      {prendas?.length ? (
        <ul className="space-y-3">
          {prendas.map((p) => {
            const vencida = vence && p.estado === 'activa' && estaVencida(p.publicada_en, dias);
            const estado = p.moderacion === 'revisar' && p.estado !== 'vendida' ? 'revision' : vencida ? 'vencida' : p.estado === 'vendida' && p.stock === 0 && plan.inventario ? 'agotada' : p.estado;
            const republicar = vence && (p.estado === 'activa' || p.estado === 'pausada') && puedeRepublicar(p.publicada_en, dias);
            return (
            <li key={p.id} className="tarjeta flex items-center gap-3 p-3">
              <Link href={`/prenda/${p.id}`} className="h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-lavanda">
                <img src={urlFoto(p.fotos[0])} alt="" className="h-full w-full object-cover" />
              </Link>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{p.titulo}</p>
                <p className="text-[12px] text-carbon-500">
                  Talle {p.talle} · {gs(p.precio_gs)}
                  {plan.inventario && ` · ${p.stock} en stock`}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Etiqueta tono={TONO[estado as keyof typeof TONO]}>{NOMBRE[estado as keyof typeof NOMBRE]}</Etiqueta>
                  {vence && p.estado === 'activa' && (
                    <span className={`text-[11px] ${republicar ? 'font-semibold text-alerta' : 'text-carbon-500'}`}>{textoVencimiento(p.publicada_en, dias)}</span>
                  )}
                </div>
              </div>
              <AccionesPrenda
                id={p.id}
                estado={p.estado}
                republicar={republicar}
                destacada={p.destacada}
                puedeDestacar={plan.max_destacados > 0}
                editable={p.estado === 'vendida' && plan.inventario}
              />
            </li>
            );
          })}
        </ul>
      ) : (
        <Vacio icono={Shirt} titulo="No publicaste nada todavía" accion={{ href: '/vender/publicar', label: 'Publicar prenda' }} />
      )}
      <Link href="/vender/publicar" className="btn-lima mt-5 w-full"><Plus className="h-5 w-5" /> Publicar otra prenda</Link>
    </div>
  );
}
