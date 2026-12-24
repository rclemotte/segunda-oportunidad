-- ─────────────────────────────────────────────────────────────
-- 0106 · Pasamanos Profesional, etapa 2: inventario, compras y proveedores (Riccardo, 2026-12-24)
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0105_ventas_credito_y_resumen.sql.
--
-- * Proveedores y compras de mercadería. Una compra suma stock, recalcula el costo promedio y queda
--   pagada, pagada en parte o por pagar con vencimiento.
-- * Productos nuevos desde la compra: uno por talle y color, unidos por inventario.modelo_id. Entran
--   sin publicar (pausados y sin foto); se publican cuando la tienda les carga fotos.
-- * Inventario: código de barras y stock mínimo por producto.
-- * Caja: el pago en efectivo que sale de la caja se descuenta del arqueo.
-- * Aviso diario: compras que vencen en 3 días, hoy, o que vencieron ayer.
-- ─────────────────────────────────────────────────────────────

-- ── Inventario ──────────────────────────────────────────────
alter table public.inventario
  add column if not exists codigo_barras text not null default '',
  add column if not exists stock_minimo int,
  add column if not exists modelo_id uuid;
alter table public.inventario drop constraint if exists inventario_codigo_barras_check;
alter table public.inventario add constraint inventario_codigo_barras_check check (char_length(codigo_barras) <= 40);
alter table public.inventario drop constraint if exists inventario_stock_minimo_check;
alter table public.inventario add constraint inventario_stock_minimo_check check (stock_minimo is null or stock_minimo between 0 and 9999);
create index if not exists inventario_modelo_idx on public.inventario (modelo_id) where modelo_id is not null;

alter table public.movimientos_stock drop constraint if exists movimientos_stock_motivo_check;
alter table public.movimientos_stock add constraint movimientos_stock_motivo_check
  check (motivo in ('alta', 'ajuste', 'venta', 'devolucion', 'venta_local', 'compra', 'anulacion_compra'));

-- Un producto sin foto existe solo en el inventario: nunca publicado ni a la vista de los compradores
alter table public.prendas drop constraint if exists prendas_fotos_check;
alter table public.prendas add constraint prendas_fotos_check
  check (cardinality(fotos) <= 6 and (cardinality(fotos) >= 1 or estado in ('pausada', 'retirada')));

create or replace function public.prendas_sin_foto()
returns trigger language plpgsql as $$
begin
  if cardinality(new.fotos) = 0 and new.estado not in ('pausada', 'retirada') then
    if new.estado = 'activa' and tg_op = 'UPDATE' and old.estado in ('pausada', 'retirada') then
      raise exception 'Subí al menos una foto para publicarla';
    end if;
    new.estado := 'pausada';   -- p. ej. se vendió la última unidad en el local
  end if;
  -- Todavía no se publicó: que la espera de 24 h para republicar no frene la primera publicación
  if tg_op = 'INSERT' then new.publicada_en := now() - interval '2 days'; end if;
  return new;
end;
$$;
-- Corre después de prendas_proteger_estado (los triggers van por orden alfabético)
drop trigger if exists prendas_sin_foto on public.prendas;
create trigger prendas_sin_foto before insert or update on public.prendas
  for each row when (cardinality(new.fotos) = 0) execute function public.prendas_sin_foto();

-- Para reponer: llegó a su mínimo o, si no tiene uno, tuvo más de 3 unidades y quedan 2 o menos
create or replace function public.productos_por_reponer()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select p.id from public.prendas p left join public.inventario i on i.prenda_id = p.id
  where p.vendedor_id = auth.uid() and p.estado <> 'retirada'
    and case when i.stock_minimo is not null then p.stock <= i.stock_minimo
             else p.stock <= 2 and exists (select 1 from public.movimientos_stock m where m.prenda_id = p.id and m.stock_resultante > 3) end;
$$;

-- ── Proveedores y compras ───────────────────────────────────
create table if not exists public.proveedores_tienda (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  nombre text not null check (char_length(trim(nombre)) between 1 and 80),
  telefono text not null default '' check (char_length(telefono) <= 30),
  ruc text not null default '' check (char_length(ruc) <= 20),
  notas text not null default '' check (char_length(notas) <= 1000),
  creado_en timestamptz not null default now()
);
create index if not exists proveedores_tienda_vendedor_idx on public.proveedores_tienda (vendedor_id, nombre);

