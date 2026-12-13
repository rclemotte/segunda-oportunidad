'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Landmark } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { type CotizacionBancos, type OrdenComparador, ordenarOpciones } from '@/lib/financieras';

/**
 * Comparador de beneficios bancarios (0054). Usa lo que ya calculó el checkout (pasos 1 a 6) y le suma, por cada
 * promoción: descuento bancario, importe a pagar, reintegro estimado y cuotas. Solo informa: no cambia el total a pagar.
 */
export function ComparadorBancos({
  prendas,
  mercaderiaGs,
  envioGs,
  usaMultiplica,
  usaClub,
  usaCupon,
}: {
  prendas: string;
  mercaderiaGs: number;
  envioGs: number;
  usaMultiplica: boolean;
  usaClub: boolean;
  usaCupon: boolean;
}) {
  const [cot, setCot] = useState<CotizacionBancos | null>(null);
  const [orden, setOrden] = useState<OrdenComparador>('ahorro');
  const [soloMios, setSoloMios] = useState(false);

  useEffect(() => {
    if (!prendas) return;
    let vigente = true;
    const t = setTimeout(() => {
      crearClienteNavegador()
        .rpc('bancos_cotizar', {
          p_prendas: prendas.split(','),
          p_mercaderia_gs: Math.round(mercaderiaGs),
          p_envio_gs: Math.round(envioGs),
          p_usa_multiplica: usaMultiplica,
          p_usa_club: usaClub,
          p_usa_cupon: usaCupon,
        })
        .then(({ data, error }: { data: unknown; error: unknown }) => {
          if (!vigente) return;
          const c = error || !data ? null : (data as CotizacionBancos);
          setCot(c);
          if (c?.opciones.some((o) => o.mia && o.aplica)) setSoloMios(true);
        });
    }, 400);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [prendas, mercaderiaGs, envioGs, usaMultiplica, usaClub, usaCupon]);

  if (!cot?.opciones.length) return null;
  const hayMios = cot.opciones.some((o) => o.mia);
  const lista = ordenarOpciones(cot.opciones.filter((o) => !soloMios || o.mia), orden);

  return (
    <section className="tarjeta space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-extrabold text-violeta">
          <Landmark className="h-5 w-5" /> Beneficios de tu banco
        </h2>
        <select value={orden} onChange={(e) => setOrden(e.target.value as OrdenComparador)} className="campo w-auto py-1.5 text-sm" aria-label="Ordenar">
          <option value="ahorro">Mayor ahorro</option>
          {cot.cuotas_visibles && <option value="cuota">Menor cuota</option>}
          <option value="costo">Menor costo total</option>
        </select>
      </div>
      {hayMios && (
        <div className="flex gap-2 text-sm">
          <button type="button" onClick={() => setSoloMios(true)} className={`chip ${soloMios ? 'chip-activo' : ''}`}>Mis bancos</button>
          <button type="button" onClick={() => setSoloMios(false)} className={`chip ${!soloMios ? 'chip-activo' : ''}`}>Todos</button>
        </div>
      )}
      <ul className="divide-y divide-carbon/5">
        {lista.map((o) => (
          <li key={o.id} className={`flex gap-3 py-3 ${o.aplica ? '' : 'opacity-60'}`}>
            {o.logo_path ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urlFoto(o.logo_path)} alt="" className="h-9 w-9 shrink-0 rounded-lg object-contain" />
            ) : (
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-lavanda text-[11px] font-extrabold text-violeta">{o.entidad.slice(0, 2).toUpperCase()}</span>
            )}
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-bold">
                {o.entidad} · <span className="text-violeta">{o.nombre}</span>
              </p>
              {o.aplica ? (
                <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12px] sm:grid-cols-4">
                  <Dato k="Pagás" v={gs(o.paga_gs)} fuerte />
                  <Dato k="Ahorrás ahora" v={o.descuento_gs > 0 ? gs(o.descuento_gs) : '—'} verde={o.descuento_gs > 0} />
                  <Dato k="Reintegro estimado" v={o.reintegro_gs > 0 ? gs(o.reintegro_gs) : '—'} verde={o.reintegro_gs > 0} />
                  <Dato k="Costo final estimado" v={gs(o.costo_final_gs)} />
                  {o.cuotas.length > 0 && (
                    <p className="col-span-2 text-violeta sm:col-span-4">
                      Sin intereses: {o.cuotas.map((c) => `${c.n} × ${gs(c.monto_gs)}`).join(' · ')}
                    </p>
                  )}
                  {o.reintegro_gs > 0 && (
                    <p className="col-span-2 text-carbon-500 sm:col-span-4">
                      El reintegro lo acredita {o.entidad}{o.acreditacion_dias ? ` en hasta ${o.acreditacion_dias} días` : ''}. No se descuenta ahora.
                    </p>
                  )}
                </dl>
              ) : (
                <p className="text-[12px] text-carbon-500">{o.motivo}</p>
              )}
            </div>
          </li>
        ))}
        {!lista.length && <li className="py-3 text-sm text-carbon-500">Tus bancos no tienen promociones para esta compra.</li>}
      </ul>
      <p className="text-[11px] text-carbon-500">
        Son estimaciones según las bases de cada promoción. Que te corresponda depende de tu tarjeta, tus límites y los topes de tu banco. Por ahora el pago es
        por transferencia y el total de tu compra no cambia. <Link href="/cuenta/beneficios" className="font-bold text-violeta underline">Elegí tus bancos</Link>
      </p>
    </section>
  );
}

function Dato({ k, v, fuerte, verde }: { k: string; v: string; fuerte?: boolean; verde?: boolean }) {
  return (
    <div>
      <dt className="text-carbon-500">{k}</dt>
      <dd className={`${fuerte ? 'font-extrabold text-violeta' : 'font-semibold'} ${verde ? 'text-ok' : ''}`}>{v}</dd>
    </div>
  );
}
