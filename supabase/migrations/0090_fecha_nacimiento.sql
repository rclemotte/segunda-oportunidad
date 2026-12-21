-- ─────────────────────────────────────────────────────────────
-- 0090 · Fecha de nacimiento y rangos de edad (pedido de Riccardo, 2026-12-21)
--   · perfiles.fecha_nacimiento: opcional al registrarse y en Mi cuenta,
--     obligatoria en los datos de vendedor. Solo la ven la persona y los admins
--     (misma regla de perfiles: perfiles_ver_propio).
--   · Los admins la cargan a mano a los que ya estaban, mirando la cédula
--     (Admin → Vendedores, filtro "Sin edad").
--   · admin_rangos_edad(): cuántos hay por rango (todos, compradores, vendedores).
--   · admin_vendedores_sin_edad(): ids de vendedores sin la fecha, para el filtro.
-- Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

alter table public.perfiles add column if not exists fecha_nacimiento date;
alter table public.perfiles drop constraint if exists perfiles_fecha_nacimiento_check;
alter table public.perfiles add constraint perfiles_fecha_nacimiento_check check (fecha_nacimiento is null or fecha_nacimiento >= date '1900-01-01');

-- Al crear el perfil toma la fecha del registro (viaja en user_metadata porque, si hay
-- que confirmar el email, todavía no hay sesión). Una fecha inválida se descarta.
-- Al cambiarla después, una fecha futura o de menos de 13 años se rechaza.
create or replace function public.perfiles_fecha_nacimiento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_txt text;
begin
  if tg_op = 'INSERT' and new.fecha_nacimiento is null then
    select u.raw_user_meta_data ->> 'fecha_nacimiento' into v_txt from auth.users u where u.id = new.id;
    if v_txt ~ '^\d{4}-\d{2}-\d{2}$' then
      begin
        new.fecha_nacimiento := v_txt::date;
      exception when others then
        new.fecha_nacimiento := null;
      end;
    end if;
    if new.fecha_nacimiento is not null
       and (new.fecha_nacimiento < date '1900-01-01' or new.fecha_nacimiento > (current_date - interval '13 years')::date) then
      new.fecha_nacimiento := null;
    end if;
    return new;
  end if;

  if new.fecha_nacimiento is distinct from old.fecha_nacimiento and new.fecha_nacimiento is not null
     and (new.fecha_nacimiento < date '1900-01-01' or new.fecha_nacimiento > (current_date - interval '13 years')::date) then
    raise exception 'La fecha de nacimiento no es válida';
  end if;
  return new;
end;
$$;

drop trigger if exists perfiles_fecha_nacimiento on public.perfiles;
create trigger perfiles_fecha_nacimiento
  before insert or update of fecha_nacimiento on public.perfiles
  for each row execute function public.perfiles_fecha_nacimiento();

-- Rangos de edad por grupo. Compradores = hicieron al menos una compra; vendedores = tienen tienda.
-- Sin admins ni logística.
create or replace function public.admin_rangos_edad()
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

  with base as (
    select p.id,
           case when p.fecha_nacimiento is null then null
                else date_part('year', age(current_date, p.fecha_nacimiento))::int end as edad,
           exists (select 1 from public.compras c where c.comprador_id = p.id) as compro,
           exists (select 1 from public.vendedores v where v.perfil_id = p.id) as vende
    from public.perfiles p
    where p.rol = 'usuario'
  ),
  grupos as (
    select 'todos' as grupo, 1 as orden, b.* from base b
    union all select 'compradores', 2, b.* from base b where b.compro
    union all select 'vendedores', 3, b.* from base b where b.vende
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'grupo', g.grupo,
           'total', g.total,
           'sin_dato', g.sin_dato,
           'promedio', g.promedio,
           'rangos', jsonb_build_object(
             'menos_18', g.r0, '18_24', g.r1, '25_34', g.r2, '35_44', g.r3, '45_54', g.r4, '55_mas', g.r5)
         ) order by g.orden), '[]'::jsonb)
  into v_res
  from (
    select grupo, orden,
           count(*) as total,
           count(*) filter (where edad is null) as sin_dato,
           round(avg(edad), 1) as promedio,
           count(*) filter (where edad < 18) as r0,
           count(*) filter (where edad between 18 and 24) as r1,
           count(*) filter (where edad between 25 and 34) as r2,
           count(*) filter (where edad between 35 and 44) as r3,
           count(*) filter (where edad between 45 and 54) as r4,
           count(*) filter (where edad >= 55) as r5
    from grupos
    group by grupo, orden
  ) g;
  return v_res;
end;
$$;

create or replace function public.admin_vendedores_sin_edad()
returns uuid[]
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then
    raise exception 'Solo para administradores';
  end if;
  return coalesce((
    select array_agg(v.perfil_id order by v.creado_en desc)
    from public.vendedores v
    join public.perfiles p on p.id = v.perfil_id
    where p.fecha_nacimiento is null
  ), '{}');
end;
$$;

revoke all on function public.admin_rangos_edad() from public, anon;
revoke all on function public.admin_vendedores_sin_edad() from public, anon;
grant execute on function public.admin_rangos_edad() to authenticated;
grant execute on function public.admin_vendedores_sin_edad() to authenticated;