create table if not exists public.compras_mercaderia (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  proveedor_id uuid references public.proveedores_tienda (id),
  fecha date not null,
  factura text not null default '' check (char_length(factura) <= 40),
  total_gs bigint not null check (total_gs >= 0),
  pagado_gs bigint not null default 0 check (pagado_gs >= 0 and pagado_gs <= total_gs),
  vence_el date,
  nota text not null default '' check (char_length(nota) <= 300),
  anulada_en timestamptz,
  creado_en timestamptz not null default now()
);
create index if not exists compras_mercaderia_vendedor_idx on public.compras_mercaderia (vendedor_id, fecha desc);
create index if not exists compras_mercaderia_deuda_idx on public.compras_mercaderia (vendedor_id, vence_el) where pagado_gs < total_gs and anulada_en is null;

create table if not exists public.compras_mercaderia_items (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references public.compras_mercaderia (id) on delete cascade,
  prenda_id uuid references public.prendas (id) on delete set null,
  titulo text not null,
  talle text not null default '',
  color text not null default '',
  cantidad int not null check (cantidad > 0),
  costo_unit_gs bigint not null check (costo_unit_gs >= 0),
  costo_anterior_gs bigint
);
create index if not exists compras_mercaderia_items_compra_idx on public.compras_mercaderia_items (compra_id);
create index if not exists compras_mercaderia_items_prenda_idx on public.compras_mercaderia_items (prenda_id);

create table if not exists public.compras_mercaderia_pagos (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references public.compras_mercaderia (id) on delete cascade,
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  turno_id uuid references public.caja_turnos (id) on delete set null,   -- solo si salió de la caja
  monto_gs bigint not null check (monto_gs > 0),
  medio_pago text not null check (medio_pago in ('efectivo', 'transferencia', 'tarjeta', 'qr', 'otro')),
  anulado_en timestamptz,
  creado_en timestamptz not null default now()
);
create index if not exists compras_mercaderia_pagos_compra_idx on public.compras_mercaderia_pagos (compra_id);
create index if not exists compras_mercaderia_pagos_turno_idx on public.compras_mercaderia_pagos (turno_id);

alter table public.proveedores_tienda enable row level security;
drop policy if exists proveedores_tienda_ver on public.proveedores_tienda;
create policy proveedores_tienda_ver on public.proveedores_tienda for select using (vendedor_id = auth.uid() or public.es_admin());
drop policy if exists proveedores_tienda_crear on public.proveedores_tienda;
create policy proveedores_tienda_crear on public.proveedores_tienda for insert with check (vendedor_id = auth.uid() and public.tiene_punto_venta(auth.uid()));
drop policy if exists proveedores_tienda_editar on public.proveedores_tienda;
create policy proveedores_tienda_editar on public.proveedores_tienda for update using (vendedor_id = auth.uid()) with check (vendedor_id = auth.uid());
alter table public.compras_mercaderia enable row level security;
drop policy if exists compras_mercaderia_ver on public.compras_mercaderia;
create policy compras_mercaderia_ver on public.compras_mercaderia for select using (vendedor_id = auth.uid() or public.es_admin());
alter table public.compras_mercaderia_items enable row level security;
drop policy if exists compras_mercaderia_items_ver on public.compras_mercaderia_items;
create policy compras_mercaderia_items_ver on public.compras_mercaderia_items for select using (
  exists (select 1 from public.compras_mercaderia c where c.id = compra_id and (c.vendedor_id = auth.uid() or public.es_admin())));
alter table public.compras_mercaderia_pagos enable row level security;
drop policy if exists compras_mercaderia_pagos_ver on public.compras_mercaderia_pagos;
create policy compras_mercaderia_pagos_ver on public.compras_mercaderia_pagos for select using (vendedor_id = auth.uid() or public.es_admin());
revoke all on public.proveedores_tienda, public.compras_mercaderia, public.compras_mercaderia_items, public.compras_mercaderia_pagos from anon, authenticated;
grant select, insert, update on public.proveedores_tienda to authenticated;
grant select on public.compras_mercaderia, public.compras_mercaderia_items, public.compras_mercaderia_pagos to authenticated;

-- ── Pagos a proveedores ─────────────────────────────────────
create or replace function public.registrar_pago_compra(p_compra uuid, p_monto_gs bigint, p_medio_pago text, p_de_caja boolean default false)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  c public.compras_mercaderia;
  v_turno uuid;
  v_id uuid;
