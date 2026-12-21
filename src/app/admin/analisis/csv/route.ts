import { NextResponse } from 'next/server';
import { obtenerSesion } from '@/lib/sesion';
import { ESTADOS_PAGO, ESTADOS_PEDIDO } from '@/lib/catalogo';
import {
  filtrosBase, nombreCategoria, nombreDepto, nombreEnvio, nombreGeneroA, nombrePlanA, nombreTipo, vistaDe, type Fila, type Params, type Vista,
} from '@/lib/analisis';

export const dynamic = 'force-dynamic';

const dia = (iso?: string | null) => (iso ? String(iso).slice(0, 10) : '');
const estadoPedido = (e?: string | null) => String(e ?? '').split(', ').map((x) => ESTADOS_PEDIDO[x]?.nombre ?? x).join(', ');

const PLANILLAS: Record<Vista, { enc: string[]; fila: (f: Fila) => (string | number | null | undefined)[] }> = {
  personas: {
    enc: ['Nombre', 'Email', 'Telefono', 'Departamento', 'Ciudad', 'Edad', 'Genero', 'Alta', 'Tienda', 'Compras', 'Compro Gs', 'Visitas', 'Ultimo uso'],
    fila: (f) => [f.nombre, f.email, f.telefono, nombreDepto(f.departamento), f.ciudad, f.edad, nombreGeneroA(f.genero), dia(f.creado_en), f.tienda, f.compras, f.monto, f.visitas, f.ultimo_uso ? String(f.ultimo_uso).slice(0, 16).replace('T', ' ') : ''],
  },
  compras: {
    enc: ['Numero', 'Fecha', 'Comprador', 'Departamento', 'Tiendas', 'Prendas', 'Pago', 'Pedido', 'Envio', 'Envio Gs', 'Total Gs'],
    fila: (f) => [f.numero, dia(f.creado_en), f.comprador, nombreDepto(f.departamento), f.tiendas, f.prendas, ESTADOS_PAGO[f.estado_pago]?.nombre ?? f.estado_pago, estadoPedido(f.estados), nombreEnvio(f.metodo_envio), f.envio_gs, f.total_gs],
  },
  ventas: {
    enc: ['Fecha', 'Compra', 'Prenda', 'Categoria', 'Tipo', 'Marca', 'Tienda', 'Plan', 'Comprador', 'Departamento comprador', 'Envio', 'Estado', 'Monto Gs', 'Comision Gs'],
    fila: (f) => [dia(f.dia), f.numero, f.titulo, nombreCategoria(f.categoria), nombreTipo(f.tipo), f.marca, f.tienda, nombrePlanA(f.plan), f.comprador, nombreDepto(f.departamento), nombreEnvio(f.metodo_envio), estadoPedido(f.estado), f.monto, f.comision],
  },
  vendedores: {
    enc: ['Tienda', 'Dueno', 'Plan', 'Departamento', 'Ciudad', 'Genero', 'Edad', 'Alta', 'KYC', 'Activas', 'Publicadas en el periodo', 'Vendidas', 'Monto Gs', 'Comision Gs'],
    fila: (f) => [f.alias, f.nombre, nombrePlanA(f.plan), nombreDepto(f.departamento), f.ciudad, nombreGeneroA(f.genero), f.edad, dia(f.creado_en), f.estado_kyc, f.activas, f.publicadas, f.ventas, f.monto, f.comision],
  },
  publicaciones: {
    enc: ['Prenda', 'Tienda', 'Plan', 'Categoria', 'Tipo', 'Marca', 'Talle', 'Precio Gs', 'Estado', 'Publicada'],
    fila: (f) => [f.titulo, f.tienda, nombrePlanA(f.plan), nombreCategoria(f.categoria), nombreTipo(f.tipo), f.marca, f.talle, f.precio_gs, f.estado, dia(f.creado_en)],
  },
};

/** Planilla del detalle de Análisis (0093), con los mismos filtros de la pantalla. Abre en Excel: separador ; y BOM. */
export async function GET(req: Request) {
  const { supabase, perfil } = await obtenerSesion();
  if (perfil?.rol !== 'admin') return new NextResponse('No autorizado', { status: 403 });
  const sp: Params = Object.fromEntries(new URL(req.url).searchParams.entries());
  const vista = vistaDe(sp);
  const { data, error } = await supabase.rpc('admin_analisis_detalle', { p_filtros: filtrosBase(sp), p_que: vista, p_limite: 5000, p_desde: 0 });
  if (error) return new NextResponse(`Falta correr la migración 0093: ${error.message}`, { status: 500 });

  const celda = (v: string | number | null | undefined) => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const p = PLANILLAS[vista];
  const lineas = [p.enc, ...((data?.filas ?? []) as Fila[]).map(p.fila)].map((l) => l.map(celda).join(';'));
  const { desde, hasta } = filtrosBase(sp);
  return new NextResponse('\uFEFF' + lineas.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="analisis-${vista}-${desde}-a-${hasta}.csv"`,
    },
  });
}
