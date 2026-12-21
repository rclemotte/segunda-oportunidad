-- ─────────────────────────────────────────────────────────────
-- 0089 · Pedir la ubicación de retiro a los vendedores (pedido de Riccardo, 2026-12-21)
-- Muchos vendedores se registraron antes del pin de retiro (0039) y sin él no les
-- aparecen Moto Bolt, Uber ni Entrega en mano (0042 exige lat/lng de retiro).
--   · admin_recordatorio_destinatarios: nuevo grupo 'sin_ubicacion' y campo sin_ubicacion
--   · admin_recordatorio_registrar: nuevo parámetro p_ruta (a dónde lleva la campanita)
-- La app suma la página Vender → Ubicación de retiro (/vender/ubicacion) y una ventana
-- que se la pide al entrar a Vender o Publicar. Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

-- Grupos:
--   todos         vendedores aprobados y no suspendidos
--   renovar       con al menos una publicación vencida o por vencer (≤ 2 días)
--   sin_activas   sin ninguna publicación a la vista hoy
--   sin_ubicacion sin el punto de retiro en el mapa
create or replace function public.admin_recordatorio_destinatarios(p_segmento text default 'todos')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_res jsonb;
begin
  if not public.es_admin() then
    raise exception 'Solo para administradores';
  end if;

  with vend as (
    select v.perfil_id, v.alias, pf.nombre,
           coalesce(nullif(u.email, ''), pf.email) as email,
           coalesce(vp.whatsapp, pf.telefono) as telefono,
           greatest(coalesce(pl.dias_publicacion, 7), 1) as dias,
           coalesce(pl.vence_publicacion, true) as vence,
           (vp.lat_retiro is null or vp.lng_retiro is null) as sin_ubicacion
    from public.vendedores v
    join public.perfiles pf on pf.id = v.perfil_id
    left join auth.users u on u.id = v.perfil_id
    left join public.vendedores_privado vp on vp.perfil_id = v.perfil_id
    cross join lateral (select (public.plan_de(v.perfil_id)).*) pl
    where v.estado_kyc = 'aprobado'
      and not coalesce(v.suspension_definitiva, false)
      and (v.suspendido_hasta is null or v.suspendido_hasta < now())
  ),
  cuentas as (
    select vd.*,
      (select count(*) from public.prendas p
        where p.vendedor_id = vd.perfil_id and p.estado = 'activa'
          and (not vd.vence or now() < p.publicada_en + make_interval(days => vd.dias))) as activas,
      (select count(*) from public.prendas p
        where p.vendedor_id = vd.perfil_id and p.estado = 'activa' and vd.vence
          and now() >= p.publicada_en + make_interval(days => vd.dias)) as vencidas,
      (select count(*) from public.prendas p
        where p.vendedor_id = vd.perfil_id and p.estado = 'activa' and vd.vence
          and now() < p.publicada_en + make_interval(days => vd.dias)
          and now() >= p.publicada_en + make_interval(days => vd.dias) - interval '2 days') as por_vencer,
      (select count(*) from public.pedidos pe
        where pe.vendedor_id = vd.perfil_id and pe.estado = 'entregado') as vendidas,
      (select max(p.creado_en) from public.prendas p where p.vendedor_id = vd.perfil_id) as ultima_publicacion
    from vend vd
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.perfil_id,
      'alias', c.alias,
      'nombre', c.nombre,
      'email', c.email,
      'telefono', c.telefono,
      'activas', c.activas,
      'vencidas', c.vencidas,
      'por_vencer', c.por_vencer,
      'vendidas', c.vendidas,
      'ultima_publicacion', c.ultima_publicacion,
      'sin_ubicacion', c.sin_ubicacion
    ) order by c.vencidas + c.por_vencer desc, c.alias), '[]'::jsonb)
  into v_res
  from cuentas c
  where case coalesce(p_segmento, 'todos')
          when 'renovar' then c.vencidas + c.por_vencer > 0
          when 'sin_activas' then c.activas + c.por_vencer = 0
          when 'sin_ubicacion' then c.sin_ubicacion
          else true
        end;
  return v_res;
end;
$$;


-- Se cambia la firma (p_ruta): se borra la anterior para que no queden dos versiones.
drop function if exists public.admin_recordatorio_registrar(text, text, text, text, text, uuid[], int);
create or replace function public.admin_recordatorio_registrar(
  p_segmento text, p_asunto text, p_mensaje text, p_titulo text, p_texto text,
  p_ids uuid[], p_emails_enviados int, p_ruta text default '/vender/prendas')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_ruta text := case when coalesce(p_ruta, '') like '/vender%' then left(p_ruta, 200) else '/vender/prendas' end;
begin
  if not public.es_admin() then
    raise exception 'Solo para administradores';
  end if;
  insert into public.notificaciones (usuario_id, titulo, texto, ruta, email)
  select v.perfil_id, left(p_titulo, 120), left(p_texto, 400), v_ruta,
         case when coalesce(p_emails_enviados, 0) > 0 then 'enviado' else 'no' end
  from public.vendedores v
  where v.perfil_id = any (coalesce(p_ids, '{}'));

  insert into public.recordatorios_vendedores (creado_por, segmento, asunto, mensaje, destinatarios, emails_enviados)
  values (auth.uid(), coalesce(p_segmento, 'todos'), p_asunto, p_mensaje,
          coalesce(array_length(p_ids, 1), 0), coalesce(p_emails_enviados, 0))
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.admin_recordatorio_destinatarios(text) from public, anon;
revoke all on function public.admin_recordatorio_registrar(text, text, text, text, text, uuid[], int, text) from public, anon;
grant execute on function public.admin_recordatorio_destinatarios(text) to authenticated;
grant execute on function public.admin_recordatorio_registrar(text, text, text, text, text, uuid[], int, text) to authenticated;
