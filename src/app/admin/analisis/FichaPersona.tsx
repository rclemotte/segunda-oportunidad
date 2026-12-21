import Link from 'next/link';
import { ArrowLeft, MessageCircle, Store } from 'lucide-react';
import { fecha, fechaHora, gs } from '@/lib/format';
import { ESTADOS_PAGO, ESTADOS_PEDIDO } from '@/lib/catalogo';
import { Kpi } from '@/components/ui/Kpi';
import { enlace, mil, n, nombreDepto, nombreEnvio, nombreGeneroA, nombrePlanA, type Fila, type Params } from '@/lib/analisis';

type Ficha = {
  persona: Fila | null;
  tienda: Fila | null;
  compras: Fila[];
  ventas: Fila[];
  actividad: { dia: string; visitas: number; fichas: number }[];
  totales: Fila;
};

function whatsapp(tel?: string | null) {
  const d = String(tel ?? '').replace(/\D/g, '');
  if (d.length < 8) return null;
  return `https://wa.me/${d.startsWith('595') ? d : `595${d.replace(/^0/, '')}`}`;
}

/** Lo más bajo del detalle: una persona, con todo lo que compró, vendió y cuándo entró. */
export function FichaPersona({ ficha, sp }: { ficha: Ficha; sp: Params }) {
  const volver = enlace(sp);
  const p = ficha.persona;
  if (!p) {
    return (
      <div className="space-y-4">
        <Link href={volver} className="chip"><ArrowLeft className="h-4 w-4" /> Volver al análisis</Link>
        <p className="text-sm text-carbon-500">No se encontró a esta persona (o es admin/logística).</p>
      </div>
    );
  }
  const t = ficha.totales;
  const wa = whatsapp(p.telefono);
  const maxAct = Math.max(1, ...ficha.actividad.map((a) => n(a.visitas)));

  return (
    <div className="space-y-5">
      <Link href={volver} className="chip"><ArrowLeft className="h-4 w-4" /> Volver al análisis</Link>

      <section className="tarjeta space-y-1 p-5">
        <h2 className="text-xl font-extrabold text-tinta">{p.nombre || 'Sin nombre'}</h2>
        <p className="text-sm text-carbon-500">
          {[p.email, p.telefono, nombreDepto(p.departamento) + (p.ciudad ? ` · ${p.ciudad}` : ''), nombreGeneroA(p.genero), p.edad != null ? `${p.edad} años` : 'sin edad']
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="text-[12px] text-carbon-500">Se registró el {fecha(p.creado_en)}{t.ultimo_uso ? ` · último uso ${fechaHora(t.ultimo_uso)}` : ''}</p>
        {wa && (
          <a href={wa} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-violeta">
            <MessageCircle className="h-4 w-4" /> Escribir por WhatsApp
          </a>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Compras" valor={mil(n(t.compras))} nota={`${mil(n(t.compras_aprobadas))} con pago aprobado`} />
        <Kpi titulo="Gastó (aprobado)" valor={gs(n(t.gastado))} />
        <Kpi titulo="Visitas" valor={mil(n(t.visitas))} nota={`${mil(n(t.dias_activos))} días con actividad`} />
        <Kpi titulo="Vendió" valor={gs(n(t.vendido))} nota={`${mil(n(t.vendidas))} prendas`} />
      </section>

      {ficha.tienda && (
        <section className="tarjeta flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <p className="flex items-center gap-2 font-extrabold text-tinta"><Store className="h-4 w-4 text-violeta" /> {ficha.tienda.alias}</p>
            <p className="text-[12px] text-carbon-500">
              Plan {nombrePlanA(ficha.tienda.plan)} · {ficha.tienda.ciudad} · desde {fecha(ficha.tienda.creado_en)} · {mil(n(ficha.tienda.activas))} activas de{' '}
              {mil(n(ficha.tienda.publicadas))} publicadas
            </p>
          </div>
          <div className="flex gap-2">
            <Link href={enlace(sp, { vendedor: p.id, ver: 'ventas' })} className="chip">Analizar esta tienda</Link>
            <Link href={`/admin/ventas/${p.id}`} className="chip">Ventas por vendedor</Link>
          </div>
        </section>
      )}

      <section className="tarjeta space-y-3 p-4">
        <h3 className="font-extrabold text-tinta">Compras ({mil(ficha.compras.length)})</h3>
        {ficha.compras.length === 0 ? (
          <p className="text-sm text-carbon-500">Todavía no compró.</p>
        ) : (
          <ul className="divide-y divide-carbon/5">
            {ficha.compras.map((c) => (
              <li key={c.id} className="py-2 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-bold">#{c.numero} · {fechaHora(c.creado_en)}</span>
                  <span className="font-semibold">{gs(c.total_gs)} · {ESTADOS_PAGO[c.estado_pago]?.nombre ?? c.estado_pago}</span>
                </div>
                <ul className="mt-1 space-y-0.5 text-[13px] text-carbon-500">
                  {(c.items ?? []).map((it: Fila, i: number) => (
                    <li key={i}>
                      <Link href={`/admin/prendas/${it.prenda_id}`} className="text-violeta hover:underline">{it.titulo}</Link> · {gs(it.precio_gs)} · de{' '}
                      <Link href={enlace(sp, { vendedor: it.vendedor_id })} className="hover:underline">{it.tienda}</Link> · {ESTADOS_PEDIDO[it.estado]?.nombre ?? it.estado}
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] text-carbon-500">{nombreEnvio(c.metodo_envio)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {ficha.ventas.length > 0 && (
        <section className="tarjeta space-y-3 p-4">
          <h3 className="font-extrabold text-tinta">Prendas vendidas ({mil(ficha.ventas.length)})</h3>
          <ul className="divide-y divide-carbon/5">
            {ficha.ventas.map((v, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span>
                  {fecha(v.dia)} · <Link href={`/admin/prendas/${v.prenda_id}`} className="font-bold text-violeta hover:underline">{v.titulo}</Link> · a{' '}
                  <Link href={enlace(sp, { persona: v.comprador_id })} className="hover:underline">{v.comprador}</Link>
                </span>
                <span className="font-semibold">{gs(v.monto)} <span className="text-[11px] font-normal text-carbon-500">comisión {gs(v.comision)}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="tarjeta space-y-3 p-4">
        <h3 className="font-extrabold text-tinta">Cuándo entró (últimos 60 días con actividad)</h3>
        {ficha.actividad.length === 0 ? (
          <p className="text-sm text-carbon-500">Sin visitas registradas (se miden desde el 21/12, solo con sesión iniciada).</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {ficha.actividad.map((a) => (
              <li key={a.dia} className="grid grid-cols-[90px_1fr_120px] items-center gap-2">
                <span className="text-carbon-500">{fecha(a.dia)}</span>
                <span className="h-2 overflow-hidden rounded-full bg-carbon/5">
                  <span className="block h-full rounded-full bg-violeta" style={{ width: `${(n(a.visitas) / maxAct) * 100}%` }} />
                </span>
                <span className="text-right">{mil(n(a.visitas))} visitas · {mil(n(a.fichas))} prendas</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
