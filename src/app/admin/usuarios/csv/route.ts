import { NextResponse } from 'next/server';
import { obtenerSesion } from '@/lib/sesion';
import { diasValidos, type UsuarioActivo } from '@/lib/usuariosActivos';

export const dynamic = 'force-dynamic';

/** Planilla de usuarios más activos (0092). Abre en Excel: separador ; y BOM para los acentos. */
export async function GET(req: Request) {
  const { supabase, perfil } = await obtenerSesion();
  if (perfil?.rol !== 'admin') return new NextResponse('No autorizado', { status: 403 });
  const dias = diasValidos(new URL(req.url).searchParams.get('dias') ?? undefined);
  const { data, error } = await supabase.rpc('admin_usuarios_activos', { p_dias: dias });
  if (error) return new NextResponse(`Falta correr la migración 0092: ${error.message}`, { status: 500 });

  const enc = ['Puesto', 'Nombre', 'Email', 'Telefono', 'Ciudad', 'Tipo', 'Tienda', 'Puntaje', 'Dias activos', 'Visitas', 'Prendas vistas', 'Compras', 'Publicaciones', 'Ofertas', 'Mensajes', 'Ultimo uso'];
  const celda = (v: string | number | null | undefined) => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lineas = [
    enc,
    ...((data ?? []) as UsuarioActivo[]).map((u, i) => [
      i + 1, u.nombre, u.email, u.telefono, u.ciudad, u.es_vendedor ? 'Vende' : 'Compra', u.tienda, u.puntaje, u.dias_activos, u.visitas, u.fichas,
      u.compras, u.publicaciones, u.ofertas, u.mensajes, u.ultimo_uso ? u.ultimo_uso.slice(0, 16).replace('T', ' ') : '',
    ]),
  ].map((l) => l.map(celda).join(';'));

  const hoy = new Date().toISOString().slice(0, 10);
  return new NextResponse('﻿' + lineas.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="usuarios-mas-activos-${dias}-dias-${hoy}.csv"`,
    },
  });
}
