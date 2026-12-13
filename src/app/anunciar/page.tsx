import Link from 'next/link';
import { BarChart3, CalendarRange, Megaphone, Plus, ShieldCheck, Sparkles, Target } from 'lucide-react';
import { obtenerSesion } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { ESTADOS_ANUNCIANTE, ESTADOS_CAMPANA, TIPOS_FINANCIEROS, hoyPy, type Anunciante, type Campana, type Espacio, type Paquete } from '@/lib/ads';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { FormAnunciante } from './FormAnunciante';
import { Paquetes } from './Paquetes';

export const metadata = { title: 'Pasamanos Ads · Anunciá en Pasamanos' };

export default async function Anunciar() {
  const { supabase, user, perfil } = await obtenerSesion();
  const { data: es, error } = await supabase.from('ads_espacios').select('*').eq('activo', true).order('orden');
  if (error) return <Aviso tipo="error">Pasamanos Ads todavía no está disponible (falta la migración 0063).</Aviso>;
  const espacios = (es ?? []) as Espacio[];

  let anunciante: Anunciante | null = null;
  let campanas: Campana[] = [];
  let paquetes: Paquete[] = [];
  let abiertos: string[] = [];
  let esVendedor = false;
  let esProveedor = false;
  let telefono = perfil?.telefono ?? '';
  let nombre = perfil?.nombre ?? '';
  let plan = '';
  let ajustes: Record<string, number> = {};
  if (user) {
    const [a, v, pv, aj] = await Promise.all([
      supabase.from('ads_anunciantes').select('*').eq('perfil_id', user.id).maybeSingle(),
      supabase.from('vendedores').select('alias, plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle(),
      supabase.from('proveedores').select('nombre, telefono, estado').eq('perfil_id', user.id).maybeSingle(),
      supabase.from('ajustes').select('clave, valor').in('clave', ['ads_desc_emprende_pct', 'ads_desc_pro_pct']),
    ]);
    anunciante = a.data as Anunciante | null;
    esVendedor = !!v.data;
    esProveedor = pv.data?.estado === 'aprobado';
    if (v.data) {
      nombre = v.data.alias as string;
      plan = v.data.plan_vence_en && new Date(v.data.plan_vence_en as string) > new Date() ? (v.data.plan as string) : 'ninguno';
    } else if (pv.data) {
      nombre = pv.data.nombre as string;
      telefono = telefono || (pv.data.telefono as string);
    }
    ajustes = Object.fromEntries((aj.data ?? []).map((x) => [x.clave as string, Number(x.valor)]));
    if (anunciante) {
      const { data: cs } = await supabase.from('ads_campanas').select('*').eq('anunciante_id', anunciante.id).order('creado_en', { ascending: false });
      campanas = (cs ?? []) as Campana[];
      if (anunciante.estado === 'aprobado') {
        const financiero = TIPOS_FINANCIEROS.includes(anunciante.tipo);
        const externo = !['vendedor', 'mayorista'].includes(anunciante.tipo);
        const [{ data: pq }, { data: sl }] = await Promise.all([
          supabase.from('ads_paquetes').select('*').eq('activo', true).order('orden'),
          supabase.from('ads_paquete_solicitudes').select('paquete_id, estado').eq('anunciante_id', anunciante.id).in('estado', ['pendiente', 'en_conversacion']),
        ]);
        paquetes = ((pq ?? []) as Paquete[]).filter((p) => p.para === 'todos' || (p.para === 'externos' && externo) || (p.para === 'financieros' && financiero));
        abiertos = (sl ?? []).map((x) => x.paquete_id as string);
      }
    }
  }
  const descPlan = plan === 'emprende' ? ajustes.ads_desc_emprende_pct ?? 10 : plan === 'pro' || plan === 'business' ? ajustes.ads_desc_pro_pct ?? 20 : 0;

  const pasos = [
    { i: Target, t: 'Elegí dónde aparecer', d: 'Productos, tu tienda, tus lotes o un banner. Con precio por día a la vista.' },
    { i: CalendarRange, t: 'Elegí las fechas', d: '24 horas, 7, 15 o 30 días, o las fechas que quieras.' },
    { i: BarChart3, t: 'Seguí los resultados', d: 'Impresiones, clics y ventas, siempre en totales.' },
  ];

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo="Pasamanos Ads" subtitulo="Anunciá en Pasamanos desde Gs. 5.000 por día" volver="/" />
        {anunciante && <Etiqueta tono={ESTADOS_ANUNCIANTE[anunciante.estado].tono}>{ESTADOS_ANUNCIANTE[anunciante.estado].nombre}</Etiqueta>}
      </div>

      {!anunciante && (
        <section className="mb-5 overflow-hidden rounded-3xl bg-degrade-lila p-5 md:p-7">
          <p className="flex items-center gap-2 text-sm font-bold text-violeta-700"><Megaphone className="h-4 w-4" /> Publicidad dentro de Pasamanos</p>
          <h2 className="mt-1 max-w-xl text-2xl font-extrabold tracking-tight text-tinta">Que tus productos, tu tienda o tu marca se vean primero</h2>
          <ul className="mt-4 grid gap-3 md:grid-cols-3">
            {pasos.map(({ i: I, t, d }) => (
              <li key={t} className="flex gap-3 rounded-2xl bg-white/80 p-3 text-sm">
                <I className="mt-0.5 h-5 w-5 shrink-0 text-violeta" />
                <span><b className="text-violeta">{t}.</b> {d}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {anunciante?.estado === 'aprobado' && (
        <section className="mb-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold text-tinta">Mis campañas</h2>
            <Link href="/anunciar/nueva" className="btn-acento h-11 px-4 text-sm"><Plus className="h-4 w-4" /> Nueva campaña</Link>
          </div>
          {TIPOS_FINANCIEROS.includes(anunciante.tipo) && !anunciante.autorizacion_verificada && (
            <Aviso tipo="alerta" titulo="Falta verificar tu autorización">
              Para publicar como banco, cooperativa o aseguradora necesitamos el número de autorización de tu organismo de control (BCP, INCOOP o Superintendencia de Seguros). Escribinos para cargarlo.
            </Aviso>
          )}
          {descPlan > 0 && <Aviso tipo="protegido">Por tu plan tenés <b>{descPlan}% de descuento</b> en todas tus campañas.</Aviso>}
          {campanas.length === 0 && <p className="tarjeta p-5 text-sm text-carbon-500">Todavía no creaste ninguna campaña.</p>}
          <div className="grid gap-3 md:grid-cols-2">
            {campanas.map((c) => {
              const e = espacios.find((x) => x.codigo === c.espacio);
              return (
                <Link key={c.id} href={`/anunciar/campanas/${c.id}`} className="tarjeta block space-y-1 p-4 text-sm transition hover:bg-lavanda/40">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-violeta">#{c.numero} · {c.nombre}</p>
                    <Etiqueta tono={ESTADOS_CAMPANA[c.estado].tono}>{ESTADOS_CAMPANA[c.estado].nombre}</Etiqueta>
                  </div>
                  <p className="text-carbon-500">{e?.nombre ?? c.espacio}{c.exclusivo ? ' · exclusivo' : ''}{c.items > 1 ? ` · ${c.items} productos` : ''}</p>
                  <p>{fecha(c.desde)} al {fecha(c.hasta)} · {c.dias} {c.dias === 1 ? 'día' : 'días'} · <b>{gs(c.total_gs)}</b></p>
                  {c.estado === 'rechazada' && c.motivo && <p className="text-[12px] font-semibold text-error">Motivo: {c.motivo}</p>}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {paquetes.length > 0 && (
        <section className="mb-5 space-y-3">
          <h2 className="text-lg font-extrabold text-tinta">Paquetes para empresas</h2>
          <p className="text-[13px] text-carbon-500">Combinaciones de espacios por más tiempo. Pedí una propuesta y te contactamos para ajustarla a tu marca.</p>
          <Paquetes paquetes={paquetes} abiertos={abiertos} hoy={hoyPy()} />
        </section>
      )}

      {anunciante?.estado === 'pendiente' && <div className="mb-4"><Aviso tipo="info">Recibimos tu solicitud. Te avisamos cuando la revisemos. Mientras tanto podés corregir tus datos.</Aviso></div>}
      {anunciante?.estado === 'rechazado' && <div className="mb-4"><Aviso tipo="error">Necesitamos que corrijas tu solicitud: {anunciante.motivo}</Aviso></div>}
      {anunciante?.estado === 'suspendido' && <div className="mb-4"><Aviso tipo="error">Tu cuenta de anunciante está suspendida{anunciante.motivo ? `: ${anunciante.motivo}` : ''}. Escribinos para resolverlo.</Aviso></div>}

      <section className="mb-5 space-y-3">
        <h2 className="text-lg font-extrabold text-tinta">Espacios y precios</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {espacios.map((e) => (
            <div key={e.codigo} className="tarjeta space-y-1.5 p-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-violeta">{e.nombre}</p>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-lila px-2 py-0.5 text-[11px] font-bold text-violeta-700"><Sparkles className="h-3 w-3" /> Patrocinado</span>
              </div>
              <p className="text-carbon-500">{e.descripcion}</p>
              <p className="text-[12px] text-carbon-500">Dónde: {e.ubicacion}</p>
              <p className="pt-1 text-base font-extrabold text-tinta">
                {gs(e.precio_dia_gs)} <span className="text-[12px] font-semibold text-carbon-500">por día{e.objetivo === 'prenda' ? ' y producto' : ''}</span>
              </p>
              {e.permite_exclusivo && e.precio_exclusivo_dia_gs && <p className="text-[12px] text-carbon-500">Exclusivo (solo tu anuncio): {gs(e.precio_exclusivo_dia_gs)} por día</p>}
              {e.solo_profesional && <p className="text-[12px] font-semibold text-violeta-700">Plan Profesional o empresas</p>}
              {descPlan > 0 && <p className="text-[12px] font-semibold text-ok">Con tu plan: {gs(Math.round(e.precio_dia_gs * (1 - descPlan / 100)))}</p>}
            </div>
          ))}
        </div>
        <p className="flex items-start gap-2 text-[13px] text-carbon-500">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-violeta" />
          Todos los anuncios llevan la etiqueta &quot;Patrocinado&quot;. Nunca compartimos datos de compradores: ves tus resultados en totales.
        </p>
      </section>

      {!user ? (
        <div className="tarjeta flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="text-sm">Para anunciar necesitás una cuenta de Pasamanos.</p>
          <Link href="/ingresar?next=/anunciar" className="btn-primario h-11 px-6 text-sm">Ingresar o crear cuenta</Link>
        </div>
      ) : anunciante?.estado === 'suspendido' ? null : anunciante ? (
        <details className="tarjeta p-5" open={anunciante.estado !== 'aprobado'}>
          <summary className="cursor-pointer text-lg font-extrabold text-violeta">Datos del anunciante</summary>
          <div className="mt-3">
            <FormAnunciante inicial={anunciante} esVendedor={esVendedor} esProveedor={esProveedor} sugerido={{ nombre, telefono, email: perfil?.email ?? '' }} />
          </div>
        </details>
      ) : (
        <section className="space-y-3">
          <h2 className="text-lg font-extrabold text-tinta">Empezá a anunciar</h2>
          <FormAnunciante inicial={null} esVendedor={esVendedor} esProveedor={esProveedor} sugerido={{ nombre, telefono, email: perfil?.email ?? '' }} />
        </section>
      )}
    </>
  );
}
