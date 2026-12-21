-- ─────────────────────────────────────────────────────────────
-- 0093 · Admin → Hoy → Análisis del negocio (pedido de Riccardo, 2026-12-21)
--   Tablero con filtros que se combinan (período, departamento, género, edad,
--   compradores/vendedores, plan, tienda, categoría, tipo de prenda) y detalle
--   hasta la última fila (cada persona, compra, prenda vendida, tienda o publicación).
--   · admin_analisis(filtros):         números, serie por día/semana/mes, cortes y rankings.
--   · admin_analisis_detalle(filtros, que, limite, desde): las filas de abajo de todo.
--   · admin_analisis_persona(id):      ficha de una persona (compras, ventas, actividad).
--   Solo lectura: no crea tablas ni cambia datos. Sin admins ni logística.
--   Venta = prenda de un pedido con pago aprobado y no cancelado. El monto es el neto
--   del pedido (sin envío, después de descuentos, igual que Ventas por vendedor),
--   repartido entre sus prendas según el precio de cada una; la comisión, igual.
--   Edad, género y departamento se miran en el comprador para compras y ventas,
--   y en el dueño de la tienda para vendedores y publicaciones.
-- Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

-- Rango de edad (mismas claves que src/lib/edad.ts y 0090)
create or replace function public.analisis_rango_edad(p_fecha date)
returns text
language sql
stable
as $$
  select case
    when p_fecha is null then 'sin_dato'
    when date_part('year', age(current_date, p_fecha)) < 18 then 'menos_18'
    when date_part('year', age(current_date, p_fecha)) < 25 then '18_24'
    when date_part('year', age(current_date, p_fecha)) < 35 then '25_34'
    when date_part('year', age(current_date, p_fecha)) < 45 then '35_44'
    when date_part('year', age(current_date, p_fecha)) < 55 then '45_54'
    else '55_mas'
  end;
$$;

