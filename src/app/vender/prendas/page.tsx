import Link from 'next/link';
import { ChevronDown, ChevronLeft, ChevronRight, Info, Plus, Shirt, Tag } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { Vacio } from '@/components/ui/Vacio';
import { estaVencida, horasParaRepublicar, puedeRepublicar, restante, textoVencimiento } from '@/lib/publicacion';
import { planDelVendedor } from '@/lib/planes';
import { traerTodas } from '@/lib/panelVendedor';
import { FILTROS, tienePocaVisibilidad, type FiltroId, type MiPrenda, type Situacion } from '@/lib/misPrendas';
import { ListaPrendas } from './ListaPrendas';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis prendas' };

type Fila = {
  id: string;
  titulo: string;
  talle: string;
  color: string | null;
  marca: string | null;
  categoria: string;
  tipo: string | null;
  precio_gs: number;
  fotos: string[];
  estado: string;
  creado_en: string;
  publicada_en: string;
  stock: number;
  destacada: boolean;
  moderacion: string;
};

const ZONA = 'America/Asuncion';
const diaMes = (d: Date) => d.toLocaleDateString('es-PY', { day: 'numeric', month: 'short', timeZone: ZONA }).replace('.', '');

/** "Republicada hoy · 13:45", "Publicada ayer · 10:20", "Republicada el 3 dic" */
function textoRepublicacion(publicadaEn: string, creadoEn: string) {
  const d = new Date(publicadaEn);
  const verbo = d.getTime() - new Date(creadoEn).getTime() < 60000 ? 'Publicada' : 'Republicada';
  const hora = d.toLocaleTimeString('es-PY', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONA });
  if (diaMes(d) === diaMes(new Date()) && Date.now() - d.getTime() < 2 * 86400000) return `${verbo} hoy · ${hora}`;
  if (diaMes(d) === diaMes(new Date(Date.now() - 86400000)) && Date.now() - d.getTime() < 3 * 86400000) return `${verbo} ayer · ${hora}`;
  return `${verbo} el ${diaMes(d)}`;
}

