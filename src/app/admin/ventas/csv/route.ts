import { NextResponse } from 'next/server';
import { obtenerSesion } from '@/lib/sesion';
import { PERIODOS, periodoDesde } from '@/lib/ventas';
import { ordenar, vendedoresConMetricas } from '@/lib/ventasDatos';
import { nombrePlan } from '@/lib/catalogo';

export const dynamic = 'force-dynamic';

/** Planilla de ventas por vendedor (abre en Excel; separador ; y BOM para los acentos). */
export async function GET(req: Request) {
  const { supabase, perfil } = await obtenerSesion();
  if (perfil?.rol !== 'admin') return new NextResponse('No autorizado', { status: 403 });

  const { periodo, desde } = periodoDesde(new URL(req.url).searchParams.get('periodo') ?? undefined);
  const { filas } = ordenar(await vendedoresConMetricas(supabase, desde), 'monto');

  const enc = [
    'Vendedor', 'Ciudad', 'Estado', 'Plan', 'Ventas', 'Prendas vendidas', 'Cancelados', 'Vendido Gs', 'Comision Gs', 'Neto vendedor Gs',
    'Ticket promedio Gs', 'Entregados', 'En curso', 'Activas hoy', 'Vencidas', 'Pausadas', 'Retenido Gs', 'Para liquidar Gs', 'Pagado Gs', 'Ultima venta',
  ];
  const celda = (v: string | number | null) => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lineas = [enc, ...filas.map((f) => [
    f.alias, f.ciudad, f.estado_kyc, nombrePlan(f.plan), f.m.ventas, f.m.prendasVendidas, f.m.cancelados, f.m.montoGs, f.m.comisionGs, f.m.netoGs,
    f.m.ticketGs, f.m.entregados, f.m.enCurso, f.m.activas, f.m.vencidas, f.m.pausadas, f.m.retenidoGs, f.m.disponibleGs, f.m.pagadoGs,
    f.m.ultimaVenta ? f.m.ultimaVenta.slice(0, 10) : '',
  ])].map((l) => l.map(celda).join(';'));

  const nombre = PERIODOS.find((p) => p.valor === periodo)!.nombre.replace(' ', '-').toLowerCase();
  const hoy = new Date().toISOString().slice(0, 10);
  return new NextResponse('﻿' + lineas.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="ventas-vendedores-${nombre}-${hoy}.csv"`,
    },
  });
}
