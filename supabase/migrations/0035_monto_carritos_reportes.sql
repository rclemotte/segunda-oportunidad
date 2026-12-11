-- 0035: Pasamanos Multiplica, tandas 3 y 4 (spec de Riccardo, 2026-12-11)
--   1) Descuento por monto mínimo de compra (§13): hasta 3 tramos por tienda ("5% desde Gs 150.000"),
--      los paga el vendedor y elige si se suman a sus otros descuentos.
--   2) La cotización (carrito y compra) suma ese descuento: cotizar_tienda, cotizar_carrito y crear_compra.
--   3) Carrito guardado en la base para quien inició sesión (carritos abandonados y conversión).
--   4) Reporte de promociones para el admin (§16).
-- Va después de 0034. Se puede correr más de una vez.

select set_config('app.sistema', 'si', false);

-- ── 1) Descuento por monto mínimo ─────────────────────────────
alter table public.vendedores add column if not exists monto_activo boolean not null default false;
alter table public.vendedores add column if not exists monto_acumula boolean not null default false;
alter table public.vendedores add column if not exists monto_1_desde_gs bigint not null default 0;
alter table public.vendedores add column if not exists monto_1_pct numeric not null default 0;
alter table public.vendedores add column if not exists monto_2_desde_gs bigint not null default 0;
alter table public.vendedores add column if not exists monto_2_pct numeric not null default 0;
alter table public.vendedores add column if not exists monto_3_desde_gs bigint not null default 0;
alter table public.vendedores add column if not exists monto_3_pct numeric not null default 0;

alter table public.vendedores drop constraint if exists vendedores_monto_check;
alter table public.vendedores add constraint vendedores_monto_check check (
  monto_1_pct between 0 and 50 and monto_2_pct between 0 and 50 and monto_3_pct between 0 and 50
  and monto_1_desde_gs >= 0 and monto_2_desde_gs >= 0 and monto_3_desde_gs >= 0
  and (monto_1_pct = 0 or monto_1_desde_gs > 0)
  and (monto_2_pct = 0 or monto_2_desde_gs > monto_1_desde_gs)
  and (monto_3_pct = 0 or monto_3_desde_gs > monto_2_desde_gs)
);

-- Lo que queda registrado de cada compra
alter table public.pedidos add column if not exists descuento_monto_gs bigint not null default 0;
alter table public.pedido_items add column if not exists descuento_monto_pct numeric not null default 0;
alter table public.pedido_items add column if not exists descuento_monto_gs bigint not null default 0;
alter table public.pedido_items add column if not exists precio_lista_gs bigint;          -- precio antes del descuento propio de la prenda
alter table public.pedido_items add column if not exists descuento_individual_pct int not null default 0;

-- Tramos vigentes de varias tiendas (carrito, ficha y tienda)
create or replace function public.monto_tiendas(p_vendedores uuid[])
returns table (vendedor_id uuid, acumula boolean, desde_1 bigint, pct_1 numeric, desde_2 bigint, pct_2 numeric, desde_3 bigint, pct_3 numeric)
language sql
stable
security definer
set search_path = public
as $$
  select v.perfil_id, v.monto_acumula,
         v.monto_1_desde_gs, v.monto_1_pct, v.monto_2_desde_gs, v.monto_2_pct, v.monto_3_desde_gs, v.monto_3_pct
  from public.vendedores v
  where v.perfil_id = any (p_vendedores)
    and v.monto_activo
    and (v.monto_1_pct > 0 or v.monto_2_pct > 0 or v.monto_3_pct > 0);
$$;

