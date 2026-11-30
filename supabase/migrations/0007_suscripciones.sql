-- Pasamanos · suscripción de tienda y plan premium
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere haber corrido antes 0005 (republicar cada 7 días): usa prendas.publicada_en.
--
-- Planes (por vendedor):
--   ninguno  → sus prendas se ven en el catálogo, pero sin el nombre de la tienda.
--   tienda   → suscripción: se ve el nombre de la tienda y tiene página propia (/tienda/<id>).
--   premium  → todo lo de tienda + sus prendas salen primero, aparece en "Tiendas de tu ciudad"
--              y tiene el panel de tendencias y precios promedio.
-- El plan dura `dias_suscripcion` días desde que el admin aprueba la transferencia.
-- Al vencer, vuelve solo a "ninguno" (no hace falta ningún proceso programado).

-- ─────────────────────────────────────────────────────────────
-- Precios y duración (editables por el admin en la tabla ajustes)
-- ─────────────────────────────────────────────────────────────
insert into public.ajustes (clave, valor) values
  ('precio_suscripcion_gs', 300000),
  ('precio_premium_gs', 500000),
  ('dias_suscripcion', 30)
on conflict (clave) do nothing;

create or replace function public.ajuste(p_clave text, p_defecto numeric)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select valor from public.ajustes where clave = p_clave), p_defecto);
$$;

-- ─────────────────────────────────────────────────────────────
-- Plan del vendedor
-- ─────────────────────────────────────────────────────────────
alter table public.vendedores
  add column if not exists plan text not null default 'ninguno',
  add column if not exists plan_vence_en timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'vendedores_plan_check') then
    alter table public.vendedores
      add constraint vendedores_plan_check check (plan in ('ninguno', 'tienda', 'premium'));
  end if;
end $$;

-- Plan que rige hoy (si venció, es "ninguno")
create or replace function public.plan_vigente(p_plan text, p_vence timestamptz)
returns text
language sql
stable
as $$
  select case when p_plan in ('tienda', 'premium') and p_vence > now() then p_plan else 'ninguno' end;
$$;

-- El vendedor no puede darse un plan a sí mismo: solo admin o las funciones de abajo
create or replace function public.proteger_plan()
returns trigger
language plpgsql
as $$
begin
  if public.es_admin() or current_setting('app.sistema', true) = 'si' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.plan := 'ninguno';
    new.plan_vence_en := null;
  elsif new.plan is distinct from old.plan or new.plan_vence_en is distinct from old.plan_vence_en then
    raise exception 'Solo un administrador cambia el plan de la tienda';
  end if;
  return new;
end;
$$;

drop trigger if exists vendedores_proteger_plan on public.vendedores;
create trigger vendedores_proteger_plan
  before insert or update on public.vendedores
  for each row execute function public.proteger_plan();

-- ─────────────────────────────────────────────────────────────
-- Pagos de suscripción (transferencia + comprobante, valida el admin)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.pagos_suscripcion (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  plan text not null check (plan in ('tienda', 'premium')),
  monto_gs bigint not null,
  comprobante_path text,
  estado text not null default 'en_revision' check (estado in ('en_revision', 'aprobado', 'rechazado')),
  motivo_rechazo text,
  vigente_desde timestamptz,
  vigente_hasta timestamptz,
  validado_por uuid references public.perfiles (id),
  validado_en timestamptz,
  creado_en timestamptz not null default now()
);

create index if not exists pagos_suscripcion_vendedor_idx on public.pagos_suscripcion (vendedor_id, creado_en desc);
create index if not exists pagos_suscripcion_estado_idx on public.pagos_suscripcion (estado, creado_en);

alter table public.pagos_suscripcion enable row level security;
drop policy if exists pagos_suscripcion_ver on public.pagos_suscripcion;
create policy pagos_suscripcion_ver on public.pagos_suscripcion for select
  using (vendedor_id = auth.uid() or public.es_admin());

