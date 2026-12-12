-- ─────────────────────────────────────────────────────────────
-- 0045 · Pasamanos Club, tanda 3 (spec "Pasamanos Club", decisiones de Riccardo 2026-12-12)
--
-- 1) "Tu ahorro en Pasamanos": cuánto ahorró el comprador, por tipo (descuento propio del producto,
--    Pasamanos Multiplica, Club, cupones, aporte de Pasamanos, puntos y envío Club), por mes y por compra.
-- 2) Liquidación desglosada de cada venta para la tienda: precio publicado → descuentos → lo que pagó
--    el comprador por sus productos → comisión → envío Club → lo que cobra.
-- 3) Estadísticas de la Tienda Club: el mismo período antes y después de entrar al Club.
-- 4) Números del Club para el admin: socios que compran, ticket y frecuencia socio vs. no socio,
--    % de ventas con Club, ahorro generado y ranking de Tiendas Club.
--
-- Solo lectura: no cambia ninguna tabla. Va después de 0044. Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

-- ── Ahorro de un pedido (lo que el comprador no pagó), por tipo ──
create or replace function public.ahorro_pedido(p_pedido uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'propio', coalesce((select sum(greatest(coalesce(i.precio_lista_gs, i.precio_gs) - i.precio_gs, 0)) from public.pedido_items i where i.pedido_id = p.id), 0),
    'multiplica', coalesce((select sum(i.descuento_gs + coalesce(i.descuento_monto_gs, 0)) from public.pedido_items i where i.pedido_id = p.id), 0),
    'club', coalesce(p.club_gs, 0),
    'cupon', coalesce(p.cupon_gs, 0) + coalesce(p.cupon_pasamanos_gs, 0),
    'pasamanos', coalesce(p.aporte_pasamanos_gs, 0),
    'puntos', coalesce(p.puntos_gs, 0),
    'envio', coalesce(p.envio_tienda_gs, 0))
  from public.pedidos p where p.id = p_pedido;
$$;
revoke execute on function public.ahorro_pedido(uuid) from public, anon, authenticated;

create or replace function public.ahorro_suma(a jsonb)
returns bigint
language sql
immutable
as $$
  select coalesce((select sum(v::bigint) from jsonb_each_text(a) as x(k, v)), 0);
$$;

-- Lo que ahorró el comprador que mira (compras con pago aprobado, sin los pedidos cancelados)
create or replace function public.mi_ahorro()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v jsonb;
begin
  if v_uid is null then return null; end if;
  with ped as (
    select p.id, c.id as compra_id, c.creado_en, public.ahorro_pedido(p.id) as a
    from public.pedidos p join public.compras c on c.id = p.compra_id
    where c.comprador_id = v_uid and c.estado_pago = 'aprobado' and p.estado <> 'cancelado'
  ), tipos as (
    select k, sum(val::bigint) as gs from ped, jsonb_each_text(ped.a) as x(k, val) group by k
  ), meses as (
    select to_char(date_trunc('month', creado_en at time zone 'America/Asuncion'), 'YYYY-MM') as mes, sum(public.ahorro_suma(a)) as gs
    from ped where creado_en > now() - interval '12 months' group by 1
  )
  select jsonb_build_object(
    'total', coalesce((select sum(public.ahorro_suma(a)) from ped), 0),
    'anio', coalesce((select sum(public.ahorro_suma(a)) from ped where date_trunc('year', creado_en at time zone 'America/Asuncion') = date_trunc('year', now() at time zone 'America/Asuncion')), 0),
    'mes', coalesce((select sum(public.ahorro_suma(a)) from ped where date_trunc('month', creado_en at time zone 'America/Asuncion') = date_trunc('month', now() at time zone 'America/Asuncion')), 0),
    'compras', (select count(distinct compra_id) from ped),
    'por_tipo', coalesce((select jsonb_object_agg(k, gs) from tipos), '{}'::jsonb),
    'por_mes', coalesce((select jsonb_agg(jsonb_build_object('mes', mes, 'gs', gs) order by mes) from meses), '[]'::jsonb))
  into v;
  return v;
end;
$$;
grant execute on function public.mi_ahorro() to authenticated;