export default async function MisPrendas({ searchParams }: { searchParams: { revision?: string; ver?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/prendas');
  // Si a la base le falta alguna migración, esa consulta viene vacía y la pantalla sigue andando sin ese dato
  const [prendas, { data: vendedor }, { data: rechazadas }, inventario, ofertas, { data: visitas }, { data: favoritos }] = await Promise.all([
    traerTodas<Fila>((desde, hasta) =>
      supabase
        .from('prendas')
        .select('id, titulo, talle, color, marca, categoria, tipo, precio_gs, fotos, estado, creado_en, publicada_en, stock, destacada, moderacion')
        .eq('vendedor_id', user.id)
        .neq('estado', 'retirada')
        // Lo que entró por una compra y todavía no tiene fotos está solo en Inventario (0106)
        .neq('fotos', '{}')
        .order('publicada_en', { ascending: false })
        .order('id')
        .range(desde, hasta),
    ),
    supabase.from('vendedores').select('plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle(),
    // Rechazadas por el equipo en los últimos 30 días, con el motivo (0085)
    supabase
      .from('prendas')
      .select('id, titulo, fotos, rechazo_motivo, rechazada_en')
      .eq('vendedor_id', user.id)
      .eq('estado', 'retirada')
      .not('rechazo_motivo', 'is', null)
      .gte('rechazada_en', new Date(Date.now() - 30 * 864e5).toISOString())
      .order('rechazada_en', { ascending: false }),
    traerTodas<{ prenda_id: string; sku: string }>((desde, hasta) =>
      supabase.from('inventario').select('prenda_id, sku').eq('vendedor_id', user.id).neq('sku', '').order('prenda_id').range(desde, hasta),
    ),
    traerTodas<{ prenda_id: string; estado: string; vence_en: string }>((desde, hasta) =>
      supabase.from('ofertas').select('prenda_id, estado, vence_en').eq('vendedor_id', user.id).neq('estado', 'cancelada').order('id').range(desde, hasta),
    ),
    // Visitas de cada prenda (0103)
    supabase.rpc('mis_prendas_visitas'),
    // Cuántas personas la guardaron en favoritos (0104)
    supabase.rpc('mis_prendas_favoritos'),
  ]);
  const { plan } = await planDelVendedor(supabase, vendedor);
  const vence = plan.vence_publicacion;
  const dias = plan.dias_publicacion;
  const destacadas = prendas.filter((p) => p.destacada && (p.estado === 'activa' || p.estado === 'pausada')).length;
  const publicados = prendas.filter((p) => ['activa', 'pausada', 'reservada'].includes(p.estado)).length;

  const skus = new Map(inventario.map((i) => [i.prenda_id, i.sku]));
  const ahora = Date.now();
  const porPrenda = new Map<string, { total: number; pendientes: number }>();
  for (const o of ofertas) {
    const n = porPrenda.get(o.prenda_id) ?? { total: 0, pendientes: 0 };
    n.total++;
    if (o.estado === 'pendiente' && new Date(o.vence_en).getTime() > ahora) n.pendientes++;
    porPrenda.set(o.prenda_id, n);
  }
  const ofertasPendientes = Array.from(porPrenda.values()).reduce((s, o) => s + o.pendientes, 0);
  const guardadas = favoritos as Record<string, number> | null;
  const contadores = visitas as Record<string, { total: number; semana: number }> | null;

  const lista: MiPrenda[] = prendas.map((p) => {
    const vencida = vence && p.estado === 'activa' && estaVencida(p.publicada_en, dias);
    const situacion: Situacion =
      p.moderacion === 'revisar' && p.estado !== 'vendida' ? 'revision'
      : vencida ? 'vencida'
      : p.estado === 'activa' ? (vence && puedeRepublicar(p.publicada_en, dias) ? 'por-vencer' : 'publicada')
      : p.estado === 'vendida' ? (p.stock === 0 && plan.inventario ? 'agotada' : 'vendida')
      : p.estado === 'reservada' ? 'reservada'
      : 'pausada';
    const venceEn = ahora + restante(p.publicada_en, dias);
    const esperaHoras = horasParaRepublicar(p.publicada_en);
    const n = porPrenda.get(p.id);
    return {
      id: p.id,
      titulo: p.titulo,
      precio_gs: p.precio_gs,
      talle: p.talle,
      color: p.color ?? '',
      marca: p.marca ?? '',
      categoria: p.categoria,
      tipo: p.tipo ?? '',
      sku: skus.get(p.id) ?? '',
      stock: p.stock,
      foto: p.fotos[0] ?? null,
      estado: p.estado,
      situacion,
      destacada: p.destacada,
      publicadaEn: p.publicada_en,
      republicacion: textoRepublicacion(p.publicada_en, p.creado_en),
      esperaHoras,
      vence:
        vence && p.estado === 'activa'
          ? { en: venceEn, texto: vencida ? `Venció el ${diaMes(new Date(venceEn))}` : `${textoVencimiento(p.publicada_en, dias)} · ${diaMes(new Date(venceEn))}` }
          : null,
      visitas: contadores ? contadores[p.id]?.total ?? 0 : null,
      favoritos: guardadas ? guardadas[p.id] ?? 0 : null,
      ofertas: n?.total ?? 0,
      ofertasPendientes: n?.pendientes ?? 0,
      pocaVisibilidad:
        esperaHoras === 0 && tienePocaVisibilidad({ estado: p.estado, situacion, publicadaEn: p.publicada_en }, contadores ? contadores[p.id]?.semana ?? 0 : null),
    };
  });

  const pedido = searchParams.ver;
  const inicial: FiltroId | 'rechazadas' =
    pedido === 'rechazadas' && rechazadas?.length ? 'rechazadas' : FILTROS.find((f) => f.id === pedido)?.id ?? 'todas';

  return (
    <div className="contenedor max-w-3xl pt-3 md:pt-8">
      <div className="mb-3 flex items-center gap-2.5">
        <Link href="/vender" aria-label="Volver" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-violeta-100 bg-white shadow-tarjeta hover:bg-violeta-50">
          <ChevronLeft className="h-5 w-5 text-violeta" aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-[clamp(18px,5.6vw,24px)] font-extrabold leading-tight tracking-tight text-tinta">Mis prendas</h1>
          <p className="text-[clamp(11.5px,3.2vw,14px)] leading-snug text-carbon-500">
            {publicados}{plan.max_productos ? ` de ${plan.max_productos}` : ''} publicadas · Plan {plan.nombre}
          </p>
        </div>
        <Link href="/vender/publicar" className="btn-primario h-11 shrink-0 gap-1.5 rounded-full px-3.5 text-[13px]" aria-label="Publicar prenda">
          <Plus className="h-4 w-4" strokeWidth={2.6} aria-hidden /> <span>Publicar<span className="hidden sm:inline"> prenda</span></span>
        </Link>
      </div>

      {searchParams.revision === '1' && (
        <p className="mb-2 rounded-2xl bg-alerta-bg p-3 text-[13px] font-semibold text-alerta">
          Recibimos tu publicación. Como alguna foto no pasó la revisión automática, la mira una persona del equipo antes de mostrarla (suele ser en el día).
        </p>
      )}

      <div className="mb-3 space-y-2">
        <details className="group rounded-2xl border border-violeta-200 bg-violeta-50">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 px-3.5 text-[13.5px] font-bold text-violeta-700 [&::-webkit-details-marker]:hidden">
            <Info className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
            <span className="flex-1">¿Cómo funcionan mis publicaciones?</span>
            <ChevronDown className="h-5 w-5 shrink-0 text-violeta transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="list-disc space-y-1.5 px-4 pb-3.5 pl-8 text-[13px] leading-snug text-carbon-500">
            {vence ? (
              <>
                <li>
                  Con tu plan cada publicación se ve {dias} días. Si vence, deja de verse hasta que la republiques.
                  {dias < 30 && <> <Link href="/vender/suscripcion" className="font-bold text-violeta underline">Con Habitual o Profesional duran más.</Link></>}
                </li>
                <li>Tocá «Republicar» cuando quieras, una vez por día por prenda: vuelve a contar {dias} días y sube al principio, así más compradores la ven.</li>
              </>
            ) : (
              <li>Con tu plan las publicaciones no vencen. Igual podés tocar «Republicar» una vez por día para que la prenda suba al principio.</li>
            )}
            {plan.max_destacados > 0 && (
              <li>
                «Destacar» muestra el producto en la franja de Destacados de Explorar (rota entre tiendas) y primero en tu tienda. Usás {destacadas} de {plan.max_destacados}.
              </li>
            )}
          </ul>
        </details>
        <Link href="/vender/ofertas" className="flex min-h-11 items-center gap-2.5 rounded-2xl bg-lila px-3.5 text-[13.5px] font-bold text-violeta-700 transition hover:bg-lila-600">
          <Tag className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
          <span className="flex-1">Ofertas de precio recibidas</span>
          {ofertasPendientes > 0 && (
            <span className="grid h-[22px] min-w-[22px] place-items-center rounded-full bg-insignia px-1.5 text-[12px] font-extrabold leading-none text-white">
              {ofertasPendientes}
              <span className="sr-only"> para responder</span>
            </span>
          )}
          <ChevronRight className="h-5 w-5 shrink-0 text-violeta" aria-hidden />
        </Link>
      </div>

      {lista.length || rechazadas?.length ? (
        <ListaPrendas
          prendas={lista}
          rechazadas={(rechazadas ?? []).map((p) => ({ id: p.id, titulo: p.titulo, foto: p.fotos[0] ?? null, motivo: p.rechazo_motivo }))}
          inicial={inicial}
          puedeDestacar={plan.max_destacados > 0}
          inventario={plan.inventario}
        />
      ) : (
        <Vacio icono={Shirt} titulo="No publicaste nada todavía" accion={{ href: '/vender/publicar', label: 'Publicar prenda' }} />
      )}
    </div>
  );
}
