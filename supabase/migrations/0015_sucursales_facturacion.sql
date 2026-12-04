-- Pasamanos · Fase 4 de "Pasamanos Negocios": sucursales y facturación
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0011, 0012 y 0014 antes.
--
-- 1) Sucursales: además de la casa central, cada comercio puede cargar sucursales (cantidad según el plan).
--    Cada sucursal tiene su stock y su caja. El stock de la casa central es el total del producto
--    menos lo que está en las sucursales, así las ventas online y los ajustes de siempre siguen igual.
--    Se puede pasar mercadería de un lugar a otro.
-- 2) Facturación: datos fiscales del comercio (razón social, RUC), talonarios con su timbrado
--    (preimpreso o autoimpresor; establecimiento y punto de expedición por sucursal), numeración
--    automática 001-001-0000001, factura con IVA 10% incluido, anulación y libro de ventas.
--    La factura electrónica (SIFEN) no está acá: necesita certificado digital y conexión con la DNIT.

select set_config('app.sistema', 'si', false);

-- ─────────────────────────────────────────────────────────────
-- 0. Planes: cantidad de sucursales y facturación
-- ─────────────────────────────────────────────────────────────
alter table public.planes
  add column if not exists max_sucursales int not null default 0 check (max_sucursales >= 0),  -- además de la casa central
  add column if not exists facturacion boolean not null default false;

update public.planes set max_sucursales = 3, facturacion = true
where codigo in ('pro', 'business') and not exists (select 1 from public.ajustes where clave = 'sucursales_configurado');
insert into public.ajustes (clave, valor) values ('sucursales_configurado', 1) on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- 1. Sucursales y stock por sucursal
-- ─────────────────────────────────────────────────────────────
create table if not exists public.sucursales (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  nombre text not null check (char_length(trim(nombre)) between 1 and 60),
  direccion text not null default '' check (char_length(direccion) <= 200),
  ciudad text not null default '' check (char_length(ciudad) <= 60),
  telefono text not null default '' check (char_length(telefono) <= 30),
  activa boolean not null default true,
  creado_en timestamptz not null default now()
);
create index if not exists sucursales_vendedor_idx on public.sucursales (vendedor_id);

alter table public.sucursales enable row level security;
drop policy if exists sucursales_dueno on public.sucursales;
create policy sucursales_dueno on public.sucursales for select using (vendedor_id = auth.uid() or public.es_admin());

-- Nombre de la casa central (por defecto "Casa central")
alter table public.vendedores add column if not exists nombre_casa_central text not null default 'Casa central';

create table if not exists public.stock_sucursales (
  prenda_id uuid not null references public.prendas (id) on delete cascade,
  sucursal_id uuid not null references public.sucursales (id) on delete cascade,
  cantidad int not null default 0 check (cantidad >= 0),
  primary key (prenda_id, sucursal_id)
);
create index if not exists stock_sucursales_sucursal_idx on public.stock_sucursales (sucursal_id);

alter table public.stock_sucursales enable row level security;
drop policy if exists stock_sucursales_dueno on public.stock_sucursales;
create policy stock_sucursales_dueno on public.stock_sucursales for select using (
  exists (select 1 from public.sucursales s where s.id = sucursal_id and (s.vendedor_id = auth.uid() or public.es_admin()))
);

-- Si el total de un producto baja (venta online, ajuste) por debajo de lo repartido en sucursales,
-- se descuenta de las sucursales (la que más tiene primero), para que nunca haya stock "fantasma".
create or replace function public.recortar_stock_sucursales()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exceso int;
  r record;
begin
  if new.stock >= old.stock then return new; end if;
  select coalesce(sum(cantidad), 0) - new.stock into v_exceso from public.stock_sucursales where prenda_id = new.id;
  if v_exceso <= 0 then return new; end if;
  for r in select sucursal_id, cantidad from public.stock_sucursales where prenda_id = new.id and cantidad > 0 order by cantidad desc loop
    exit when v_exceso <= 0;
    update public.stock_sucursales set cantidad = cantidad - least(r.cantidad, v_exceso)
    where prenda_id = new.id and sucursal_id = r.sucursal_id;
    v_exceso := v_exceso - least(r.cantidad, v_exceso);
  end loop;
  return new;
