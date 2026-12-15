-- 0069 · Admin → Actividad: cuánta gente entra a Pasamanos, día por día.
-- Una sola función de lectura para el admin. No crea tablas ni cambia datos.
-- "Entraron" sale de auth.users.last_sign_in_at: cuenta a cada persona solo en el
-- último día en que inició sesión (Supabase no guarda el historial de ingresos).

create or replace function public.admin_actividad(p_dias int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_dias int := least(greatest(coalesce(p_dias, 30), 1), 366);
  v_hoy date := (now() at time zone 'America/Asuncion')::date;
  v_desde date := v_hoy - (v_dias - 1);
  v_res jsonb;
begin
  if not public.es_admin() then
    raise exception 'Solo para administradores';
  end if;

  with dias as (
    select d::date as dia from generate_series(v_desde, v_hoy, interval '1 day') d
  ),
  reg as (
    select (created_at at time zone 'America/Asuncion')::date dia, count(*) n
    from auth.users where created_at >= v_desde::timestamp at time zone 'America/Asuncion' group by 1
  ),
  ing as (
    select (last_sign_in_at at time zone 'America/Asuncion')::date dia, count(*) n
    from auth.users where last_sign_in_at >= v_desde::timestamp at time zone 'America/Asuncion' group by 1
  ),
  ven as (
    select (creado_en at time zone 'America/Asuncion')::date dia, count(*) n
    from public.vendedores where creado_en >= v_desde::timestamp at time zone 'America/Asuncion' group by 1
  ),
  pub as (
    select (creado_en at time zone 'America/Asuncion')::date dia, count(*) n
    from public.prendas where creado_en >= v_desde::timestamp at time zone 'America/Asuncion' group by 1
  ),
  com as (
    select (creado_en at time zone 'America/Asuncion')::date dia, count(*) n,
           count(*) filter (where estado_pago = 'aprobado') aprobadas
    from public.compras where creado_en >= v_desde::timestamp at time zone 'America/Asuncion' group by 1
  )
  select jsonb_build_object(
    'dias', coalesce((
      select jsonb_agg(jsonb_build_object(
        'dia', d.dia,
        'registros', coalesce(reg.n, 0),
        'ingresaron', coalesce(ing.n, 0),
        'vendedores', coalesce(ven.n, 0),
        'publicaciones', coalesce(pub.n, 0),
        'compras', coalesce(com.n, 0),
        'compras_aprobadas', coalesce(com.aprobadas, 0)
      ) order by d.dia desc)
      from dias d
      left join reg on reg.dia = d.dia
      left join ing on ing.dia = d.dia
      left join ven on ven.dia = d.dia
      left join pub on pub.dia = d.dia
      left join com on com.dia = d.dia
    ), '[]'::jsonb),
    'totales', jsonb_build_object(
      'usuarios', (select count(*) from auth.users),
      'vendedores', (select count(*) from public.vendedores),
      'activos_7', (select count(*) from auth.users where last_sign_in_at >= now() - interval '7 days'),
      'activos_30', (select count(*) from auth.users where last_sign_in_at >= now() - interval '30 days'),
      'publicaciones_activas', (select count(*) from public.prendas where estado = 'activa')
    )
  ) into v_res;

  return v_res;
end;
$$;

revoke execute on function public.admin_actividad(int) from public, anon;
grant execute on function public.admin_actividad(int) to authenticated;
