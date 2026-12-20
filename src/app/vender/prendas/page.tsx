import Link from 'next/link';
import { Plus, Shirt } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { AccionesPrenda, BotonRepublicarChico } from './AccionesPrenda';
import { estaVencida, horasParaRepublicar, puedeRepublicar, textoVencimiento } from '@/lib/publicacion';
import { planDelVendedor } from '@/lib/planes';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis prendas' };

const TONO = { revision: 'alerta', vencida: 'alerta', activa: 'ok', pausada: 'gris', reservada: 'alerta', vendida: 'violeta', retirada: 'error', agotada: 'error' } as const;
const NOMBRE = { revision: 'En revisión', vencida: 'Vencida', activa: 'Publicada', pausada: 'Pausada', reservada: 'Reservada', vendida: 'Vendida', retirada: 'Retirada', agotada: 'Agotada' } as const;

export default async function MisPrendas({ searchParams }: { searchParams: { revision?: string; ver?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/prendas');
  const [{ data: prendas }, { data: vendedor }, { data: rechazadas }] = await Promise.all([
    supabase
      .from('prendas')
      .select('id, titulo, talle, precio_gs, fotos, estado, publicada_en, stock, destacada, moderacion')
      .eq('vendedor_id', user.id)
      .neq('estado', 'retirada')
      .order('publicada_en', { ascending: false }),
    supabase.from('vendedores').select('plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle(),
    // Rechazadas por el equipo en los últimos 30 días, con el motivo (0085). Sin la migración viene vacío.
    supabase
      .from('prendas')
      .select('id, titulo, fotos, rechazo_motivo, rechazada_en')
      .eq('vendedor_id', user.id)
      .eq('estado', 'retirada')
      .not('rechazo_motivo', 'is', null)
      .gte('rechazada_en', new Date(Date.now() - 30 * 864e5).toISOString())
      .order('rechazada_en', { ascending: false }),
  ]);
  const { plan } = await planDelVendedor(supabase, vendedor);
  const vence = plan.vence_publicacion;
  const dias = plan.dias_publicacion;
  const destacadas = (prendas ?? []).filter((p) => p.destacada && (p.estado === 'activa' || p.estado === 'pausada')).length;
  const publicados = (prendas ?? []).filter((p) => ['activa', 'pausada', 'reservada'].includes(p.estado)).length;

  // Filtros que abren los indicadores del panel (/vender)
  const FILTROS = {
    todas: { nombre: 'Todas', ok: () => true },
    publicadas: { nombre: 'Publicadas', ok: (p: Fila) => p.estado === 'activa' && !(vence && estaVencida(p.publicada_en, dias)) },
    'por-vencer': { nombre: 'Por vencer', ok: (p: Fila) => vence && p.estado === 'activa' && !estaVencida(p.publicada_en, dias) && puedeRepublicar(p.publicada_en, dias) },
    vencidas: { nombre: 'Vencidas', ok: (p: Fila) => vence && p.estado === 'activa' && estaVencida(p.publicada_en, dias) },
    vendidas: { nombre: 'Vendidas', ok: (p: Fila) => p.estado === 'vendida' },
  } as const;
  type Fila = NonNullable<typeof prendas>[number];
  const verRechazadas = searchParams.ver === 'rechazadas' && !!rechazadas?.length;
  const ver = (searchParams.ver && searchParams.ver in FILTROS ? searchParams.ver : 'todas') as keyof typeof FILTROS;
  const lista = (prendas ?? []).filter((p) => FILTROS[ver].ok(p));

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
            Con tu plan cada publicación se ve {dias} días. Tocá «Republicar» cuando quieras (una vez por día por prenda): vuelve a contar {dias} días y la prenda sube al principio, así más compradores la ven. Si vence, deja de verse hasta que la republiques.
            {dias < 30 && (
              <>
                {' '}
                <Link href="/vender/suscripcion" className="font-bold text-violeta underline">Con Habitual o Profesional duran más.</Link>
              </>
            )}
          </>
        ) : (
          'Con tu plan las publicaciones no vencen. Igual podés tocar «Republicar» una vez por día para que la prenda suba al principio.'
        )}
        {plan.max_destacados > 0 && (
          <> Tocá la estrella para destacar un producto: aparece en la franja de Destacados de Explorar (rota entre tiendas) y primero en tu tienda ({destacadas} de {plan.max_destacados} destacados).</>
        )}
      </p>
      <div className="sin-scroll -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 text-sm md:mx-0 md:px-0">
        {(Object.keys(FILTROS) as (keyof typeof FILTROS)[]).map((k) => (
          <Link key={k} href={k === 'todas' ? '/vender/prendas' : `/vender/prendas?ver=${k}`} className={`chip shrink-0 ${ver === k ? 'chip-activo' : ''}`}>
            {FILTROS[k].nombre}
          </Link>
        ))}
        {!!rechazadas?.length && (
          <Link href="/vender/prendas?ver=rechazadas" className={`chip shrink-0 ${verRechazadas ? 'chip-activo' : ''}`}>
            Rechazadas ({rechazadas.length})
          </Link>
        )}
      </div>
      {!!rechazadas?.length && !verRechazadas && (
        <Link href="/vender/prendas?ver=rechazadas" className="mb-4 block rounded-2xl bg-error-bg p-3 text-[13px] font-semibold text-error">
          {rechazadas.length === 1 ? 'Rechazamos 1 publicación' : `Rechazamos ${rechazadas.length} publicaciones`}. Tocá para ver el motivo →
        </Link>
      )}
      {verRechazadas ? (
        <ul className="space-y-3">
          {rechazadas!.map((p) => (
            <li key={p.id} className="tarjeta flex gap-3 p-3">
              <div className="h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-lavanda">
                <img src={urlFoto(p.fotos[0])} alt="" className="h-full w-full object-cover" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{p.titulo}</p>
                <div className="mt-1">
                  <Etiqueta tono="error">Rechazada</Etiqueta>
                </div>
                <p className="mt-2 text-[13px] text-tinta">{p.rechazo_motivo}</p>
                <Link href="/vender/publicar" className="mt-2 inline-flex text-[13px] font-bold text-violeta underline">Publicar de nuevo →</Link>
              </div>
            </li>
          ))}
        </ul>
      ) : !lista.length && !!prendas?.length ? (
        <p className="tarjeta p-5 text-sm text-carbon-500">No tenés prendas en «{FILTROS[ver].nombre}».</p>
      ) : lista.length ? (
        <ul className="space-y-3">
          {lista.map((p) => {
            const vencida = vence && p.estado === 'activa' && estaVencida(p.publicada_en, dias);
            const estado = p.moderacion === 'revisar' && p.estado !== 'vendida' ? 'revision' : vencida ? 'vencida' : p.estado === 'vendida' && p.stock === 0 && plan.inventario ? 'agotada' : p.estado;
            const republicar = p.estado === 'activa' || p.estado === 'pausada';
            const urgente = vence && republicar && puedeRepublicar(p.publicada_en, dias);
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
                    <span className={`text-[11px] ${urgente ? 'font-semibold text-alerta' : 'text-carbon-500'}`}>{textoVencimiento(p.publicada_en, dias)}</span>
                  )}
                </div>
                {republicar && <BotonRepublicarChico id={p.id} urgente={urgente} esperaHoras={horasParaRepublicar(p.publicada_en)} />}
              </div>
              <AccionesPrenda
                id={p.id}
                estado={p.estado}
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
      <Link href="/vender/publicar" className="btn-acento mt-5 w-full"><Plus className="h-5 w-5" /> Publicar otra prenda</Link>
    </div>
  );
}
