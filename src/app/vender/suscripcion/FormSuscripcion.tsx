'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, FileCheck2, Gift, Landmark, Loader2, Minus, Upload } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { beneficiosPlan, diaMesPromo, type CodigoPlan, type Plan, type PlanPago } from '@/lib/catalogo';
import { gs } from '@/lib/format';
import { etiquetaAlias, type CuentaTransferencia } from '@/lib/transferencia';
import { Aviso } from '@/components/ui/Aviso';
import { activarPlanGratis, solicitarSuscripcion } from './actions';

const COMPARAR: { nombre: string; valor: (p: Plan, diasPrueba: number) => string | boolean }[] = [
  { nombre: 'Precio', valor: (p) => (p.gratis_vigente ? `Gratis hasta el ${diaMesPromo(p.gratis_hasta)}` : p.precio_gs ? gs(p.precio_gs) : 'Gratis') },
  { nombre: 'Comisión por venta en Pasamanos', valor: (p) => `${p.comision_pct}%` },
  {
    nombre: 'Productos publicados',
    valor: (p) =>
      !p.max_productos ? 'Ilimitados' : p.promo_vigente ? `Hasta ${p.max_productos} (promo hasta el ${diaMesPromo(p.promo_hasta)})` : `Hasta ${p.max_productos}`,
  },
  { nombre: 'Productos destacados', valor: (p) => (p.max_destacados ? String(p.max_destacados) : false) },
  { nombre: 'Tienda propia con tu link', valor: (p) => p.muestra_tienda },
  { nombre: 'Inventario: stock, SKU, costo y margen', valor: (p) => p.inventario },
  { nombre: 'Punto de venta (ventas del local sin comisión)', valor: (p) => p.punto_venta },
  { nombre: 'Caja con arqueo', valor: (p) => p.punto_venta },
  { nombre: 'Clientes: fichas e historial', valor: (p) => p.punto_venta },
  { nombre: 'Salís primero y en "Tiendas de tu ciudad"', valor: (p) => p.destaca },
  { nombre: 'Panel de tendencias del mercado', valor: (p) => p.tendencias },
  { nombre: 'Cada publicación dura', valor: (p) => (p.vence_publicacion ? `${p.dias_publicacion} días` : 'Sin vencimiento') },
  { nombre: 'Mayoristas: revendé sin stock', valor: (p) => p.revende },
  { nombre: 'Prueba gratis', valor: (_p, d) => (d ? `${d} días` : false) },
];

type Cuenta = CuentaTransferencia;

