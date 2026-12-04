-- Pasamanos · Fase 2 de "Pasamanos Negocios": punto de venta, caja y clientes
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0011_planes_negocios.sql.
--
-- * Ventas en el local (o por Instagram/WhatsApp que cobra el propio vendedor): descuentan stock
--   y NO pagan comisión. Pasamanos no toca ese dinero: solo lo registra para el vendedor.
-- * Caja: turnos con monto inicial, ingresos/egresos manuales y cierre con arqueo
--   (lo esperado en efectivo contra lo contado).
-- * Clientes (CRM): ficha por cliente del vendedor, notas e historial de compras en el local.
-- * Qué planes lo tienen: columna planes.punto_venta (por defecto los tres planes pagos).

select set_config('app.sistema', 'si', false);

alter table public.planes add column if not exists punto_venta boolean not null default false;
update public.planes set punto_venta = true where codigo in ('emprende', 'pro', 'business') and not punto_venta
  and not exists (select 1 from public.ajustes where clave = 'punto_venta_configurado');
insert into public.ajustes (clave, valor) values ('punto_venta_configurado', 1) on conflict (clave) do nothing;

create or replace function public.tiene_punto_venta(p_vendedor uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((public.plan_de(p_vendedor)).punto_venta, false);
$$;

-- ─────────────────────────────────────────────────────────────
-- Clientes del vendedor (sus propios clientes, no los compradores de Pasamanos)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  nombre text not null check (char_length(trim(nombre)) between 1 and 80),
  telefono text not null default '' check (char_length(telefono) <= 30),
  ci_ruc text not null default '' check (char_length(ci_ruc) <= 20),
  email text not null default '' check (char_length(email) <= 120),
  ciudad text not null default '' check (char_length(ciudad) <= 60),
  notas text not null default '' check (char_length(notas) <= 1000),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists clientes_vendedor_idx on public.clientes (vendedor_id, nombre);

alter table public.clientes enable row level security;
drop policy if exists clientes_ver on public.clientes;
create policy clientes_ver on public.clientes for select using (vendedor_id = auth.uid() or public.es_admin());
drop policy if exists clientes_crear on public.clientes;
create policy clientes_crear on public.clientes for insert with check (vendedor_id = auth.uid() and public.tiene_punto_venta(auth.uid()));
drop policy if exists clientes_editar on public.clientes;
create policy clientes_editar on public.clientes for update using (vendedor_id = auth.uid()) with check (vendedor_id = auth.uid());
drop policy if exists clientes_borrar on public.clientes;
create policy clientes_borrar on public.clientes for delete using (vendedor_id = auth.uid());

-- ─────────────────────────────────────────────────────────────
-- Caja: turnos y movimientos manuales
-- ─────────────────────────────────────────────────────────────
create table if not exists public.caja_turnos (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  abierta_en timestamptz not null default now(),
  monto_inicial_gs bigint not null default 0 check (monto_inicial_gs >= 0),
  cerrada_en timestamptz,
  efectivo_esperado_gs bigint,
  efectivo_contado_gs bigint,
  notas_cierre text not null default ''
);
create index if not exists caja_turnos_vendedor_idx on public.caja_turnos (vendedor_id, abierta_en desc);
-- Una sola caja abierta por vendedor
create unique index if not exists caja_turnos_una_abierta on public.caja_turnos (vendedor_id) where cerrada_en is null;

create table if not exists public.caja_movimientos (
  id uuid primary key default gen_random_uuid(),
  turno_id uuid not null references public.caja_turnos (id) on delete cascade,
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  tipo text not null check (tipo in ('ingreso', 'egreso')),
  monto_gs bigint not null check (monto_gs > 0),
  concepto text not null default '' check (char_length(concepto) <= 120),
  creado_en timestamptz not null default now()
);
create index if not exists caja_movimientos_turno_idx on public.caja_movimientos (turno_id);

alter table public.caja_turnos enable row level security;
drop policy if exists caja_turnos_ver on public.caja_turnos;
create policy caja_turnos_ver on public.caja_turnos for select using (vendedor_id = auth.uid() or public.es_admin());
alter table public.caja_movimientos enable row level security;
drop policy if exists caja_movimientos_ver on public.caja_movimientos;
create policy caja_movimientos_ver on public.caja_movimientos for select using (vendedor_id = auth.uid() or public.es_admin());

-- ─────────────────────────────────────────────────────────────
-- Ventas en el local
-- ─────────────────────────────────────────────────────────────
create table if not exists public.ventas_locales (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  cliente_id uuid references public.clientes (id) on delete set null,
  turno_id uuid references public.caja_turnos (id) on delete set null,
  subtotal_gs bigint not null,
  descuento_gs bigint not null default 0 check (descuento_gs >= 0),
  total_gs bigint not null check (total_gs >= 0),
  medio_pago text not null check (medio_pago in ('efectivo', 'transferencia', 'tarjeta', 'qr', 'otro')),
  canal text not null default 'local' check (canal in ('local', 'instagram', 'whatsapp', 'otro')),
  nota text not null default '' check (char_length(nota) <= 300),
  anulada_en timestamptz,
  creado_en timestamptz not null default now()
);
create index if not exists ventas_locales_vendedor_idx on public.ventas_locales (vendedor_id, creado_en desc);
create index if not exists ventas_locales_cliente_idx on public.ventas_locales (cliente_id);
create index if not exists ventas_locales_turno_idx on public.ventas_locales (turno_id);

create table if not exists public.ventas_locales_items (
  id uuid primary key default gen_random_uuid(),
  venta_id uuid not null references public.ventas_locales (id) on delete cascade,
  prenda_id uuid references public.prendas (id) on delete set null,
  titulo text not null,
  talle text not null default '',
  cantidad int not null check (cantidad > 0),
  precio_unit_gs bigint not null check (precio_unit_gs >= 0),
  costo_unit_gs bigint
);
create index if not exists ventas_locales_items_venta_idx on public.ventas_locales_items (venta_id);

alter table public.ventas_locales enable row level security;
drop policy if exists ventas_locales_ver on public.ventas_locales;
create policy ventas_locales_ver on public.ventas_locales for select using (vendedor_id = auth.uid() or public.es_admin());
alter table public.ventas_locales_items enable row level security;
drop policy if exists ventas_locales_items_ver on public.ventas_locales_items;
create policy ventas_locales_items_ver on public.ventas_locales_items for select using (
  exists (select 1 from public.ventas_locales v where v.id = venta_id and (v.vendedor_id = auth.uid() or public.es_admin()))
);

-- Registra una venta. p_items: [{"prenda_id": "...", "cantidad": 2, "precio_gs": 50000}, ...]
create or replace function public.registrar_venta_local(
  p_items jsonb,
  p_medio_pago text,
  p_cliente uuid default null,
  p_descuento_gs bigint default 0,
  p_canal text default 'local',
  p_nota text default ''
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
  r record;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if not public.tiene_punto_venta(v_uid) then
    raise exception 'El punto de venta es parte de los planes pagos';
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

  -- Agrupa por producto (si se cargó dos veces) y bloquea las filas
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
    if r.stock < r.cantidad then
      raise exception 'No hay stock suficiente de "%": quedan %', r.titulo, r.stock;
    end if;
    v_subtotal := v_subtotal + r.cantidad * r.precio_gs;
  end loop;

  if coalesce(p_descuento_gs, 0) < 0 or coalesce(p_descuento_gs, 0) > v_subtotal then
    raise exception 'El descuento no puede ser mayor que el total';
  end if;

  select id into v_turno from public.caja_turnos where vendedor_id = v_uid and cerrada_en is null;

  insert into public.ventas_locales (vendedor_id, cliente_id, turno_id, subtotal_gs, descuento_gs, total_gs, medio_pago, canal, nota)
  values (v_uid, p_cliente, v_turno, v_subtotal, coalesce(p_descuento_gs, 0), v_subtotal - coalesce(p_descuento_gs, 0),
          p_medio_pago, coalesce(nullif(p_canal, ''), 'local'), left(coalesce(p_nota, ''), 300))
  returning id into v_venta;

  insert into public.ventas_locales_items (venta_id, prenda_id, titulo, talle, cantidad, precio_unit_gs, costo_unit_gs)
  select v_venta, p.id, p.titulo, p.talle, i.cantidad, i.precio_gs, inv.costo_gs
  from _items_venta i
  join public.prendas p on p.id = i.prenda_id
  left join public.inventario inv on inv.prenda_id = p.id;

  -- Descuenta stock (queda registrado como "venta en local"). Sin unidades, pasa a vendida.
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

-- Anula una venta: devuelve el stock. Solo ventas de los últimos 30 días.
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
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Funciones de caja
-- ─────────────────────────────────────────────────────────────
create or replace function public.abrir_caja(p_monto_inicial_gs bigint)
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
  if not public.tiene_punto_venta(v_uid) then raise exception 'La caja es parte de los planes pagos'; end if;
  if coalesce(p_monto_inicial_gs, 0) < 0 then raise exception 'El monto inicial no puede ser negativo'; end if;
  if exists (select 1 from public.caja_turnos where vendedor_id = v_uid and cerrada_en is null) then
    raise exception 'Ya tenés una caja abierta';
  end if;
  insert into public.caja_turnos (vendedor_id, monto_inicial_gs) values (v_uid, coalesce(p_monto_inicial_gs, 0))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.movimiento_caja(p_tipo text, p_monto_gs bigint, p_concepto text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_turno uuid;
begin
  select id into v_turno from public.caja_turnos where vendedor_id = v_uid and cerrada_en is null;
  if v_turno is null then raise exception 'Primero abrí la caja'; end if;
  if p_tipo not in ('ingreso', 'egreso') then raise exception 'Tipo no válido'; end if;
  if coalesce(p_monto_gs, 0) <= 0 then raise exception 'El monto tiene que ser mayor a cero'; end if;
  insert into public.caja_movimientos (turno_id, vendedor_id, tipo, monto_gs, concepto)
  values (v_turno, v_uid, p_tipo, p_monto_gs, left(coalesce(trim(p_concepto), ''), 120));
end;
$$;

-- Efectivo que debería haber en la caja de un turno
create or replace function public.efectivo_esperado(p_turno uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select t.monto_inicial_gs
    + coalesce((select sum(v.total_gs) from public.ventas_locales v
                where v.turno_id = t.id and v.medio_pago = 'efectivo' and v.anulada_en is null), 0)
    + coalesce((select sum(case when m.tipo = 'ingreso' then m.monto_gs else -m.monto_gs end)
                from public.caja_movimientos m where m.turno_id = t.id), 0)
  from public.caja_turnos t
  where t.id = p_turno and (t.vendedor_id = auth.uid() or public.es_admin());
$$;

create or replace function public.cerrar_caja(p_efectivo_contado_gs bigint, p_notas text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_turno uuid;
begin
  select id into v_turno from public.caja_turnos where vendedor_id = v_uid and cerrada_en is null for update;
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
-- Permisos para la API
-- ─────────────────────────────────────────────────────────────
grant select, insert, update, delete on public.clientes to authenticated;
grant select on public.caja_turnos, public.caja_movimientos, public.ventas_locales, public.ventas_locales_items to authenticated;

grant execute on function public.tiene_punto_venta(uuid) to authenticated;
revoke execute on function public.registrar_venta_local(jsonb, text, uuid, bigint, text, text) from public, anon;
revoke execute on function public.anular_venta_local(uuid) from public, anon;
revoke execute on function public.abrir_caja(bigint) from public, anon;
revoke execute on function public.movimiento_caja(text, bigint, text) from public, anon;
revoke execute on function public.efectivo_esperado(uuid) from public, anon;
revoke execute on function public.cerrar_caja(bigint, text) from public, anon;
grant execute on function public.registrar_venta_local(jsonb, text, uuid, bigint, text, text) to authenticated;
grant execute on function public.anular_venta_local(uuid) to authenticated;
grant execute on function public.abrir_caja(bigint) to authenticated;
grant execute on function public.movimiento_caja(text, bigint, text) to authenticated;
grant execute on function public.efectivo_esperado(uuid) to authenticated;
grant execute on function public.cerrar_caja(bigint, text) to authenticated;

select set_config('app.sistema', '', false);
