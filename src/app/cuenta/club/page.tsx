import Link from 'next/link';
import { Gift, Store, Ticket } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { gs, fecha } from '@/lib/format';
import { Titulo } from '@/components/ui/Titulo';
import { FormClub } from './FormClub';
import { textoBeneficio } from '@/lib/club';
import { TuAhorro, type Ahorro } from '@/components/club/TuAhorro';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pasamanos Club' };

const MOVIMIENTO: Record<string, string> = { gana: 'Ganaste', usa: 'Usaste', devuelve: 'Te devolvimos', ajuste: 'Ajuste' };

/** Mi Club (0036): unirse, avisos por WhatsApp, puntos, cupones y tiendas con beneficio para socios */
export default async function Club() {
  const { supabase, user, perfil } = await requerirSesion('/cuenta/club');
  const ahora = new Date().toISOString();
  const [{ data: pts }, { data: movs }, { data: cupones }, { data: tiendas }, { data: ahorro }] = await Promise.all([
    supabase.rpc('mis_puntos'),
    supabase.from('puntos_movimientos').select('id, tipo, puntos, valor_gs, vence_en, nota, creado_en').eq('perfil_id', user.id).order('creado_en', { ascending: false }).limit(20),
    supabase.from('cupones').select('codigo, descripcion, tipo, valor, minimo_gs, hasta').eq('comprador_id', user.id).eq('activo', true).or(`hasta.is.null,hasta.gt.${ahora}`).limit(20),
    supabase.rpc('club_tiendas_detalle', { p_vendedor: null }),
    supabase.rpc('mi_ahorro'),
  ]);
  const p = ((pts ?? []) as { saldo: number; valor_gs: number; vencen_pronto: number; proximo_vencimiento: string | null; activo: boolean }[])[0];
  const socio = (perfil as { club_socio?: boolean } | null)?.club_socio === true;
  const whatsapp = (perfil as { acepta_whatsapp?: boolean } | null)?.acepta_whatsapp === true;
  const n = (x: number) => x.toLocaleString('es-PY').replace(/,/g, '.');

  return (
    <div className="contenedor max-w-xl space-y-5 pt-4 md:pt-8">
      <Titulo titulo="Pasamanos Club" subtitulo="Tus beneficios, puntos y cupones" volver="/cuenta" />
      <FormClub club={socio} whatsapp={whatsapp} />
      <TuAhorro ahorro={ahorro as Ahorro | null} />

      {p?.activo && (
        <section className="rounded-3xl bg-violeta p-5 text-white">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-white/70">
            <Gift className="h-4 w-4" /> Tus puntos
          </p>
          <p className="mt-1 text-3xl font-extrabold text-lima">{n(Number(p.saldo) || 0)}</p>
          <p className="text-sm text-white/80">Equivalen a {gs(Number(p.valor_gs) || 0)} para tu próxima compra.</p>
          {Number(p.vencen_pronto) > 0 && <p className="mt-2 text-[12px] text-white/70">{n(Number(p.vencen_pronto))} vencen en los próximos 30 días.</p>}
          <p className="mt-2 text-[12px] text-white/70">Ganás puntos por cada compra entregada y los usás en el checkout.</p>
        </section>
      )}

      {(cupones ?? []).length > 0 && (
        <section className="tarjeta space-y-2 p-5">
          <h2 className="flex items-center gap-2 font-extrabold text-violeta">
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
          <h2 className="flex items-center gap-2 font-extrabold text-violeta">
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
          <h2 className="font-extrabold text-violeta">Movimientos de puntos</h2>
          <ul className="divide-y divide-carbon/5 text-sm">
            {(movs as { id: string; tipo: string; puntos: number; valor_gs: number; vence_en: string | null; nota: string; creado_en: string }[]).map((m) => (
              <li key={m.id} className="flex items-center justify-between py-2">
                <span>
                  <span className="block font-semibold">{MOVIMIENTO[m.tipo] ?? m.tipo}</span>
                  <span className="block text-[12px] text-carbon-500">
                    {fecha(m.creado_en)}
                    {m.nota ? ` · ${m.nota}` : ''}
                    {m.vence_en && m.puntos > 0 ? ` · vencen el ${fecha(m.vence_en)}` : ''}
                  </span>
                </span>
                <span className={`font-extrabold ${m.puntos > 0 ? 'text-ok' : 'text-carbon'}`}>
                  {m.puntos > 0 ? '+' : ''}
                  {n(m.puntos)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
