-- ─────────────────────────────────────────────────────────────
-- 0034 · Pasamanos Multiplica, tanda 2: aporte de Pasamanos + motor de rentabilidad + presupuesto
--        (spec "Nuevo sistema de descuentos" §5, §6, §9, §10, §15; decisiones de Riccardo 2026-12-11)
--
-- • Pasamanos iguala el descuento progresivo del vendedor, por escalón, hasta un tope (2ª 5%, 3ª 10%, 4ª+ 15%),
--   solo para los planes con planes.aporte_pasamanos (de fábrica: Ocasional).
-- • Condiciones: promoción del aporte encendida, prendas participantes de la tienda que suman al menos
--   el mínimo (Gs. 150.000, o el del vendedor si es mayor), y presupuesto disponible.
-- • Motor de rentabilidad (todo configurable en ajustes, Admin → Promociones):
--     S = subtotal de la tienda (precios vigentes) · Dv = descuento del vendedor · B = S − Dv
--     C = B × comisión · P = B − Dp
--     Dp máximo = máx(0, mín(pedido, tope % de S, (C/(1+IVA) − B×proc − costos − S×margen)/(1−proc),
--                            presupuesto disponible, límite del comprador))
--   Si el pedido supera el máximo se reduce en proporción en cada prenda. El descuento del vendedor no cambia.
--   Si aun sin aporte no llega al margen, no hay aporte y queda una alerta para el admin.
-- • Liquidación: la comisión se calcula sobre B (antes del aporte de Pasamanos); el vendedor cobra B − C.
--   pedidos.subtotal_gs sigue siendo B; el comprador paga B − Dp (pedidos.aporte_pasamanos_gs).
-- • Presupuesto: mensual (arranca en Gs. 0 = sin aporte), y opcionales diario y semanal (0 = sin límite extra).
--   Se reserva al crear la compra, se confirma al aprobar el pago y se libera si el pedido se cancela.
--
-- Va después de 0033. Ejecutar en Supabase: SQL Editor > New query > "Run". Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

select set_config('app.sistema', 'si', false);

-- ── Parámetros ────────────────────────────────────────────────
insert into public.ajustes (clave, valor) values
  ('pm_activo', 1),                  -- interruptor inmediato del aporte de Pasamanos
  ('pm_aporte_2_pct', 5),            -- aporte máximo de Pasamanos por escalón
  ('pm_aporte_3_pct', 10),
  ('pm_aporte_4_pct', 15),
  ('pm_minimo_gs', 150000),          -- compra mínima de la tienda para que Pasamanos aporte
  ('pm_tope_pedido_pct', 7),         -- aporte máximo: % del subtotal de la tienda
  ('pm_margen_min_pct', 5),          -- margen mínimo de contribución: % del subtotal
  ('pm_procesamiento_pct', 0),       -- costo de cobro (0 con transferencia; subir con Pagopar)
  ('pm_iva_pct', 10),                -- IVA incluido en la comisión
  ('pm_costos_gs', 2500),            -- otros costos variables por pedido
  ('pm_presupuesto_mensual_gs', 0),  -- 0 = Pasamanos no aporta
  ('pm_presupuesto_semanal_gs', 0),  -- 0 = sin límite semanal
  ('pm_presupuesto_diario_gs', 0),   -- 0 = sin límite diario
  ('pm_tope_comprador_mes_gs', 0)    -- 0 = sin límite por comprador
on conflict (clave) do nothing;

create or replace function public.pm_param(p_clave text, p_defecto numeric)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select valor from public.ajustes where clave = p_clave), p_defecto);
$$;

alter table public.planes add column if not exists aporte_pasamanos boolean not null default false;
update public.planes set aporte_pasamanos = true where codigo = 'ninguno'
  and not exists (select 1 from public.ajustes where clave = 'pm_planes_iniciados');
insert into public.ajustes (clave, valor) values ('pm_planes_iniciados', 1) on conflict (clave) do nothing;

