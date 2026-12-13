import Link from 'next/link';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, fechaHora, gs } from '@/lib/format';
import { ESTADOS_PAGO_ADS, hoyPy, type Anunciante, type Campana, type PagoAds, type ReembolsoAds } from '@/lib/ads';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { BotonAccion } from '../../Boton';
import { acreditarPago, acreditarSinMover, anularReembolso, rechazarPago, reembolsoPagado } from '../actions';

export const dynamic = 'force-dynamic';

export default async function PagosAds({ searchParams }: { searchParams: { mes?: string } }) {
  const { supabase } = await requerirAdmin();
  const mes = /^\d{4}-\d{2}$/.test(searchParams.mes ?? '') ? searchParams.mes! : hoyPy().slice(0, 7);
  const [y, m] = mes.split('-').map(Number);
  const sig = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}`;
  const ant = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}`;
  const [{ data: pv }, { data: ac }, { data: re }] = await Promise.all([
    supabase.from('ads_pagos').select('*').eq('estado', 'comprobante_recibido').order('comprobante_en'),
    supabase.from('ads_pagos').select('*').eq('estado', 'acreditado').gte('acreditado_en', `${mes}-01T04:00:00Z`).lt('acreditado_en', `${sig}-01T04:00:00Z`).order('acreditado_en', { ascending: false }),
    supabase.from('ads_reembolsos').select('*').order('creado_en', { ascending: false }).limit(100),
  ]);
  const porVerificar = (pv ?? []) as PagoAds[];
  const acreditados = (ac ?? []) as PagoAds[];
  const reembolsos = (re ?? []) as ReembolsoAds[];
  const campIds = Array.from(new Set([...porVerificar, ...acreditados, ...reembolsos].map((x) => x.campana_id)));
  const anIds = Array.from(new Set([...porVerificar, ...acreditados, ...reembolsos].map((x) => x.anunciante_id)));
  const [{ data: cs }, { data: an }] = await Promise.all([
    campIds.length ? supabase.from('ads_campanas').select('id, numero, desde, hasta, espacio, estado').in('id', campIds) : Promise.resolve({ data: [] }),
    anIds.length ? supabase.from('ads_anunciantes').select('id, nombre').in('id', anIds) : Promise.resolve({ data: [] }),
  ]);
  const camp = new Map(((cs ?? []) as Pick<Campana, 'id' | 'numero' | 'desde' | 'hasta' | 'espacio' | 'estado'>[]).map((c) => [c.id, c]));
  const nombre = new Map(((an ?? []) as Pick<Anunciante, 'id' | 'nombre'>[]).map((a) => [a.id, a.nombre]));
  const paths = porVerificar.map((p) => p.comprobante_path).filter(Boolean) as string[];
  const { data: urls } = paths.length ? await supabase.storage.from('comprobantes').createSignedUrls(paths, 3600) : { data: [] };
  const url = (p: string | null) => (urls ?? []).find((u: { path: string | null }) => u.path === p)?.signedUrl;
  const totalMes = acreditados.reduce((s, p) => s + p.monto_gs, 0);
  const hoy = hoyPy();

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-tinta">Comprobantes para verificar</h2>
        <p className="-mt-2 text-[13px] text-carbon-500">Acreditá recién cuando lo veas en el extracto del banco y anotá el número de operación (no se puede repetir). Si el inicio ya pasó, la campaña se corre a hoy con sus mismos días.</p>
        {porVerificar.length === 0 && <p className="tarjeta p-5 text-sm text-carbon-500">No hay comprobantes esperando.</p>}
        <div className="grid gap-3 lg:grid-cols-2">
          {porVerificar.map((p) => {
            const c = camp.get(p.campana_id);
            const tarde = c && c.desde < hoy;
            return (
              <div key={p.id} className="tarjeta space-y-2 p-4 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-lg font-extrabold text-violeta">{gs(p.monto_gs)}</p>
                    <p><b className="font-mono">{p.referencia}</b> · {nombre.get(p.anunciante_id)}</p>
                  </div>
                  <Etiqueta tono="alerta">{ESTADOS_PAGO_ADS[p.estado].nombre}</Etiqueta>
                </div>
                {c && <p className="text-carbon-500">Campaña #{c.numero} · {fecha(c.desde)} al {fecha(c.hasta)}{tarde ? ' · el inicio ya pasó' : ''}</p>}
                <p className="text-[12px] text-carbon-500">Comprobante subido {fechaHora(p.comprobante_en)}</p>
                {url(p.comprobante_path) && <a href={url(p.comprobante_path)} target="_blank" rel="noreferrer" className="text-[13px] font-bold text-violeta underline">Ver comprobante</a>}
                <div className="flex flex-wrap gap-2 pt-1">
                  <BotonAccion accion={acreditarPago} args={[p.campana_id]} texto="Acreditar" clase="btn-acento h-9 px-4 text-[13px]" pedirTexto="Número de operación del extracto" />
                  {tarde && <BotonAccion accion={acreditarSinMover} args={[p.campana_id]} texto="Acreditar sin mover fechas" clase="btn-secundario h-9 px-3 text-[13px]" pedirTexto="Número de operación del extracto (se pierden los días ya pasados)" />}
                  <BotonAccion accion={rechazarPago} args={[p.campana_id]} texto="Rechazar" clase="btn-secundario h-9 px-3 text-[13px] text-error" pedirTexto="¿Por qué? (se le guarda el lugar 24 h más)" />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-tinta">Recibos de {mes}: {gs(totalMes)}</h2>
          <div className="flex gap-2 text-sm">
            <Link href={`/admin/ads/pagos?mes=${ant}`} className="chip">← {ant}</Link>
            <Link href={`/admin/ads/pagos?mes=${sig}`} className="chip">{sig} →</Link>
          </div>
        </div>
        <p className="-mt-2 text-[13px] text-carbon-500">Conciliación: cada recibo tiene su operación bancaria. Son recibos no válidos como factura.</p>
        <div className="tarjeta overflow-x-auto p-3">
          <table className="w-full text-[13px]">
            <thead className="text-left text-carbon-500">
              <tr><th className="p-2">Recibo</th><th className="p-2">Fecha</th><th className="p-2">Anunciante</th><th className="p-2">Campaña</th><th className="p-2">Operación</th><th className="p-2 text-right">Monto</th></tr>
            </thead>
            <tbody>
              {acreditados.map((p) => (
                <tr key={p.id} className="border-t border-carbon/10">
                  <td className="p-2"><a href={`/api/recibo-ads/${p.campana_id}`} target="_blank" className="font-bold text-violeta underline">{p.recibo_numero}</a></td>
                  <td className="p-2">{fecha(p.acreditado_en)}</td>
                  <td className="p-2">{nombre.get(p.anunciante_id)}</td>
                  <td className="p-2">#{camp.get(p.campana_id)?.numero} · {p.referencia}</td>
                  <td className="p-2 font-mono">{p.referencia_banco}</td>
                  <td className="p-2 text-right font-bold">{gs(p.monto_gs)}</td>
                </tr>
              ))}
              {acreditados.length === 0 && <tr><td colSpan={6} className="p-3 text-carbon-500">Sin pagos acreditados este mes.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-tinta">Reembolsos</h2>
        <p className="-mt-2 text-[13px] text-carbon-500">Se generan solos cuando suspendés una campaña sin culpa del anunciante (días sin usar) o cancelás una con el comprobante en revisión.</p>
        {reembolsos.length === 0 && <p className="tarjeta p-5 text-sm text-carbon-500">No hay reembolsos.</p>}
        <div className="grid gap-3 lg:grid-cols-2">
          {reembolsos.map((r) => (
            <div key={r.id} className="tarjeta space-y-1.5 p-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-violeta">{r.referencia} · {gs(r.monto_gs)}</p>
                <Etiqueta tono={r.estado === 'pendiente' ? 'alerta' : r.estado === 'pagado' ? 'ok' : 'gris'}>{r.estado === 'pendiente' ? 'Pendiente' : r.estado === 'pagado' ? 'Pagado' : 'Anulado'}</Etiqueta>
              </div>
              <p>{nombre.get(r.anunciante_id)} · campaña #{camp.get(r.campana_id)?.numero}</p>
              <p className="text-carbon-500">{r.motivo}</p>
              {r.operacion && <p className="text-[12px] text-carbon-500">Operación {r.operacion} · {fecha(r.resuelto_en)}</p>}
              {r.estado === 'pendiente' && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <BotonAccion accion={reembolsoPagado} args={[r.id]} texto="Ya lo transferí" clase="btn-acento h-9 px-4 text-[13px]" pedirTexto="Número de operación de la transferencia" />
                  <BotonAccion accion={anularReembolso} args={[r.id]} texto="Anular" clase="btn-secundario h-9 px-3 text-[13px]" confirmar="¿Anular este reembolso? (por ejemplo, si el dinero nunca llegó)" />
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
