-- 0070: solicitud lista para Multienvíos.
-- Logística recibe todos los datos de retiro del vendedor que pide el formulario de Multienvíos
-- (barrio, número de casa, horarios, indicaciones y pin del mapa), además de los que ya venían.
-- Solo redefine la función pedidos_logistica (última versión: 0038). No toca tablas.

create or replace function public.pedidos_logistica(p_estados text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_logistica() then raise exception 'Solo el equipo de logística'; end if;

  return coalesce((
    select jsonb_agg(fila order by (fila ->> 'estado_desde'))
    from (
      select jsonb_build_object(
        'id', p.id,
        'estado', p.estado,
        'estado_desde', p.estado_desde,
        'metodo_envio', p.metodo_envio,
        'envio_gs', p.envio_gs,
        'subtotal_gs', p.subtotal_gs,
        'guia', p.guia,
        'guia_estado', p.guia_estado,
        'horario_vendedor', p.horario_vendedor,
        'horario_comprador', p.horario_comprador,
        'costo_envio_informado_gs', p.costo_envio_informado_gs,
        'nota_logistica', p.nota_logistica,
        'creado_en', p.creado_en,
        'entregado_en', p.entregado_en,
        'compra_id', c.id,
        'compra_numero', c.numero,
        'comprador_nombre', c.nombre_contacto,
        'comprador_telefono', c.telefono,
        'direccion', c.direccion,
        'vendedor_id', p.vendedor_id,
        'vendedor_alias', v.alias,
        'vendedor_ciudad', v.ciudad,
        'vendedor_departamento', v.departamento,
        'vendedor_nombre', vp.nombre_completo,
        'vendedor_whatsapp', vp.whatsapp,
        'vendedor_direccion', vp.direccion_retiro,
        'vendedor_referencia', vp.referencia_retiro,
        'vendedor_ubicacion', vp.ubicacion_retiro,
        'vendedor_barrio', vp.barrio_retiro,
        'vendedor_numero', vp.numero_retiro,
        'vendedor_horarios', vp.horarios_retiro,
        'vendedor_instrucciones', vp.instrucciones_retiro,
        'vendedor_lat', vp.lat_retiro,
        'vendedor_lng', vp.lng_retiro,
        'vendedor_elegible', public.ent_vendedor_elegible(p.vendedor_id),
        'entrega', (select to_jsonb(e) from public.entregas e where e.pedido_id = p.id),
        'codigo_intentos', (select k.intentos_fallidos from public.pedido_codigos k where k.pedido_id = p.id),
        'eventos', (
          select coalesce(jsonb_agg(jsonb_build_object('creado_en', ev.creado_en, 'actor_rol', ev.actor_rol, 'tipo', ev.tipo, 'detalle', ev.detalle) order by ev.creado_en), '[]'::jsonb)
          from public.entrega_eventos ev where ev.pedido_id = p.id
        ),
        'items', (
          select coalesce(jsonb_agg(jsonb_build_object('titulo', i.titulo, 'talle', i.talle, 'foto', i.foto, 'precio_gs', i.precio_gs)), '[]'::jsonb)
          from public.pedido_items i where i.pedido_id = p.id
        )
      ) as fila
      from public.pedidos p
      join public.compras c on c.id = p.compra_id
      join public.vendedores v on v.perfil_id = p.vendedor_id
      left join public.vendedores_privado vp on vp.perfil_id = p.vendedor_id
      where p.estado = any (p_estados)
      order by p.estado_desde desc
      limit 200
    ) t
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.actualizar_guia(uuid, text) from public, anon;
revoke execute on function public.pedidos_logistica(text[]) from public, anon;

revoke execute on function public.pedidos_logistica(text[]) from public, anon;
grant execute on function public.pedidos_logistica(text[]) to authenticated;
