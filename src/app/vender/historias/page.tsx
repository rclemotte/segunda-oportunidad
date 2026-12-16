import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Eye, MousePointerClick, ShoppingBag, Store } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { urlFoto } from '@/lib/storage';
import { MAX_HISTORIAS_DIA, nombreCategoriaHistoria } from '@/lib/historias';
import type { Prenda } from '@/lib/tipos';
import { NuevaHistoria } from './NuevaHistoria';
import { BorrarHistoria } from './BorrarHistoria';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis historias' };

type Fila = { id: string; foto: string; texto: string | null; categoria: string; prendas: string[]; estado: string; creado_en: string; vence_en: string };
type Numeros = { historia_id: string; vistas: number; productos: number; comprar: number; tienda: number };

function restante(vence: string) {
  const min = Math.floor((new Date(vence).getTime() - Date.now()) / 60000);
  if (min <= 0) return null;
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h`;
}

/** Historias de la tienda (0072): fotos de 24 h con productos enlazados. Solo fotos por ahora. */
export default async function MisHistorias() {
  const { supabase, user } = await requerirSesion('/vender/historias');
  const { data: v } = await supabase.from('vendedores').select('*').eq('perfil_id', user.id).maybeSingle();
  if (!v) redirect('/vender');
  const { plan } = await planDelVendedor(supabase, v);

  const hace30 = new Date(Date.now() - 30 * 86400000).toISOString();
  const [{ data: filas, error }, { data: prendas }] = await Promise.all([
    supabase.from('tienda_historias').select('id, foto, texto, categoria, prendas, estado, creado_en, vence_en').eq('vendedor_id', user.id).gt('creado_en', hace30).order('creado_en', { ascending: false }).limit(60),
    supabase.from('catalogo').select('id, titulo, precio_gs, talle, fotos').eq('vendedor_id', user.id).eq('estado', 'activa').order('publicada_en', { ascending: false }).limit(200),
  ]);
  const historias = (filas ?? []) as Fila[];
  const { data: nums } = historias.length ? await supabase.rpc('historias_numeros', { p_ids: historias.map((h) => h.id) }) : { data: [] };
  const porId = new Map(((nums ?? []) as Numeros[]).map((n) => [n.historia_id, n]));
  const activas = historias.filter((h) => restante(h.vence_en));
  const viejas = historias.filter((h) => !restante(h.vence_en));
  const hoy = historias.filter((h) => new Date(h.creado_en).getTime() > Date.now() - 86400000).length;
  const total = (k: keyof Omit<Numeros, 'historia_id'>) => historias.reduce((s, h) => s + (porId.get(h.id)?.[k] ?? 0), 0);
  const faltaMigracion = !!error && /does not exist|schema cache/i.test(error.message);

  const tarjeta = (h: Fila) => {
    const n = porId.get(h.id);
    const queda = restante(h.vence_en);
    return (
      <li key={h.id} className="tarjeta flex gap-3 p-3">
        <img src={urlFoto(h.foto)} alt="" className={`h-28 w-[63px] shrink-0 rounded-xl object-cover ${queda ? '' : 'opacity-60 grayscale'}`} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5 text-[12px]">
            <span className="rounded-full bg-lavanda px-2 py-0.5 font-bold text-violeta">{nombreCategoriaHistoria(h.categoria)}</span>
            {h.estado === 'oculta' ? (
              <span className="rounded-full bg-error/10 px-2 py-0.5 font-bold text-error">Oculta por Pasamanos</span>
            ) : queda ? (
              <span className="text-carbon-500">Queda {queda}</span>
            ) : (
              <span className="text-carbon-500">Terminó</span>
            )}
          </p>
          {h.texto && <p className="mt-1 line-clamp-2 text-[13px] font-semibold text-tinta">{h.texto}</p>}
          <p className="mt-1 text-[12px] text-carbon-500">{h.prendas.length ? `${h.prendas.length} producto${h.prendas.length > 1 ? 's' : ''} enlazado${h.prendas.length > 1 ? 's' : ''}` : 'Sin productos enlazados'}</p>
          <div className="mt-2 grid grid-cols-4 gap-1 text-center text-[11px] text-carbon-500">
            <span><b className="block text-[15px] text-tinta">{n?.vistas ?? 0}</b>vistas</span>
            <span><b className="block text-[15px] text-tinta">{n?.productos ?? 0}</b>productos</span>
            <span><b className="block text-[15px] text-tinta">{n?.comprar ?? 0}</b>comprar</span>
            <span><b className="block text-[15px] text-tinta">{n?.tienda ?? 0}</b>tienda</span>
          </div>
        </div>
        <BorrarHistoria id={h.id} />
      </li>
    );
  };

  return (
    <div className="contenedor max-w-2xl pt-4 md:pt-8">
      <Titulo titulo="Mis historias" subtitulo="Fotos que se ven 24 horas en el inicio y en tu tienda" volver="/vender" />

      {faltaMigracion ? (
        <Aviso tipo="alerta">Falta actualizar la base (migración 0072). Avisá al administrador.</Aviso>
      ) : !plan.muestra_tienda ? (
        <Aviso tipo="info">
          Las historias son para tiendas con página propia, desde el plan Habitual.{' '}
          <Link href="/vender/suscripcion" className="font-bold underline">Ver planes</Link>
        </Aviso>
      ) : (
        <div className="space-y-5">
          {historias.length > 0 && (
            <section className="tarjeta grid grid-cols-4 gap-2 p-4 text-center text-[12px] text-carbon-500">
              <p className="col-span-4 mb-1 text-left text-[13px] font-bold text-tinta">Últimos 30 días</p>
              <p><Eye className="mx-auto mb-1 h-5 w-5 text-violeta" /><b className="block text-lg text-tinta">{total('vistas')}</b>vistas</p>
              <p><MousePointerClick className="mx-auto mb-1 h-5 w-5 text-violeta" /><b className="block text-lg text-tinta">{total('productos')}</b>clics en productos</p>
              <p><ShoppingBag className="mx-auto mb-1 h-5 w-5 text-violeta" /><b className="block text-lg text-tinta">{total('comprar')}</b>al carrito</p>
              <p><Store className="mx-auto mb-1 h-5 w-5 text-violeta" /><b className="block text-lg text-tinta">{total('tienda')}</b>visitas a la tienda</p>
            </section>
          )}

          {hoy >= MAX_HISTORIAS_DIA ? (
            <Aviso tipo="info">Ya subiste {MAX_HISTORIAS_DIA} historias en las últimas 24 horas. Podés subir más cuando termine alguna.</Aviso>
          ) : (
            <NuevaHistoria usuarioId={user.id} prendas={(prendas ?? []) as Pick<Prenda, 'id' | 'titulo' | 'precio_gs' | 'talle' | 'fotos'>[]} />
          )}

          <section>
            <h2 className="mb-2 font-extrabold text-tinta">En el aire ({activas.length})</h2>
            {activas.length ? <ul className="space-y-3">{activas.map(tarjeta)}</ul> : <p className="text-sm text-carbon-500">No tenés historias activas. Subí una foto de lo nuevo o de tus ofertas.</p>}
          </section>
          {viejas.length > 0 && (
            <section>
              <h2 className="mb-2 font-extrabold text-tinta">Anteriores</h2>
              <ul className="space-y-3">{viejas.map(tarjeta)}</ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
