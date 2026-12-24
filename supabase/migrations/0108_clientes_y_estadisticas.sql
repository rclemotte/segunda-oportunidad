-- 0108: ficha completa del cliente (cumpleaños, fechas especiales, talles, gustos), seguimiento por
-- WhatsApp y estadísticas del negocio. Va después de 0107. Se puede correr más de una vez.

-- ── Ficha del cliente ───────────────────────────────────────
-- Fechas sin año, 'MM-DD': alcanza para saludar y no se guarda la edad de nadie
create or replace function public._fechas_validas(p jsonb)
returns boolean language plpgsql immutable set search_path = public
as $$
declare x jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 6 then return false; end if;
  for x in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(x) <> 'object'
       or coalesce(x ->> 'dia', '') !~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'
       or char_length(trim(coalesce(x ->> 'nombre', ''))) not between 1 and 40 then return false; end if;
  end loop;
  return true;
end;
$$;

alter table public.clientes add column if not exists telefono2 text not null default '';
alter table public.clientes add column if not exists cumple text not null default '';
alter table public.clientes add column if not exists fechas jsonb not null default '[]'::jsonb;
alter table public.clientes add column if not exists talles_ropa text[] not null default '{}';
alter table public.clientes add column if not exists talles_calzado text[] not null default '{}';
alter table public.clientes add column if not exists preferencias text[] not null default '{}';
alter table public.clientes add column if not exists acepta_promos boolean not null default true;
alter table public.clientes drop constraint if exists clientes_ficha_ok;
alter table public.clientes add constraint clientes_ficha_ok check (
  char_length(telefono2) <= 30
  and (cumple = '' or cumple ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$')
  and public._fechas_validas(fechas)
  and cardinality(talles_ropa) <= 10 and cardinality(talles_calzado) <= 10 and cardinality(preferencias) <= 15
  and char_length(array_to_string(talles_ropa || talles_calzado || preferencias, '')) <= 700);

-- A quién se le escribió y por qué: para no repetir el mismo aviso
create table if not exists public.clientes_contactos (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  motivo text not null check (motivo in ('cumple', 'fecha', 'inactivo', 'promo')),
  creado_en timestamptz not null default now()
);
create index if not exists clientes_contactos_idx on public.clientes_contactos (cliente_id, creado_en desc);
create index if not exists clientes_contactos_vendedor_idx on public.clientes_contactos (vendedor_id);
alter table public.clientes_contactos enable row level security;
drop policy if exists clientes_contactos_ver on public.clientes_contactos;
create policy clientes_contactos_ver on public.clientes_contactos for select using (vendedor_id = auth.uid());
drop policy if exists clientes_contactos_crear on public.clientes_contactos;
create policy clientes_contactos_crear on public.clientes_contactos for insert with check (
  vendedor_id = auth.uid() and exists (select 1 from public.clientes c where c.id = cliente_id and c.vendedor_id = auth.uid()));
revoke all on public.clientes_contactos from anon, authenticated;
grant select, insert on public.clientes_contactos to authenticated;

-- Días que faltan para la próxima vez que cae 'MM-DD' (el 29 de febrero se festeja el 28 si no hay)
create or replace function public._dias_para(p_dia text)
returns int language sql stable set search_path = public
as $$
  select min(f - public.hoy_py())::int
  from (select (date_trunc('month', m) + make_interval(days => least(right(p_dia, 2)::int, extract(day from m + interval '1 month - 1 day')::int) - 1))::date as f
        from (select make_date(extract(year from public.hoy_py())::int + a, left(p_dia, 2)::int, 1)::timestamp as m from generate_series(0, 1) a) x) y
  where p_dia <> '' and f >= public.hoy_py();
$$;

-- Cada cliente con lo que compró, lo que debe y sus próximas fechas
create or replace function public.clientes_crm()
returns table (id uuid, nombre text, telefono text, ciudad text, creado_en timestamptz, talles_ropa text[], talles_calzado text[], preferencias text[],
               acepta_promos boolean, compras int, total_gs bigint, ultima date, debe_gs bigint, dias_cumple int, fecha_nombre text, dias_fecha int,
               saludado boolean, inactivo boolean, contactado_en timestamptz)
language sql stable security definer set search_path = public
as $$
  select c.id, c.nombre, c.telefono, c.ciudad, c.creado_en, c.talles_ropa, c.talles_calzado, c.preferencias, c.acepta_promos,
         coalesce(v.n, 0)::int, coalesce(v.total, 0)::bigint, v.ultima, coalesce(q.debe, 0)::bigint,
         public._dias_para(c.cumple), f.nombre, f.dias,
         -- El saludo vale para la fecha que está cerca, no para la del año que viene
         exists (select 1 from public.clientes_contactos k where k.cliente_id = c.id and k.motivo in ('cumple', 'fecha') and k.creado_en > now() - interval '10 days'),
         coalesce(v.ultima < public.hoy_py() - 60, false),
         (select max(k.creado_en) from public.clientes_contactos k where k.cliente_id = c.id and k.motivo in ('inactivo', 'promo'))
  from public.clientes c
  left join lateral (
    select count(*) as n, sum(total_gs) as total, (max(l.creado_en) at time zone 'America/Asuncion')::date as ultima
    from public.ventas_locales l where l.cliente_id = c.id and l.vendedor_id = c.vendedor_id and l.anulada_en is null
  ) v on true
  left join lateral (
    select sum(x.monto_gs - x.pagado_gs) as debe from public.venta_cuotas x
    join public.ventas_locales l on l.id = x.venta_id and l.anulada_en is null
    where l.cliente_id = c.id and l.vendedor_id = c.vendedor_id
  ) q on true
  left join lateral (
    select e ->> 'nombre' as nombre, public._dias_para(e ->> 'dia') as dias from jsonb_array_elements(c.fechas) e order by 2 limit 1
  ) f on true
  where c.vendedor_id = auth.uid();
$$;

-- Lo que hay para hacer con los clientes, para el panel
create or replace function public.resumen_clientes()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'fechas_hoy', count(*) filter (where not saludado and (dias_cumple = 0 or dias_fecha = 0)),
    'fechas_semana', count(*) filter (where not saludado and (dias_cumple between 1 and 7 or dias_fecha between 1 and 7) and coalesce(dias_cumple, 9) > 0 and coalesce(dias_fecha, 9) > 0),
    'inactivos', count(*) filter (where inactivo and acepta_promos and telefono <> '' and coalesce(contactado_en < now() - interval '30 days', true)))
  from public.clientes_crm();
