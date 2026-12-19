-- ─────────────────────────────────────────────────────────────
-- 0080 · Admin → Recordatorio a vendedores (pedido de Riccardo, 2026-12-19)
-- Un mensaje de agradecimiento que invita a seguir publicando y a renovar
-- lo que sigue disponible. Lo lanza un admin a mano desde el panel.
--   · admin_recordatorio_destinatarios(segmento): a quién le llegaría, con sus números
--   · admin_recordatorio_registrar(...): deja el aviso en la campanita y anota el envío
-- El email lo manda la app con Resend (src/lib/recordatorio.ts).
-- Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

create table if not exists public.recordatorios_vendedores (
  id uuid primary key default gen_random_uuid(),
  creado_por uuid references public.perfiles (id) on delete set null,
  segmento text not null,
  asunto text not null,
  mensaje text not null,
  destinatarios int not null default 0,
  emails_enviados int not null default 0,
  creado_en timestamptz not null default now()
);
alter table public.recordatorios_vendedores enable row level security;
drop policy if exists recordatorios_vendedores_admin on public.recordatorios_vendedores;
create policy recordatorios_vendedores_admin on public.recordatorios_vendedores for select using (public.es_admin());
grant select on public.recordatorios_vendedores to authenticated;

-- Segmentos:
--   todos       vendedores aprobados y no suspendidos
--   renovar     con al menos una publicación vencida o por vencer (≤ 2 días)
--   sin_activas sin ninguna publicación a la vista hoy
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
           coalesce(pl.vence_publicacion, true) as vence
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
      'ultima_publicacion', c.ultima_publicacion
    ) order by c.vencidas + c.por_vencer desc, c.alias), '[]'::jsonb)
  into v_res
  from cuentas c
  where case coalesce(p_segmento, 'todos')
          when 'renovar' then c.vencidas + c.por_vencer > 0
          when 'sin_activas' then c.activas + c.por_vencer = 0
          else true
        end;
  return v_res;
end;
$$;

-- Deja el aviso en la campanita de cada vendedor (sin email: lo manda la app) y anota el envío.
create or replace function public.admin_recordatorio_registrar(
  p_segmento text, p_asunto text, p_mensaje text, p_titulo text, p_texto text,
  p_ids uuid[], p_emails_enviados int)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.es_admin() then
    raise exception 'Solo para administradores';
  end if;
  insert into public.notificaciones (usuario_id, titulo, texto, ruta, email)
  select v.perfil_id, left(p_titulo, 120), left(p_texto, 400), '/vender/prendas',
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
revoke all on function public.admin_recordatorio_registrar(text, text, text, text, text, uuid[], int) from public, anon;
grant execute on function public.admin_recordatorio_destinatarios(text) to authenticated;
grant execute on function public.admin_recordatorio_registrar(text, text, text, text, text, uuid[], int) to authenticated;