begin
  select * into c from public.compras_mercaderia where id = p_compra and vendedor_id = v_uid for update;
  if not found then raise exception 'Compra no encontrada'; end if;
  if c.anulada_en is not null then raise exception 'La compra está anulada'; end if;
  if p_medio_pago is null or p_medio_pago not in ('efectivo', 'transferencia', 'tarjeta', 'qr', 'otro') then raise exception 'Medio de pago no válido'; end if;
  if coalesce(p_monto_gs, 0) <= 0 then raise exception 'Escribí cuánto pagaste'; end if;
  if p_monto_gs > c.total_gs - c.pagado_gs then
    raise exception 'De esta compra debés Gs. %', replace(to_char(c.total_gs - c.pagado_gs, 'FM999,999,999,990'), ',', '.');
  end if;
  if p_de_caja and p_medio_pago = 'efectivo' then
    select id into v_turno from public.caja_turnos where vendedor_id = v_uid and cerrada_en is null;
    if v_turno is null then raise exception 'Primero abrí la caja, o marcá que el pago no salió de la caja'; end if;
    if p_monto_gs > public.efectivo_esperado(v_turno) then
      raise exception 'En la caja hay Gs. %. Si pagaste con otro efectivo, destildá que salió de la caja', replace(to_char(public.efectivo_esperado(v_turno), 'FM999,999,999,990'), ',', '.');
    end if;
  end if;
  insert into public.compras_mercaderia_pagos (compra_id, vendedor_id, turno_id, monto_gs, medio_pago)
  values (p_compra, v_uid, v_turno, p_monto_gs, p_medio_pago) returning id into v_id;
  update public.compras_mercaderia set pagado_gs = pagado_gs + p_monto_gs where id = p_compra;
  return v_id;
end;
$$;