$$;

-- Aviso en la campanita el día del cumpleaños o la fecha especial
create or replace function public.avisar_fechas_clientes()
returns int
language plpgsql security definer set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select c.vendedor_id, count(*) as cant, min(c.nombre) as nombre
    from public.clientes c
    where public.tiene_punto_venta(c.vendedor_id)
      and (public._dias_para(c.cumple) = 0 or exists (select 1 from jsonb_array_elements(c.fechas) e where public._dias_para(e ->> 'dia') = 0))
    group by c.vendedor_id
  loop
    begin
      perform public.notificar(r.vendedor_id,
        case when r.cant = 1 then 'Hoy es un día especial para ' || split_part(trim(r.nombre), ' ', 1) else 'Hoy es un día especial para ' || r.cant || ' clientes' end,
        'Mandale un saludo por WhatsApp.', '/vender/clientes?ver=fechas');
      n := n + 1;
    exception when others then
      raise warning 'avisar_fechas_clientes %: %', r.vendedor_id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
select cron.schedule('pasamanos-fechas-clientes', '20 11 * * *', 'select public.avisar_fechas_clientes()');

-- ── Estadísticas del negocio ────────────────────────────────
-- Las ventas de todos los canales, igual que Finanzas (_ventas_negocio, 0107)
create or replace function public.estadisticas_negocio(p_dias int)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_hoy date := public.hoy_py();
  v_desde date := v_hoy - (p_dias - 1);
  v_ts timestamptz := v_desde::timestamp at time zone 'America/Asuncion';
  r jsonb;
