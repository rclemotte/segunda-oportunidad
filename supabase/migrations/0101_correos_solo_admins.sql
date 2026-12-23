-- 0101 · Correos de pedidos del equipo solo a los administradores — pedido de Riccardo, 2026-12-23
-- Necesita la 0095. Se corre una vez en Supabase → SQL Editor (se puede repetir sin problema).
--
-- Mientras tanto, los correos de pedidos y envíos llegan solo a Riccardo y Ángel (rol admin). La persona de la
-- transportadora y la de Logística siguen con la campanita y el push en la app, y sus bandejas no cambian.
-- Los correos a compradores y vendedores tampoco cambian.
--
-- Para volver a mandarles correo:
--   update public.ajustes set valor = 1 where clave in ('aviso_email_transportadora', 'aviso_email_logistica');

insert into public.ajustes (clave, valor) values
  ('aviso_email_transportadora', 0),
  ('aviso_email_logistica', 0)
on conflict (clave) do update set valor = excluded.valor;

-- Avisos del equipo: el correo a Logística depende de aviso_email_logistica (igual que en la 0094 en lo demás)
create or replace function public.notificar_equipo(p_titulo text, p_texto text, p_ruta text, p_pedido uuid, p_solo_admin boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_email text;
  v_con_email boolean := p_pedido is not null and not public.aviso_es_chat(p_titulo)
                         and public.ent_param('aviso_email_equipo', 1) = 1;
begin
  for r in select id, rol from public.perfiles where rol = 'admin' or (not p_solo_admin and rol = 'logistica') loop
    v_email := 'no';
    if v_con_email and (r.rol = 'admin' or public.ent_param('aviso_email_logistica', 1) = 1) then
      v_email := public.ent_email(r.id, '[Pasamanos · Equipo] ' || p_titulo, p_titulo, p_texto, p_ruta);
    end if;
    insert into public.notificaciones (usuario_id, titulo, texto, ruta, pedido_id, email)
    values (r.id, p_titulo, coalesce(p_texto, ''), p_ruta, p_pedido, v_email);
  end loop;
end;
$$;

-- Avisos de envíos: correo a la transportadora según aviso_email_transportadora (igual que en la 0095 en lo demás)
create or replace function public.notificar_transportadora(p_tr text, p_titulo text, p_texto text, p_ruta text, p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_email text;
  v_con_email boolean := public.ent_param('aviso_email_transportadora', 1) = 1;
begin
  for r in
    select perfil_id from public.transportadora_usuarios
    where transportadora_id = p_tr and activo and subrol in ('admin', 'operador', 'supervisor', 'retiros')
  loop
    v_email := 'no';
    -- Un admin que también está en el equipo de la transportadora sigue recibiendo el correo
    if v_con_email or (public.ent_param('aviso_email_equipo', 1) = 1
                       and exists (select 1 from public.perfiles pf where pf.id = r.perfil_id and pf.rol = 'admin')) then
      v_email := public.ent_email(r.perfil_id, '[Pasamanos · Envíos] ' || p_titulo, p_titulo, p_texto, p_ruta);
    end if;
    insert into public.notificaciones (usuario_id, titulo, texto, ruta, pedido_id, email)
    values (r.perfil_id, p_titulo, coalesce(p_texto, ''), p_ruta, p_pedido, v_email);
  end loop;
  -- Copia a los administradores (si no son también usuarios de la transportadora)
  for r in
    select pf.id from public.perfiles pf
    where pf.rol = 'admin'
      and not exists (select 1 from public.transportadora_usuarios u where u.perfil_id = pf.id and u.transportadora_id = p_tr and u.activo)
      and not exists (select 1 from public.notificaciones n where n.usuario_id = pf.id and n.creado_en >= now() and n.titulo = p_titulo)
  loop
    v_email := 'no';
    if public.ent_param('aviso_email_equipo', 1) = 1 then
      v_email := public.ent_email(r.id, '[Pasamanos · Envíos] ' || p_titulo, p_titulo, p_texto, '/admin/envios');
    end if;
    insert into public.notificaciones (usuario_id, titulo, texto, ruta, pedido_id, email)
    values (r.id, p_titulo, coalesce(p_texto, ''), '/admin/envios', p_pedido, v_email);
  end loop;
end;
$$;

-- Para revisar: quiénes reciben los correos del equipo (tienen que ser solo Riccardo y Ángel)
select u.email as recibe_los_correos from public.perfiles p join auth.users u on u.id = p.id where p.rol = 'admin' order by 1;
