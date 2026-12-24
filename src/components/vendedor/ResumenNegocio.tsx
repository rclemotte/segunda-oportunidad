import Link from 'next/link';
import { AlertTriangle, Boxes, Cake, Calculator, CalendarClock, ChevronRight, CircleDollarSign, HandCoins, PackageSearch, Receipt, Truck, UserRoundX, Users, type LucideIcon } from 'lucide-react';
import type { ResumenClientes } from '@/lib/clientes';
import { gs } from '@/lib/format';
import type { ResumenNegocio, ResumenPorPagar } from '@/lib/negocio';

const n = (x: number) => x.toLocaleString('es-PY').replace(/,/g, '.');

/** Los números del negocio completo: lo vendido en Pasamanos y en los demás canales */
export function ResumenNegocioPanel({ r, porPagar, neta }: { r: ResumenNegocio; porPagar: ResumenPorPagar | null; neta: number | null }) {
  const cambio = r.ventas_mes_anterior > 0 ? Math.round(((r.ventas_mes - r.ventas_mes_anterior) / r.ventas_mes_anterior) * 100) : null;
  const debe = (porPagar?.por_pagar ?? 0) + (porPagar?.gastos ?? 0);
  const debeVencido = (porPagar?.por_pagar_vencido ?? 0) + (porPagar?.gastos_vencido ?? 0);
  const costos = r.sin_costo_mes ? (r.sin_costo_mes === 1 ? 'Falta 1 costo' : `Faltan ${n(r.sin_costo_mes)} costos`) : '';
  const tarjetas: { titulo: string; valor: string; nota: string; alerta?: boolean; icono: LucideIcon; href: string }[] = [
    { titulo: 'Por cobrar', valor: gs(r.por_cobrar), nota: r.vencido ? `${gs(r.vencido)} vencido` : r.deudores ? `${n(r.deudores)} ${r.deudores === 1 ? 'cliente' : 'clientes'}` : 'Nadie te debe', alerta: r.vencido > 0, icono: HandCoins, href: '/vender/cobranzas' },
    ...(porPagar
      ? [{ titulo: 'Por pagar', valor: gs(debe), nota: debeVencido ? `${gs(debeVencido)} vencido` : debe ? (porPagar.gastos ? 'Compras y gastos' : 'A proveedores') : 'No debés nada', alerta: debeVencido > 0, icono: Truck, href: porPagar.gastos === undefined ? '/vender/compras?ver=deudas' : '/vender/finanzas#cuentas' }]
      : []),
    neta === null
      ? { titulo: 'Ganancia del mes', valor: gs(r.ganancia_mes), nota: costos || 'Ventas − costo', icono: CircleDollarSign, href: '/vender/caja/ventas?periodo=mes' }
      : { titulo: neta < 0 ? 'Pérdida del mes' : 'Ganancia neta', valor: `${neta < 0 ? '−' : ''}${gs(Math.abs(neta))}`, nota: costos || 'Este mes, con gastos', alerta: neta < 0, icono: CircleDollarSign, href: '/vender/finanzas' },
    { titulo: 'Stock', valor: `${n(r.stock)} unid.`, nota: r.reservado ? `${n(r.reservado)} en pedidos` : 'Disponible', icono: Boxes, href: '/vender/inventario' },
    // Con «Por pagar» ya son cuatro tarjetas; los clientes tienen su ícono abajo
    ...(porPagar ? [] : [{ titulo: 'Clientes', valor: n(r.clientes), nota: 'En tu agenda', icono: Users, href: '/vender/clientes' }]),
  ];
  return (
    <section className="mt-5" aria-labelledby="resumen-titulo">
      <h2 id="resumen-titulo" className="mb-3 text-[clamp(16px,4.6vw,18px)] font-extrabold text-tinta">Resumen del negocio</h2>
      <Link href="/vender/caja/ventas?periodo=mes" className="tarjeta block rounded-2xl p-3.5 transition hover:bg-violeta-50">
        <span className="flex items-center justify-between gap-2 text-[12.5px] font-semibold text-carbon-500">
          Ventas en todos tus canales
          {cambio !== null && <span className="whitespace-nowrap text-[11.5px]">{cambio >= 0 ? '+' : '−'}{Math.abs(cambio)}% vs. mes anterior</span>}
        </span>
        <span className="mt-2 grid grid-cols-[1fr_1fr_1.15fr] divide-x divide-violeta-100 text-center">
          {[['Hoy', r.ventas_hoy], ['Esta semana', r.ventas_semana], ['Este mes', r.ventas_mes]].map(([t, v]) => (
            <span key={t} className="min-w-0 px-0.5">
              <span className="block text-[11.5px] text-carbon-500">{t}</span>
              <span className="block whitespace-nowrap text-[clamp(11.5px,3.5vw,17px)] font-extrabold text-tinta">{gs(Number(v))}</span>
            </span>
          ))}
        </span>
      </Link>
      <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
        {tarjetas.map(({ titulo, valor, nota, alerta, icono: Icono, href }) => (
          <Link key={titulo} href={href} className="tarjeta flex min-w-0 flex-col rounded-2xl bg-violeta-50 p-3 transition hover:bg-lila">
            <span className="flex items-center gap-1.5 text-[12px] font-semibold text-carbon-500"><Icono className="h-[18px] w-[18px] shrink-0 text-violeta" aria-hidden /> <span className="truncate">{titulo}</span></span>
            <span className="mt-1.5 whitespace-nowrap text-[clamp(14.5px,4.4vw,18px)] font-extrabold text-tinta">{valor}</span>
            <span className={`truncate text-[11.5px] ${alerta ? 'font-bold text-error' : 'text-carbon-500'}`}>{nota}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** Lo que necesita atención hoy: vencimientos, stock y caja */
export function AlertasNegocio({ r, porPagar, cajaSinCerrar, clientes }: { r: ResumenNegocio; porPagar: ResumenPorPagar | null; cajaSinCerrar: boolean; clientes: ResumenClientes | null }) {
  const alertas: { icono: LucideIcon; titulo: string; texto: string; href: string; grave?: boolean }[] = [];
  if (r.cuotas_vencidas)
    alertas.push({ icono: AlertTriangle, grave: true, titulo: r.cuotas_vencidas === 1 ? '1 cuota vencida' : `${r.cuotas_vencidas} cuotas vencidas`, texto: `Te deben ${gs(r.vencido)}. Mandá el recordatorio por WhatsApp.`, href: '/vender/cobranzas?ver=vencidas' });
  if (r.cuotas_proximas)
    alertas.push({ icono: CalendarClock, titulo: r.cuotas_proximas === 1 ? '1 cuota por vencer' : `${r.cuotas_proximas} cuotas por vencer`, texto: `${gs(r.proximas_gs)} entre hoy y los próximos 3 días.`, href: '/vender/cobranzas?ver=proximas' });
  if (porPagar?.pagos_vencidos)
    alertas.push({ icono: Truck, grave: true, titulo: porPagar.pagos_vencidos === 1 ? '1 pago a proveedor vencido' : `${porPagar.pagos_vencidos} pagos a proveedores vencidos`, texto: `Debés ${gs(porPagar.por_pagar_vencido)}.`, href: '/vender/compras?ver=deudas' });
  if (porPagar?.pagos_proximos)
    alertas.push({ icono: Truck, titulo: porPagar.pagos_proximos === 1 ? '1 pago a proveedor por vencer' : `${porPagar.pagos_proximos} pagos a proveedores por vencer`, texto: `${gs(porPagar.pagos_proximos_gs)} entre hoy y los próximos 3 días.`, href: '/vender/compras?ver=deudas' });
  if (porPagar?.gastos_vencidos)
    alertas.push({ icono: Receipt, grave: true, titulo: porPagar.gastos_vencidos === 1 ? '1 gasto vencido' : `${porPagar.gastos_vencidos} gastos vencidos`, texto: `Falta pagar ${gs(porPagar.gastos_vencido ?? 0)}.`, href: '/vender/gastos?ver=pendientes' });
  if (porPagar?.gastos_proximos)
    alertas.push({ icono: Receipt, titulo: porPagar.gastos_proximos === 1 ? '1 gasto por vencer' : `${porPagar.gastos_proximos} gastos por vencer`, texto: `${gs(porPagar.gastos_proximos_gs ?? 0)} entre hoy y los próximos 3 días.`, href: '/vender/gastos?ver=pendientes' });
  if (r.por_reponer)
    alertas.push({ icono: PackageSearch, titulo: r.por_reponer === 1 ? '1 producto para reponer' : `${r.por_reponer} productos para reponer`, texto: porPagar ? 'Llegaron a su stock mínimo.' : 'Quedan 2 unidades o menos.', href: '/vender/inventario?filtro=reponer' });
  if (clientes?.fechas_hoy)
    alertas.push({ icono: Cake, titulo: clientes.fechas_hoy === 1 ? 'Hoy festeja 1 cliente' : `Hoy festejan ${clientes.fechas_hoy} clientes`, texto: 'Mandale un saludo por WhatsApp.', href: '/vender/clientes?ver=fechas' });
  if (clientes?.fechas_semana)
    alertas.push({ icono: Cake, titulo: clientes.fechas_semana === 1 ? '1 fecha especial esta semana' : `${clientes.fechas_semana} fechas especiales esta semana`, texto: 'Cumpleaños y aniversarios de tus clientes.', href: '/vender/clientes?ver=fechas' });
  if (clientes?.inactivos)
    alertas.push({ icono: UserRoundX, titulo: clientes.inactivos === 1 ? '1 cliente dejó de comprar' : `${clientes.inactivos} clientes dejaron de comprar`, texto: 'Hace más de 60 días. Escribiles para que vuelvan.', href: '/vender/clientes?ver=inactivos' });
  if (cajaSinCerrar) alertas.push({ icono: Calculator, titulo: 'La caja sigue abierta', texto: 'Lleva más de un día sin cierre. Contá el efectivo y cerrala.', href: '/vender/caja' });
  if (!alertas.length) return null;
  return (
    <section className="mt-6" aria-labelledby="alertas-titulo">
      <h2 id="alertas-titulo" className="mb-3 text-[clamp(16px,4.6vw,18px)] font-extrabold text-tinta">Alertas y recordatorios</h2>
      <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
        {alertas.map(({ icono: Icono, titulo, texto, href, grave }) => (
          <li key={titulo}>
            <Link href={href} className="flex items-center gap-3 py-3">
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${grave ? 'bg-error-bg text-error' : 'bg-lila text-violeta'}`}><Icono className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-bold leading-tight text-tinta">{titulo}</span>
                <span className="block text-[12.5px] leading-snug text-carbon-500">{texto}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-violeta" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