begin
  if p_dias is null or p_dias not between 1 and 366 then raise exception 'Período no válido'; end if;
  with todas as materialized (
    select * from public._ventas_negocio((v_desde - p_dias)::timestamp at time zone 'America/Asuncion')
  ),
  v as (select * from todas where dia >= v_desde),
  -- Cada producto vendido, con el descuento de la venta repartido
  items as materialized (
    select i.titulo, i.prenda_id, i.cantidad::bigint as unidades,
           round(i.cantidad * i.precio_unit_gs * l.total_gs::numeric / nullif(l.subtotal_gs, 0))::bigint as total
    from public.ventas_locales l join public.ventas_locales_items i on i.venta_id = l.id
    where l.vendedor_id = v_uid and l.anulada_en is null and l.creado_en >= v_ts
    union all
    select i.titulo, i.prenda_id, 1,
           round(i.precio_gs * p.subtotal_gs::numeric / nullif(sum(i.precio_gs) over (partition by p.id), 0))::bigint
    from public.pedidos p join public.pedido_items i on i.pedido_id = p.id
    where p.vendedor_id = v_uid and p.estado not in ('pago_en_revision', 'cancelado') and p.creado_en >= v_ts
  ),
  compras as materialized (
    select l.cliente_id, count(*) as n, sum(l.total_gs) as total,
           exists (select 1 from public.ventas_locales a where a.cliente_id = l.cliente_id and a.vendedor_id = v_uid and a.anulada_en is null and a.creado_en < v_ts) as antes
    from public.ventas_locales l
    where l.vendedor_id = v_uid and l.cliente_id is not null and l.anulada_en is null and l.creado_en >= v_ts
    group by l.cliente_id
  ),
  -- En stock hace 60 días o más y sin ninguna venta en ese tiempo
  quietos as materialized (
    select p.id, p.titulo, p.talle, p.stock, p.precio_gs, v_hoy - (p.creado_en at time zone 'America/Asuncion')::date as dias
    from public.prendas p
    where p.vendedor_id = v_uid and p.estado in ('activa', 'pausada') and p.stock > 0 and p.creado_en < now() - interval '60 days'
      and not exists (select 1 from public.ventas_locales_items i join public.ventas_locales l on l.id = i.venta_id
                      where i.prenda_id = p.id and l.anulada_en is null and l.creado_en > now() - interval '60 days')
      and not exists (select 1 from public.pedido_items i join public.pedidos o on o.id = i.pedido_id
                      where i.prenda_id = p.id and o.estado <> 'cancelado' and o.creado_en > now() - interval '60 days')
  )
  select jsonb_build_object(
    'ventas', coalesce((select sum(total) from v), 0),
    'cantidad', (select count(*) from v),
    'unidades', coalesce((select sum(unidades) from v), 0),
    'ventas_antes', coalesce((select sum(total) from todas where dia < v_desde), 0),
    'por_dia', (select jsonb_agg(jsonb_build_object('dia', d::date, 'total', coalesce((select sum(total) from v where dia = d::date), 0)) order by d)
                from generate_series(v_desde::timestamp, v_hoy::timestamp, interval '1 day') d),
    'semana', (select jsonb_agg(coalesce((select sum(total) from v where extract(isodow from dia) = k), 0) order by k) from generate_series(1, 7) k),
    'canales', coalesce((select jsonb_object_agg(canal, t) from (select canal, sum(total) as t from v group by canal) x), '{}'::jsonb),
    'productos', coalesce((select jsonb_agg(x) from (
        select min(titulo) as titulo, sum(unidades) as unidades, sum(coalesce(total, 0)) as total
        from items group by lower(trim(titulo)) order by 2 desc, 3 desc limit 8) x), '[]'::jsonb),
    'categorias', coalesce((select jsonb_agg(x) from (
        select coalesce(p.categoria::text, '') as categoria, sum(coalesce(i.total, 0)) as total
        from items i left join public.prendas p on p.id = i.prenda_id group by 1 order by 2 desc limit 8) x), '[]'::jsonb),
    'clientes', (select count(*) from compras),
    'clientes_volvieron', (select count(*) from compras where antes or n > 1),
    'mejores_clientes', coalesce((select jsonb_agg(x) from (
        select c.id, c.nombre, k.n as compras, k.total from compras k join public.clientes c on c.id = k.cliente_id order by k.total desc limit 5) x), '[]'::jsonb),
    'empleados', coalesce((select jsonb_agg(x) from (
        select e.id, e.nombre, count(*) as ventas, sum(l.total_gs) as total from public.ventas_locales l join public.empleados_tienda e on e.id = l.empleado_id
        where l.vendedor_id = v_uid and l.anulada_en is null and l.creado_en >= v_ts group by e.id, e.nombre order by 4 desc limit 8) x), '[]'::jsonb),
    'quietos', (select jsonb_build_object('unidades', coalesce(sum(stock), 0), 'valor', coalesce(sum(stock * precio_gs), 0)) from quietos),
    'quietos_lista', coalesce((select jsonb_agg(x) from (select id, titulo, talle, stock, dias from quietos order by stock * precio_gs desc limit 5) x), '[]'::jsonb)
  ) into r;
  return r;
end;
$$;

-- ── Permisos ────────────────────────────────────────────────
do $$
declare f text;
begin
  revoke all on function public.avisar_fechas_clientes() from public, anon, authenticated;
  foreach f in array array['clientes_crm()', 'resumen_clientes()', 'estadisticas_negocio(int)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
