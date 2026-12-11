import { NextResponse, type NextRequest } from 'next/server';
import { crearClienteServidor } from '@/lib/supabase/server';
import { BANDEJAS, nombreEstadoEnvio } from '@/lib/envios';
import { cargarEnvios, type Filtros } from '../datos';

export const dynamic = 'force-dynamic';

const celda = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  // Evita fórmulas al abrir en Excel
  const seguro = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[";\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
};

/** CSV de las solicitudes (separador ;, abre bien en Excel en español). Sirve también de plantilla para importar estados. */
export async function GET(req: NextRequest) {
  const supabase = crearClienteServidor();
  const f = Object.fromEntries(req.nextUrl.searchParams.entries()) as Filtros;
  const { envios, error } = await cargarEnvios(supabase, f);
  if (error) return NextResponse.json({ error }, { status: 403 });
  const bandeja = BANDEJAS.find((b) => b.clave === f.b);
  const filas = bandeja ? envios.filter((e) => bandeja.estados.includes(e.estado)) : envios;

  const cab = [
    'codigo', 'guia', 'estado', 'nota', 'estado_actual', 'modalidad', 'retiro_para', 'pedido',
    'remitente', 'remitente_telefono', 'remitente_direccion', 'remitente_barrio', 'remitente_ciudad', 'remitente_departamento', 'remitente_referencia', 'remitente_horarios', 'remitente_mapa',
    'destinatario', 'destinatario_ci', 'destinatario_telefono', 'destinatario_direccion', 'destinatario_barrio', 'destinatario_ciudad', 'destinatario_departamento', 'sucursal_destino', 'destinatario_mapa',
    'bultos', 'prendas', 'peso_estimado_kg', 'peso_confirmado_kg', 'medidas', 'valor_declarado_gs', 'tarifa_gs', 'a_cotizar', 'observaciones',
  ];
  const lineas = filas.map((e) => {
    const r = e.remitente;
    const d = e.destinatario;
    return [
      e.codigo, e.guia, '', '', nombreEstadoEnvio(e.estado), e.modalidad, e.retiro_para, e.pedido_numero,
      r.nombre, r.telefono, [r.direccion, r.numero].filter(Boolean).join(' '), r.barrio, r.ciudad, r.departamento, r.referencia, r.horarios, r.lat != null && r.lng != null ? `https://maps.google.com/?q=${r.lat},${r.lng}` : r.mapa,
      d.nombre, d.ci, d.telefono, d.direccion, d.barrio, d.ciudad, d.departamento, d.sucursal, d.mapa,
      e.paquete.cantidad_paquetes, e.paquete.cantidad_prendas, e.paquete.peso_estimado_kg, e.paquete.peso_confirmado_kg, e.paquete.dimensiones_confirmadas ?? e.paquete.dimensiones_estimadas, e.paquete.valor_declarado_gs, e.paquete.tarifa_gs, e.paquete.a_cotizar ? 'si' : 'no', e.paquete.observaciones,
    ].map(celda).join(';');
  });
  const csv = '﻿' + [cab.join(';'), ...lineas].join('\r\n');
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion' }).format(new Date());
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="pasamanos-envios-${hoy}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
