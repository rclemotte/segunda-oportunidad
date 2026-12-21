-- 0096: al abrir un chat, sus avisos de la campanita también quedan leídos.
-- Antes solo se marcaba la conversación: el globito bajaba pero la campanita seguía
-- mostrando "Mensaje sobre…" / "Respuesta sobre…" / "Nueva consulta sobre…" sin leer.

create or replace function public.consulta_marcar_leida(p_consulta uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.consultas set
    leido_comprador_en = case when comprador_id = auth.uid() then now() else leido_comprador_en end,
    leido_vendedor_en = case when vendedor_id = auth.uid() then now() else leido_vendedor_en end
  where id = p_consulta and (comprador_id = auth.uid() or vendedor_id = auth.uid());

  update public.notificaciones set leida_en = now()
  where usuario_id = auth.uid() and leida_en is null and ruta = '/mensajes/' || p_consulta;
end;
$$;

create or replace function public.pedido_chat_marcar_leido(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.chat_rol(p_pedido) is null then return; end if;
  insert into public.pedido_chat_leidos (pedido_id, perfil_id, leido_en) values (p_pedido, auth.uid(), now())
  on conflict (pedido_id, perfil_id) do update set leido_en = now();

  update public.notificaciones set leida_en = now()
  where usuario_id = auth.uid() and leida_en is null and pedido_id = p_pedido and titulo like 'Mensaje sobre %';
end;
$$;

-- Avisos de chat viejos cuya conversación ya se leyó
update public.notificaciones n set leida_en = now()
from public.consultas c
where n.leida_en is null and n.ruta = '/mensajes/' || c.id
  and ((n.usuario_id = c.comprador_id and c.leido_comprador_en >= n.creado_en)
    or (n.usuario_id = c.vendedor_id and c.leido_vendedor_en >= n.creado_en));

update public.notificaciones n set leida_en = now()
from public.pedido_chat_leidos l
where n.leida_en is null and n.pedido_id = l.pedido_id and n.usuario_id = l.perfil_id
  and n.titulo like 'Mensaje sobre %' and l.leido_en >= n.creado_en;

revoke execute on function public.consulta_marcar_leida(uuid) from public, anon;
revoke execute on function public.pedido_chat_marcar_leido(uuid) from public, anon;
grant execute on function public.consulta_marcar_leida(uuid) to authenticated;
grant execute on function public.pedido_chat_marcar_leido(uuid) to authenticated;
