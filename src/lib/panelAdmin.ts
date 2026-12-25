import type { SupabaseClient } from '@supabase/supabase-js';
import { alerta, pendiente, type Insignias } from './panelVendedor';
import { contarTareas, totalTareas } from './tareas';

/** Todo lo que espera a un administrador. Si una consulta falla (migración sin correr), ese número queda en 0. */
export async function cargarPendientes(supabase: SupabaseClient) {
  const contar = (tabla: string, estado: string) => supabase.from(tabla).select('*', { count: 'exact', head: true }).eq('estado', estado);
  const [tareas, compras, suscripciones, pagosAds, envios, trabados, vendedores, fotos, reportes, denuncias, abusos, solicitudesClub, beneficiosClub, campanas, anunciantes, logistica, mayoristas, proveedores, lotes, pedidosLote, conAlgo] =
    await Promise.all([
      contarTareas(supabase),
      supabase.from('compras').select('*', { count: 'exact', head: true }).eq('estado_pago', 'en_revision'),
      contar('pagos_suscripcion', 'en_revision'),
      contar('ads_pagos', 'comprobante_recibido'),
      supabase.rpc('pe_resumen_admin'),
      supabase.rpc('admin_pedidos_trabados'),
      supabase.from('vendedores').select('*', { count: 'exact', head: true }).eq('estado_kyc', 'pendiente'),
      supabase.from('prendas').select('*', { count: 'exact', head: true }).eq('moderacion', 'revisar').in('estado', ['activa', 'pausada']),
      supabase.from('chat_reportes').select('*', { count: 'exact', head: true }).is('resuelto_en', null),
      contar('ads_denuncias', 'pendiente'),
      contar('club_alertas', 'abierta'),
      contar('club_solicitudes', 'pendiente'),
      contar('club_beneficios', 'pendiente'),
      contar('ads_campanas', 'en_revision'),
      contar('ads_anunciantes', 'pendiente'),
      supabase.from('pedidos').select('*', { count: 'exact', head: true }).in('estado', ['coordinar_vendedor', 'coordinar_comprador', 'generar_envio']),
      contar('pedidos_mayoristas', 'nuevo'),
      contar('proveedores', 'pendiente'),
      contar('lotes', 'en_revision'),
      supabase.from('pedidos_lote').select('*', { count: 'exact', head: true }).in('estado', ['cotizando_envio', 'pago_en_revision', 'a_reintegrar']),
      supabase.from('entregas').select('*', { count: 'exact', head: true }).in('estado', ['escalada', 'reclamo']),
    ]);
  const pe = (envios.data ?? {}) as { pagos_por_verificar?: number; reembolsos_pendientes?: number; comercios_pendientes?: number; conductores_pendientes?: number; vehiculos_pendientes?: number; docs_pendientes?: number; rutas_en_revision?: number };
  const n = (r: { count: number | null }) => r.count ?? 0;
  return {
    tareas,
    totalTareas: totalTareas(tareas),
    pagos: { compras: n(compras), suscripciones: n(suscripciones), ads: n(pagosAds), envios: (pe.pagos_por_verificar ?? 0) + (pe.reembolsos_pendientes ?? 0) },
    trabados: ((trabados.data ?? []) as { estado: string }[]).length,
    vendedores: n(vendedores),
    fotos: n(fotos),
    reportesChat: n(reportes),
    denuncias: n(denuncias),
    abusosClub: n(abusos),
    club: n(solicitudesClub) + n(beneficiosClub),
    ads: n(campanas) + n(anunciantes),
    logistica: n(logistica),
    mayoristas: n(mayoristas) + n(proveedores) + n(lotes) + n(pedidosLote),
    altasEnvios: (pe.comercios_pendientes ?? 0) + (pe.conductores_pendientes ?? 0) + (pe.vehiculos_pendientes ?? 0) + (pe.docs_pendientes ?? 0) + (pe.rutas_en_revision ?? 0),
    entregas: n(conAlgo),
  };
}
export type Pendientes = Awaited<ReturnType<typeof cargarPendientes>>;

/** Insignias de los íconos del administrador. La clave es la dirección de la sección en menu.ts. */
export function insigniasAdmin(p: Pendientes, porTransferir: number): Insignias {
  const { compras, suscripciones, ads, envios } = p.pagos;
  return {
    '/admin/pagos': pendiente(compras + suscripciones + ads + envios),
    '/admin/tareas': pendiente(p.totalTareas),
    '/admin/promociones?tab=alertas': alerta(p.denuncias + p.abusosClub > 0),
    '/admin/pedidos': alerta(p.trabados > 0),
    '/admin/entregas': pendiente(p.entregas),
    '/admin/pasamanos-envios': pendiente(p.altasEnvios),
    '/logistica': pendiente(p.logistica),
    '/admin/vendedores': pendiente(p.vendedores),
    '/admin/mensajes': pendiente(p.reportesChat),
    '/admin/prendas': pendiente(p.fotos),
    '/admin/mayoristas': pendiente(p.mayoristas),
    '/admin/club': pendiente(p.club),
    '/admin/ads': pendiente(p.ads),
    '/admin/liquidaciones': pendiente(porTransferir),
  };
}

/** Dónde está el primer pago sin validar, para no caer en una pestaña vacía */
export function rutaPagos({ compras, suscripciones, ads, envios }: Pendientes['pagos']): string {
  if (compras) return '/admin/pagos';
  if (suscripciones) return '/admin/suscripciones?tab=pagos';
  if (ads) return '/admin/ads/pagos';
  return envios ? '/admin/pasamanos-envios/pagos' : '/admin/pagos';
}