-- El vendedor pide un plan adjuntando el comprobante. El monto sale de ajustes.
create or replace function public.solicitar_suscripcion(p_plan text, p_comprobante_path text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_monto bigint;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if not exists (select 1 from public.vendedores where perfil_id = v_uid) then
    raise exception 'Primero registrá tu tienda';
  end if;
  if p_plan not in ('tienda', 'premium') then raise exception 'Plan no válido'; end if;
  if p_comprobante_path is null or p_comprobante_path not like v_uid::text || '/%' then
    raise exception 'Falta el comprobante de la transferencia';
  end if;
  if exists (select 1 from public.pagos_suscripcion where vendedor_id = v_uid and estado = 'en_revision') then
    raise exception 'Ya tenés un pago en revisión. Te avisamos apenas lo validemos.';
  end if;

  v_monto := case p_plan
    when 'premium' then public.ajuste('precio_premium_gs', 500000)
    else public.ajuste('precio_suscripcion_gs', 300000)
  end;

  insert into public.pagos_suscripcion (vendedor_id, plan, monto_gs, comprobante_path)
  values (v_uid, p_plan, v_monto, p_comprobante_path)
  returning id into v_id;
  return v_id;
end;
$$;

-- Activa o extiende el plan. Si ya tenía el mismo plan vigente, suma días desde el vencimiento.
create or replace function public.extender_plan(p_vendedor uuid, p_plan text, p_dias int)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actual text;
  v_vence timestamptz;
  v_desde timestamptz;
  v_hasta timestamptz;
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
  if p_plan not in ('tienda', 'premium') then raise exception 'Plan no válido'; end if;
  if coalesce(p_dias, 0) <= 0 then raise exception 'La cantidad de días tiene que ser mayor a cero'; end if;

  select plan, plan_vence_en into v_actual, v_vence from public.vendedores where perfil_id = p_vendedor for update;
  if not found then raise exception 'Vendedor no encontrado'; end if;

  v_desde := case when public.plan_vigente(v_actual, v_vence) = p_plan then v_vence else now() end;
  v_hasta := v_desde + make_interval(days => p_dias);

  perform set_config('app.sistema', 'si', true);
  update public.vendedores set plan = p_plan, plan_vence_en = v_hasta where perfil_id = p_vendedor;
  return v_hasta;
end;
$$;

create or replace function public.aprobar_suscripcion(p_pago uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pago public.pagos_suscripcion;
  v_dias int := public.ajuste('dias_suscripcion', 30)::int;
  v_hasta timestamptz;
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;

  select * into v_pago from public.pagos_suscripcion where id = p_pago and estado = 'en_revision' for update;
  if not found then raise exception 'El pago no está pendiente de validación'; end if;

  v_hasta := public.extender_plan(v_pago.vendedor_id, v_pago.plan, v_dias);

  update public.pagos_suscripcion
  set estado = 'aprobado', validado_por = auth.uid(), validado_en = now(), motivo_rechazo = null,
      vigente_desde = v_hasta - make_interval(days => v_dias), vigente_hasta = v_hasta
  where id = p_pago;

  perform public.registrar_auditoria('aprobar_suscripcion', 'pagos_suscripcion', p_pago::text);
end;
$$;

create or replace function public.rechazar_suscripcion(p_pago uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
  update public.pagos_suscripcion
  set estado = 'rechazado', motivo_rechazo = nullif(trim(coalesce(p_motivo, '')), ''),
      validado_por = auth.uid(), validado_en = now()
  where id = p_pago and estado = 'en_revision';
  if not found then raise exception 'El pago no está pendiente de validación'; end if;
  perform public.registrar_auditoria('rechazar_suscripcion', 'pagos_suscripcion', p_pago::text);
end;
$$;

-- Admin: dar un plan sin pago (cortesía, prueba gratis) o quitarlo
create or replace function public.regalar_plan(p_vendedor uuid, p_plan text, p_dias int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.extender_plan(p_vendedor, p_plan, p_dias);
  perform public.registrar_auditoria('regalar_plan_' || p_plan, 'vendedores', p_vendedor::text);
end;
$$;

create or replace function public.quitar_plan(p_vendedor uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
  perform set_config('app.sistema', 'si', true);
  update public.vendedores set plan = 'ninguno', plan_vence_en = null where perfil_id = p_vendedor;
  perform public.registrar_auditoria('quitar_plan', 'vendedores', p_vendedor::text);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Catálogo: el nombre de la tienda solo se muestra si está suscripta.
-- (Mismas columnas que deja 0005, en el mismo orden, + dos nuevas al final.
--  Incluye la regla de 0005: una prenda activa con más de 7 días sin republicar figura "vencida".)
-- ─────────────────────────────────────────────────────────────
create or replace view public.catalogo
with (security_invoker = true)
as
select
  p.id, p.vendedor_id, p.titulo, p.descripcion, p.categoria, p.talle, p.marca, p.color,
  p.estado_prenda, p.precio_gs, p.precio_original_gs, p.fotos,
  case when p.estado = 'activa' and p.publicada_en <= now() - interval '7 days' then 'vencida' else p.estado end as estado,
  p.creado_en,
  case when public.plan_vigente(v.plan, v.plan_vence_en) <> 'ninguno' then v.alias end as vendedor_alias,
  v.ciudad as vendedor_ciudad,
  (v.estado_kyc = 'aprobado') as vendedor_verificado,
  p.publicada_en,
  (p.publicada_en + interval '7 days') as vence_en,
  (public.plan_vigente(v.plan, v.plan_vence_en) <> 'ninguno') as vendedor_suscripto,
  (public.plan_vigente(v.plan, v.plan_vence_en) = 'premium') as vendedor_premium
from public.prendas p
join public.vendedores v on v.perfil_id = p.vendedor_id;

-- Tiendas visibles: solo las suscriptas con plan vigente
create or replace view public.tiendas
with (security_invoker = true)
as
select
  v.perfil_id as id,
  v.alias,
  v.ciudad,
  (v.estado_kyc = 'aprobado') as verificada,
  (public.plan_vigente(v.plan, v.plan_vence_en) = 'premium') as premium,
  (select count(*) from public.prendas p
    where p.vendedor_id = v.perfil_id and p.estado = 'activa' and p.publicada_en > now() - interval '7 days')::int as prendas_activas,
  v.creado_en
from public.vendedores v
where public.plan_vigente(v.plan, v.plan_vence_en) <> 'ninguno';

-- ─────────────────────────────────────────────────────────────
-- Panel premium: tendencias de compra y precios promedio del mercado
-- (últimos p_dias días; solo para tiendas premium vigentes y admin)
-- ─────────────────────────────────────────────────────────────
create or replace function public.estadisticas_mercado(p_dias int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_desde timestamptz := now() - make_interval(days => greatest(coalesce(p_dias, 30), 1));
  v_res jsonb;
begin
  if not public.es_admin() and not exists (
    select 1 from public.vendedores
    where perfil_id = v_uid and public.plan_vigente(plan, plan_vence_en) = 'premium'
  ) then
    raise exception 'El panel de tendencias es parte del plan Premium';
  end if;

  with vendidos as (
    select i.precio_gs, i.talle, pr.categoria, nullif(trim(pr.marca), '') as marca,
           pe.vendedor_id, c.creado_en as vendido_en, pr.creado_en as publicado_en
    from public.pedido_items i
    join public.pedidos pe on pe.id = i.pedido_id
    join public.compras c on c.id = pe.compra_id
    join public.prendas pr on pr.id = i.prenda_id
    where c.estado_pago = 'aprobado' and pe.estado <> 'cancelado' and c.creado_en >= v_desde
  ),
  publicadas as (
    select categoria, precio_gs, vendedor_id
    from public.prendas
    where estado = 'activa' and publicada_en > now() - interval '7 days'
  )
  select jsonb_build_object(
    'dias', greatest(coalesce(p_dias, 30), 1),
    'total_vendidas', (select count(*) from vendidos),
    'ticket_promedio_gs', (select coalesce(round(avg(precio_gs)), 0) from vendidos),
    'por_categoria', coalesce((
      select jsonb_agg(x order by x.vendidas desc, x.categoria)
      from (
        select cat.slug as categoria, cat.nombre,
               coalesce(v.vendidas, 0) as vendidas,
               v.precio_vendido_gs,
               v.dias_en_venderse,
               p.precio_publicado_gs,
               p.publicadas,
               m.mi_precio_gs,
               coalesce(m.mis_publicadas, 0) as mis_publicadas
        from public.categorias cat
        left join (
          select categoria, count(*) as vendidas, round(avg(precio_gs)) as precio_vendido_gs,
                 round(avg(extract(epoch from (vendido_en - publicado_en)) / 86400)::numeric, 1) as dias_en_venderse
          from vendidos group by categoria
        ) v on v.categoria = cat.slug
        left join (
          select categoria, round(avg(precio_gs)) as precio_publicado_gs, count(*) as publicadas
          from publicadas where vendedor_id is distinct from v_uid group by categoria
        ) p on p.categoria = cat.slug
        left join (
          select categoria, round(avg(precio_gs)) as mi_precio_gs, count(*) as mis_publicadas
          from publicadas where vendedor_id = v_uid group by categoria
        ) m on m.categoria = cat.slug
        where coalesce(v.vendidas, 0) > 0 or coalesce(p.publicadas, 0) > 0 or coalesce(m.mis_publicadas, 0) > 0
      ) x
    ), '[]'::jsonb),
    'talles', coalesce((
      select jsonb_agg(t order by t.vendidas desc)
      from (select talle, count(*) as vendidas from vendidos group by talle order by count(*) desc limit 8) t
    ), '[]'::jsonb),
    'marcas', coalesce((
      select jsonb_agg(t order by t.vendidas desc)
      from (
        select initcap(lower(marca)) as marca, count(*) as vendidas, round(avg(precio_gs)) as precio_promedio_gs
        from vendidos where marca is not null
        group by initcap(lower(marca)) order by count(*) desc limit 8
      ) t
    ), '[]'::jsonb)
  ) into v_res;

  return v_res;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Permisos para la API
-- ─────────────────────────────────────────────────────────────
grant select on public.catalogo, public.tiendas to anon, authenticated;
grant select on public.pagos_suscripcion to authenticated;

grant execute on function public.ajuste(text, numeric) to anon, authenticated;
grant execute on function public.plan_vigente(text, timestamptz) to anon, authenticated;

revoke execute on function public.solicitar_suscripcion(text, text) from public, anon;
revoke execute on function public.extender_plan(uuid, text, int) from public, anon;
revoke execute on function public.aprobar_suscripcion(uuid) from public, anon;
revoke execute on function public.rechazar_suscripcion(uuid, text) from public, anon;
revoke execute on function public.regalar_plan(uuid, text, int) from public, anon;
revoke execute on function public.quitar_plan(uuid) from public, anon;
revoke execute on function public.estadisticas_mercado(int) from public, anon;
grant execute on function public.solicitar_suscripcion(text, text) to authenticated;
grant execute on function public.extender_plan(uuid, text, int) to authenticated;
grant execute on function public.aprobar_suscripcion(uuid) to authenticated;
grant execute on function public.rechazar_suscripcion(uuid, text) to authenticated;
grant execute on function public.regalar_plan(uuid, text, int) to authenticated;
grant execute on function public.quitar_plan(uuid) to authenticated;
grant execute on function public.estadisticas_mercado(int) to authenticated;
