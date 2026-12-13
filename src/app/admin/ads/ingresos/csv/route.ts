import { NextResponse } from 'next/server';
import { obtenerSesion } from '@/lib/sesion';
import { nombreTipo } from '@/lib/ads';

export const dynamic = 'force-dynamic';

type Fila = {
  recibo_numero: string | null; referencia: string; monto_gs: number; acreditado_en: string; referencia_banco: string | null;
  ads_anunciantes: { nombre: string; tipo: string; razon_social: string | null; ruc: string | null } | null;
  ads_campanas: { numero: number; nombre: string; espacio: string; desde: string; hasta: string } | null;
};

/** Recibos de publicidad de un mes para el contador (Excel: separador ; y BOM). ?mes=YYYY-MM */
export async function GET(req: Request) {
  const { supabase, perfil } = await obtenerSesion();
  if (perfil?.rol !== 'admin') return new NextResponse('No autorizado', { status: 403 });
  const mes = new URL(req.url).searchParams.get('mes') ?? '';
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return new NextResponse('Mes no válido', { status: 400 });
  const [a, m] = mes.split('-').map(Number);
  const sig = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
  // Límites del mes en hora de Paraguay (UTC−3)
  const { data, error } = await supabase
    .from('ads_pagos')
    .select('recibo_numero, referencia, monto_gs, acreditado_en, referencia_banco, ads_anunciantes(nombre, tipo, razon_social, ruc), ads_campanas(numero, nombre, espacio, desde, hasta)')
    .eq('estado', 'acreditado')
    .gte('acreditado_en', `${mes}-01T03:00:00Z`)
    .lt('acreditado_en', `${sig}-01T03:00:00Z`)
    .order('acreditado_en');
  if (error) return new NextResponse(error.message, { status: 500 });
  const { data: rs } = await supabase
    .from('ads_reembolsos')
    .select('referencia, monto_gs, resuelto_en, operacion, motivo')
    .eq('estado', 'pagado')
    .gte('resuelto_en', `${mes}-01T03:00:00Z`)
    .lt('resuelto_en', `${sig}-01T03:00:00Z`)
    .order('resuelto_en');

  const celda = (v: string | number | null | undefined) => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const dia = (s: string) => new Date(s).toLocaleDateString('en-CA', { timeZone: 'America/Asuncion' });
  const enc = ['Fecha', 'Documento', 'Referencia', 'Anunciante', 'Tipo', 'Razon social', 'RUC', 'Campaña', 'Espacio', 'Desde', 'Hasta', 'Monto Gs', 'Operacion banco'];
  const filas = ((data ?? []) as unknown as Fila[]).map((p) => [
    dia(p.acreditado_en), p.recibo_numero, p.referencia, p.ads_anunciantes?.nombre, nombreTipo(p.ads_anunciantes?.tipo ?? ''),
    p.ads_anunciantes?.razon_social, p.ads_anunciantes?.ruc, p.ads_campanas ? `#${p.ads_campanas.numero} ${p.ads_campanas.nombre}` : '',
    p.ads_campanas?.espacio, p.ads_campanas?.desde, p.ads_campanas?.hasta, p.monto_gs, p.referencia_banco,
  ]);
  const reemb = ((rs ?? []) as { referencia: string; monto_gs: number; resuelto_en: string; operacion: string | null; motivo: string }[]).map((r) => [
    dia(r.resuelto_en), 'Reembolso', r.referencia, '', '', '', '', r.motivo, '', '', '', -r.monto_gs, r.operacion,
  ]);
  const lineas = [enc, ...filas, ...reemb].map((l) => l.map(celda).join(';'));
  return new NextResponse('﻿' + lineas.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="pasamanos-ads-recibos-${mes}.csv"`,
    },
  });
}