-- Todas las personas (sin admins ni logística) con lo que se usa para filtrar
create or replace function public.analisis_personas()
returns table (
  id uuid, nombre text, email text, telefono text, departamento text, ciudad text,
  genero text, edad int, rango_edad text, creado_en timestamptz, alta date,
  compro boolean, vende boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.nombre, p.email, p.telefono,
         coalesce(nullif(trim(p.departamento), ''), 'sin_dato'),
         coalesce(p.ciudad, ''),
         coalesce(p.genero, 'sin_dato'),
         case when p.fecha_nacimiento is null then null else date_part('year', age(current_date, p.fecha_nacimiento))::int end,
         public.analisis_rango_edad(p.fecha_nacimiento),
         p.creado_en,
         (p.creado_en at time zone 'America/Asuncion')::date,
         exists (select 1 from public.compras c where c.comprador_id = p.id),
         exists (select 1 from public.vendedores v where v.perfil_id = p.id)
  from public.perfiles p
  where p.rol = 'usuario';
$$;

-- Cada prenda vendida (pedido con pago aprobado y no cancelado), con monto y comisión repartidos
create or replace function public.analisis_ventas()
returns table (
  dia date, compra_id uuid, numero bigint, pedido_id uuid, item_id uuid, comprador_id uuid, vendedor_id uuid,
  prenda_id uuid, titulo text, categoria text, tipo text, marca text, metodo_envio text, estado text,
  monto bigint, comision bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select (c.creado_en at time zone 'America/Asuncion')::date,
         c.id, c.numero, pe.id, it.id, c.comprador_id, pe.vendedor_id,
         it.prenda_id, it.titulo,
         coalesce(pr.categoria, 'sin_dato'), coalesce(nullif(pr.tipo, ''), 'sin_dato'),
         coalesce(nullif(trim(pr.marca), ''), 'Sin marca'),
         pe.metodo_envio, pe.estado,
         round(pe.subtotal_gs::numeric * it.precio_gs / nullif(sum(it.precio_gs) over (partition by pe.id), 0))::bigint,
         round(pe.comision_gs::numeric * it.precio_gs / nullif(sum(it.precio_gs) over (partition by pe.id), 0))::bigint
  from public.compras c
  join public.pedidos pe on pe.compra_id = c.id
  join public.pedido_items it on it.pedido_id = pe.id
  left join public.prendas pr on pr.id = it.prenda_id
  where c.estado_pago = 'aprobado' and pe.estado <> 'cancelado';
$$;

-- Lee los filtros del jsonb (todos opcionales). Devuelve una fila con cada uno ya limpio.
create or replace function public.analisis_filtros(p jsonb)
returns table (
  desde date, hasta date, agrupar text, departamento text, genero text, edad text, quien text,
  plan text, vendedor uuid, categoria text, tipo text, solo_nuevos boolean, q text, orden text
)
language plpgsql
stable
as $$
declare
  v_hoy date := (now() at time zone 'America/Asuncion')::date;
  v_desde date;
  v_hasta date;
  v_txt text;
begin
  begin v_hasta := nullif(p ->> 'hasta', '')::date; exception when others then v_hasta := null; end;
  begin v_desde := nullif(p ->> 'desde', '')::date; exception when others then v_desde := null; end;
  v_hasta := least(coalesce(v_hasta, v_hoy), v_hoy);
  v_desde := coalesce(v_desde, v_hasta - 29);
  if v_desde > v_hasta then v_desde := v_hasta; end if;
  if v_desde < date '2025-01-01' then v_desde := date '2025-01-01'; end if;

  v_txt := p ->> 'agrupar';
  if v_txt is null or v_txt not in ('dia', 'semana', 'mes') then
    v_txt := case when v_hasta - v_desde <= 62 then 'dia' when v_hasta - v_desde <= 400 then 'semana' else 'mes' end;
  end if;

  return query select
    v_desde, v_hasta, v_txt,
    nullif(p ->> 'departamento', ''),
    nullif(p ->> 'genero', ''),
    nullif(p ->> 'edad', ''),
    case when p ->> 'quien' in ('compradores', 'vendedores', 'solo_registrados') then p ->> 'quien' end,
    nullif(p ->> 'plan', ''),
    case when (p ->> 'vendedor') ~* '^[0-9a-f-]{36}$' then (p ->> 'vendedor')::uuid end,
    nullif(p ->> 'categoria', ''),
    nullif(p ->> 'tipo', ''),
    coalesce(p ->> 'nuevos', '') = '1',
    nullif(left(trim(coalesce(p ->> 'q', '')), 60), ''),
    nullif(p ->> 'orden', '');
end;
$$;

-- ── Tablero ─────────────────────────────────────────────────
create or replace function public.admin_analisis(p_filtros jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  f record;
  v_res jsonb;
begin
  if not public.es_admin() then
    raise exception 'Solo para administradores';
  end if;
  select * into f from public.analisis_filtros(coalesce(p_filtros, '{}'::jsonb));

  with
  per as (select * from public.analisis_personas()),
  -- personas que pasan los filtros de persona
  pf as (
    select * from per
    where (f.departamento is null or per.departamento = f.departamento)
      and (f.genero is null or per.genero = f.genero)
      and (f.edad is null or per.rango_edad = f.edad)
      and (f.quien is null
           or (f.quien = 'compradores' and per.compro)
           or (f.quien = 'vendedores' and per.vende)
           or (f.quien = 'solo_registrados' and not per.compro and not per.vende))
  ),
  -- tiendas que pasan los filtros (dueño + plan + tienda elegida)
  vf as (
    select v.perfil_id, v.alias, v.creado_en, public.plan_vigente(v.plan, v.plan_vence_en) as plan,
           (v.creado_en at time zone 'America/Asuncion')::date as alta
    from public.vendedores v
    join pf on pf.id = v.perfil_id
    where (f.plan is null or public.plan_vigente(v.plan, v.plan_vence_en) = f.plan)
      and (f.vendedor is null or v.perfil_id = f.vendedor)
  ),
  -- tiendas por plan/tienda sin mirar al dueño (para ventas, donde la persona es el comprador)
  vt as (
    select v.perfil_id, v.alias, public.plan_vigente(v.plan, v.plan_vence_en) as plan
    from public.vendedores v
    where (f.plan is null or public.plan_vigente(v.plan, v.plan_vence_en) = f.plan)
      and (f.vendedor is null or v.perfil_id = f.vendedor)
  ),
  ven as (
    select s.*, vt.alias, vt.plan
    from public.analisis_ventas() s
    join pf on pf.id = s.comprador_id
    join vt on vt.perfil_id = s.vendedor_id
    where s.dia between f.desde and f.hasta
      and (f.categoria is null or s.categoria = f.categoria)
      and (f.tipo is null or s.tipo = f.tipo)
  ),
  -- compras (todas, aprobadas o no) del período; con filtros de prenda/tienda, las que tienen al menos una que coincide
  com as (
    select c.id, c.comprador_id, c.estado_pago, (c.creado_en at time zone 'America/Asuncion')::date as dia
    from public.compras c
    join pf on pf.id = c.comprador_id
    where (c.creado_en at time zone 'America/Asuncion')::date between f.desde and f.hasta
      and (f.categoria is null and f.tipo is null and f.plan is null and f.vendedor is null
           or exists (select 1 from public.pedidos pe join public.pedido_items it on it.pedido_id = pe.id
                      join vt on vt.perfil_id = pe.vendedor_id
                      left join public.prendas pr on pr.id = it.prenda_id
                      where pe.compra_id = c.id
                        and (f.categoria is null or pr.categoria = f.categoria)
                        and (f.tipo is null or pr.tipo = f.tipo)))
  ),
  pub as (
    select pr.id, pr.vendedor_id, pr.estado, pr.categoria, coalesce(nullif(pr.tipo, ''), 'sin_dato') as tipo,
           (pr.creado_en at time zone 'America/Asuncion')::date as dia,
           pr.estado = 'activa' and not public.publicacion_vencida(pr.vendedor_id, pr.publicada_en) as activa
    from public.prendas pr
    join vf on vf.perfil_id = pr.vendedor_id
    where (f.categoria is null or pr.categoria = f.categoria)
      and (f.tipo is null or pr.tipo = f.tipo)
  ),
  act as (
    select a.usuario_id, a.dia, a.visitas, a.fichas
    from public.actividad_usuarios a
    join pf on pf.id = a.usuario_id
    where a.dia between f.desde and f.hasta
  ),
  -- períodos de la serie
  per_serie as (
    select g::date as inicio
    from generate_series(date_trunc(case f.agrupar when 'dia' then 'day' when 'semana' then 'week' else 'month' end, f.desde::timestamp),
                         f.hasta::timestamp,
                         case f.agrupar when 'dia' then interval '1 day' when 'semana' then interval '1 week' else interval '1 month' end) g
  )
  select jsonb_build_object(
    'filtros', jsonb_build_object('desde', f.desde, 'hasta', f.hasta, 'agrupar', f.agrupar),
    'kpis', jsonb_build_object(
      'usuarios', (select count(*) from pf where pf.alta <= f.hasta),
      'usuarios_nuevos', (select count(*) from pf where pf.alta between f.desde and f.hasta),
      'activos', (select count(distinct usuario_id) from act),
      'visitas', (select coalesce(sum(visitas), 0) from act),
      'fichas', (select coalesce(sum(fichas), 0) from act),
      'compras', (select count(*) from com),
      'compras_aprobadas', (select count(*) from com where estado_pago = 'aprobado'),
      'compras_rechazadas', (select count(*) from com where estado_pago = 'rechazado'),
      'compradores', (select count(distinct comprador_id) from com),
      'compradores_aprobados', (select count(distinct comprador_id) from ven),
      'prendas_vendidas', (select count(*) from ven),
      'monto', (select coalesce(sum(monto), 0) from ven),
      'comision', (select coalesce(sum(comision), 0) from ven),
      'ticket', (select case when count(distinct compra_id) > 0 then round(sum(monto)::numeric / count(distinct compra_id)) else 0 end from ven),
      'vendedores', (select count(*) from vf where vf.alta <= f.hasta),
      'vendedores_nuevos', (select count(*) from vf where vf.alta between f.desde and f.hasta),
      'vendedores_con_ventas', (select count(distinct vendedor_id) from ven),
      'vendedores_con_publicaciones', (select count(distinct vendedor_id) from pub where activa),
      'publicaciones_nuevas', (select count(*) from pub where dia between f.desde and f.hasta),
      'publicaciones_activas', (select count(*) from pub where activa)
    ),
    'serie', coalesce((
      select jsonb_agg(jsonb_build_object(
        'inicio', s.inicio,
        'registros', (select count(*) from pf where pf.alta >= s.inicio and pf.alta < s.fin and pf.alta between f.desde and f.hasta),
        'activos', (select count(distinct usuario_id) from act where act.dia >= s.inicio and act.dia < s.fin),
        'visitas', (select coalesce(sum(visitas), 0) from act where act.dia >= s.inicio and act.dia < s.fin),
        'publicaciones', (select count(*) from pub where pub.dia >= s.inicio and pub.dia < s.fin and pub.dia between f.desde and f.hasta),
        'compras', (select count(*) from com where com.dia >= s.inicio and com.dia < s.fin),
        'ventas', (select count(*) from ven where ven.dia >= s.inicio and ven.dia < s.fin),
        'monto', (select coalesce(sum(monto), 0) from ven where ven.dia >= s.inicio and ven.dia < s.fin)
      ) order by s.inicio)
      from (select inicio,
                   case f.agrupar when 'dia' then inicio + 1 when 'semana' then inicio + 7 else (inicio + interval '1 month')::date end as fin
            from per_serie) s
    ), '[]'::jsonb),
    'cortes', jsonb_build_object(
      'edad', (select coalesce(jsonb_agg(x order by x.clave), '[]'::jsonb) from (
        select k.clave,
               (select count(*) from pf where pf.rango_edad = k.clave and pf.alta <= f.hasta) as personas,
               (select count(distinct ven.comprador_id) from ven join pf on pf.id = ven.comprador_id where pf.rango_edad = k.clave) as compradores,
               (select coalesce(sum(ven.monto), 0) from ven join pf on pf.id = ven.comprador_id where pf.rango_edad = k.clave) as monto
        from (select distinct rango_edad as clave from per) k) x),
      'genero', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select k.clave,
               (select count(*) from pf where pf.genero = k.clave and pf.alta <= f.hasta) as personas,
               (select count(distinct ven.comprador_id) from ven join pf on pf.id = ven.comprador_id where pf.genero = k.clave) as compradores,
               (select coalesce(sum(ven.monto), 0) from ven join pf on pf.id = ven.comprador_id where pf.genero = k.clave) as monto
        from (select distinct genero as clave from per) k) x),
      'departamento', (select coalesce(jsonb_agg(x order by x.personas desc), '[]'::jsonb) from (
        select k.clave,
               (select count(*) from pf where pf.departamento = k.clave and pf.alta <= f.hasta) as personas,
               (select count(distinct ven.comprador_id) from ven join pf on pf.id = ven.comprador_id where pf.departamento = k.clave) as compradores,
               (select coalesce(sum(ven.monto), 0) from ven join pf on pf.id = ven.comprador_id where pf.departamento = k.clave) as monto
        from (select distinct departamento as clave from per) k) x),
      'plan', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select k.clave,
               (select count(*) from vf where vf.plan = k.clave and vf.alta <= f.hasta) as vendedores,
               (select count(*) from ven where ven.plan = k.clave) as ventas,
               (select coalesce(sum(ven.monto), 0) from ven where ven.plan = k.clave) as monto
        from (select distinct public.plan_vigente(v.plan, v.plan_vence_en) as clave from public.vendedores v) k) x),
      'categoria', (select coalesce(jsonb_agg(x order by x.monto desc, x.publicaciones desc), '[]'::jsonb) from (
        select k.clave,
               (select count(*) from pub where pub.categoria = k.clave and pub.dia between f.desde and f.hasta) as publicaciones,
               (select count(*) from pub where pub.categoria = k.clave and pub.activa) as activas,
               (select count(*) from ven where ven.categoria = k.clave) as ventas,
               (select coalesce(sum(ven.monto), 0) from ven where ven.categoria = k.clave) as monto
        from (select categoria as clave from pub union select categoria from ven) k) x),
      'tipo', (select coalesce(jsonb_agg(x order by x.monto desc, x.activas desc), '[]'::jsonb) from (
        select k.clave,
               (select count(*) from pub where pub.tipo = k.clave and pub.dia between f.desde and f.hasta) as publicaciones,
               (select count(*) from pub where pub.tipo = k.clave and pub.activa) as activas,
               (select count(*) from ven where ven.tipo = k.clave) as ventas,
               (select coalesce(sum(ven.monto), 0) from ven where ven.tipo = k.clave) as monto
        from (select tipo as clave from pub union select tipo from ven) k) x),
      'envio', (select coalesce(jsonb_agg(x order by x.ventas desc), '[]'::jsonb) from (
        select metodo_envio as clave, count(distinct pedido_id) as pedidos, count(*) as ventas, coalesce(sum(monto), 0) as monto
        from ven group by metodo_envio) x)
    ),
    'top_vendedores', (select coalesce(jsonb_agg(x order by x.monto desc), '[]'::jsonb) from (
      select vendedor_id as id, max(alias) as alias, max(plan) as plan, count(*) as ventas, count(distinct compra_id) as compras,
             coalesce(sum(monto), 0) as monto
      from ven group by vendedor_id order by sum(monto) desc limit 10) x),
    'top_compradores', (select coalesce(jsonb_agg(x order by x.monto desc), '[]'::jsonb) from (
      select ven.comprador_id as id, max(per.nombre) as nombre, count(distinct compra_id) as compras, count(*) as prendas,
             coalesce(sum(monto), 0) as monto
      from ven join per on per.id = ven.comprador_id
      group by ven.comprador_id order by sum(monto) desc limit 10) x),
    'top_marcas', (select coalesce(jsonb_agg(x order by x.monto desc), '[]'::jsonb) from (
      select max(marca) as marca, count(*) as ventas, coalesce(sum(monto), 0) as monto
      from ven group by lower(marca) order by sum(monto) desc limit 10) x)
  ) into v_res;

  return v_res;