export function FormSuscripcion({
  usuarioId,
  planes,
  ofrecidos,
  prueba,
  planActual,
  dias,
  cuenta,
  planInicial,
}: {
  usuarioId: string;
  planes: Record<CodigoPlan, Plan>;
  ofrecidos: CodigoPlan[];
  prueba: { codigo: CodigoPlan; dias: number } | null;
  planActual: CodigoPlan;
  dias: number;
  cuenta: Cuenta;
  planInicial: PlanPago;
}) {
  const router = useRouter();
  const [plan, setPlan] = useState<PlanPago>(planInicial);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const precio = planes[plan].precio_gs;
  const gratis = planes[plan].gratis_vigente;

  async function activarGratis() {
    setError('');
    setEnviando(true);
    const r = await activarPlanGratis(plan);
    if (r.error) {
      setError(r.error);
      setEnviando(false);
      return;
    }
    router.replace('/vender/suscripcion?gratis=1');
    router.refresh();
  }

  async function enviar() {
    setError('');
    if (!archivo) return setError('Adjuntá el comprobante de la transferencia');
    setEnviando(true);
    try {
      const supabase = crearClienteNavegador();
      const esPdf = archivo.type === 'application/pdf';
      const blob = esPdf ? archivo : await comprimirImagen(archivo, 1800, 0.85);
      const path = `${usuarioId}/suscripcion-${idAleatorio()}.${esPdf ? 'pdf' : 'jpg'}`;
      const { error: errSubida } = await supabase.storage
        .from('comprobantes')
        .upload(path, blob, { contentType: esPdf ? 'application/pdf' : 'image/jpeg' });
      if (errSubida) throw new Error('No pudimos subir el comprobante: ' + errSubida.message);
      const r = await solicitarSuscripcion(plan, path);
      if (r.error) throw new Error(r.error);
      router.replace('/vender/suscripcion?enviado=1');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo salió mal');
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className={`grid gap-3 sm:grid-cols-2 ${ofrecidos.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        {ofrecidos.map((k) => {
          const p = planes[k];
          const pago = k !== 'ninguno';
          const activo = plan === k;
          const conPrueba = prueba?.codigo === k;
          return (
            <button
              key={k}
              type="button"
              disabled={!pago}
              onClick={() => pago && setPlan(k as PlanPago)}
              className={`tarjeta relative p-5 text-left transition ${activo ? 'ring-2 ring-violeta' : pago ? 'hover:bg-lavanda/40' : 'cursor-default opacity-80'} ${p.punto_venta ? 'bg-lavanda/30' : ''}`}
            >
              {conPrueba ? (
                <span className="absolute -top-2.5 right-4 flex items-center gap-1 rounded-full bg-lila px-2.5 py-0.5 text-[11px] font-bold text-violeta">
                  <Gift className="h-3 w-3" /> {prueba!.dias} días gratis
                </span>
              ) : (
                p.punto_venta && pago && <span className="absolute -top-2.5 right-4 rounded-full bg-lila px-2.5 py-0.5 text-[11px] font-bold text-violeta">Todo incluido</span>
              )}
              <p className="text-lg font-extrabold text-violeta">{p.nombre}</p>
              {p.gratis_vigente ? (
                <p className="font-extrabold text-violeta">
                  Gratis hasta el {diaMesPromo(p.gratis_hasta)}{' '}
                  <span className="text-[12px] font-semibold text-carbon-500">· después {gs(p.precio_gs)} / {dias} días</span>
                </p>
              ) : (
                <p className="font-extrabold text-violeta">
                  {pago ? gs(p.precio_gs) : 'Gs. 0'} <span className="text-[12px] font-semibold text-carbon-500">/ {pago ? `${dias} días` : 'siempre'}</span>
                </p>
              )}
              {p.descripcion && <p className="mt-1 text-[13px] text-carbon-500">{p.descripcion}</p>}
              {planActual === k && <p className="mt-1 text-[12px] font-bold text-ok">Tu plan actual</p>}
              {conPrueba && <p className="mt-1 text-[12px] font-bold text-violeta">Probalo gratis {prueba!.dias} días, sin tarjeta y sin compromiso</p>}
              <ul className="mt-3 space-y-1.5 text-[13px]">
                {beneficiosPlan(p).map((b) => (
                  <li key={b} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> {b}
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>

      <section className="tarjeta overflow-x-auto p-2 sm:p-4">
        <h2 className="px-2 pb-2 font-extrabold text-tinta">Compará los planes</h2>
        <table className="w-full min-w-[480px] text-[13px]">
          <thead>
            <tr className="border-b border-carbon/10 text-left">
              <th className="p-2" />
              {ofrecidos.map((k) => (
                <th key={k} className="p-2 text-center font-extrabold text-violeta">{planes[k].nombre}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-carbon/5">
            {COMPARAR.filter((f) => prueba || f.nombre !== 'Prueba gratis').map((f) => (
              <tr key={f.nombre}>
                <td className="p-2 text-carbon-500">{f.nombre}</td>
                {ofrecidos.map((k) => {
                  const v = f.valor(planes[k], prueba?.codigo === k ? prueba.dias : 0);
                  return (
                    <td key={k} className="p-2 text-center">
                      {v === true ? <Check className="mx-auto h-4 w-4 text-ok" /> : v === false ? <Minus className="mx-auto h-4 w-4 text-carbon-500/50" /> : <b>{v}</b>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {gratis ? (
        <>
          <section id="activar" className="tarjeta scroll-mt-24 space-y-3 p-5">
            <h2 className="flex items-center gap-2 font-extrabold text-tinta">
              <Gift className="h-5 w-5" /> {planes[plan].nombre} gratis hasta el {diaMesPromo(planes[plan].gratis_hasta)}
            </h2>
            <p className="text-sm text-carbon-500">
              Activalo ahora sin transferencia: no pagás la mensualidad hasta el {diaMesPromo(planes[plan].gratis_hasta)} y la comisión por venta es{' '}
              {planes[plan].comision_pct}%. Después, si querés seguir, pagás {gs(precio)} cada {dias} días; si no, tu tienda vuelve al plan {planes.ninguno.nombre}.
            </p>
          </section>
          {error && <Aviso tipo="error">{error}</Aviso>}
          <button className="btn-primario w-full" onClick={activarGratis} disabled={enviando || planActual === plan}>
            {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
            {planActual === plan ? `Ya tenés ${planes[plan].nombre}` : enviando ? 'Activando…' : `Activar ${planes[plan].nombre} gratis`}
          </button>
        </>
      ) : (
      <>
      <section className="tarjeta space-y-4 p-5">
        <h2 className="flex items-center gap-2 font-extrabold text-tinta">
          <Landmark className="h-5 w-5" /> Pagá por transferencia
        </h2>
        <p className="text-sm text-carbon-500">
          Transferí <b className="text-violeta">{gs(precio)}</b> para el plan {planes[plan].nombre} y adjuntá el comprobante. Lo activamos apenas validamos el pago.
          {cuenta.alias && ' Desde tu banco o billetera podés transferir directo al alias.'}
        </p>
        <dl className="divide-y divide-carbon/5 rounded-2xl bg-fondo px-4 text-sm">
          {[
            [etiquetaAlias(cuenta), cuenta.alias],
            ['Banco', cuenta.banco],
            ['Titular', cuenta.titular],
            ['Número de cuenta', cuenta.numero],
            ['CI / RUC', cuenta.documento],
            ['Monto', gs(precio)],
          ]
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 py-2.5">
                <dt className="text-carbon-500">{k}</dt>
                <dd className="text-right font-bold">{v}</dd>
              </div>
            ))}
        </dl>
        <label
          className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition ${archivo ? 'border-ok bg-ok-bg' : 'border-violeta/30 hover:bg-lavanda/50'}`}
        >
          {archivo ? <FileCheck2 className="h-7 w-7 text-ok" /> : <Upload className="h-7 w-7 text-violeta" />}
          <span className="text-sm font-bold text-violeta">{archivo ? archivo.name : 'Adjuntar comprobante'}</span>
          <span className="text-[12px] text-carbon-500">{archivo ? 'Tocá para cambiarlo' : 'Captura de pantalla o PDF de tu banco o billetera'}</span>
          <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
        </label>
      </section>

      {error && <Aviso tipo="error">{error}</Aviso>}
      <button className="btn-primario w-full" onClick={enviar} disabled={enviando || !archivo}>
        {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
        {enviando ? 'Enviando…' : `Enviar comprobante · ${gs(precio)}`}
      </button>
      </>
      )}
    </div>
  );
}