create or replace function public.anular_pago_compra(p_pago uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  g public.compras_mercaderia_pagos;
begin
  select * into g from public.compras_mercaderia_pagos where id = p_pago and vendedor_id = auth.uid();
  if not found then raise exception 'Pago no encontrado'; end if;
  perform 1 from public.compras_mercaderia where id = g.compra_id for update;
  if g.creado_en < now() - interval '30 days' then raise exception 'Solo se pueden anular pagos de los últimos 30 días'; end if;
  update public.compras_mercaderia_pagos set anulado_en = now() where id = p_pago and anulado_en is null;
  if not found then raise exception 'El pago ya estaba anulado'; end if;
  -- Si la compra se había pagado entera y no tenía vencimiento, lo que vuelve a deberse vence hoy
  update public.compras_mercaderia set pagado_gs = pagado_gs - g.monto_gs, vence_el = coalesce(vence_el, public.hoy_py()) where id = g.compra_id;
end;
$$;

-- ── Registrar compra ────────────────────────────────────────
-- p_items: [{"prenda_id": "...", "cantidad": 5, "costo_gs": 50000, "precio_gs": 90000 (opcional)}]
--   o, para un producto nuevo, una fila por talle y color. Las del mismo "modelo" quedan unidas:
--   [{"modelo": "1", "titulo": "Remera básica", "categoria": "mujer", "tipo": "remera", "genero": "", "marca": "",
--     "talle": "M", "color": "Negro", "sku": "", "codigo_barras": "", "cantidad": 5, "costo_gs": 30000, "precio_gs": 70000}]
create or replace function public.registrar_compra(
  p_items jsonb,
  p_proveedor uuid default null,
  p_fecha date default null,
  p_pago_gs bigint default 0,
  p_medio_pago text default 'efectivo',
  p_de_caja boolean default false,
  p_vence date default null,
  p_factura text default '',
  p_nota text default ''
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_fecha date := coalesce(p_fecha, public.hoy_py());
  v_pago bigint := coalesce(p_pago_gs, 0);
  v_total bigint;
  v_compra uuid;
  v_id uuid;
  v_precio bigint;
  v_anterior bigint;
  v_stock int;
  v_modelos jsonb := '{}'::jsonb;
  v_modelo uuid;
  r record;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if not public.tiene_punto_venta(v_uid) then raise exception 'Las compras son parte del plan Profesional'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Agregá al menos un producto'; end if;
  if jsonb_array_length(p_items) > 300 then raise exception 'Una compra admite hasta 300 renglones'; end if;
  if p_proveedor is not null and not exists (select 1 from public.proveedores_tienda where id = p_proveedor and vendedor_id = v_uid) then
    raise exception 'Proveedor no encontrado';
  end if;
  if v_fecha > public.hoy_py() or v_fecha < public.hoy_py() - 366 then raise exception 'Revisá la fecha de la compra'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) x
             where coalesce((x ->> 'cantidad')::int, 0) not between 1 and 99999 or coalesce((x ->> 'costo_gs')::bigint, -1) < 0) then
    raise exception 'Revisá las cantidades y los costos';
  end if;

  select sum((x ->> 'cantidad')::bigint * (x ->> 'costo_gs')::bigint) into v_total from jsonb_array_elements(p_items) x;
  if v_pago < 0 or v_pago > v_total then raise exception 'Lo que pagaste no puede ser más que el total'; end if;
  if v_pago < v_total then
    if p_proveedor is null then raise exception 'Si queda algo por pagar, elegí el proveedor'; end if;
    if p_vence is null or p_vence < v_fecha then raise exception 'Poné hasta cuándo tenés para pagar'; end if;
  end if;

  insert into public.compras_mercaderia (vendedor_id, proveedor_id, fecha, factura, total_gs, vence_el, nota)
  values (v_uid, p_proveedor, v_fecha, left(trim(coalesce(p_factura, '')), 40), v_total,
          case when v_pago < v_total then p_vence end, left(trim(coalesce(p_nota, '')), 300))
  returning id into v_compra;

  perform set_config('app.sistema', 'si', true);
  -- Mismo orden siempre, para no trabarse con una venta que toca los mismos productos
  perform 1 from public.prendas
  where id in (select nullif(x ->> 'prenda_id', '')::uuid from jsonb_array_elements(p_items) x) order by id for update;

  for r in
    select nullif(x ->> 'prenda_id', '')::uuid as prenda_id, (x ->> 'cantidad')::int as cantidad, (x ->> 'costo_gs')::bigint as costo,
           (x ->> 'precio_gs')::bigint as precio, trim(coalesce(x ->> 'titulo', '')) as titulo, trim(coalesce(x ->> 'talle', '')) as talle,
           trim(coalesce(x ->> 'color', '')) as color, trim(coalesce(x ->> 'marca', '')) as marca,
           coalesce(x ->> 'categoria', '') as categoria, coalesce(x ->> 'tipo', '') as tipo, coalesce(x ->> 'genero', '') as genero,
           left(trim(coalesce(x ->> 'sku', '')), 40) as sku, left(trim(coalesce(x ->> 'codigo_barras', '')), 40) as codigo,
           coalesce(x ->> 'modelo', '') as modelo
    from jsonb_array_elements(p_items) x
  loop
    v_anterior := null;
    if r.precio is not null and r.precio < 5000 then raise exception 'El precio de venta mínimo es Gs. 5.000'; end if;
    perform set_config('app.motivo_stock', 'compra', true);

    if r.prenda_id is not null then
      select p.stock, i.costo_gs into v_stock, v_anterior
      from public.prendas p left join public.inventario i on i.prenda_id = p.id
      where p.id = r.prenda_id and p.vendedor_id = v_uid and p.estado <> 'retirada';
      if not found then raise exception 'Producto no encontrado'; end if;
      v_id := r.prenda_id;
      -- Lo agotado vuelve a estar a la venta; lo pausado sigue pausado
      update public.prendas p
      set stock = p.stock + r.cantidad,
          estado = case when p.estado in ('vendida', 'reservada') then 'activa' else p.estado end,
          precio_lista_gs = case when r.precio is not null then r.precio else p.precio_lista_gs end,
          precio_gs = case when r.precio is not null then r.precio else p.precio_gs end
      where p.id = v_id;
      -- Costo promedio ponderado con lo que quedaba
      insert into public.inventario (prenda_id, vendedor_id, costo_gs) values (v_id, v_uid, r.costo)
      on conflict (prenda_id) do update
        set costo_gs = case when v_anterior is null or v_stock <= 0 then r.costo
                            else round((v_stock::numeric * v_anterior + r.cantidad::numeric * r.costo) / (v_stock + r.cantidad)) end,
            actualizado_en = now();
    else
      if char_length(r.titulo) < 3 then raise exception 'Escribí el nombre del producto nuevo'; end if;
      if r.talle = '' then raise exception 'Elegí el talle de "%"', r.titulo; end if;
      if r.precio is null then raise exception 'Poné el precio de venta de "%"', r.titulo; end if;
      if not exists (select 1 from public.categorias where slug = r.categoria) then raise exception 'Elegí la categoría de "%"', r.titulo; end if;
      insert into public.prendas (vendedor_id, titulo, categoria, tipo, genero, talle, marca, color, origen, estado_prenda, detalles,
                                  precio_gs, precio_lista_gs, fotos, stock, estado)
      values (v_uid, left(r.titulo, 80), r.categoria, r.tipo, r.genero, r.talle, r.marca, r.color, 'nuevo', 'nuevo_etiqueta', '{sin_detalles}',
              r.precio, r.precio, '{}', r.cantidad, 'pausada')
      returning id into v_id;
      -- El alta la anotó el trigger; en el historial se lee como lo que fue
      update public.movimientos_stock set motivo = 'compra' where prenda_id = v_id;
      if v_modelos ? r.modelo then
        v_modelo := (v_modelos ->> r.modelo)::uuid;
      else
        v_modelo := gen_random_uuid();
        v_modelos := v_modelos || jsonb_build_object(r.modelo, v_modelo);
      end if;
      insert into public.inventario (prenda_id, vendedor_id, sku, codigo_barras, costo_gs, modelo_id)
      values (v_id, v_uid, r.sku, r.codigo, r.costo, v_modelo);
    end if;

    insert into public.compras_mercaderia_items (compra_id, prenda_id, titulo, talle, color, cantidad, costo_unit_gs, costo_anterior_gs)
    select v_compra, p.id, p.titulo, p.talle, p.color, r.cantidad, r.costo, v_anterior from public.prendas p where p.id = v_id;
  end loop;

  perform set_config('app.motivo_stock', '', true);
  perform set_config('app.sistema', '', true);

  if v_pago > 0 then perform public.registrar_pago_compra(v_compra, v_pago, p_medio_pago, p_de_caja); end if;
  return v_compra;
