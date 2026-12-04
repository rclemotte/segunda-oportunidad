import { NextResponse } from 'next/server';
import { obtenerSesion } from '@/lib/sesion';
import type { Factura } from '@/lib/facturacion';

export const dynamic = 'force-dynamic';

/** Libro de ventas del mes (abre en Excel; separador ; y BOM para los acentos). */
export async function GET(req: Request) {
  const { supabase, user } = await obtenerSesion();
  if (!user) return new NextResponse('No autorizado', { status: 401 });
  const p = new URL(req.url).searchParams.get('mes') ?? '';
  const mes = /^\d{4}-\d{2}$/.test(p) ? p : new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);
  const [a, m] = mes.split('-').map(Number);
  const siguiente = new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 7);

  const { data } = await supabase
    .from('facturas')
    .select('*')
    .eq('vendedor_id', user.id)
    .gte('fecha', `${mes}-01`)
    .lt('fecha', `${siguiente}-01`)
    .order('fecha')
    .order('numero');
  const facturas = (data ?? []) as Factura[];

  const enc = [
    'Fecha', 'Tipo', 'Timbrado', 'Numero', 'RUC/CI cliente', 'Razon social cliente', 'Condicion',
    'Gravada 10% (IVA incl.)', 'IVA 10%', 'Gravada 5% (IVA incl.)', 'IVA 5%', 'Exenta', 'Total', 'Estado',
  ];
  const celda = (v: string | number | null) => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lineas = [enc, ...facturas.map((f) => {
    const anulada = !!f.anulada_en;
    const n = (x: number) => (anulada ? 0 : x);
    return [
      f.fecha.split('-').reverse().join('/'), 'Factura', f.timbrado, f.numero_completo, f.cliente_ruc, f.cliente_razon_social,
      f.condicion === 'credito' ? 'Credito' : 'Contado', n(f.gravada_10_gs), n(f.iva_10_gs), n(f.gravada_5_gs), n(f.iva_5_gs),
      n(f.exenta_gs), n(f.total_gs), anulada ? 'Anulada' : 'Emitida',
    ];
  })].map((l) => l.map(celda).join(';'));

  return new NextResponse('﻿' + lineas.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="libro-ventas-${mes}.csv"`,
    },
  });
}