-- Las prendas de una tienda con el descuento progresivo (lineas_descuento) y el de monto.
-- Base del monto = precios vigentes de las prendas que entran (sin envío, antes del progresivo).
-- Si la tienda NO acumula: entran solo las prendas sin descuento propio y se aplica el mayor
-- entre el progresivo y el de monto (no los dos). Si acumula: el de monto se calcula sobre el precio
-- ya con el progresivo.
create or replace function public.lineas_promo(p_prendas uuid[], p_vendedor uuid, p_comprador uuid)
returns table (prenda_id uuid, titulo text, talle text, foto text, precio bigint, pct numeric, descuento bigint,
               participa boolean, posicion int, minimo_gs bigint, base_minimo_gs bigint,
               monto_pct numeric, monto_gs bigint, monto_base_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  with v as (
    select v.monto_activo as activo, v.monto_acumula as acumula,
           v.monto_1_desde_gs d1, v.monto_1_pct p1, v.monto_2_desde_gs d2, v.monto_2_pct p2, v.monto_3_desde_gs d3, v.monto_3_pct p3
    from public.vendedores v where v.perfil_id = p_vendedor
  ), l as (
    select l.*, (p.descuento_activo and p.descuento_pct > 0) as indiv
    from public.lineas_descuento(p_prendas, p_vendedor, p_comprador) l
    join public.prendas p on p.id = l.prenda_id
  ), e as (
    select l.*, (v.activo and (v.acumula or not l.indiv)) as elegible, v.acumula
    from l cross join v
  ), b as (
    select coalesce(sum(e.precio) filter (where e.elegible), 0)::bigint as base from e
  ), t as (
    select coalesce((
      select x.pct
      from v, b, lateral (values (v.d1, v.p1), (v.d2, v.p2), (v.d3, v.p3)) as x(desde, pct)
      where v.activo and x.pct > 0 and x.desde > 0 and b.base >= x.desde
      order by x.desde desc limit 1), 0)::numeric as pct
  ), c as (
    select e.*, t.pct as mpct,
           case when e.elegible and t.pct > 0
                then round((e.precio - case when e.acumula then e.descuento else 0 end) * t.pct / 100)::bigint
                else 0 end as mgs
    from e cross join t
  ), g as (
    select coalesce(sum(c.descuento), 0) as prog, coalesce(sum(c.mgs), 0) as mon, coalesce(bool_or(c.acumula), false) as acum from c
  )
  select c.prenda_id, c.titulo, c.talle, c.foto, c.precio,
         case when g.acum or g.mon <= g.prog then c.pct else 0 end,
         case when g.acum or g.mon <= g.prog then c.descuento else 0 end,
         c.participa, c.posicion, c.minimo_gs, c.base_minimo_gs,
         case when (g.acum or g.mon > g.prog) and c.mgs > 0 then c.mpct else 0 end,
         case when g.acum or g.mon > g.prog then c.mgs else 0 end,
         b.base
  from c cross join g cross join b;
$$;

revoke execute on function public.lineas_promo(uuid[], uuid, uuid) from public, anon, authenticated;

-- ── 2) Cotización: igual que 0034 + descuento por monto (lo paga el vendedor, entra en Dv) ──
drop function if exists public.cotizar_carrito(uuid[]);
drop function if exists public.cotizar_tienda(uuid[], uuid, uuid);
create function public.cotizar_tienda(p_prendas uuid[], p_vendedor uuid, p_comprador uuid)
returns table (prenda_id uuid, titulo text, talle text, foto text, precio bigint, pct numeric, descuento bigint,
               participa boolean, posicion int, minimo_gs bigint, base_minimo_gs bigint,
               pm_pct numeric, pm_gs bigint, pm_motivo text, comision_pct numeric, margen_gs bigint,
               monto_pct numeric, monto_gs bigint, monto_base_gs bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_plan public.planes;
  v_com numeric;
  v_s bigint; v_dv bigint; v_b bigint; v_req bigint; v_base bigint;
  v_c numeric; v_max_rent numeric; v_dmax bigint;
  v_proc numeric := public.pm_param('pm_procesamiento_pct', 0) / 100;
  v_iva numeric := public.pm_param('pm_iva_pct', 10) / 100;
  v_costos numeric := public.pm_param('pm_costos_gs', 2500);
  v_margen numeric := public.pm_param('pm_margen_min_pct', 5) / 100;
  v_tope numeric := public.pm_param('pm_tope_pedido_pct', 7) / 100;
  v_min_pm bigint;
  v_comprador_tope bigint := public.pm_param('pm_tope_comprador_mes_gs', 0)::bigint;
  v_comprador_usado bigint := 0;
  v_motivo text := '';
  v_factor numeric := 0;
begin
  v_plan := public.plan_de(p_vendedor);
  v_com := public.comision_vendedor(p_vendedor);

  -- Lo pedido a Pasamanos: iguala el % progresivo del vendedor hasta el tope del escalón (el de monto no lo iguala)
  select coalesce(sum(l.precio), 0), coalesce(sum(l.descuento + l.monto_gs), 0), max(l.base_minimo_gs),
         coalesce(sum(case when l.participa and l.pct > 0
                           then round(l.precio * least(l.pct, case when l.posicion >= 4 then public.pm_param('pm_aporte_4_pct', 15)
                                                                  when l.posicion = 3 then public.pm_param('pm_aporte_3_pct', 10)
                                                                  else public.pm_param('pm_aporte_2_pct', 5) end) / 100)
                           else 0 end), 0)
    into v_s, v_dv, v_base, v_req
  from public.lineas_promo(p_prendas, p_vendedor, p_comprador) l;

  v_b := v_s - v_dv;
  v_c := v_b * v_com / 100;
  v_min_pm := greatest(public.pm_param('pm_minimo_gs', 150000)::bigint,
                       coalesce((select multiplica_minimo_gs from public.vendedores where perfil_id = p_vendedor), 0));

  if v_req <= 0 then
    v_motivo := '';
  elsif not coalesce(v_plan.aporte_pasamanos, false) then
    v_motivo := 'plan';
  elsif public.pm_param('pm_activo', 1) = 0 then
    v_motivo := 'apagado';
  elsif coalesce(v_base, 0) < v_min_pm then
    v_motivo := 'minimo';
  else
    v_max_rent := (v_c / (1 + v_iva) - v_b * v_proc - v_costos - v_s * v_margen) / (1 - v_proc);
    if p_comprador is not null and v_comprador_tope > 0 then
      select coalesce(sum(monto_gs), 0) into v_comprador_usado from public.promo_consumos
      where comprador_id = p_comprador and estado <> 'liberado'
        and (creado_en at time zone 'America/Asuncion') >= date_trunc('month', now() at time zone 'America/Asuncion');
    end if;
    v_dmax := greatest(0, floor(least(
      v_req::numeric,
      v_s * v_tope,
      v_max_rent,
      public.pm_presupuesto_disponible()::numeric,
      case when v_comprador_tope > 0 then (v_comprador_tope - v_comprador_usado)::numeric else v_req::numeric end)))::bigint;
    v_motivo := case when v_max_rent <= 0 then 'margen'
                     when public.pm_presupuesto_disponible() <= 0 then 'presupuesto'
                     when v_dmax <= 0 then 'limite'
                     when v_dmax < v_req then 'parcial'
                     else 'ok' end;
    v_factor := case when v_req > 0 then v_dmax::numeric / v_req else 0 end;
  end if;

  return query
  select l.prenda_id, l.titulo, l.talle, l.foto, l.precio, l.pct, l.descuento, l.participa, l.posicion, l.minimo_gs, l.base_minimo_gs,
         case when x.pedido > 0 and v_factor > 0 then round(x.pedido * v_factor * 100.0 / nullif(l.precio, 0), 2) else 0 end,
         floor(x.pedido * v_factor)::bigint,
         v_motivo,
         v_com,
         null::bigint,
         l.monto_pct, l.monto_gs, l.monto_base_gs
  from public.lineas_promo(p_prendas, p_vendedor, p_comprador) l
  cross join lateral (
    select case when l.participa and l.pct > 0
                then round(l.precio * least(l.pct, case when l.posicion >= 4 then public.pm_param('pm_aporte_4_pct', 15)
                                                       when l.posicion = 3 then public.pm_param('pm_aporte_3_pct', 10)
                                                       else public.pm_param('pm_aporte_2_pct', 5) end) / 100)::bigint
                else 0 end as pedido
  ) x;
end;
$$;

revoke execute on function public.cotizar_tienda(uuid[], uuid, uuid) from public, anon, authenticated;

-- Carrito: mismas columnas que 0034 + las del monto al final
create function public.cotizar_carrito(p_prendas uuid[])
returns table (prenda_id uuid, vendedor_id uuid, precio bigint, pct numeric, descuento bigint,
               participa boolean, posicion int, minimo_gs bigint, base_minimo_gs bigint,
               pm_pct numeric, pm_gs bigint, pm_motivo text, pm_minimo_gs bigint,
               monto_pct numeric, monto_gs bigint, monto_base_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  select l.prenda_id, t.vendedor_id, l.precio, l.pct, l.descuento, l.participa, l.posicion, l.minimo_gs, l.base_minimo_gs,
         l.pm_pct, l.pm_gs, l.pm_motivo,
         case when coalesce((public.plan_de(t.vendedor_id)).aporte_pasamanos, false) and public.pm_param('pm_activo', 1) <> 0
                   and public.pm_param('pm_presupuesto_mensual_gs', 0) > 0
              then greatest(public.pm_param('pm_minimo_gs', 150000)::bigint, l.minimo_gs) end,
         l.monto_pct, l.monto_gs, l.monto_base_gs
  from (
    select distinct p.vendedor_id
    from public.prendas p
    where p.id = any (p_prendas)
  ) t
  cross join lateral public.cotizar_tienda(
    array(select p.id from public.prendas p
          where p.id = any (p_prendas) and p.vendedor_id = t.vendedor_id
            and p.estado = 'activa' and p.stock > 0
            and not public.publicacion_vencida(p.vendedor_id, p.publicada_en)
            and not public.vendedor_suspendido(p.vendedor_id)),
    t.vendedor_id, auth.uid()) l;
$$;

-- ── 3) Carrito guardado en la base ────────────────────────────
-- Un carrito "abierto" por persona. Se cierra como 'comprado' (crear_compra) o 'vaciado' (lo dejó en cero).
-- Abandonado = abierto con prendas y sin cambios hace más de pm_carrito_abandono_horas.
create table if not exists public.carritos (
  id uuid primary key default gen_random_uuid(),
  comprador_id uuid not null references public.perfiles (id) on delete cascade,
  prendas uuid[] not null default '{}',
  valor_gs bigint not null default 0,
  estado text not null default 'abierto' check (estado in ('abierto', 'comprado', 'vaciado')),
  compra_id uuid references public.compras (id) on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  cerrado_en timestamptz
);
create unique index if not exists carritos_un_abierto on public.carritos (comprador_id) where estado = 'abierto';
create index if not exists carritos_creado on public.carritos (creado_en);

alter table public.carritos enable row level security;
drop policy if exists carritos_propio on public.carritos;
create policy carritos_propio on public.carritos for select using (comprador_id = auth.uid() or public.es_admin());
grant select on public.carritos to authenticated;

insert into public.ajustes (clave, valor) values ('pm_carrito_abandono_horas', 24) on conflict (clave) do nothing;

create or replace function public.guardar_carrito(p_prendas uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[];
  v_valor bigint;
begin
  if v_uid is null then return; end if;
  v_ids := array(select distinct x from unnest(coalesce(p_prendas, '{}')) as x
                 where exists (select 1 from public.prendas p where p.id = x) limit 100);
  if cardinality(v_ids) = 0 then
    update public.carritos set estado = 'vaciado', cerrado_en = now(), actualizado_en = now()
    where comprador_id = v_uid and estado = 'abierto';
    return;
  end if;
  select coalesce(sum(precio_gs), 0) into v_valor from public.prendas where id = any (v_ids);
  update public.carritos
  set prendas = v_ids, valor_gs = v_valor,
      actualizado_en = case when prendas is distinct from v_ids then now() else actualizado_en end
  where comprador_id = v_uid and estado = 'abierto';
  if not found then
    insert into public.carritos (comprador_id, prendas, valor_gs) values (v_uid, v_ids, v_valor)
    on conflict do nothing;
  end if;
end;
$$;

-- Para recuperar el carrito en otro dispositivo
create or replace function public.mi_carrito()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select prendas from public.carritos where comprador_id = auth.uid() and estado = 'abierto'), '{}');
$$;