end;
$$;

-- Anular: saca del stock lo que entró. Si ya se vendió una parte, no se puede.
create or replace function public.anular_compra(p_compra uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  c public.compras_mercaderia;
  r record;
begin
  select * into c from public.compras_mercaderia where id = p_compra and vendedor_id = auth.uid() for update;
  if not found then raise exception 'Compra no encontrada'; end if;
  if c.anulada_en is not null then raise exception 'La compra ya estaba anulada'; end if;
  if c.creado_en < now() - interval '30 days' then raise exception 'Solo se pueden anular compras de los últimos 30 días'; end if;

  perform set_config('app.sistema', 'si', true);
  perform set_config('app.motivo_stock', 'anulacion_compra', true);
  perform 1 from public.prendas where id in (select prenda_id from public.compras_mercaderia_items where compra_id = p_compra) order by id for update;
  for r in
    select i.prenda_id, i.titulo, i.cantidad, i.costo_unit_gs, i.costo_anterior_gs, p.stock, inv.costo_gs
    from public.compras_mercaderia_items i
    join public.prendas p on p.id = i.prenda_id
    left join public.inventario inv on inv.prenda_id = i.prenda_id
    where i.compra_id = p_compra
  loop
    -- El stock se vuelve a leer: el mismo producto puede estar en dos renglones
    select stock into r.stock from public.prendas where id = r.prenda_id;
    select costo_gs into r.costo_gs from public.inventario where prenda_id = r.prenda_id;
    if r.stock < r.cantidad then
      raise exception 'Ya vendiste parte de "%": quedan % de las % que entraron', r.titulo, r.stock, r.cantidad;
    end if;
    update public.prendas p
    set stock = p.stock - r.cantidad,
        estado = case when p.stock - r.cantidad = 0 and p.estado = 'activa' then 'pausada' else p.estado end
    where p.id = r.prenda_id;
    -- Deshace el promedio; si no quedan unidades, vuelve el costo de antes
    update public.inventario
    set costo_gs = case when r.stock = r.cantidad or r.costo_gs is null then r.costo_anterior_gs
                        else greatest(0, round((r.stock::numeric * r.costo_gs - r.cantidad::numeric * r.costo_unit_gs) / (r.stock - r.cantidad))) end,
        actualizado_en = now()
    where prenda_id = r.prenda_id;
  end loop;
  perform set_config('app.motivo_stock', '', true);
  perform set_config('app.sistema', '', true);

  update public.compras_mercaderia_pagos set anulado_en = now() where compra_id = p_compra and anulado_en is null;
  update public.compras_mercaderia set anulada_en = now(), pagado_gs = 0 where id = p_compra;
end;
$$;

-- ── Caja: también lo que salió para pagar compras ───────────
create or replace function public.efectivo_esperado(p_turno uuid)
returns bigint
language sql stable security definer set search_path = public
as $$
  select t.monto_inicial_gs
    + coalesce((select sum(v.total_gs) from public.ventas_locales v
                where v.turno_id = t.id and v.medio_pago = 'efectivo' and v.anulada_en is null), 0)
    + coalesce((select sum(c.monto_gs) from public.venta_cobros c
                where c.turno_id = t.id and c.medio_pago = 'efectivo' and c.anulado_en is null), 0)
    - coalesce((select sum(g.monto_gs) from public.compras_mercaderia_pagos g
                where g.turno_id = t.id and g.medio_pago = 'efectivo' and g.anulado_en is null), 0)
    + coalesce((select sum(case when m.tipo = 'ingreso' then m.monto_gs else -m.monto_gs end)
                from public.caja_movimientos m where m.turno_id = t.id), 0)
  from public.caja_turnos t
  where t.id = p_turno and (t.vendedor_id = auth.uid() or public.es_admin());
$$;

-- Lo que la tienda debe pagar (panel)
create or replace function public.resumen_por_pagar()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'por_pagar', coalesce(sum(total_gs - pagado_gs), 0),
    'por_pagar_vencido', coalesce(sum(total_gs - pagado_gs) filter (where vence_el < public.hoy_py()), 0),
    'pagos_vencidos', count(*) filter (where vence_el < public.hoy_py()),
    'pagos_proximos', count(*) filter (where vence_el between public.hoy_py() and public.hoy_py() + 3),
    'pagos_proximos_gs', coalesce(sum(total_gs - pagado_gs) filter (where vence_el between public.hoy_py() and public.hoy_py() + 3), 0))
  from public.compras_mercaderia
  where vendedor_id = auth.uid() and anulada_en is null and pagado_gs < total_gs;
