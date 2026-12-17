import { ExternalLink } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fecha, fechaHora, gs } from '@/lib/format';
import { PLANES_PAGOS, nombrePlan, planVigente, type PlanPago } from '@/lib/catalogo';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { BotonAccion } from '../Boton';
import { aprobarSuscripcion, quitarPlan, rechazarSuscripcion, regalarPlan } from '../actions';

type Pago = {
  id: string;
  plan: PlanPago;
  monto_gs: number;
  comprobante_path: string | null;
  creado_en: string;
  vendedores: { alias: string; ciudad: string; plan: string; plan_vence_en: string | null; vendedores_privado: { whatsapp: string; nombre_completo: string } | null } | null;
};

type V = { perfil_id: string; alias: string; ciudad: string; plan: string; plan_vence_en: string | null; prueba_usada_en: string | null };

export default async function SuscripcionesAdmin({ searchParams }: { searchParams: { ver?: string; tab?: string; q?: string } }) {
  // Los pagos por validar se ven en Hoy → Pagos por validar → Suscripciones (?tab=pagos)
  const tab = searchParams.tab === 'pagos' ? 'pagos' : 'planes';
  const buscar = (searchParams.q ?? '').trim().toLowerCase();
  const { supabase } = await requerirAdmin();
  const [{ data: pagosData }, { data: vendData }] = await Promise.all([
    supabase
      .from('pagos_suscripcion')
      .select('id, plan, monto_gs, comprobante_path, creado_en, vendedores(alias, ciudad, plan, plan_vence_en, vendedores_privado(whatsapp, nombre_completo))')
      .eq('estado', 'en_revision')
      .order('creado_en'),
    supabase.from('vendedores').select('perfil_id, alias, ciudad, plan, plan_vence_en, prueba_usada_en').order('alias'),
  ]);
  const pagos = (pagosData ?? []) as unknown as Pago[];
  const vendedores = ((vendData ?? []) as V[])
    .map((v) => ({ ...v, vigente: planVigente(v.plan, v.plan_vence_en) }))
    .filter((v) => searchParams.ver === 'todos' || !!buscar || v.vigente !== 'ninguno')
    .filter((v) => !buscar || `${v.alias} ${v.ciudad}`.toLowerCase().includes(buscar));

  const urls = await Promise.all(
    pagos.map(async (p) => {
      if (!p.comprobante_path) return null;
      const { data } = await supabase.storage.from('comprobantes').createSignedUrl(p.comprobante_path, 600);
      return data?.signedUrl ?? null;
    }),
  );

  return (
    <div className="space-y-8">
      {tab === 'pagos' && (
      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-tinta">Pagos de suscripción por validar</h2>
        {!pagos.length && <p className="text-sm text-carbon-500">No hay pagos pendientes.</p>}
        {pagos.map((p, i) => {
          const v = p.vendedores;
          const w = linkWhatsapp(v?.vendedores_privado?.whatsapp);
          return (
            <article key={p.id} className="tarjeta flex flex-wrap items-start justify-between gap-4 p-5 text-sm">
              <div>
                <p className="text-lg font-extrabold text-violeta">
                  {v?.alias} · Plan {nombrePlan(p.plan)} · {gs(p.monto_gs)}
                </p>
                <p className="text-carbon-500">
                  {v?.vendedores_privado?.nombre_completo} · {v?.ciudad} · {fechaHora(p.creado_en)}
                </p>
                {w && (
                  <a href={w} target="_blank" rel="noreferrer" className="text-violeta underline">
                    {v?.vendedores_privado?.whatsapp}
                  </a>
                )}
                {urls[i] && (
                  <p className="mt-2">
                    <a href={urls[i]!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-violeta underline">
                      Ver comprobante <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <BotonAccion accion={aprobarSuscripcion} args={[p.id]} texto="Aprobar y activar" confirmar={`¿La transferencia de ${gs(p.monto_gs)} ya entró?`} />
                <BotonAccion accion={rechazarSuscripcion} args={[p.id]} texto="Rechazar" clase="btn-peligro h-10 px-4 text-sm" pedirTexto="Motivo del rechazo (lo ve el vendedor)" />
              </div>
            </article>
          );
        })}
      </section>
      )}

      {tab === 'planes' && (
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-tinta">Planes de las tiendas</h2>
          <div className="flex gap-2 text-sm">
            <a href="/admin/suscripciones" className={`chip ${searchParams.ver !== 'todos' ? 'chip-activo' : ''}`}>Con plan</a>
            <a href="/admin/suscripciones?ver=todos" className={`chip ${searchParams.ver === 'todos' ? 'chip-activo' : ''}`}>Todas</a>
          </div>
        </div>
        <p className="text-[13px] text-carbon-500">
          Profesional por invitación: buscá la tienda y tocá “Dar Profesional” (viene con 90 días = 3 meses gratis; se puede cambiar). Al terminar vuelve sola a
          Ocasional.
        </p>
        <form className="flex gap-2">
          <input name="q" className="campo h-10 max-w-xs" placeholder="Buscar tienda por nombre o ciudad" defaultValue={searchParams.q ?? ''} />
          <button className="btn-secundario h-10 px-4 text-sm">Buscar</button>
        </form>
        {!vendedores.length && <p className="text-sm text-carbon-500">{buscar ? 'No hay tiendas con ese nombre.' : 'Ninguna tienda tiene plan vigente.'}</p>}
        <ul className="space-y-2">
          {vendedores.map((v) => (
            <li key={v.perfil_id} className="tarjeta flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div>
                <p className="font-bold">{v.alias}</p>
                <p className="text-[12px] text-carbon-500">
                  {v.ciudad}
                  {v.vigente !== 'ninguno' && ` · vence el ${fecha(v.plan_vence_en)}`}
                  {v.prueba_usada_en && ` · prueba gratis desde el ${fecha(v.prueba_usada_en)}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Etiqueta tono={v.vigente === 'business' ? 'ok' : v.vigente === 'ninguno' ? 'gris' : 'violeta'}>
                  {nombrePlan(v.vigente)}
                </Etiqueta>
                {PLANES_PAGOS.map((k) => (
                  <BotonAccion
                    key={k}
                    accion={regalarPlan}
                    args={[v.perfil_id, k]}
                    texto={`Dar ${nombrePlan(k)}`}
                    clase="btn-secundario h-8 px-3 text-[13px]"
                    pedirTexto={
                      k === 'pro'
                        ? `¿Cuántos días de plan ${nombrePlan(k)} sin pago? (por invitación: 90 = 3 meses)`
                        : `¿Cuántos días de plan ${nombrePlan(k)} sin pago?`
                    }
                    valorInicial={k === 'pro' ? '90' : undefined}
                  />
                ))}
                {v.vigente !== 'ninguno' && (
                  <BotonAccion accion={quitarPlan} args={[v.perfil_id]} texto="Quitar" clase="btn-peligro h-8 px-3 text-[13px]" confirmar={`¿Quitar el plan de ${v.alias}?`} />
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
      )}
    </div>
  );
}