end;
$$;
drop trigger if exists prendas_recortar_sucursales on public.prendas;
create trigger prendas_recortar_sucursales after update of stock on public.prendas
for each row execute function public.recortar_stock_sucursales();

-- Stock disponible de un producto en una sucursal (null = casa central)
create or replace function public.stock_en(p_prenda uuid, p_sucursal uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select case when p_sucursal is null
    then (select p.stock from public.prendas p where p.id = p_prenda)
         - coalesce((select sum(cantidad) from public.stock_sucursales where prenda_id = p_prenda), 0)
    else coalesce((select cantidad from public.stock_sucursales where prenda_id = p_prenda and sucursal_id = p_sucursal), 0)
  end::int;
$$;

create or replace function public.guardar_sucursal(p_id uuid, p_nombre text, p_direccion text, p_ciudad text, p_telefono text, p_activa boolean default true)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_max int := coalesce((public.plan_de(v_uid)).max_sucursales, 0);
  v_id uuid;
begin
  if v_uid is null or not exists (select 1 from public.vendedores where perfil_id = v_uid) then
    raise exception 'Primero registrá tu tienda';
  end if;
  if p_id is null then
    if (select count(*) from public.sucursales where vendedor_id = v_uid and activa) >= v_max then
      raise exception 'Tu plan permite % sucursal(es) además de la casa central', v_max;
    end if;
    insert into public.sucursales (vendedor_id, nombre, direccion, ciudad, telefono)
    values (v_uid, trim(p_nombre), coalesce(trim(p_direccion), ''), coalesce(trim(p_ciudad), ''), coalesce(trim(p_telefono), ''))
    returning id into v_id;
  else
    if not exists (select 1 from public.sucursales where id = p_id and vendedor_id = v_uid) then
      raise exception 'Sucursal no encontrada';
    end if;
    if coalesce(p_activa, true) and not (select activa from public.sucursales where id = p_id)
       and (select count(*) from public.sucursales where vendedor_id = v_uid and activa) >= v_max then
      raise exception 'Tu plan permite % sucursal(es) además de la casa central', v_max;
    end if;
    if not coalesce(p_activa, true) then
      if exists (select 1 from public.stock_sucursales where sucursal_id = p_id and cantidad > 0) then
        raise exception 'Antes de cerrar la sucursal pasá su mercadería a otro lugar';
      end if;
      if exists (select 1 from public.caja_turnos where sucursal_id = p_id and cerrada_en is null) then
        raise exception 'Antes de cerrar la sucursal cerrá su caja';
      end if;
    end if;
    update public.sucursales
    set nombre = trim(p_nombre), direccion = coalesce(trim(p_direccion), ''), ciudad = coalesce(trim(p_ciudad), ''),
        telefono = coalesce(trim(p_telefono), ''), activa = coalesce(p_activa, true)
    where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end;
$$;

-- Pasa unidades de un lugar a otro (null = casa central)
create or replace function public.transferir_stock(p_prenda uuid, p_desde uuid, p_hacia uuid, p_cantidad int)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if coalesce(p_cantidad, 0) <= 0 then raise exception 'La cantidad tiene que ser mayor a cero'; end if;
  if p_desde is not distinct from p_hacia then raise exception 'Elegí dos lugares distintos'; end if;
  perform 1 from public.prendas where id = p_prenda and vendedor_id = v_uid for update;
  if not found then raise exception 'Producto no encontrado'; end if;
  if (p_desde is not null and not exists (select 1 from public.sucursales where id = p_desde and vendedor_id = v_uid))
     or (p_hacia is not null and not exists (select 1 from public.sucursales where id = p_hacia and vendedor_id = v_uid and activa)) then
    raise exception 'Sucursal no encontrada';
  end if;
  if public.stock_en(p_prenda, p_desde) < p_cantidad then
    raise exception 'No hay stock suficiente: quedan %', public.stock_en(p_prenda, p_desde);
  end if;
  if p_desde is not null then
    update public.stock_sucursales set cantidad = cantidad - p_cantidad where prenda_id = p_prenda and sucursal_id = p_desde;
  end if;
  if p_hacia is not null then
    insert into public.stock_sucursales (prenda_id, sucursal_id, cantidad) values (p_prenda, p_hacia, p_cantidad)
    on conflict (prenda_id, sucursal_id) do update set cantidad = public.stock_sucursales.cantidad + excluded.cantidad;
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2. Caja y ventas por sucursal
-- ─────────────────────────────────────────────────────────────
alter table public.caja_turnos add column if not exists sucursal_id uuid references public.sucursales (id) on delete set null;
alter table public.ventas_locales add column if not exists sucursal_id uuid references public.sucursales (id) on delete set null;
create index if not exists ventas_locales_sucursal_idx on public.ventas_locales (sucursal_id, creado_en desc);

-- Una caja abierta por sucursal (antes: una por vendedor)
drop index if exists public.caja_turnos_una_abierta;
create unique index if not exists caja_turnos_una_abierta_sucursal on public.caja_turnos
  (vendedor_id, coalesce(sucursal_id, '00000000-0000-0000-0000-000000000000'::uuid)) where cerrada_en is null;

drop function if exists public.registrar_venta_local(jsonb, text, uuid, bigint, text, text);
create or replace function public.registrar_venta_local(
  p_items jsonb,
  p_medio_pago text,
  p_cliente uuid default null,
  p_descuento_gs bigint default 0,
  p_canal text default 'local',
  p_nota text default '',
  p_sucursal uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_turno uuid;
  v_venta uuid;
  v_subtotal bigint := 0;
  v_disp int;
  r record;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if not public.tiene_punto_venta(v_uid) then
    raise exception 'El punto de venta es parte del plan Premium';
  end if;
  if p_sucursal is not null and not exists (select 1 from public.sucursales where id = p_sucursal and vendedor_id = v_uid and activa) then
    raise exception 'Sucursal no encontrada';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agregá al menos un producto';
  end if;
  if p_medio_pago not in ('efectivo', 'transferencia', 'tarjeta', 'qr', 'otro') then
    raise exception 'Medio de pago no válido';
  end if;
  if p_cliente is not null and not exists (select 1 from public.clientes where id = p_cliente and vendedor_id = v_uid) then
    raise exception 'Cliente no encontrado';
  end if;

  create temp table if not exists _items_venta (prenda_id uuid primary key, cantidad int, precio_gs bigint) on commit drop;
  truncate _items_venta;
  insert into _items_venta (prenda_id, cantidad, precio_gs)
  select (x ->> 'prenda_id')::uuid, sum((x ->> 'cantidad')::int), max((x ->> 'precio_gs')::bigint)
  from jsonb_array_elements(p_items) x
  group by (x ->> 'prenda_id')::uuid;

  if exists (select 1 from _items_venta where cantidad is null or cantidad <= 0 or precio_gs is null or precio_gs < 0) then
    raise exception 'Revisá las cantidades y los precios';
  end if;

  perform 1 from public.prendas where id in (select prenda_id from _items_venta) for update;

  for r in
    select i.*, p.titulo, p.stock, p.estado, p.vendedor_id
    from _items_venta i left join public.prendas p on p.id = i.prenda_id
  loop
    if r.vendedor_id is distinct from v_uid then raise exception 'Producto no encontrado'; end if;
    if r.estado not in ('activa', 'pausada') then
      raise exception '"%" no está disponible (%)', r.titulo, r.estado;
    end if;
    v_disp := public.stock_en(r.prenda_id, p_sucursal);
    if v_disp < r.cantidad then
      raise exception 'No hay stock suficiente de "%" en esta sucursal: quedan %', r.titulo, v_disp;
    end if;
    v_subtotal := v_subtotal + r.cantidad * r.precio_gs;
  end loop;

  if coalesce(p_descuento_gs, 0) < 0 or coalesce(p_descuento_gs, 0) > v_subtotal then
    raise exception 'El descuento no puede ser mayor que el total';
  end if;

  select id into v_turno from public.caja_turnos
  where vendedor_id = v_uid and cerrada_en is null and sucursal_id is not distinct from p_sucursal;

  insert into public.ventas_locales (vendedor_id, cliente_id, turno_id, sucursal_id, subtotal_gs, descuento_gs, total_gs, medio_pago, canal, nota)
  values (v_uid, p_cliente, v_turno, p_sucursal, v_subtotal, coalesce(p_descuento_gs, 0), v_subtotal - coalesce(p_descuento_gs, 0),
          p_medio_pago, coalesce(nullif(p_canal, ''), 'local'), left(coalesce(p_nota, ''), 300))
  returning id into v_venta;

  insert into public.ventas_locales_items (venta_id, prenda_id, titulo, talle, cantidad, precio_unit_gs, costo_unit_gs)
  select v_venta, p.id, p.titulo, p.talle, i.cantidad, i.precio_gs, inv.costo_gs
  from _items_venta i
  join public.prendas p on p.id = i.prenda_id
  left join public.inventario inv on inv.prenda_id = p.id;

  -- Primero sale de la sucursal, después del total
  if p_sucursal is not null then
    update public.stock_sucursales s set cantidad = s.cantidad - i.cantidad
    from _items_venta i where s.prenda_id = i.prenda_id and s.sucursal_id = p_sucursal;
  end if;

  perform set_config('app.sistema', 'si', true);
  perform set_config('app.motivo_stock', 'venta_local', true);
  update public.prendas p
  set stock = p.stock - i.cantidad,
      estado = case when p.stock - i.cantidad = 0 then 'vendida' else p.estado end
  from _items_venta i
  where p.id = i.prenda_id;
  perform set_config('app.motivo_stock', '', true);
  perform set_config('app.sistema', '', true);

  return v_venta;
end;
$$;

-- Anular: el stock vuelve a la sucursal donde se vendió (y la factura, si hay, queda anulada)
create or replace function public.anular_venta_local(p_venta uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v public.ventas_locales;
begin
  select * into v from public.ventas_locales where id = p_venta for update;
  if not found or (v.vendedor_id <> v_uid and not public.es_admin()) then raise exception 'Venta no encontrada'; end if;
  if v.anulada_en is not null then raise exception 'La venta ya estaba anulada'; end if;
  if v.creado_en < now() - interval '30 days' and not public.es_admin() then
    raise exception 'Solo se pueden anular ventas de los últimos 30 días';
  end if;

  update public.ventas_locales set anulada_en = now() where id = p_venta;
  update public.facturas set anulada_en = now(), motivo_anulacion = 'Venta anulada'
  where venta_id = p_venta and anulada_en is null;

  perform set_config('app.sistema', 'si', true);
  perform set_config('app.motivo_stock', 'devolucion', true);
  update public.prendas p
  set stock = p.stock + t.cantidad,
      estado = case when p.estado = 'vendida' then 'pausada' else p.estado end
  from (select prenda_id, sum(cantidad)::int as cantidad from public.ventas_locales_items
        where venta_id = p_venta and prenda_id is not null group by prenda_id) t
  where p.id = t.prenda_id and p.estado <> 'retirada';
  perform set_config('app.motivo_stock', '', true);
  perform set_config('app.sistema', '', true);

  if v.sucursal_id is not null and exists (select 1 from public.sucursales where id = v.sucursal_id and activa) then
    insert into public.stock_sucursales (prenda_id, sucursal_id, cantidad)
    select i.prenda_id, v.sucursal_id, sum(i.cantidad)::int
    from public.ventas_locales_items i
    join public.prendas p on p.id = i.prenda_id and p.estado <> 'retirada'
    where i.venta_id = p_venta
    group by i.prenda_id
    on conflict (prenda_id, sucursal_id) do update set cantidad = public.stock_sucursales.cantidad + excluded.cantidad;
  end if;
end;
$$;

drop function if exists public.abrir_caja(bigint);
create or replace function public.abrir_caja(p_monto_inicial_gs bigint, p_sucursal uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if not public.tiene_punto_venta(v_uid) then raise exception 'La caja es parte del plan Premium'; end if;
  if p_sucursal is not null and not exists (select 1 from public.sucursales where id = p_sucursal and vendedor_id = v_uid and activa) then
    raise exception 'Sucursal no encontrada';
  end if;
  if coalesce(p_monto_inicial_gs, 0) < 0 then raise exception 'El monto inicial no puede ser negativo'; end if;
  if exists (select 1 from public.caja_turnos where vendedor_id = v_uid and cerrada_en is null and sucursal_id is not distinct from p_sucursal) then
    raise exception 'Ya hay una caja abierta en esta sucursal';
  end if;
  insert into public.caja_turnos (vendedor_id, sucursal_id, monto_inicial_gs) values (v_uid, p_sucursal, coalesce(p_monto_inicial_gs, 0))
  returning id into v_id;
  return v_id;
end;
$$;

drop function if exists public.movimiento_caja(text, bigint, text);
create or replace function public.movimiento_caja(p_tipo text, p_monto_gs bigint, p_concepto text, p_sucursal uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_turno uuid;
begin
  select id into v_turno from public.caja_turnos
  where vendedor_id = v_uid and cerrada_en is null and sucursal_id is not distinct from p_sucursal;
  if v_turno is null then raise exception 'Primero abrí la caja'; end if;
  if p_tipo not in ('ingreso', 'egreso') then raise exception 'Tipo no válido'; end if;
  if coalesce(p_monto_gs, 0) <= 0 then raise exception 'El monto tiene que ser mayor a cero'; end if;
  insert into public.caja_movimientos (turno_id, vendedor_id, tipo, monto_gs, concepto)
  values (v_turno, v_uid, p_tipo, p_monto_gs, left(coalesce(trim(p_concepto), ''), 120));
end;
$$;

drop function if exists public.cerrar_caja(bigint, text);
create or replace function public.cerrar_caja(p_efectivo_contado_gs bigint, p_notas text, p_sucursal uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_turno uuid;
begin
  select id into v_turno from public.caja_turnos
  where vendedor_id = v_uid and cerrada_en is null and sucursal_id is not distinct from p_sucursal for update;
  if v_turno is null then raise exception 'No hay una caja abierta'; end if;
  if coalesce(p_efectivo_contado_gs, -1) < 0 then raise exception 'Escribí cuánto efectivo contaste'; end if;
  update public.caja_turnos
  set cerrada_en = now(),
      efectivo_esperado_gs = public.efectivo_esperado(v_turno),
      efectivo_contado_gs = p_efectivo_contado_gs,
      notas_cierre = left(coalesce(trim(p_notas), ''), 300)
  where id = v_turno;
  return v_turno;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 3. Facturación
-- ─────────────────────────────────────────────────────────────
create table if not exists public.datos_fiscales (
  vendedor_id uuid primary key references public.vendedores (perfil_id) on delete cascade,
  razon_social text not null check (char_length(trim(razon_social)) between 2 and 120),
  ruc text not null check (ruc ~ '^[0-9]{3,10}-[0-9]$'),
  nombre_fantasia text not null default '' check (char_length(nombre_fantasia) <= 80),
  actividad text not null default '' check (char_length(actividad) <= 120),
  direccion text not null default '' check (char_length(direccion) <= 200),
  telefono text not null default '' check (char_length(telefono) <= 30),
  email text not null default '' check (char_length(email) <= 120),
  actualizado_en timestamptz not null default now()
);
alter table public.datos_fiscales enable row level security;
drop policy if exists datos_fiscales_dueno on public.datos_fiscales;
create policy datos_fiscales_dueno on public.datos_fiscales for all
  using (vendedor_id = auth.uid() or public.es_admin()) with check (vendedor_id = auth.uid());

create table if not exists public.talonarios (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  sucursal_id uuid references public.sucursales (id) on delete set null,   -- null = casa central
  tipo text not null default 'preimpreso' check (tipo in ('preimpreso', 'autoimpresor')),
  timbrado text not null check (timbrado ~ '^[0-9]{8}$'),
  vigencia_desde date not null,
  vigencia_hasta date not null,
  establecimiento text not null default '001' check (establecimiento ~ '^[0-9]{3}$'),
  punto_expedicion text not null default '001' check (punto_expedicion ~ '^[0-9]{3}$'),
  numero_desde int not null default 1 check (numero_desde between 1 and 9999999),
  numero_hasta int not null default 9999999 check (numero_hasta between 1 and 9999999),
  proximo int not null default 1,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  check (vigencia_hasta >= vigencia_desde),
  check (numero_hasta >= numero_desde)
);
create index if not exists talonarios_vendedor_idx on public.talonarios (vendedor_id);
alter table public.talonarios enable row level security;
drop policy if exists talonarios_dueno on public.talonarios;
create policy talonarios_dueno on public.talonarios for select using (vendedor_id = auth.uid() or public.es_admin());

create table if not exists public.facturas (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  venta_id uuid references public.ventas_locales (id) on delete set null,
  talonario_id uuid references public.talonarios (id) on delete set null,
  sucursal_id uuid references public.sucursales (id) on delete set null,
  -- Copia de los datos al momento de emitir
  timbrado text not null,
  vigencia_desde date not null,
  vigencia_hasta date not null,
  establecimiento text not null,
  punto_expedicion text not null,
  numero int not null,
  numero_completo text generated always as (establecimiento || '-' || punto_expedicion || '-' || lpad(numero::text, 7, '0')) stored,
  emisor_razon_social text not null,
  emisor_ruc text not null,
  emisor_direccion text not null default '',
  emisor_telefono text not null default '',
  emisor_actividad text not null default '',
  cliente_razon_social text not null default 'SIN NOMBRE',
  cliente_ruc text not null default 'X',            -- X = sin RUC (consumidor final)
  cliente_direccion text not null default '',
  condicion text not null default 'contado' check (condicion in ('contado', 'credito')),
  gravada_10_gs bigint not null default 0,          -- montos con IVA incluido
  gravada_5_gs bigint not null default 0,
  exenta_gs bigint not null default 0,
  iva_10_gs bigint generated always as (round(gravada_10_gs / 11.0)::bigint) stored,
  iva_5_gs bigint generated always as (round(gravada_5_gs / 21.0)::bigint) stored,
  total_gs bigint generated always as (gravada_10_gs + gravada_5_gs + exenta_gs) stored,
  fecha date not null default (now() at time zone 'America/Asuncion')::date,
  anulada_en timestamptz,
  motivo_anulacion text,
  creado_en timestamptz not null default now(),
  unique (vendedor_id, timbrado, establecimiento, punto_expedicion, numero)
);
create unique index if not exists facturas_una_por_venta on public.facturas (venta_id) where venta_id is not null and anulada_en is null;
create index if not exists facturas_vendedor_idx on public.facturas (vendedor_id, fecha desc);
alter table public.facturas enable row level security;
drop policy if exists facturas_dueno on public.facturas;
create policy facturas_dueno on public.facturas for select using (vendedor_id = auth.uid() or public.es_admin());

create table if not exists public.facturas_items (
  id bigint generated always as identity primary key,
  factura_id uuid not null references public.facturas (id) on delete cascade,
  descripcion text not null,
  cantidad int not null check (cantidad > 0),
  precio_unit_gs bigint not null,
  iva int not null default 10 check (iva in (0, 5, 10)),
  total_gs bigint not null
);
alter table public.facturas_items enable row level security;
drop policy if exists facturas_items_dueno on public.facturas_items;
create policy facturas_items_dueno on public.facturas_items for select using (
  exists (select 1 from public.facturas f where f.id = factura_id and (f.vendedor_id = auth.uid() or public.es_admin()))
);

create or replace function public.tiene_facturacion(p_vendedor uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((public.plan_de(p_vendedor)).facturacion, false);
$$;

create or replace function public.guardar_talonario(
  p_id uuid, p_sucursal uuid, p_tipo text, p_timbrado text, p_vigencia_desde date, p_vigencia_hasta date,
  p_establecimiento text, p_punto text, p_numero_desde int, p_numero_hasta int, p_proximo int, p_activo boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if not public.tiene_facturacion(v_uid) then raise exception 'La facturación es parte del plan Premium'; end if;
  if p_sucursal is not null and not exists (select 1 from public.sucursales where id = p_sucursal and vendedor_id = v_uid) then
    raise exception 'Sucursal no encontrada';
  end if;
  if coalesce(p_proximo, 0) < coalesce(p_numero_desde, 1) or coalesce(p_proximo, 0) > coalesce(p_numero_hasta, 9999999) + 1 then
    raise exception 'El próximo número tiene que estar dentro del rango del talonario';
  end if;
  if p_id is null then
    insert into public.talonarios (vendedor_id, sucursal_id, tipo, timbrado, vigencia_desde, vigencia_hasta, establecimiento,
                                   punto_expedicion, numero_desde, numero_hasta, proximo, activo)
    values (v_uid, p_sucursal, p_tipo, trim(p_timbrado), p_vigencia_desde, p_vigencia_hasta, p_establecimiento, p_punto,
            p_numero_desde, p_numero_hasta, p_proximo, coalesce(p_activo, true))
    returning id into v_id;
  else
    update public.talonarios
    set sucursal_id = p_sucursal, tipo = p_tipo, timbrado = trim(p_timbrado), vigencia_desde = p_vigencia_desde,
        vigencia_hasta = p_vigencia_hasta, establecimiento = p_establecimiento, punto_expedicion = p_punto,
        numero_desde = p_numero_desde, numero_hasta = p_numero_hasta, proximo = p_proximo, activo = coalesce(p_activo, true)
    where id = p_id and vendedor_id = v_uid
    returning id into v_id;
    if v_id is null then raise exception 'Talonario no encontrado'; end if;
  end if;
  -- Un solo talonario activo por sucursal
  if coalesce(p_activo, true) then
    update public.talonarios set activo = false
    where vendedor_id = v_uid and id <> v_id and activo and sucursal_id is not distinct from p_sucursal;
  end if;
  return v_id;
end;
$$;

-- Emite la factura de una venta del punto de venta con el talonario activo de su sucursal
create or replace function public.emitir_factura(
  p_venta uuid,
  p_cliente_ruc text default '',
  p_cliente_razon_social text default '',
  p_cliente_direccion text default '',
  p_condicion text default 'contado'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v public.ventas_locales;
  df public.datos_fiscales;
  t public.talonarios;
  v_hoy date := (now() at time zone 'America/Asuncion')::date;
  v_id uuid;
  v_ruc text := upper(coalesce(nullif(trim(p_cliente_ruc), ''), 'X'));
  v_razon text := coalesce(nullif(trim(p_cliente_razon_social), ''), 'SIN NOMBRE');
  v_factor numeric;
begin
  if not public.tiene_facturacion(v_uid) then raise exception 'La facturación es parte del plan Premium'; end if;
  select * into v from public.ventas_locales where id = p_venta and vendedor_id = v_uid for update;
  if not found then raise exception 'Venta no encontrada'; end if;
  if v.anulada_en is not null then raise exception 'La venta está anulada'; end if;
  if exists (select 1 from public.facturas where venta_id = p_venta and anulada_en is null) then
    raise exception 'Esta venta ya tiene factura';
  end if;
  select * into df from public.datos_fiscales where vendedor_id = v_uid;
  if not found then raise exception 'Primero cargá tus datos fiscales (razón social y RUC)'; end if;
  if v_ruc <> 'X' and v_ruc !~ '^[0-9]{3,10}(-[0-9])?$' then raise exception 'El RUC o CI del cliente no es válido'; end if;
  if p_condicion not in ('contado', 'credito') then raise exception 'Condición no válida'; end if;

  select * into t from public.talonarios
  where vendedor_id = v_uid and activo and sucursal_id is not distinct from v.sucursal_id
  for update;
  if not found then raise exception 'No hay un talonario activo para esta sucursal'; end if;
  if v_hoy < t.vigencia_desde or v_hoy > t.vigencia_hasta then
    raise exception 'El timbrado % no está vigente (del % al %)', t.timbrado, t.vigencia_desde, t.vigencia_hasta;
  end if;
  if t.proximo > t.numero_hasta then raise exception 'Se terminaron los números del talonario: cargá uno nuevo'; end if;

  insert into public.facturas (vendedor_id, venta_id, talonario_id, sucursal_id, timbrado, vigencia_desde, vigencia_hasta,
    establecimiento, punto_expedicion, numero, emisor_razon_social, emisor_ruc, emisor_direccion, emisor_telefono, emisor_actividad,
    cliente_razon_social, cliente_ruc, cliente_direccion, condicion, gravada_10_gs, fecha)
  values (v_uid, p_venta, t.id, v.sucursal_id, t.timbrado, t.vigencia_desde, t.vigencia_hasta, t.establecimiento, t.punto_expedicion,
    t.proximo, df.razon_social, df.ruc, df.direccion, df.telefono, df.actividad,
    left(v_razon, 120), left(v_ruc, 20), left(coalesce(trim(p_cliente_direccion), ''), 200), p_condicion, v.total_gs, v_hoy)
  returning id into v_id;

  -- Ítems: el descuento se reparte en proporción para que la suma dé el total de la venta
  v_factor := case when v.subtotal_gs > 0 then v.total_gs::numeric / v.subtotal_gs else 1 end;
  insert into public.facturas_items (factura_id, descripcion, cantidad, precio_unit_gs, iva, total_gs)
  select v_id, i.titulo || case when i.talle <> '' then ' (' || i.talle || ')' else '' end,
         i.cantidad, round(i.precio_unit_gs * v_factor)::bigint, 10, round(i.precio_unit_gs * i.cantidad * v_factor)::bigint
  from public.ventas_locales_items i where i.venta_id = p_venta;
  -- Ajuste de redondeo en el primer ítem
  update public.facturas_items fi set total_gs = fi.total_gs + (v.total_gs - (select sum(total_gs) from public.facturas_items where factura_id = v_id))
  where fi.id = (select min(id) from public.facturas_items where factura_id = v_id);

  update public.talonarios set proximo = proximo + 1 where id = t.id;
  return v_id;
end;
$$;

create or replace function public.anular_factura(p_factura uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo de la anulación'; end if;
  update public.facturas set anulada_en = now(), motivo_anulacion = left(trim(p_motivo), 200)
  where id = p_factura and vendedor_id = auth.uid() and anulada_en is null;
  if not found then raise exception 'Factura no encontrada o ya anulada'; end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Permisos para la API
-- ─────────────────────────────────────────────────────────────
grant select on public.sucursales, public.stock_sucursales, public.talonarios, public.facturas, public.facturas_items to authenticated;
grant select, insert, update on public.datos_fiscales to authenticated;
grant select on public.planes to anon, authenticated;

revoke execute on function public.recortar_stock_sucursales() from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.stock_en(uuid, uuid)',
    'public.guardar_sucursal(uuid, text, text, text, text, boolean)',
    'public.transferir_stock(uuid, uuid, uuid, int)',
    'public.registrar_venta_local(jsonb, text, uuid, bigint, text, text, uuid)',
    'public.anular_venta_local(uuid)',
    'public.abrir_caja(bigint, uuid)',
    'public.movimiento_caja(text, bigint, text, uuid)',
    'public.cerrar_caja(bigint, text, uuid)',
    'public.tiene_facturacion(uuid)',
    'public.guardar_talonario(uuid, uuid, text, text, date, date, text, text, int, int, int, boolean)',
    'public.emitir_factura(uuid, text, text, text, text)',
    'public.anular_factura(uuid, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

select set_config('app.sistema', '', false);
