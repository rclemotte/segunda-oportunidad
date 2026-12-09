import { NextResponse } from 'next/server';
import { esSocio, obtenerSesion } from '@/lib/sesion';
import { nombreCategoria, rangoPeriodo, type Movimiento } from '@/lib/finanzas';
import { todasLasFilas } from '@/lib/ventas';

export const dynamic = 'force-dynamic';

/** Movimientos de Finanzas para el contador (abre en Excel; separador ; y BOM para los acentos). */
export async function GET(req: Request) {
  const { supabase, perfil } = await obtenerSesion();
  if (perfil?.rol !== 'admin' || !(await esSocio(supabase))) return new NextResponse('No autorizado', { status: 403 });

  const { periodo, desde, hasta } = rangoPeriodo(new URL(req.url).searchParams.get('periodo') ?? undefined);
  const movs = await todasLasFilas<Movimiento>((a, b) => {
    let q = supabase.from('finanzas_movimientos').select('*').order('fecha').order('creado_en').range(a, b);
    if (desde) q = q.gte('fecha', desde);
    if (hasta) q = q.lt('fecha', hasta);
    return q;
  });

  const celda = (v: string | number | null) => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const enc = ['Fecha', 'Tipo', 'Categoria', 'Concepto', 'Monto Gs', 'Monto USD', 'Cambio', 'Pago o cobro', 'Frecuencia', 'Nota'];
  const lineas = [enc, ...movs.map((m) => [
    m.fecha, m.tipo, nombreCategoria(m.categoria), m.concepto, m.tipo === 'egreso' ? -m.monto_gs : m.monto_gs,
    m.monto_usd ?? '', m.cambio_gs ?? '', m.persona, m.frecuencia === 'mensual' ? 'mensual' : 'una vez', m.nota,
  ])].map((l) => l.map(celda).join(';'));

  return new NextResponse('﻿' + lineas.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="pasamanos-finanzas-${periodo}.csv"`,
    },
  });
}
