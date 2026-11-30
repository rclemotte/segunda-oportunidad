-- Pasamanos · prueba gratis de la suscripción
-- Requiere 0007. Se puede correr más de una vez.
-- Cada tienda puede activar UNA sola vez una prueba gratis del plan Tienda (por defecto 15 días).
-- Al terminar vuelve sola a "sin suscripción" hasta que pague (igual que un plan vencido).

insert into public.ajustes (clave, valor) values ('dias_prueba', 15)
on conflict (clave) do nothing;

alter table public.vendedores add column if not exists prueba_usada_en timestamptz;

-- Mismo trigger de 0007, ahora también protege prueba_usada_en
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
    new.prueba_usada_en := null;
  elsif new.plan is distinct from old.plan or new.plan_vence_en is distinct from old.plan_vence_en
        or new.prueba_usada_en is distinct from old.prueba_usada_en then
    raise exception 'Solo un administrador cambia el plan de la tienda';
  end if;
  return new;
end;
$$;

create or replace function public.activar_prueba()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_dias int := public.ajuste('dias_prueba', 15)::int;
  v_v public.vendedores;
  v_hasta timestamptz;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  select * into v_v from public.vendedores where perfil_id = v_uid for update;
  if not found then raise exception 'Primero registrá tu tienda'; end if;
  if v_v.prueba_usada_en is not null then raise exception 'Ya usaste tu prueba gratis'; end if;
  if public.plan_vigente(v_v.plan, v_v.plan_vence_en) <> 'ninguno' then
    raise exception 'Tu tienda ya tiene un plan activo';
  end if;

  v_hasta := now() + make_interval(days => v_dias);
  perform set_config('app.sistema', 'si', true);
  update public.vendedores
  set plan = 'tienda', plan_vence_en = v_hasta, prueba_usada_en = now()
  where perfil_id = v_uid;
  return v_hasta;
end;
$$;

revoke execute on function public.activar_prueba() from public, anon;
grant execute on function public.activar_prueba() to authenticated;
