'use client';

import { useState } from 'react';
import { Check, Copy, MessageCircle } from 'lucide-react';
import { fecha, gs } from '@/lib/format';
import { mensajePago } from '@/lib/mensajePago';
import { linkWhatsapp } from '@/lib/whatsapp';
import type { PagoVendedor } from '@/lib/pagosVendedores';
import { BotonAccion } from '@/app/admin/Boton';
import { liquidar } from '@/app/admin/actions';

const TIPOS_CUENTA: Record<string, string> = { caja_ahorro: 'Caja de ahorro', cuenta_corriente: 'Cuenta corriente', billetera: 'Billetera' };

/** Cuánto transferirle a un vendedor, a qué cuenta y por qué ventas (Logística y Admin → Liquidaciones). */
export function TarjetaPagoVendedor({ pago: p }: { pago: PagoVendedor }) {
  const [copiado, setCopiado] = useState<string | null>(null);
  const c = p.cuenta;
  const habilitado = p.aprobado && !!c?.verificada;
  const deVentas = p.ventas.reduce((s, v) => s + v.monto, 0);
  const ajuste = p.total - deVentas;
  const wa = linkWhatsapp(p.whatsapp, mensajePago({ nombre: p.nombre, alias: p.alias, monto: p.total, banco: c?.banco, ventas: p.ventas }));

  const datos: [string, string, string?][] = c
    ? [
        ['Banco', c.banco],
        ['Tipo de cuenta', TIPOS_CUENTA[c.tipo_cuenta] ?? c.tipo_cuenta],
        ['Número de cuenta', c.numero_cuenta],
        ['Titular', c.titular],
        ['CI del titular', c.ci_titular],
        ['Monto', gs(p.total), String(p.total)],
      ]
    : [];

  async function copiar(clave: string, valor: string) {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(clave);
      setTimeout(() => setCopiado((x) => (x === clave ? null : x)), 1500);
    } catch {
      /* el navegador no deja copiar: el dato queda a la vista */
    }
  }

  return (
    <article id={`pago-${p.vendedor_id}`} className="tarjeta scroll-mt-24 p-4 text-sm md:p-5">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
        <div className="mr-auto">
          <h3 className="text-base font-extrabold text-tinta">{p.alias}</h3>
          {p.nombre && <p className="text-carbon-500">{p.nombre}</p>}
        </div>
        <div className="text-right">
          <p className="text-[11px] font-bold uppercase text-carbon-500">A transferir</p>
          <p className="text-2xl font-extrabold text-violeta">{gs(p.total)}</p>
        </div>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <section className="rounded-2xl bg-lavanda/50 p-3">
          <h4 className="text-[12px] font-bold uppercase text-carbon-500">Datos para la transferencia</h4>
          {c ? (
            <dl className="mt-1 divide-y divide-carbon/10">
              {datos.map(([etiqueta, valor, copia]) => (
                <div key={etiqueta} className="flex items-center gap-2 py-1.5">
                  <dt className="w-28 shrink-0 text-[12px] text-carbon-500">{etiqueta}</dt>
                  <dd className="min-w-0 flex-1 break-words font-bold text-carbon">{valor}</dd>
                  <button type="button" onClick={() => copiar(etiqueta, copia ?? valor)} aria-label={`Copiar ${etiqueta.toLowerCase()}`} className="shrink-0 rounded-lg p-2 text-violeta">
                    {copiado === etiqueta ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-1 font-bold text-error">El vendedor no cargó su cuenta de cobro.</p>
          )}
        </section>

        <section className="rounded-2xl border border-carbon/10 p-3">
          <h4 className="text-[12px] font-bold uppercase text-carbon-500">Ventas entregadas ({p.ventas.length})</h4>
          <ul className="mt-1 divide-y divide-carbon/10">
            {p.ventas.map((v) => {
              // Envío Club y puntos que regaló la tienda: lo que falta entre venta − comisión y el neto
              const beneficios = v.subtotal_gs - v.comision_gs - v.monto;
              return (
                <li key={v.pedido_id} className="py-1.5">
                  <div className="flex justify-between gap-3">
                    <span className="min-w-0 font-semibold">
                      Compra #{v.compra_numero}
                      {v.entregado_en && <span className="font-normal text-carbon-500"> · entregada {fecha(v.entregado_en)}</span>}
                    </span>
                    <b className="shrink-0">{gs(v.monto)}</b>
                  </div>
                  <p className="text-[12px] text-carbon-500">
                    {v.prendas && <>{v.prendas}<br /></>}
                    Vendió {gs(v.subtotal_gs)} − comisión {gs(v.comision_gs)}
                    {beneficios > 0 && ` − beneficios Club de la tienda ${gs(beneficios)}`}
                  </p>
                </li>
              );
            })}
            {ajuste !== 0 && (
              <li className="flex justify-between gap-3 py-1.5">
                <span>Ajustes de saldo</span>
                <b>{ajuste < 0 ? `−${gs(-ajuste)}` : gs(ajuste)}</b>
              </li>
            )}
          </ul>
        </section>
      </div>

      {!habilitado && (
        <p className="mt-3 font-bold text-alerta">
          Antes de transferir falta {p.aprobado ? '' : 'aprobar al vendedor'}
          {!p.aprobado && !c?.verificada && ' y '}
          {!c?.verificada && (c ? 'verificar la cuenta' : 'que cargue su cuenta')}.{' '}
          <a href="/admin/vendedores?ver=todos" className="underline">Ver vendedores</a>
        </p>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {/* El mensaje dice que ya se transfirió: solo cuando se puede pagar */}
        {wa && habilitado && (
          <a href={wa} target="_blank" rel="noreferrer" className="btn-secundario h-10 px-4 text-sm">
            <MessageCircle className="h-4 w-4" /> Avisarle por WhatsApp
          </a>
        )}
        {habilitado && (
          <BotonAccion
            accion={liquidar}
            args={[p.vendedor_id, String(p.total)]}
            texto="Ya le transferí"
            pedirTexto={`¿Transferiste ${gs(p.total)} a ${p.alias}? Número de operación o referencia:`}
          />
        )}
      </div>
    </article>
  );
}