-- Ahorro de una compra (su comprador o el admin)
create or replace function public.ahorro_compra(p_compra uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not exists (select 1 from public.compras c where c.id = p_compra and (c.comprador_id = auth.uid() or public.es_admin())) then
    return null;
  end if;
  select coalesce(jsonb_object_agg(k, gs), '{}'::jsonb) into v from (
    select k, sum(val::bigint) as gs
    from public.pedidos p, jsonb_each_text(public.ahorro_pedido(p.id)) as x(k, val)
    where p.compra_id = p_compra and p.estado <> 'cancelado'
    group by k
  ) s;
  return v || jsonb_build_object('total', public.ahorro_suma(v));
end;
$$;
grant execute on function public.ahorro_compra(uuid) to authenticated;

-- ── Liquidación desglosada de una venta (la tienda dueña o el admin) ──
create or replace function public.liquidacion_detalle(p_pedido uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  p public.pedidos;
  v_lista bigint; v_venta bigint; v_multi bigint;
begin
  select * into p from public.pedidos where id = p_pedido;
  if p.id is null or not (p.vendedor_id = auth.uid() or public.es_admin()) then return null; end if;
  select coalesce(sum(coalesce(i.precio_lista_gs, i.precio_gs)), 0), coalesce(sum(i.precio_gs), 0),
         coalesce(sum(i.descuento_gs + coalesce(i.descuento_monto_gs, 0)), 0)
    into v_lista, v_venta, v_multi
  from public.pedido_items i where i.pedido_id = p.id;
  return jsonb_build_object(
    'precio_publicado', v_lista,                         -- suma de los precios de lista
    'descuento_propio', v_lista - v_venta,               -- descuento propio del producto
    'multiplica', v_multi,                               -- Pasamanos Multiplica (cantidad y monto)
    'club', coalesce(p.club_gs, 0),                      -- beneficio Club
    'cupon_tienda', coalesce(p.cupon_gs, 0),             -- cupón que pone la tienda
    'vendiste', p.subtotal_gs,                           -- lo que pagó el comprador por tus productos (base de la comisión)
    'comision_pct', p.comision_pct,
    'comision', p.comision_gs,
    'envio_club', coalesce(p.envio_tienda_gs, 0),        -- parte del envío que regalaste a un socio
    'para_vos', p.subtotal_gs - p.comision_gs - coalesce(p.envio_tienda_gs, 0),
    -- Lo que puso Pasamanos u otro (no se descuenta a la tienda): solo informativo
    'aporte_pasamanos', coalesce(p.aporte_pasamanos_gs, 0),
    'cupon_pasamanos', coalesce(p.cupon_pasamanos_gs, 0),
    'puntos', coalesce(p.puntos_gs, 0),
    'envio_cobrado', p.envio_gs);
end;
$$;
grant execute on function public.liquidacion_detalle(uuid) to authenticated;

-- ── Estadísticas de la Tienda Club: mismo período antes y después de entrar ──
create or replace function public.club_estadisticas_tienda(p_vendedor uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_vend uuid := coalesce(p_vendedor, auth.uid());
  v_desde timestamptz;
  v_dias int;
begin
  if v_vend is null or not (v_vend = auth.uid() or public.es_admin()) then return null; end if;
  select club_estado_en into v_desde from public.vendedores where perfil_id = v_vend and club_estado in ('aprobada', 'suspendida');
  if v_desde is null then return null; end if;
  v_dias := least(90, greatest(1, ceil(extract(epoch from (now() - v_desde)) / 86400)::int));
  return (
    with ped as (
      select p.*, c.comprador_id,
             coalesce(pf.club_socio and pf.club_desde <= c.creado_en, false) as socio,
             case when p.creado_en >= v_desde then 'despues' else 'antes' end as periodo
      from public.pedidos p
      join public.compras c on c.id = p.compra_id
      left join public.perfiles pf on pf.id = c.comprador_id
      where p.vendedor_id = v_vend and c.estado_pago = 'aprobado' and p.estado <> 'cancelado'
        and p.creado_en >= v_desde - make_interval(days => v_dias)
        and p.creado_en < v_desde + make_interval(days => v_dias)
    ), por as (
      select periodo,
             count(*) as pedidos,
             coalesce(sum(subtotal_gs), 0) as ventas,
             count(distinct comprador_id) as compradores,
             count(*) filter (where socio) as pedidos_socios,
             coalesce(sum(subtotal_gs) filter (where socio), 0) as ventas_socios,
             count(*) filter (where club_gs > 0 or envio_tienda_gs > 0) as pedidos_club,
             coalesce(sum(club_gs), 0) as descuento_club,
             coalesce(sum(envio_tienda_gs), 0) as envio_club
      from ped group by periodo
    ), rec as (
      select periodo, count(*) as recurrentes from (
        select periodo, comprador_id from ped group by periodo, comprador_id having count(*) >= 2) r group by periodo
    )
    select jsonb_build_object(
      'desde', v_desde, 'dias', v_dias,
      'antes', coalesce((select to_jsonb(por) - 'periodo' || jsonb_build_object('recurrentes', coalesce((select recurrentes from rec where rec.periodo = 'antes'), 0))
                         from por where periodo = 'antes'), '{}'::jsonb),
      'despues', coalesce((select to_jsonb(por) - 'periodo' || jsonb_build_object('recurrentes', coalesce((select recurrentes from rec where rec.periodo = 'despues'), 0))
                           from por where periodo = 'despues'), '{}'::jsonb))
  );
end;
$$;
grant execute on function public.club_estadisticas_tienda(uuid) to authenticated;

-- ── Números del Club para el admin (lo de 0044 + KPIs) ────────
create or replace function public.admin_club_resumen()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.es_admin() then return null; end if;
  with ped as (
    select p.id, p.vendedor_id, p.subtotal_gs, p.club_gs, p.envio_tienda_gs, p.creado_en, c.comprador_id,
           coalesce(pf.club_socio and pf.club_desde <= c.creado_en, false) as socio
    from public.pedidos p
    join public.compras c on c.id = p.compra_id
    left join public.perfiles pf on pf.id = c.comprador_id
    where c.estado_pago = 'aprobado' and p.estado <> 'cancelado' and p.creado_en > now() - interval '90 days'
  ), m30 as (select * from ped where creado_en > now() - interval '30 days')
  select jsonb_build_object(
    'socios', (select count(*) from public.perfiles where club_socio),
    'socios_mes', (select count(*) from public.perfiles where club_socio and club_desde >= date_trunc('month', now())),
    'tiendas_aprobadas', (select count(*) from public.vendedores where club_estado = 'aprobada'),
    'tiendas_activas', (select count(*) from public.vendedores v where public.club_estado_tienda(v.perfil_id) = 'activa'),
    'tiendas_vencidas', (select count(*) from public.vendedores v where v.club_estado = 'aprobada' and public.club_estado_tienda(v.perfil_id) = 'vencida'),
    'solicitudes_pendientes', (select count(*) from public.club_solicitudes where estado = 'pendiente'),
    'beneficios_activos', (select count(*) from public.club_beneficios b where public.club_beneficio_corre(b)),
    'beneficios_pendientes', (select count(*) from public.club_beneficios where estado = 'pendiente'),
    'beneficios_por_vencer', (select count(*) from public.club_beneficios b where public.club_beneficio_corre(b) and b.hasta <= now() + interval '7 days'),
    'pedidos_club', (select count(*) from public.pedidos p where (p.club_gs > 0 or p.envio_tienda_gs > 0) and p.estado <> 'cancelado'),
    'ventas_club_gs', (select coalesce(sum(p.subtotal_gs), 0) from public.pedidos p where (p.club_gs > 0 or p.envio_tienda_gs > 0) and p.estado <> 'cancelado'),
    'descuento_club_gs', (select coalesce(sum(p.club_gs), 0) from public.pedidos p where p.club_gs > 0 and p.estado <> 'cancelado'),
    'envio_club_gs', (select coalesce(sum(p.envio_tienda_gs), 0) from public.pedidos p where p.envio_tienda_gs > 0 and p.estado <> 'cancelado'),
    'aporte_pasamanos_club_gs', 0,
    -- Últimos 30 días
    'socios_compradores_30', (select count(distinct comprador_id) from m30 where socio),
    'ticket_socio_30', (select coalesce(round(avg(subtotal_gs)), 0) from m30 where socio),
    'ticket_no_socio_30', (select coalesce(round(avg(subtotal_gs)), 0) from m30 where not socio),
    'ventas_30', (select coalesce(sum(subtotal_gs), 0) from m30),
    'ventas_club_30', (select coalesce(sum(subtotal_gs), 0) from m30 where club_gs > 0 or envio_tienda_gs > 0),
    'ventas_socios_30', (select coalesce(sum(subtotal_gs), 0) from m30 where socio),
    -- Últimos 90 días: pedidos por comprador
    'frecuencia_socio_90', (select coalesce(round(count(*)::numeric / nullif(count(distinct comprador_id), 0), 2), 0) from ped where socio),
    'frecuencia_no_socio_90', (select coalesce(round(count(*)::numeric / nullif(count(distinct comprador_id), 0), 2), 0) from ped where not socio),
    -- Ahorro total que se llevaron los compradores (todos los descuentos y beneficios)
    'ahorro_compradores_gs', (select coalesce(sum(public.ahorro_suma(public.ahorro_pedido(p.id))), 0)
                              from public.pedidos p join public.compras c on c.id = p.compra_id
                              where c.estado_pago = 'aprobado' and p.estado <> 'cancelado'),
    'ranking_tiendas', coalesce((
      select jsonb_agg(x order by (x->>'ventas_club')::bigint desc) from (
        select jsonb_build_object('vendedor_id', v.perfil_id, 'alias', v.alias, 'slug', v.slug,
                 'ventas', coalesce(sum(m.subtotal_gs), 0),
                 'ventas_club', coalesce(sum(m.subtotal_gs) filter (where m.club_gs > 0 or m.envio_tienda_gs > 0), 0),
                 'pedidos_club', count(m.id) filter (where m.club_gs > 0 or m.envio_tienda_gs > 0),
                 'beneficios_gs', coalesce(sum(m.club_gs + m.envio_tienda_gs), 0)) as x
        from public.vendedores v
        left join m30 m on m.vendedor_id = v.perfil_id
        where v.club_estado = 'aprobada'
        group by v.perfil_id, v.alias, v.slug
        order by coalesce(sum(m.subtotal_gs) filter (where m.club_gs > 0 or m.envio_tienda_gs > 0), 0) desc
        limit 10) r), '[]'::jsonb))
  into v;
  return v;
end;
$$;
grant execute on function public.admin_club_resumen() to authenticated;