-- ── Registro: lo que se guarda de cada compra ────────────────
alter table public.pedidos add column if not exists aporte_pasamanos_gs bigint not null default 0;
alter table public.pedidos add column if not exists comision_pct numeric;
alter table public.pedidos add column if not exists margen_gs bigint;          -- contribución estimada de Pasamanos
alter table public.pedido_items add column if not exists aporte_pasamanos_pct numeric not null default 0;
alter table public.pedido_items add column if not exists aporte_pasamanos_gs bigint not null default 0;
alter table public.compras add column if not exists aporte_pasamanos_gs bigint not null default 0;

-- Consumo del presupuesto: reservado al comprar, confirmado al aprobar el pago, liberado si se cancela
create table if not exists public.promo_consumos (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null unique references public.pedidos (id) on delete cascade,
  compra_id uuid references public.compras (id) on delete cascade,
  vendedor_id uuid not null,
  comprador_id uuid not null,
  monto_gs bigint not null check (monto_gs >= 0),
  estado text not null default 'reservado' check (estado in ('reservado', 'confirmado', 'liberado')),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists promo_consumos_fecha_idx on public.promo_consumos (creado_en);
create index if not exists promo_consumos_comprador_idx on public.promo_consumos (comprador_id, creado_en);

-- Alertas para el admin (operación sin margen, presupuesto agotado…)
create table if not exists public.alertas_promocion (
  id uuid primary key default gen_random_uuid(),
  creado_en timestamptz not null default now(),
  tipo text not null,
  vendedor_id uuid,
  compra_id uuid,
  detalle jsonb not null default '{}'::jsonb
);
create index if not exists alertas_promocion_fecha_idx on public.alertas_promocion (creado_en desc);

alter table public.promo_consumos enable row level security;
alter table public.alertas_promocion enable row level security;
drop policy if exists promo_consumos_admin on public.promo_consumos;
create policy promo_consumos_admin on public.promo_consumos for select using (public.es_admin());
drop policy if exists alertas_promocion_admin on public.alertas_promocion;
create policy alertas_promocion_admin on public.alertas_promocion for select using (public.es_admin());
grant select on public.promo_consumos, public.alertas_promocion to authenticated;

-- ── Presupuesto disponible ahora (hora de Paraguay) ──────────
create or replace function public.pm_presupuesto_disponible()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  with p as (
    select public.pm_param('pm_presupuesto_mensual_gs', 0)::bigint as mes,
           public.pm_param('pm_presupuesto_semanal_gs', 0)::bigint as semana,
           public.pm_param('pm_presupuesto_diario_gs', 0)::bigint as dia,
           (now() at time zone 'America/Asuncion') as ahora
  ), u as (
    select
      coalesce(sum(c.monto_gs) filter (where (c.creado_en at time zone 'America/Asuncion') >= date_trunc('month', p.ahora)), 0) as mes,
      coalesce(sum(c.monto_gs) filter (where (c.creado_en at time zone 'America/Asuncion') >= date_trunc('week', p.ahora)), 0) as semana,
      coalesce(sum(c.monto_gs) filter (where (c.creado_en at time zone 'America/Asuncion') >= date_trunc('day', p.ahora)), 0) as dia
    from p left join public.promo_consumos c on c.estado <> 'liberado'
    group by p.ahora
  )
  select greatest(0, least(
    p.mes - u.mes,
    case when p.semana > 0 then p.semana - u.semana else p.mes - u.mes end,
    case when p.dia > 0 then p.dia - u.dia else p.mes - u.mes end))::bigint
  from p, u;
$$;

-- ── Cotización de una tienda: descuento del vendedor + aporte de Pasamanos ──
-- La usan el carrito (cotizar_carrito) y la compra (crear_compra): el mismo cálculo en los dos.
create or replace function public.cotizar_tienda(p_prendas uuid[], p_vendedor uuid, p_comprador uuid)
returns table (prenda_id uuid, titulo text, talle text, foto text, precio bigint, pct numeric, descuento bigint,
               participa boolean, posicion int, minimo_gs bigint, base_minimo_gs bigint,
               pm_pct numeric, pm_gs bigint, pm_motivo text, comision_pct numeric, margen_gs bigint)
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
  v_dp bigint;
begin
  v_plan := public.plan_de(p_vendedor);
  v_com := public.comision_vendedor(p_vendedor);

  -- Lo pedido a Pasamanos por prenda: iguala el % del vendedor hasta el tope del escalón
  select coalesce(sum(l.precio), 0), coalesce(sum(l.descuento), 0), max(l.base_minimo_gs),
         coalesce(sum(case when l.participa and l.pct > 0
                           then round(l.precio * least(l.pct, case when l.posicion >= 4 then public.pm_param('pm_aporte_4_pct', 15)
                                                                  when l.posicion = 3 then public.pm_param('pm_aporte_3_pct', 10)
                                                                  else public.pm_param('pm_aporte_2_pct', 5) end) / 100)
                           else 0 end), 0)
    into v_s, v_dv, v_base, v_req
  from public.lineas_descuento(p_prendas, p_vendedor, p_comprador) l;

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
         null::bigint
  from public.lineas_descuento(p_prendas, p_vendedor, p_comprador) l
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

-- Carrito: ahora con el aporte de Pasamanos (mismas columnas que 0033 + las nuevas al final)
drop function if exists public.cotizar_carrito(uuid[]);
create function public.cotizar_carrito(p_prendas uuid[])
returns table (prenda_id uuid, vendedor_id uuid, precio bigint, pct numeric, descuento bigint,
               participa boolean, posicion int, minimo_gs bigint, base_minimo_gs bigint,
               pm_pct numeric, pm_gs bigint, pm_motivo text, pm_minimo_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  select l.prenda_id, t.vendedor_id, l.precio, l.pct, l.descuento, l.participa, l.posicion, l.minimo_gs, l.base_minimo_gs,
         l.pm_pct, l.pm_gs, l.pm_motivo,
         case when coalesce((public.plan_de(t.vendedor_id)).aporte_pasamanos, false) and public.pm_param('pm_activo', 1) <> 0
                   and public.pm_param('pm_presupuesto_mensual_gs', 0) > 0
              then greatest(public.pm_param('pm_minimo_gs', 150000)::bigint, l.minimo_gs) end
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

-- Lo que Pasamanos ofrece hoy a una tienda (ficha y carrito: "hasta X% OFF")
create or replace function public.pm_oferta_tiendas(p_vendedores uuid[])
returns table (vendedor_id uuid, pm_2 numeric, pm_3 numeric, pm_4 numeric, pm_minimo_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  select v.perfil_id,
         least(public.descuento_posicion_pct(v.perfil_id, 2), public.pm_param('pm_aporte_2_pct', 5)),
         least(public.descuento_posicion_pct(v.perfil_id, 3), public.pm_param('pm_aporte_3_pct', 10)),
         least(public.descuento_posicion_pct(v.perfil_id, 4), public.pm_param('pm_aporte_4_pct', 15)),
         greatest(public.pm_param('pm_minimo_gs', 150000)::bigint, v.multiplica_minimo_gs)
  from public.vendedores v
  where v.perfil_id = any (p_vendedores)
    and coalesce((public.plan_de(v.perfil_id)).aporte_pasamanos, false)
    and public.pm_param('pm_activo', 1) <> 0
    and public.pm_presupuesto_disponible() > 0;
$$;

-- ── crear_compra: igual que 0031 + aporte de Pasamanos, reserva de presupuesto y registro ──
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
  v_s bigint; v_desc bigint; v_neto bigint; v_dp bigint; v_com numeric; v_comision bigint; v_motivo text;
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
    create temporary table if not exists _cotizacion (
      prenda_id uuid, titulo text, talle text, foto text, precio bigint, pct numeric, descuento bigint,
      pm_pct numeric, pm_gs bigint, pm_motivo text, comision_pct numeric
    ) on commit drop;
    delete from _cotizacion;
    insert into _cotizacion
    select c.prenda_id, c.titulo, c.talle, c.foto, c.precio, c.pct, c.descuento, c.pm_pct, c.pm_gs, c.pm_motivo, c.comision_pct
    from public.cotizar_tienda(p_prendas, r.vendedor_id, v_uid) c;

    select coalesce(sum(precio), 0), coalesce(sum(descuento), 0), coalesce(sum(pm_gs), 0), max(comision_pct), max(pm_motivo)
      into v_s, v_desc, v_dp, v_com, v_motivo
    from _cotizacion;
    v_neto := v_s - v_desc;                         -- B: base de la comisión y de lo que cobra el vendedor
    v_comision := round(v_neto * v_com / 100);

    insert into public.pedidos (compra_id, vendedor_id, subtotal_gs, descuento_gs, envio_gs, comision_gs, metodo_envio,
                                ciudad_destino, departamento_destino, aporte_pasamanos_gs, comision_pct, margen_gs)
    values (v_compra, r.vendedor_id, v_neto, v_desc, v_tarifa.precio_gs, v_comision,
            p_metodo_envio, coalesce(p_direccion ->> 'ciudad', ''), v_depto, v_dp, v_com,
            round(v_comision / (1 + public.pm_param('pm_iva_pct', 10) / 100)
                  - (v_neto - v_dp) * public.pm_param('pm_procesamiento_pct', 0) / 100
                  - v_dp - public.pm_param('pm_costos_gs', 2500)))
    returning id into v_pedido;

    insert into public.pedido_items (pedido_id, prenda_id, titulo, talle, foto, precio_gs, descuento_pct, descuento_gs,
                                     aporte_pasamanos_pct, aporte_pasamanos_gs)
    select v_pedido, prenda_id, titulo, talle, foto, precio, pct, descuento, pm_pct, pm_gs
    from _cotizacion;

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

-- Presupuesto: confirmado cuando el pedido sale de "pago en revisión"; liberado si se cancela
create or replace function public.promo_seguir_pedido()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado is distinct from old.estado then
    if new.estado = 'cancelado' then
      update public.promo_consumos set estado = 'liberado', actualizado_en = now() where pedido_id = new.id and estado <> 'liberado';
    elsif old.estado = 'pago_en_revision' then
      update public.promo_consumos set estado = 'confirmado', actualizado_en = now() where pedido_id = new.id and estado = 'reservado';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists pedidos_promo_seguir on public.pedidos;
create trigger pedidos_promo_seguir
  after update on public.pedidos
  for each row execute function public.promo_seguir_pedido();

-- Admin → Promociones: guardar un parámetro (solo claves pm_*)
create or replace function public.admin_guardar_pm(p_clave text, p_valor numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin puede cambiar esto'; end if;
  if p_clave not like 'pm\_%' or p_clave = 'pm_planes_iniciados' then raise exception 'Parámetro no válido'; end if;
  if p_valor is null or p_valor < 0 then raise exception 'El valor no puede ser negativo'; end if;
  if p_clave like '%\_pct' and p_valor > 100 then raise exception 'Un porcentaje va de 0 a 100'; end if;
  if p_clave = 'pm_procesamiento_pct' and p_valor >= 100 then raise exception 'Revisá el costo de cobro'; end if;
  insert into public.ajustes (clave, valor) values (p_clave, p_valor)
  on conflict (clave) do update set valor = excluded.valor;
end;
$$;

grant execute on function public.pm_param(text, numeric) to anon, authenticated;
grant execute on function public.pm_presupuesto_disponible() to anon, authenticated;
grant execute on function public.cotizar_carrito(uuid[]) to anon, authenticated;
grant execute on function public.pm_oferta_tiendas(uuid[]) to anon, authenticated;
grant execute on function public.crear_compra(uuid[], text, text, text, jsonb, text) to authenticated;
grant execute on function public.admin_guardar_pm(text, numeric) to authenticated;

select set_config('app.sistema', '', false);