$$;

create or replace function public.avisar_pagos_compras()
returns int
language plpgsql security definer set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select vendedor_id, count(*) as cant,
           count(*) filter (where vence_el = public.hoy_py() + 3) as en_3,
           count(*) filter (where vence_el = public.hoy_py()) as hoy,
           count(*) filter (where vence_el = public.hoy_py() - 1) as ayer
    from public.compras_mercaderia
    where anulada_en is null and pagado_gs < total_gs and vence_el in (public.hoy_py() - 1, public.hoy_py(), public.hoy_py() + 3)
    group by vendedor_id
  loop
    begin
      perform public.notificar(
        r.vendedor_id,
        case when r.cant = 1 then 'Tenés 1 pago a proveedores' else 'Tenés ' || r.cant || ' pagos a proveedores' end,
        concat_ws(' · ',
          case when r.ayer > 0 then r.ayer || case when r.ayer = 1 then ' venció ayer' else ' vencieron ayer' end end,
          case when r.hoy > 0 then r.hoy || case when r.hoy = 1 then ' vence hoy' else ' vencen hoy' end end,
          case when r.en_3 > 0 then r.en_3 || case when r.en_3 = 1 then ' vence en 3 días' else ' vencen en 3 días' end end) || '.',
        '/vender/compras?ver=deudas');
      n := n + 1;
    exception when others then
      raise warning 'avisar_pagos_compras %: %', r.vendedor_id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public.avisar_pagos_compras() from public, anon, authenticated;
select cron.schedule('pasamanos-pagos-compras', '6 12 * * *', 'select public.avisar_pagos_compras()');

revoke all on function public.prendas_sin_foto() from public, anon, authenticated;
revoke all on function public.registrar_pago_compra(uuid, bigint, text, boolean) from public, anon;
revoke all on function public.anular_pago_compra(uuid) from public, anon;
revoke all on function public.registrar_compra(jsonb, uuid, date, bigint, text, boolean, date, text, text) from public, anon;
revoke all on function public.anular_compra(uuid) from public, anon;
revoke all on function public.resumen_por_pagar() from public, anon;
grant execute on function public.registrar_pago_compra(uuid, bigint, text, boolean) to authenticated;
grant execute on function public.anular_pago_compra(uuid) to authenticated;
grant execute on function public.registrar_compra(jsonb, uuid, date, bigint, text, boolean, date, text, text) to authenticated;
grant execute on function public.anular_compra(uuid) to authenticated;
grant execute on function public.resumen_por_pagar() to authenticated;

notify pgrst, 'reload schema';