end;
$$;

-- ── Detalle (filas) ─────────────────────────────────────────
-- p_que: personas · compras · ventas · vendedores · publicaciones
create or replace function public.admin_analisis_detalle(
  p_filtros jsonb default '{}'::jsonb, p_que text default 'personas', p_limite int default 50, p_desde int default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  f record;
  v_lim int := least(greatest(coalesce(p_limite, 50), 1), 5000);
  v_off int := greatest(coalesce(p_desde, 0), 0);
  v_q text;
  v_res jsonb;
begin
  if not public.es_admin() then
    raise exception 'Solo para administradores';
  end if;
  select * into f from public.analisis_filtros(coalesce(p_filtros, '{}'::jsonb));
  v_q := case when f.q is null then null else '%' || lower(f.q) || '%' end;

  if p_que = 'personas' then
    with per as (select * from public.analisis_personas()),
    pf as (
      select * from per
      where (f.departamento is null or per.departamento = f.departamento)
        and (f.genero is null or per.genero = f.genero)
        and (f.edad is null or per.rango_edad = f.edad)
        and (f.quien is null
             or (f.quien = 'compradores' and per.compro)
             or (f.quien = 'vendedores' and per.vende)
             or (f.quien = 'solo_registrados' and not per.compro and not per.vende))
        and per.alta <= f.hasta
        and (not f.solo_nuevos or per.alta >= f.desde)
        and (v_q is null or lower(per.nombre) like v_q or lower(coalesce(per.email, '')) like v_q or coalesce(per.telefono, '') like v_q)
    ),
    filas as (
      select pf.id, pf.nombre, pf.email, pf.telefono, pf.departamento, pf.ciudad, pf.genero, pf.edad, pf.creado_en, pf.vende,
             (select v.alias from public.vendedores v where v.perfil_id = pf.id) as tienda,
             (select count(*) from public.compras c where c.comprador_id = pf.id
                and (c.creado_en at time zone 'America/Asuncion')::date between f.desde and f.hasta) as compras,
             (select coalesce(sum(s.monto), 0) from public.analisis_ventas() s
               where s.comprador_id = pf.id and s.dia between f.desde and f.hasta) as monto,
             (select coalesce(sum(a.visitas), 0) from public.actividad_usuarios a
               where a.usuario_id = pf.id and a.dia between f.desde and f.hasta) as visitas,
             (select max(a.ultima) from public.actividad_usuarios a where a.usuario_id = pf.id) as ultimo_uso
      from pf
    )
    select jsonb_build_object(
      'total', (select count(*) from filas),
      'filas', coalesce((select jsonb_agg(x) from (
        select * from filas
        order by case f.orden when 'monto' then monto end desc nulls last,
                 case f.orden when 'compras' then compras end desc nulls last,
                 case f.orden when 'visitas' then visitas end desc nulls last,
                 case f.orden when 'nombre' then lower(nombre) end asc,
                 creado_en desc
        limit v_lim offset v_off) x), '[]'::jsonb)
    ) into v_res;

  elsif p_que = 'compras' then
    with per as (select * from public.analisis_personas()),
    pf as (
      select * from per
      where (f.departamento is null or per.departamento = f.departamento)
        and (f.genero is null or per.genero = f.genero)
        and (f.edad is null or per.rango_edad = f.edad)
        and (f.quien is null
             or (f.quien = 'compradores' and per.compro)
             or (f.quien = 'vendedores' and per.vende)
             or (f.quien = 'solo_registrados' and not per.compro and not per.vende))
    ),
    vt as (
      select v.perfil_id from public.vendedores v
      where (f.plan is null or public.plan_vigente(v.plan, v.plan_vence_en) = f.plan)
        and (f.vendedor is null or v.perfil_id = f.vendedor)
    ),
    filas as (
      select c.id, c.numero, c.creado_en, c.estado_pago, c.total_gs, c.envio_gs, c.metodo_envio,
             pf.id as comprador_id, pf.nombre as comprador, pf.departamento,
             (select string_agg(distinct v.alias, ', ') from public.pedidos pe join public.vendedores v on v.perfil_id = pe.vendedor_id
               where pe.compra_id = c.id) as tiendas,
             (select count(*) from public.pedidos pe join public.pedido_items it on it.pedido_id = pe.id where pe.compra_id = c.id) as prendas,
             (select string_agg(distinct pe.estado, ', ') from public.pedidos pe where pe.compra_id = c.id) as estados
      from public.compras c
      join pf on pf.id = c.comprador_id
      where (c.creado_en at time zone 'America/Asuncion')::date between f.desde and f.hasta
        and (f.categoria is null and f.tipo is null and f.plan is null and f.vendedor is null
             or exists (select 1 from public.pedidos pe join public.pedido_items it on it.pedido_id = pe.id
                        join vt on vt.perfil_id = pe.vendedor_id
                        left join public.prendas pr on pr.id = it.prenda_id
                        where pe.compra_id = c.id
                          and (f.categoria is null or pr.categoria = f.categoria)
                          and (f.tipo is null or pr.tipo = f.tipo)))
        and (v_q is null or lower(pf.nombre) like v_q or c.numero::text = f.q)
    )
    select jsonb_build_object(
      'total', (select count(*) from filas),
      'filas', coalesce((select jsonb_agg(x) from (
        select * from filas
        order by case f.orden when 'monto' then total_gs end desc nulls last, creado_en desc
        limit v_lim offset v_off) x), '[]'::jsonb)
    ) into v_res;

  elsif p_que = 'ventas' then
    with per as (select * from public.analisis_personas()),
    pf as (
      select * from per
      where (f.departamento is null or per.departamento = f.departamento)
        and (f.genero is null or per.genero = f.genero)
        and (f.edad is null or per.rango_edad = f.edad)
        and (f.quien is null
             or (f.quien = 'compradores' and per.compro)
             or (f.quien = 'vendedores' and per.vende)
             or (f.quien = 'solo_registrados' and not per.compro and not per.vende))
    ),
    filas as (
      select s.dia, s.numero, s.compra_id, s.prenda_id, s.titulo, s.categoria, s.tipo, s.marca, s.metodo_envio, s.estado,
             s.monto, s.comision, s.vendedor_id, v.alias as tienda, public.plan_vigente(v.plan, v.plan_vence_en) as plan,
             s.comprador_id, pf.nombre as comprador, pf.departamento
      from public.analisis_ventas() s
      join pf on pf.id = s.comprador_id
      join public.vendedores v on v.perfil_id = s.vendedor_id
      where s.dia between f.desde and f.hasta
        and (f.categoria is null or s.categoria = f.categoria)
        and (f.tipo is null or s.tipo = f.tipo)
        and (f.plan is null or public.plan_vigente(v.plan, v.plan_vence_en) = f.plan)
        and (f.vendedor is null or s.vendedor_id = f.vendedor)
        and (v_q is null or lower(s.titulo) like v_q or lower(s.marca) like v_q or lower(v.alias) like v_q or lower(pf.nombre) like v_q)
    )
    select jsonb_build_object(
      'total', (select count(*) from filas),
      'filas', coalesce((select jsonb_agg(x) from (
        select * from filas
        order by case f.orden when 'monto' then monto end desc nulls last, dia desc, numero desc
        limit v_lim offset v_off) x), '[]'::jsonb)
    ) into v_res;

  elsif p_que = 'vendedores' then
    with per as (select * from public.analisis_personas()),
    pf as (
      select * from per
      where (f.departamento is null or per.departamento = f.departamento)
        and (f.genero is null or per.genero = f.genero)
        and (f.edad is null or per.rango_edad = f.edad)
        and (f.quien is null
             or (f.quien = 'compradores' and per.compro)
             or (f.quien = 'vendedores' and per.vende)
             or (f.quien = 'solo_registrados' and not per.compro and not per.vende))
    ),
    ven as (select * from public.analisis_ventas() s where s.dia between f.desde and f.hasta
              and (f.categoria is null or s.categoria = f.categoria) and (f.tipo is null or s.tipo = f.tipo)),
    filas as (
      select v.perfil_id as id, v.alias, v.ciudad, v.estado_kyc, v.creado_en, public.plan_vigente(v.plan, v.plan_vence_en) as plan,
             pf.nombre, pf.departamento, pf.genero, pf.edad,
             (select count(*) from public.prendas pr where pr.vendedor_id = v.perfil_id and pr.estado = 'activa'
                and not public.publicacion_vencida(pr.vendedor_id, pr.publicada_en)
                and (f.categoria is null or pr.categoria = f.categoria) and (f.tipo is null or pr.tipo = f.tipo)) as activas,
             (select count(*) from public.prendas pr where pr.vendedor_id = v.perfil_id
                and (pr.creado_en at time zone 'America/Asuncion')::date between f.desde and f.hasta
                and (f.categoria is null or pr.categoria = f.categoria) and (f.tipo is null or pr.tipo = f.tipo)) as publicadas,
             (select count(*) from ven where ven.vendedor_id = v.perfil_id) as ventas,
             (select coalesce(sum(monto), 0) from ven where ven.vendedor_id = v.perfil_id) as monto,
             (select coalesce(sum(comision), 0) from ven where ven.vendedor_id = v.perfil_id) as comision
      from public.vendedores v
      join pf on pf.id = v.perfil_id
      where (v.creado_en at time zone 'America/Asuncion')::date <= f.hasta
        and (not f.solo_nuevos or (v.creado_en at time zone 'America/Asuncion')::date >= f.desde)
        and (f.plan is null or public.plan_vigente(v.plan, v.plan_vence_en) = f.plan)
        and (f.vendedor is null or v.perfil_id = f.vendedor)
        and (v_q is null or lower(v.alias) like v_q or lower(pf.nombre) like v_q or lower(v.ciudad) like v_q)
    )
    select jsonb_build_object(
      'total', (select count(*) from filas),
      'filas', coalesce((select jsonb_agg(x) from (
        select * from filas
        order by case f.orden when 'monto' then monto end desc nulls last,
                 case f.orden when 'activas' then activas end desc nulls last,
                 case f.orden when 'nombre' then lower(alias) end asc,
                 monto desc, activas desc, creado_en desc
        limit v_lim offset v_off) x), '[]'::jsonb)
    ) into v_res;

  elsif p_que = 'publicaciones' then
    with per as (select * from public.analisis_personas()),
    pf as (
      select * from per
      where (f.departamento is null or per.departamento = f.departamento)
        and (f.genero is null or per.genero = f.genero)
        and (f.edad is null or per.rango_edad = f.edad)
        and (f.quien is null
             or (f.quien = 'compradores' and per.compro)
             or (f.quien = 'vendedores' and per.vende)
             or (f.quien = 'solo_registrados' and not per.compro and not per.vende))
    ),
    filas as (
      select pr.id, pr.titulo, pr.categoria, coalesce(nullif(pr.tipo, ''), 'sin_dato') as tipo, pr.marca, pr.talle, pr.precio_gs,
             pr.creado_en, pr.vendedor_id, v.alias as tienda, public.plan_vigente(v.plan, v.plan_vence_en) as plan,
             case when pr.estado = 'activa' and public.publicacion_vencida(pr.vendedor_id, pr.publicada_en) then 'vencida' else pr.estado end as estado,
             pr.fotos[1] as foto
      from public.prendas pr
      join public.vendedores v on v.perfil_id = pr.vendedor_id
      join pf on pf.id = v.perfil_id
      where (pr.creado_en at time zone 'America/Asuncion')::date <= f.hasta
        and (not f.solo_nuevos or (pr.creado_en at time zone 'America/Asuncion')::date >= f.desde)
        and (f.plan is null or public.plan_vigente(v.plan, v.plan_vence_en) = f.plan)
        and (f.vendedor is null or pr.vendedor_id = f.vendedor)
        and (f.categoria is null or pr.categoria = f.categoria)
        and (f.tipo is null or pr.tipo = f.tipo)
        and (v_q is null or lower(pr.titulo) like v_q or lower(pr.marca) like v_q or lower(v.alias) like v_q)
    )
    select jsonb_build_object(
      'total', (select count(*) from filas),
      'filas', coalesce((select jsonb_agg(x) from (
        select * from filas
        order by case f.orden when 'monto' then precio_gs end desc nulls last, creado_en desc
        limit v_lim offset v_off) x), '[]'::jsonb)
    ) into v_res;

  else
    raise exception 'Detalle desconocido: %', p_que;
  end if;

  return v_res;
end;
$$;

-- ── Ficha de una persona ────────────────────────────────────
create or replace function public.admin_analisis_persona(p_id uuid)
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

  select jsonb_build_object(
    'persona', (select to_jsonb(x) from public.analisis_personas() x where x.id = p_id),
    'tienda', (select jsonb_build_object('alias', v.alias, 'ciudad', v.ciudad, 'estado_kyc', v.estado_kyc, 'creado_en', v.creado_en,
                                         'plan', public.plan_vigente(v.plan, v.plan_vence_en),
                                         'activas', (select count(*) from public.prendas pr where pr.vendedor_id = v.perfil_id and pr.estado = 'activa'
                                                       and not public.publicacion_vencida(pr.vendedor_id, pr.publicada_en)),
                                         'publicadas', (select count(*) from public.prendas pr where pr.vendedor_id = v.perfil_id))
               from public.vendedores v where v.perfil_id = p_id),
    'compras', coalesce((select jsonb_agg(x order by x.creado_en desc) from (
      select c.id, c.numero, c.creado_en, c.estado_pago, c.total_gs, c.metodo_envio,
             (select jsonb_agg(jsonb_build_object('titulo', it.titulo, 'precio_gs', it.precio_gs, 'prenda_id', it.prenda_id,
                                                  'tienda', v.alias, 'vendedor_id', pe.vendedor_id, 'estado', pe.estado))
                from public.pedidos pe join public.pedido_items it on it.pedido_id = pe.id
                join public.vendedores v on v.perfil_id = pe.vendedor_id
                where pe.compra_id = c.id) as items
      from public.compras c where c.comprador_id = p_id order by c.creado_en desc limit 100) x), '[]'::jsonb),
    'ventas', coalesce((select jsonb_agg(x order by x.dia desc) from (
      select s.dia, s.numero, s.titulo, s.prenda_id, s.monto, s.comision, s.estado, p.nombre as comprador, s.comprador_id
      from public.analisis_ventas() s left join public.perfiles p on p.id = s.comprador_id
      where s.vendedor_id = p_id order by s.dia desc limit 100) x), '[]'::jsonb),
    'actividad', coalesce((select jsonb_agg(x order by x.dia desc) from (
      select a.dia, a.visitas, a.fichas from public.actividad_usuarios a
      where a.usuario_id = p_id order by a.dia desc limit 60) x), '[]'::jsonb),
    'totales', jsonb_build_object(
      'compras', (select count(*) from public.compras c where c.comprador_id = p_id),
      'compras_aprobadas', (select count(*) from public.compras c where c.comprador_id = p_id and c.estado_pago = 'aprobado'),
      'gastado', (select coalesce(sum(monto), 0) from public.analisis_ventas() s where s.comprador_id = p_id),
      'vendidas', (select count(*) from public.analisis_ventas() s where s.vendedor_id = p_id),
      'vendido', (select coalesce(sum(monto), 0) from public.analisis_ventas() s where s.vendedor_id = p_id),
      'visitas', (select coalesce(sum(visitas), 0) from public.actividad_usuarios a where a.usuario_id = p_id),
      'dias_activos', (select count(*) from public.actividad_usuarios a where a.usuario_id = p_id),
      'ultimo_uso', (select max(ultima) from public.actividad_usuarios a where a.usuario_id = p_id)
    )
  ) into v_res;

  return v_res;
end;
$$;

-- Las auxiliares solo las usan las funciones de admin (que corren como dueño)
revoke execute on function public.analisis_rango_edad(date) from public, anon;
revoke execute on function public.analisis_personas() from public, anon, authenticated;
revoke execute on function public.analisis_ventas() from public, anon, authenticated;
revoke execute on function public.analisis_filtros(jsonb) from public, anon;
revoke execute on function public.admin_analisis(jsonb) from public, anon;
revoke execute on function public.admin_analisis_detalle(jsonb, text, int, int) from public, anon;
revoke execute on function public.admin_analisis_persona(uuid) from public, anon;
grant execute on function public.analisis_rango_edad(date) to authenticated;
grant execute on function public.analisis_filtros(jsonb) to authenticated;
grant execute on function public.admin_analisis(jsonb) to authenticated;
grant execute on function public.admin_analisis_detalle(jsonb, text, int, int) to authenticated;
grant execute on function public.admin_analisis_persona(uuid) to authenticated;
