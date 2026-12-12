import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { fecha, gs } from '@/lib/format';
import { ESTADOS_COLECTIVA, ESTADOS_ENVIO_LOTE, MODALIDADES_COMPRA, type EstadoEnvioLote, type PanelLotes } from '@/lib/lotes';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';

export const PERIODOS = [
  { v: '30', t: 'Últimos 30 días' },
  { v: 'mes', t: 'Este mes' },
  { v: '90', t: 'Últimos 90 días' },
  { v: 'todo', t: 'Todo' },
];

/** Rango de fechas (Asunción) del período elegido */
export function rangoPeriodo(p?: string): { desde: string | null; nombre: string } {
  const hoy = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Asuncion' }));
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (p === 'todo') return { desde: null, nombre: 'Todo' };
  if (p === 'mes') return { desde: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), nombre: 'Este mes' };
  const dias = p === '90' ? 90 : 30;
  const d = new Date(hoy); d.setDate(d.getDate() - dias + 1);
  return { desde: iso(d), nombre: PERIODOS.find((x) => x.v === String(dias))!.t };
}

export function PanelLotesAdmin({ panel, periodo, estado }: { panel: PanelLotes; periodo: string; estado?: string }) {
  const t = panel.totales;
  const alertas = [
    panel.reclamos_abiertos > 0 && { n: panel.reclamos_abiertos, t: panel.reclamos_abiertos === 1 ? 'reclamo abierto' : 'reclamos abiertos', href: '/admin/mayoristas/reclamos' },
    panel.diferencias_abiertas > 0 && { n: panel.diferencias_abiertas, t: panel.diferencias_abiertas === 1 ? 'diferencia de inventario o peso' : 'diferencias de inventario o peso', href: '/admin/mayoristas/reclamos?ver=diferencias' },
    panel.sin_preparar > 0 && { n: panel.sin_preparar, t: panel.sin_preparar === 1 ? 'pedido sin preparar hace más de 48 h' : 'pedidos sin preparar hace más de 48 h', href: '/admin/mayoristas/lotes/pedidos' },
    panel.retiros.atrasados > 0 && { n: panel.retiros.atrasados, t: panel.retiros.atrasados === 1 ? 'retiro atrasado' : 'retiros atrasados', href: '/admin/mayoristas/lotes/pedidos' },
    panel.devoluciones.n > 0 && { n: panel.devoluciones.n, t: `${panel.devoluciones.n === 1 ? 'devolución' : 'devoluciones'} a compradores (${gs(panel.devoluciones.gs)})`, href: '/admin/mayoristas/lotes/pedidos?ver=devoluciones' },
    Number(panel.pagos.a_pagar_gs) > 0 && { n: gs(panel.pagos.a_pagar_gs), t: 'para pagar a proveedores', href: '/admin/mayoristas/pagos' },
  ].filter(Boolean) as { n: number | string; t: string; href: string }[];
  const envios = Object.entries(panel.envios).filter(([, n]) => n > 0) as [EstadoEnvioLote, number][];
  const colectivasActivas = panel.colectivas.filter((c) => c.estado === 'abierta' || c.estado === 'pago');
  const conVentas = panel.lotes.filter((l) => l.vendidas > 0).sort((a, b) => b.ventas_gs - a.ventas_gs).slice(0, 5);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-violeta">Panel de lotes y remates</h2>
        <div className="flex flex-wrap gap-2">
          {PERIODOS.map((p) => (
            <Link key={p.v} href={`?periodo=${p.v}${estado ? `&estado=${estado}` : ''}`} className={`chip ${periodo === p.v ? 'chip-activo' : ''}`}>{p.t}</Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Kpi titulo="Vendido en mercadería" valor={gs(t.ventas_gs)} nota={`${t.pedidos_pagados} pedidos pagados`} />
        <Kpi titulo="Contribución Pasamanos" valor={gs(t.contribucion_gs)} nota={t.ventas_gs ? `${((t.contribucion_gs / t.ventas_gs) * 100).toFixed(1).replace('.', ',')}% de lo vendido` : undefined} />
        <Kpi titulo="Para proveedores" valor={gs(t.proveedores_gs)} nota="neto + preparación" />
        <Kpi titulo="Envíos cobrados" valor={gs(t.envios_gs)} />
        <Kpi titulo="Prendas vendidas" valor={Number(t.unidades_vendidas).toLocaleString('es-PY')} />
        <Kpi titulo="Compradores" valor={String(t.compradores)} nota={`${t.pedidos} pedidos en total`} />
      </div>

      {alertas.length > 0 && (
        <div className="tarjeta flex flex-wrap gap-2 p-3 text-sm">
          <AlertTriangle className="h-5 w-5 text-error" />
          {alertas.map((a) => (
            <Link key={a.t} href={a.href} className="rounded-full bg-error-bg px-3 py-1 font-bold text-error hover:underline">{a.n} {a.t}</Link>
          ))}
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-3">
        <div className="tarjeta space-y-2 p-4 text-sm">
          <p className="font-bold">Lotes que más venden</p>
          {conVentas.length ? conVentas.map((l) => (
            <Link key={l.id} href={`/admin/mayoristas/lotes/${l.id}`} className="flex items-center justify-between gap-2 hover:underline">
              <span className="truncate">#{l.numero} {l.nombre}</span>
              <span className="shrink-0 font-bold text-violeta">{gs(l.ventas_gs)}</span>
            </Link>
          )) : <p className="text-carbon-500">Sin ventas en el período.</p>}
          {Object.keys(t.por_modalidad).length > 0 && (
            <p className="pt-1 text-[12px] text-carbon-500">
              Por modalidad: {Object.entries(t.por_modalidad).map(([m, n]) => `${MODALIDADES_COMPRA[m]?.nombre ?? m} ${n}`).join(' · ')}
            </p>
          )}
        </div>
        <div className="tarjeta space-y-2 p-4 text-sm">
          <p className="font-bold">Mejores compradores</p>
          {panel.compradores.length ? panel.compradores.slice(0, 5).map((c) => (
            <div key={c.alias} className="flex items-center justify-between gap-2">
              <span className="truncate">{c.alias}{c.ciudad ? ` · ${c.ciudad}` : ''} <span className="text-carbon-500">({c.pedidos} ped., {c.unidades} u.)</span></span>
              <span className="shrink-0 font-bold text-violeta">{gs(c.total_gs)}</span>
            </div>
          )) : <p className="text-carbon-500">Todavía no hay compras pagadas.</p>}
        </div>
        <div className="tarjeta space-y-2 p-4 text-sm">
          <p className="font-bold">Logística</p>
          <p>Retiros programados <b>{panel.retiros.programados}</b> · retirados <b>{panel.retiros.retirados}</b>{panel.retiros.atrasados ? <> · <b className="text-error">{panel.retiros.atrasados} {panel.retiros.atrasados === 1 ? 'atrasado' : 'atrasados'}</b></> : null}</p>
          <div className="flex flex-wrap gap-1.5">
            {envios.length ? envios.map(([e, n]) => <Etiqueta key={e} tono={ESTADOS_ENVIO_LOTE[e]?.tono ?? 'gris'}>{ESTADOS_ENVIO_LOTE[e]?.nombre ?? e} {n}</Etiqueta>)
              : <span className="text-carbon-500">Sin envíos en el período.</span>}
          </div>
          <p className="pt-1">Pago retenido por reclamos: <b>{gs(panel.pagos.retenido_gs)}</b></p>
        </div>
      </div>

      {colectivasActivas.length > 0 && (
        <div className="tarjeta space-y-2 p-4 text-sm">
          <p className="font-bold">Compras colectivas en curso</p>
          {colectivasActivas.map((c) => {
            const i = c.info;
            const pct = i && i.objetivo ? Math.min(100, Math.round((i.comprometidas / i.objetivo) * 100)) : 0;
            return (
              <Link key={c.id} href={`/admin/mayoristas/lotes/${c.id}`} className="block space-y-1 rounded-2xl bg-fondo p-3 hover:bg-lavanda">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold">#{c.numero} {c.nombre}</span>
                  <Etiqueta tono={ESTADOS_COLECTIVA[c.estado].tono}>{ESTADOS_COLECTIVA[c.estado].nombre}</Etiqueta>
                </div>
                {i && (
                  <>
                    <div className="h-2 overflow-hidden rounded-full bg-white"><div className="h-full bg-violeta" style={{ width: `${pct}%` }} /></div>
                    <p className="text-[12px] text-carbon-500">
                      {i.comprometidas} de {i.objetivo} unidades · {i.participantes} compradores · pagadas {i.financiadas}{i.cierre ? ` · cierra ${fecha(i.cierre)}` : ''}
                    </p>
                  </>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