-- ── crear_compra: igual que 0034 + descuento por monto, detalle por prenda y cierre del carrito ──
create or replace function public.crear_compra(
  p_prendas uuid[],
  p_metodo_envio text,
  p_nombre text,
  p_telefono text,
  p_direccion jsonb,
  p_comprobante_path text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tarifa public.tarifas_envio%rowtype;
  v_compra uuid;
  v_pedido uuid;
  v_subtotal bigint := 0;
  v_envio_total bigint := 0;
  v_descuento bigint := 0;
  v_aporte_total bigint := 0;
  v_s bigint; v_desc bigint; v_monto bigint; v_neto bigint; v_dp bigint; v_com numeric; v_comision bigint; v_motivo text;
  v_no_disponibles int;
  v_depto text := coalesce(p_direccion ->> 'departamento', '');
  r record;
begin
  if v_uid is null then
    raise exception 'Tenés que iniciar sesión para comprar';
  end if;
  if p_prendas is null or array_length(p_prendas, 1) is null then
    raise exception 'El carrito está vacío';
  end if;
  p_prendas := array(select distinct x from unnest(p_prendas) as x);
  if p_comprobante_path is null or p_comprobante_path not like v_uid::text || '/%' then
    raise exception 'Falta el comprobante de la transferencia';
  end if;
  if coalesce(trim(p_telefono), '') = '' then
    raise exception 'Falta el número de celular';
  end if;

  select * into v_tarifa from public.tarifas_envio where codigo = p_metodo_envio and activo;
  if v_tarifa.codigo is null then
    raise exception 'Forma de entrega no válida';
  end if;

  perform 1 from public.prendas where id = any (p_prendas) for update;

  select count(*) into v_no_disponibles
  from unnest(p_prendas) as x(id)
  left join public.prendas p on p.id = x.id
  where p.id is null or p.estado <> 'activa' or p.stock < 1 or p.vendedor_id = v_uid
     or public.publicacion_vencida(p.vendedor_id, p.publicada_en)
     or public.vendedor_suspendido(p.vendedor_id);

  if v_no_disponibles > 0 then
    raise exception 'Alguna prenda del carrito ya no está disponible. Actualizá el carrito.';
  end if;

  if v_tarifa.mismo_departamento and exists (
    select 1 from public.prendas p join public.vendedores v on v.perfil_id = p.vendedor_id
    where p.id = any (p_prendas) and coalesce(v.departamento, '') <> v_depto
  ) then
    raise exception '% solo está disponible si el vendedor está en tu mismo departamento', v_tarifa.nombre;
  end if;

  -- Una compra a la vez toca el presupuesto de Pasamanos (evita gastar dos veces el mismo saldo)
  perform pg_advisory_xact_lock(hashtext('pasamanos_presupuesto_promos'));

  insert into public.compras (comprador_id, subtotal_gs, envio_gs, total_gs, metodo_envio,
                              nombre_contacto, telefono, direccion, comprobante_path)
  values (v_uid, 0, 0, 0, p_metodo_envio, coalesce(p_nombre, ''), trim(p_telefono),
          coalesce(p_direccion, '{}'::jsonb), p_comprobante_path)
  returning id into v_compra;

  for r in
    select distinct p.vendedor_id from public.prendas p where p.id = any (p_prendas)
  loop
    create temporary table if not exists _cotizacion35 (
      prenda_id uuid, titulo text, talle text, foto text, precio bigint, pct numeric, descuento bigint,
      pm_pct numeric, pm_gs bigint, pm_motivo text, comision_pct numeric, monto_pct numeric, monto_gs bigint
    ) on commit drop;
    delete from _cotizacion35;
    insert into _cotizacion35
    select c.prenda_id, c.titulo, c.talle, c.foto, c.precio, c.pct, c.descuento, c.pm_pct, c.pm_gs, c.pm_motivo, c.comision_pct,
           c.monto_pct, c.monto_gs
    from public.cotizar_tienda(p_prendas, r.vendedor_id, v_uid) c;

    select coalesce(sum(precio), 0), coalesce(sum(descuento + monto_gs), 0), coalesce(sum(monto_gs), 0),
           coalesce(sum(pm_gs), 0), max(comision_pct), max(pm_motivo)
      into v_s, v_desc, v_monto, v_dp, v_com, v_motivo
    from _cotizacion35;
    v_neto := v_s - v_desc;                         -- B: base de la comisión y de lo que cobra el vendedor
    v_comision := round(v_neto * v_com / 100);

    insert into public.pedidos (compra_id, vendedor_id, subtotal_gs, descuento_gs, envio_gs, comision_gs, metodo_envio,
                                ciudad_destino, departamento_destino, aporte_pasamanos_gs, comision_pct, margen_gs, descuento_monto_gs)
    values (v_compra, r.vendedor_id, v_neto, v_desc, v_tarifa.precio_gs, v_comision,
            p_metodo_envio, coalesce(p_direccion ->> 'ciudad', ''), v_depto, v_dp, v_com,
            round(v_comision / (1 + public.pm_param('pm_iva_pct', 10) / 100)
                  - (v_neto - v_dp) * public.pm_param('pm_procesamiento_pct', 0) / 100
                  - v_dp - public.pm_param('pm_costos_gs', 2500)),
            v_monto)
    returning id into v_pedido;

    insert into public.pedido_items (pedido_id, prenda_id, titulo, talle, foto, precio_gs, descuento_pct, descuento_gs,
                                     aporte_pasamanos_pct, aporte_pasamanos_gs, descuento_monto_pct, descuento_monto_gs,
                                     precio_lista_gs, descuento_individual_pct)
    select v_pedido, c.prenda_id, c.titulo, c.talle, c.foto, c.precio, c.pct, c.descuento, c.pm_pct, c.pm_gs, c.monto_pct, c.monto_gs,
           case when p.descuento_activo and p.descuento_pct > 0 then p.precio_lista_gs end,
           case when p.descuento_activo and p.descuento_pct > 0 then p.descuento_pct else 0 end
    from _cotizacion35 c join public.prendas p on p.id = c.prenda_id;

    if v_dp > 0 then
      insert into public.promo_consumos (pedido_id, compra_id, vendedor_id, comprador_id, monto_gs)
      values (v_pedido, v_compra, r.vendedor_id, v_uid, v_dp);
    elsif v_motivo = 'margen' then
      insert into public.alertas_promocion (tipo, vendedor_id, compra_id, detalle)
      values ('sin_margen', r.vendedor_id, v_compra, jsonb_build_object('subtotal_gs', v_s, 'descuento_vendedor_gs', v_desc, 'comision_gs', v_comision));
    elsif v_motivo = 'presupuesto' then
      insert into public.alertas_promocion (tipo, vendedor_id, compra_id, detalle)
      values ('presupuesto_agotado', r.vendedor_id, v_compra, jsonb_build_object('subtotal_gs', v_s));
    end if;

    v_subtotal := v_subtotal + v_neto - v_dp;       -- lo que paga el comprador por las prendas
    v_descuento := v_descuento + v_desc + v_dp;
    v_aporte_total := v_aporte_total + v_dp;
    v_envio_total := v_envio_total + v_tarifa.precio_gs;
  end loop;

  update public.compras
  set subtotal_gs = v_subtotal, descuento_gs = v_descuento, aporte_pasamanos_gs = v_aporte_total,
      envio_gs = v_envio_total, total_gs = v_subtotal + v_envio_total
  where id = v_compra;

  update public.ofertas
  set estado = 'comprada', compra_id = v_compra
  where comprador_id = v_uid and prenda_id = any (p_prendas)
    and estado = 'aceptada' and vence_en > now();

  -- El carrito se convirtió en compra
  update public.carritos
  set estado = 'comprado', compra_id = v_compra, cerrado_en = now(), actualizado_en = now()
  where comprador_id = v_uid and estado = 'abierto';

  perform set_config('app.sistema', 'si', true);
  perform set_config('app.motivo_stock', 'venta', true);
  update public.prendas
  set stock = stock - 1,
      estado = case when stock - 1 = 0 then 'reservada' else estado end
  where id = any (p_prendas);
  perform set_config('app.motivo_stock', '', true);

  return v_compra;
end;
$$;

-- ── 4) Reporte de promociones (Admin → Reportes) ──────────────
-- Venta = pedido con el pago aprobado y no cancelado. Fechas: desde inclusive, hasta exclusive.
create or replace function public.admin_reporte_promos(p_desde timestamptz, p_hasta timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_iva numeric := public.pm_param('pm_iva_pct', 10) / 100;
  v_proc numeric := public.pm_param('pm_procesamiento_pct', 0) / 100;
  v_costos numeric := public.pm_param('pm_costos_gs', 2500);
  v_horas numeric := greatest(public.pm_param('pm_carrito_abandono_horas', 24), 1);
  v jsonb;
begin
  if not public.es_admin() then raise exception 'Solo el admin puede ver los reportes'; end if;

  with ped as (
    select p.id, p.compra_id, c.comprador_id,
           p.subtotal_gs + p.descuento_gs as s,                 -- precios vigentes
           p.descuento_gs as dv,
           p.descuento_monto_gs as dm,
           p.aporte_pasamanos_gs as dp,
           p.subtotal_gs - p.aporte_pasamanos_gs as pagado,
           p.comision_gs as comision,
           round(p.comision_gs / (1 + v_iva)) as comision_neta,
           round((p.subtotal_gs - p.aporte_pasamanos_gs) * v_proc) as procesamiento,
           coalesce(p.margen_gs, round(p.comision_gs / (1 + v_iva) - (p.subtotal_gs - p.aporte_pasamanos_gs) * v_proc
                                       - p.aporte_pasamanos_gs - v_costos)) as margen,
           (select count(*) from public.pedido_items i where i.pedido_id = p.id) as prendas,
           exists (select 1 from public.pedido_items i where i.pedido_id = p.id and i.descuento_individual_pct > 0) as usa_individual,
           exists (select 1 from public.pedido_items i where i.pedido_id = p.id and i.descuento_gs > 0) as usa_progresivo
    from public.pedidos p
    join public.compras c on c.id = p.compra_id
    where p.creado_en >= p_desde and p.creado_en < p_hasta
      and p.estado not in ('pago_en_revision', 'cancelado')
  ), ped2 as (
    select ped.*, (dv > 0 or dp > 0 or usa_individual) as con_descuento from ped
  ), resumen as (
    select count(*) as pedidos,
           count(distinct compra_id) as compras,
           count(distinct comprador_id) as compradores,
           coalesce(sum(pagado), 0) as ventas,
           coalesce(sum(s), 0) as bruto,
           coalesce(sum(dv), 0) as dv,
           coalesce(sum(dm), 0) as dm,
           coalesce(sum(dp), 0) as dp,
           coalesce(sum(comision), 0) as comision,
           coalesce(sum(comision_neta), 0) as comision_neta,
           coalesce(sum(procesamiento), 0) as procesamiento,
           coalesce(sum(margen), 0) as margen,
           coalesce(sum(prendas), 0) as prendas,
           count(*) filter (where con_descuento) as con_desc,
           count(*) filter (where not con_descuento) as sin_desc,
           coalesce(round(avg(pagado) filter (where con_descuento)), 0) as ticket_con,
           coalesce(round(avg(pagado) filter (where not con_descuento)), 0) as ticket_sin,
           coalesce(round(avg(prendas) filter (where con_descuento), 2), 0) as prendas_con,
           coalesce(round(avg(prendas) filter (where not con_descuento), 2), 0) as prendas_sin
    from ped2
  ), promos as (
    select x.promo, count(*) as pedidos, coalesce(sum(x.pagado), 0) as ventas, coalesce(round(avg(x.pagado)), 0) as ticket,
           coalesce(round(avg(x.prendas), 2), 0) as prendas, coalesce(sum(x.dv), 0) as dv, coalesce(sum(x.dp), 0) as dp,
           coalesce(sum(x.comision), 0) as comision, coalesce(sum(x.margen), 0) as margen
    from (
      select 'individual' as promo, ped2.* from ped2 where usa_individual
      union all select 'progresivo', ped2.* from ped2 where usa_progresivo
      union all select 'monto', ped2.* from ped2 where dm > 0
      union all select 'aporte', ped2.* from ped2 where dp > 0
      union all select 'sin_descuento', ped2.* from ped2 where not con_descuento
    ) x
    group by x.promo
  ), car as (
    select count(*) as creados,
           count(*) filter (where estado = 'comprado') as comprados,
           count(*) filter (where estado = 'vaciado') as vaciados,
           count(*) filter (where estado = 'abierto' and actualizado_en < now() - make_interval(hours => v_horas::int)) as abandonados,
           count(*) filter (where estado = 'abierto' and actualizado_en >= now() - make_interval(hours => v_horas::int)) as activos,
           coalesce(sum(valor_gs) filter (where estado = 'abierto' and actualizado_en < now() - make_interval(hours => v_horas::int)), 0) as valor_abandonado
    from public.carritos
    where creado_en >= p_desde and creado_en < p_hasta
  ), rec as (
    -- Compradores del período que ya tenían otra compra (aprobada) antes o en el período
    select count(*) filter (where n >= 2) as recurrentes, count(*) as total
    from (
      select b.comprador_id, (
        select count(distinct c2.id) from public.compras c2
        join public.pedidos p2 on p2.compra_id = c2.id and p2.estado not in ('pago_en_revision', 'cancelado')
        where c2.comprador_id = b.comprador_id and c2.creado_en < p_hasta) as n
      from (select distinct comprador_id from ped2) b
    ) z
  )
  select jsonb_build_object(
    'resumen', (select to_jsonb(resumen) from resumen),
    'promos', coalesce((select jsonb_agg(to_jsonb(promos)) from promos), '[]'::jsonb),
    'carritos', (select to_jsonb(car) from car),
    'recurrentes', (select to_jsonb(rec) from rec),
    'abandono_horas', v_horas
  ) into v;
  return v;
end;
$$;

grant execute on function public.monto_tiendas(uuid[]) to anon, authenticated;
grant execute on function public.cotizar_carrito(uuid[]) to anon, authenticated;
grant execute on function public.guardar_carrito(uuid[]) to authenticated;
grant execute on function public.mi_carrito() to authenticated;
grant execute on function public.crear_compra(uuid[], text, text, text, jsonb, text) to authenticated;
grant execute on function public.admin_reporte_promos(timestamptz, timestamptz) to authenticated;

select set_config('app.sistema', '', false);
