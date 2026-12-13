import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BarChart3, Sparkles, Ticket } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { gs, fecha } from '@/lib/format';
import { NOMBRE_ESTADO_CLUB, type BeneficioClub, type EstadoClub } from '@/lib/club';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { SelloClub } from '@/components/SelloClub';
import { FormSolicitud, type Requisitos } from './FormSolicitud';
import { MisBeneficios, type UsoBeneficio } from './MisBeneficios';
import { AntesDespues, type EstadisticasClub } from './AntesDespues';
import { CampanasReferido, type CampanaReferido } from '@/components/club/CampanasReferido';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mis beneficios Club' };

/** Pasamanos Club para la tienda (0043): pedir la entrada y, ya aprobada, armar sus beneficios exclusivos */
export default async function ClubTienda() {
  const { supabase, user } = await requerirSesion('/vender/club');
  const { data: v } = await supabase.from('vendedores').select('*').eq('perfil_id', user.id).maybeSingle();
  if (!v) redirect('/vender');
  const { codigo, comision } = await planDelVendedor(supabase, v);

  const [{ data: estadoRpc, error: errEstado }, { data: req }, { data: solicitud }, { data: beneficios }, { data: usos }, { data: prendas }, { data: tarifas }, { data: stats }] = await Promise.all([
    supabase.rpc('club_estado_tienda', { p_vendedor: user.id }),
    supabase.rpc('club_requisitos', { p_vendedor: user.id }),
    supabase.from('club_solicitudes').select('estado, motivo, creado_en, revisado_en, ruc, razon_social').eq('vendedor_id', user.id).order('creado_en', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('club_beneficios').select('*').eq('vendedor_id', user.id).order('creado_en', { ascending: false }),
    supabase.from('club_beneficio_usos').select('beneficio_id, pedido_id, monto_gs, comprador_id, pedidos(subtotal_gs)').eq('vendedor_id', user.id).eq('estado', 'usado').limit(5000),
    supabase.from('catalogo').select('id, titulo, talle, precio_gs, categoria').eq('vendedor_id', user.id).eq('estado', 'activa').order('publicada_en', { ascending: false }).limit(500),
    // Entregas con precio fijo: las únicas donde la tienda puede regalar o bajar el envío (0044)
    supabase.from('tarifas_envio').select('codigo, nombre, precio_gs').eq('activo', true).eq('precio_variable', false).gt('precio_gs', 0).order('orden'),
    // Antes y después de entrar al Club (0045)
    supabase.rpc('club_estadisticas_tienda', { p_vendedor: null }),
  ]);
  // Referidos de la tienda (0047; sin la migración no aparece)
  const { data: campRef } = await supabase.rpc('club_referido_campanas');
  const campanasRef = (campRef ?? []) as CampanaReferido[];

  if (errEstado) {
    return (
      <div className="contenedor max-w-2xl pt-4 md:pt-8">
        <Titulo titulo="Mis beneficios Club" volver="/vender" />
        <Aviso tipo="error">Falta actualizar la base (migración 0043). Avisá al administrador.</Aviso>
      </div>
    );
  }

  const estado = (estadoRpc as EstadoClub) ?? 'no_adherido';
  const requisitos = (req ?? {}) as Requisitos;
  const esPro = codigo === 'pro';
  const s = solicitud as { estado: string; motivo: string; creado_en: string; revisado_en: string | null; ruc: string; razon_social: string } | null;
  const miembro = ['aprobada', 'activa', 'vencida'].includes(estado);

  // Estadísticas por beneficio (usos, descuento dado, ventas con el beneficio y compradores distintos)
  const lista = (usos ?? []) as unknown as { beneficio_id: string; pedido_id: string; monto_gs: number; comprador_id: string; pedidos: { subtotal_gs: number } | null }[];
  const porBeneficio: Record<string, UsoBeneficio> = {};
  for (const u of lista) {
    const x = (porBeneficio[u.beneficio_id] ??= { usos: 0, descuento: 0, ventas: 0, compradores: 0 });
    x.usos += 1;
    x.descuento += Number(u.monto_gs) || 0;
    x.ventas += Number(u.pedidos?.subtotal_gs) || 0;
  }
  for (const id of Object.keys(porBeneficio)) porBeneficio[id].compradores = new Set(lista.filter((u) => u.beneficio_id === id).map((u) => u.comprador_id)).size;
  // Totales por pedido (un pedido puede usar un descuento y un envío Club a la vez)
  const pedidosClub = new Map(lista.map((u) => [u.pedido_id, Number(u.pedidos?.subtotal_gs) || 0]));
  const total = {
    usos: pedidosClub.size,
    ventas: Array.from(pedidosClub.values()).reduce((a, x) => a + x, 0),
    descuento: lista.reduce((a, u) => a + (Number(u.monto_gs) || 0), 0),
  };
  const compradoresClub = new Set(lista.map((u) => u.comprador_id)).size;

  return (
    <div className="contenedor max-w-2xl space-y-5 pt-4 md:pt-8">
      <Titulo titulo="Mis beneficios Club" subtitulo="Descuentos, envíos y acceso anticipado para los socios de Pasamanos Club" volver="/vender" />

      <section className="rounded-3xl bg-degrade-violeta p-5 text-white">
        <div className="flex flex-wrap items-center gap-2">
          {miembro && estado !== 'vencida' ? <SelloClub /> : <Sparkles className="h-5 w-5 text-lila" />}
          <span className="rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-bold">{NOMBRE_ESTADO_CLUB[estado] ?? estado}</span>
        </div>
        <p className="mt-3 text-sm text-white/85">
          Las Tiendas Club ofrecen beneficios exclusivos a los socios de Pasamanos Club a cambio de visibilidad: sello en tus publicaciones,
          lugar en la página del Club y en las recomendaciones. Los beneficios los pagás vos y se descuentan de lo que cobrás; Pasamanos no
          los cubre.{' '}
          <Link href="/club/condiciones" className="font-bold text-lila underline">
            Condiciones
          </Link>
        </p>
      </section>

      {!esPro && !miembro && (
        <Aviso tipo="info">
          Pasamanos Club es para tiendas con <b>Plan Profesional</b> (también las Tiendas Fundadoras y la prueba gratis).{' '}
          <Link href="/vender/suscripcion" className="font-bold underline">
            Ver planes
          </Link>
        </Aviso>
      )}

      {estado === 'vencida' && (
        <Aviso tipo="error">
          Tu Plan Profesional venció: tus beneficios Club dejaron de correr y no podés crear nuevos. Los que ya usaron tus compradores se
          respetan.{' '}
          <Link href="/vender/suscripcion" className="font-bold underline">
            Renovar plan
          </Link>
        </Aviso>
      )}

      {estado === 'pendiente' && (
        <Aviso tipo="info">
          Recibimos tu solicitud{s ? ` del ${fecha(s.creado_en)}` : ''}. El equipo de Pasamanos la revisa y te avisamos por acá y por email.
        </Aviso>
      )}

      {estado === 'suspendida' && (
        <Aviso tipo="error">
          Tu tienda está suspendida del Club{v.club_motivo ? `: ${v.club_motivo}` : ''}. Tus beneficios no corren mientras tanto. Escribinos
          para revisarlo.
        </Aviso>
      )}

      {estado === 'rechazada' && (
        <Aviso tipo="error">
          Tu solicitud no fue aprobada{v.club_motivo ? `: ${v.club_motivo}` : ''}. Cuando lo resuelvas, podés pedirlo de nuevo.
        </Aviso>
      )}

      {(estado === 'no_adherido' || estado === 'rechazada') && esPro && (
        <FormSolicitud requisitos={requisitos} inicial={{ ruc: s?.ruc ?? '', razonSocial: s?.razon_social ?? '' }} />
      )}

      {miembro && (
        <>
          {total.usos > 0 && (
            <section className="tarjeta p-5">
              <h2 className="mb-3 flex items-center gap-2 font-extrabold text-tinta">
                <BarChart3 className="h-4 w-4" /> Lo que te dio el Club
              </h2>
              <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
                <Dato titulo="Ventas con Club" valor={gs(total.ventas)} />
                <Dato titulo="Pedidos" valor={String(total.usos)} />
                <Dato titulo="Compradores Club" valor={String(compradoresClub)} />
                <Dato titulo="Descuentos y envíos que diste" valor={gs(total.descuento)} />
              </div>
              <p className="mt-3 text-[12px] text-carbon-500">Ticket promedio con Club: {gs(Math.round(total.ventas / total.usos))}.</p>
            </section>
          )}
          {stats && <AntesDespues s={stats as EstadisticasClub} />}
          <MisBeneficios
            beneficios={(beneficios ?? []) as BeneficioClub[]}
            stats={porBeneficio}
            prendas={((prendas ?? []) as { id: string; titulo: string; talle: string; precio_gs: number; categoria: string }[]).map((p) => ({
              id: p.id,
              titulo: p.titulo,
              talle: p.talle,
              precio: p.precio_gs,
              categoria: p.categoria,
            }))}
            comisionPct={comision}
            tarifas={(tarifas ?? []) as { codigo: string; nombre: string; precio_gs: number }[]}
            puedeCrear={estado === 'aprobada' || estado === 'activa'}
          />
          {campRef && <CampanasReferido campanas={campanasRef} puedeCrear={estado === 'aprobada' || estado === 'activa'} />}
          <Link href="/vender/multiplica" className="tarjeta flex items-center gap-3 p-5">
            <Ticket className="h-6 w-6 shrink-0 text-violeta" />
            <span className="flex-1">
              <b className="block text-violeta">Cupones de tu tienda</b>
              <span className="text-sm text-carbon-500">Para la primera compra en tu tienda, para clientas que vuelven y un cupón automático para la próxima compra.</span>
            </span>
          </Link>
        </>
      )}
    </div>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="rounded-2xl bg-fondo px-3 py-3">
      <p className="text-[11px] font-semibold text-carbon-500">{titulo}</p>
      <p className="mt-0.5 font-extrabold text-violeta">{valor}</p>
    </div>
  );
}
