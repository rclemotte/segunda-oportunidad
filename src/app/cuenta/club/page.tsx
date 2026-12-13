import Link from 'next/link';
import { Clock, Coins, Store, Ticket } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { gs, fecha } from '@/lib/format';
import { Titulo } from '@/components/ui/Titulo';
import { FormClub } from './FormClub';
import { pts as fmtPts, textoBeneficio } from '@/lib/club';
import { TuAhorro, type Ahorro } from '@/components/club/TuAhorro';
import { cookies } from 'next/headers';
import { Invitar, type MiReferido } from './Invitar';
import { Avisos } from './Avisos';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pasamanos Club' };

const MOVIMIENTO: Record<string, string> = { gana: 'Ganaste', usa: 'Usaste', devuelve: 'Te devolvimos', ajuste: 'Ajuste' };

/** Mi Club (0036): unirse, avisos por WhatsApp, puntos, cupones y tiendas con beneficio para socios */
export default async function Club() {
  const { supabase, user, perfil } = await requerirSesion('/cuenta/club');
  const ahora = new Date().toISOString();
  const [{ data: pts }, { data: detalle }, { data: movs }, { data: cupones }, { data: tiendas }, { data: ahorro }] = await Promise.all([
    supabase.rpc('mis_puntos'),
    supabase.rpc('mis_puntos_detalle'),
    supabase
      .from('puntos_movimientos')
      .select('id, tipo, puntos, valor_gs, vence_en, nota, creado_en, disponible_en, anulado, vendedor_id')
      .eq('perfil_id', user.id)
      .order('creado_en', { ascending: false })
      .limit(20),
    supabase.from('cupones').select('codigo, descripcion, tipo, valor, minimo_gs, hasta').eq('comprador_id', user.id).eq('activo', true).or(`hasta.is.null,hasta.gt.${ahora}`).limit(20),
    supabase.rpc('club_tiendas_detalle', { p_vendedor: null }),
    supabase.rpc('mi_ahorro'),
  ]);
  // Referidos y avisos (0047; sin la migración no aparecen)
  const { data: referido } = await supabase.rpc('mi_referido');
  const sitio = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.pasamanos.com.py').replace(/\/$/, '');
  const pf = perfil as { avisos_email?: boolean; avisos_puntos?: boolean; avisos_promos?: boolean; avisos_cupones?: boolean } | null;
  const p = ((pts ?? []) as { saldo: number; valor_gs: number; vencen_pronto: number; proximo_vencimiento: string | null; activo: boolean }[])[0];
  const socio = (perfil as { club_socio?: boolean } | null)?.club_socio === true;
  const whatsapp = (perfil as { acepta_whatsapp?: boolean } | null)?.acepta_whatsapp === true;
  const n = (x: number) => x.toLocaleString('es-PY').replace(/,/g, '.');
  const d = detalle as PuntosDetalle | null;
  const alias = new Map((d?.tiendas ?? []).map((t) => [t.vendedor_id, t.alias]));
  const r = d?.reglas;

  return (
    <div className="contenedor max-w-xl space-y-5 pt-4 md:pt-8">
      <Titulo titulo="Pasamanos Club" subtitulo="Tus beneficios, puntos y cupones" volver="/cuenta" />
      <FormClub club={socio} whatsapp={whatsapp} />
      <TuAhorro ahorro={ahorro as Ahorro | null} />

      {p?.activo && d && (
        <section className="rounded-3xl bg-degrade-violeta p-5 text-white">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-white/70">
            <Coins className="h-4 w-4" /> Tus puntos Club
          </p>
          <div className="mt-1 flex flex-wrap items-end gap-x-6 gap-y-1">
            <p>
              <span className="block text-3xl font-extrabold text-lila">{n(Number(d.disponibles) || 0)}</span>
              <span className="text-[12px] text-white/70">disponibles = {gs(Number(d.disponibles) || 0)}</span>
            </p>
            {Number(d.pendientes) > 0 && (
              <p>
                <span className="block text-xl font-extrabold">{n(Number(d.pendientes))}</span>
                <span className="text-[12px] text-white/70">pendientes</span>
              </p>
            )}
          </div>
          {Number(d.en_revision) > 0 && (
            <p className="mt-2 rounded-xl bg-white/10 px-3 py-2 text-[12px]">
              {n(Number(d.en_revision))} puntos están en revisión por cancelaciones seguidas. El equipo de Pasamanos los revisa y te avisa.
            </p>
          )}
          {Number(p.vencen_pronto) > 0 && <p className="mt-2 text-[12px] text-lila">{n(Number(p.vencen_pronto))} vencen en los próximos 30 días.</p>}
          {d.tiendas.length > 0 && (
            <ul className="mt-3 divide-y divide-white/10 rounded-2xl bg-white/10 px-3 text-[13px]">
              {d.tiendas.map((t) => (
                <li key={t.vendedor_id ?? 'pm'} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    {t.slug ? (
                      <Link href={`/tienda/${t.slug}`} className="block truncate font-bold underline-offset-2 hover:underline">
                        {t.alias}
                      </Link>
                    ) : (
                      <span className="block font-bold">{t.alias}</span>
                    )}
                    <span className="block text-[11px] text-white/70">
                      {Number(t.pendientes) > 0
                        ? `${fmtPts(t.pendientes)} pendientes${t.libera_en ? ` · se liberan el ${fecha(t.libera_en)}` : ' · se liberan 7 días después de la entrega'}`
                        : t.vence_en
                          ? `vencen el ${fecha(t.vence_en)}`
                          : ''}
                    </span>
                  </span>
                  {Number(t.disponibles) > 0 || !Number(t.pendientes) ? (
                    <span className="shrink-0 font-extrabold text-lila">{fmtPts(t.disponibles)}</span>
                  ) : (
                    <span className="shrink-0 text-right font-extrabold text-white/80">
                      {fmtPts(t.pendientes)}
                      <span className="block text-[10px] font-semibold text-white/60">pendientes</span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {r && (
            <p className="mt-3 text-[12px] leading-relaxed text-white/75">
              1 punto = Gs. 1. Los ganás en las Tiendas Club que dan puntos y se pueden usar {r.dias_pendiente} días después de recibir tu compra.
              {r.canje_global ? ' Los usás en cualquier tienda' : ' Los usás en la misma tienda que te los dio'}: hasta el {r.canje_pct}% de una compra de{' '}
              {gs(r.compra_min_gs)} o más, cuando tenés al menos {n(r.min_canje)}. Vencen a los {r.vence_dias} días.
            </p>
          )}
        </section>
      )}

      {referido && <Invitar r={referido as MiReferido} sitio={sitio} codigoGuardado={cookies().get('pm-ref')?.value ?? ''} />}

      {(cupones ?? []).length > 0 && (
        <section className="tarjeta space-y-2 p-5">
          <h2 className="flex items-center gap-2 font-extrabold text-tinta">
            <Ticket className="h-4 w-4" /> Tus cupones
          </h2>
          <ul className="space-y-2">
            {(cupones as { codigo: string; descripcion: string; tipo: string; valor: number; minimo_gs: number; hasta: string | null }[]).map((c) => (
              <li key={c.codigo} className="flex items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-violeta/30 px-4 py-3">
                <span>
                  <span className="block font-extrabold tracking-wide text-violeta">{c.codigo}</span>
                  <span className="block text-[12px] text-carbon-500">
                    {c.tipo === 'pct' ? `${c.valor}% OFF` : `${gs(c.valor)} OFF`}
                    {c.minimo_gs ? ` desde ${gs(c.minimo_gs)}` : ''}
                    {c.hasta ? ` · hasta el ${fecha(c.hasta)}` : ''}
                  </span>
                </span>
                <Link href={`/checkout?cupon=${c.codigo}`} className="text-sm font-bold text-violeta underline">
                  Usar
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="tarjeta space-y-2 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-extrabold text-tinta">
            <Store className="h-4 w-4" /> Tiendas Club
          </h2>
          <Link href="/club" className="text-sm font-bold text-violeta">
            Ver el Club →
          </Link>
        </div>
        {!socio && <p className="text-[13px] text-carbon-500">Unite al Club para tener estos descuentos.</p>}
        {(tiendas ?? []).length === 0 && <p className="text-[13px] text-carbon-500">Estamos sumando las primeras Tiendas Club.</p>}
        <ul className="divide-y divide-carbon/5 text-sm">
          {((tiendas ?? []) as { vendedor_id: string; alias: string; slug: string; beneficios: { id: string; tipo: string; valor: number; minimo_gs: number }[] }[])
            .filter((t) => t.beneficios.length > 0)
            .map((t) => (
              <li key={t.vendedor_id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/tienda/${t.slug}`} className="font-bold">
                  {t.alias}
                </Link>
                <span className="text-right font-bold text-ok">{textoBeneficio(t.beneficios[0])}</span>
              </li>
            ))}
        </ul>
      </section>

      {p?.activo && (movs ?? []).length > 0 && (
        <section className="tarjeta space-y-2 p-5">
          <h2 className="font-extrabold text-tinta">Movimientos de puntos</h2>
          <ul className="divide-y divide-carbon/5 text-sm">
            {(movs as Movimiento[]).map((m) => {
              const pendiente = m.tipo === 'gana' && !m.anulado && m.vendedor_id && (!m.disponible_en || new Date(m.disponible_en).getTime() > Date.now());
              return (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {MOVIMIENTO[m.tipo] ?? m.tipo}
                    {m.vendedor_id && alias.get(m.vendedor_id) ? <span className="font-normal text-carbon-500">· {alias.get(m.vendedor_id)}</span> : null}
                    {pendiente && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-lila px-2 py-0.5 text-[11px] font-bold text-violeta">
                        <Clock className="h-3 w-3" /> Pendiente
                      </span>
                    )}
                    {m.anulado && <span className="rounded-full bg-carbon/10 px-2 py-0.5 text-[11px] font-bold text-carbon">Anulados</span>}
                  </span>
                  <span className="block text-[12px] text-carbon-500">
                    {fecha(m.creado_en)}
                    {m.nota ? ` · ${m.nota}` : ''}
                    {pendiente
                      ? m.disponible_en
                        ? ` · se liberan el ${fecha(m.disponible_en)}`
                        : ' · se liberan 7 días después de la entrega'
                      : m.vence_en && m.puntos > 0 && !m.anulado
                        ? ` · vencen el ${fecha(m.vence_en)}`
                        : ''}
                  </span>
                </span>
                <span className={`shrink-0 font-extrabold ${m.anulado ? 'text-carbon-300 line-through' : m.puntos > 0 ? 'text-ok' : 'text-carbon'}`}>
                  {m.puntos > 0 ? '+' : ''}
                  {n(m.puntos)}
                </span>
              </li>
              );
            })}
          </ul>
        </section>
      )}
      {pf && typeof pf.avisos_email === 'boolean' && (
        <Avisos inicial={{ email: !!pf.avisos_email, puntos: !!pf.avisos_puntos, promos: !!pf.avisos_promos, cupones: !!pf.avisos_cupones }} />
      )}
    </div>
  );
}

type Movimiento = {
  id: string;
  tipo: string;
  puntos: number;
  valor_gs: number;
  vence_en: string | null;
  nota: string;
  creado_en: string;
  disponible_en: string | null;
  anulado: boolean;
  vendedor_id: string | null;
};

/** public.mis_puntos_detalle() (0046) */
type PuntosDetalle = {
  disponibles: number;
  pendientes: number;
  en_revision?: number;
  tiendas: { vendedor_id: string | null; alias: string; slug: string | null; disponibles: number; pendientes: number; libera_en: string | null; vence_en: string | null }[];
  reglas: { activo: boolean; canje_pct: number; min_canje: number; compra_min_gs: number; dias_pendiente: number; vence_dias: number; canje_global: boolean };
};
