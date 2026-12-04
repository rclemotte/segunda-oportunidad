-- Pasamanos · Fase 3: Mayoristas (revendedores que venden sin comprar stock)
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0011.
--
-- Cómo funciona:
-- * Pasamanos consigue la mercadería (idealmente en consignación con importadores) y la carga
--   en el catálogo mayorista: precio mayorista, precio sugerido y stock. El costo del proveedor
--   y los datos del proveedor solo los ve el admin.
-- * Cualquier vendedor registrado (ya tiene cédula y cuenta de cobro) puede revender: elige un
--   producto, pone su precio de venta (mínimo el precio mayorista) y los datos de su cliente.
-- * Pasamanos entrega y cobra contra entrega (precio de venta + envío al cliente).
-- * Al entregarse, la ganancia del revendedor (precio de venta − precio mayorista) pasa a su
--   saldo disponible y se paga con las liquidaciones de siempre (Admin → Liquidaciones).
-- * Si el pedido se cancela o vuelve, el stock vuelve al catálogo y no hay ganancia.

select set_config('app.sistema', 'si', false);

insert into public.ajustes (clave, valor) values ('mayoristas_envio_gs', 5000) on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Proveedores (solo admin)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.proveedores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(trim(nombre)) between 1 and 80),
  contacto text not null default '',
  consignacion boolean not null default true,
  notas text not null default '',
  creado_en timestamptz not null default now()
);
alter table public.proveedores enable row level security;
drop policy if exists proveedores_admin on public.proveedores;
create policy proveedores_admin on public.proveedores for all using (public.es_admin()) with check (public.es_admin());

-- ─────────────────────────────────────────────────────────────
-- Catálogo mayorista
-- ─────────────────────────────────────────────────────────────
create table if not exists public.productos_mayoristas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 3 and 80),
  descripcion text not null default '',
  categoria text not null references public.categorias (slug),
  talles text[] not null default '{}',          -- vacío = talle único
  fotos text[] not null default '{}' check (array_length(fotos, 1) between 1 and 6),
  precio_mayorista_gs bigint not null check (precio_mayorista_gs >= 1000),
  precio_sugerido_gs bigint not null,
  stock int not null default 0 check (stock >= 0),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (precio_sugerido_gs >= precio_mayorista_gs)
);
create index if not exists productos_mayoristas_activo_idx on public.productos_mayoristas (activo, categoria);

-- Lo que sabe solo el admin: proveedor y costo
create table if not exists public.productos_mayoristas_costos (
  producto_id uuid primary key references public.productos_mayoristas (id) on delete cascade,
  proveedor_id uuid references public.proveedores (id) on delete set null,
  costo_proveedor_gs bigint check (costo_proveedor_gs is null or costo_proveedor_gs >= 0)
);

alter table public.productos_mayoristas enable row level security;
drop policy if exists productos_mayoristas_ver on public.productos_mayoristas;
create policy productos_mayoristas_ver on public.productos_mayoristas for select
  using ((activo and auth.uid() is not null) or public.es_admin());
drop policy if exists productos_mayoristas_admin on public.productos_mayoristas;
create policy productos_mayoristas_admin on public.productos_mayoristas for all using (public.es_admin()) with check (public.es_admin());

alter table public.productos_mayoristas_costos enable row level security;
drop policy if exists productos_mayoristas_costos_admin on public.productos_mayoristas_costos;
create policy productos_mayoristas_costos_admin on public.productos_mayoristas_costos for all using (public.es_admin()) with check (public.es_admin());

-- ─────────────────────────────────────────────────────────────
-- Pedidos de los revendedores
-- ─────────────────────────────────────────────────────────────
create table if not exists public.pedidos_mayoristas (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  revendedor_id uuid not null references public.vendedores (perfil_id),
  producto_id uuid not null references public.productos_mayoristas (id),
  titulo text not null,
  foto text,
  talle text not null default '',
  cantidad int not null check (cantidad between 1 and 20),
  precio_mayorista_gs bigint not null,          -- por unidad, al momento del pedido
  precio_venta_gs bigint not null,              -- por unidad, lo que paga el cliente
  envio_gs bigint not null default 0,
  ganancia_gs bigint generated always as ((precio_venta_gs - precio_mayorista_gs) * cantidad) stored,
  total_cobrar_gs bigint generated always as (precio_venta_gs * cantidad + envio_gs) stored,
  cliente_nombre text not null,
  cliente_telefono text not null,
  direccion text not null,
  ciudad text not null,
  departamento text not null default '',
  notas text not null default '',
  estado text not null default 'nuevo'
    check (estado in ('nuevo', 'confirmado', 'en_camino', 'entregado', 'devuelto', 'cancelado')),
  motivo text,
  estado_desde timestamptz not null default now(),
  creado_en timestamptz not null default now(),
  check (precio_venta_gs >= precio_mayorista_gs)
);
create index if not exists pedidos_mayoristas_revendedor_idx on public.pedidos_mayoristas (revendedor_id, creado_en desc);
create index if not exists pedidos_mayoristas_estado_idx on public.pedidos_mayoristas (estado, creado_en);

alter table public.pedidos_mayoristas enable row level security;
drop policy if exists pedidos_mayoristas_ver on public.pedidos_mayoristas;
create policy pedidos_mayoristas_ver on public.pedidos_mayoristas for select
  using (revendedor_id = auth.uid() or public.es_admin() or public.es_logistica());

-- La ganancia del revendedor va a su saldo (misma tabla de movimientos que las ventas)
alter table public.movimientos drop constraint if exists movimientos_tipo_check;
alter table public.movimientos add constraint movimientos_tipo_check check (tipo in ('venta', 'ajuste', 'reventa'));
alter table public.movimientos add column if not exists pedido_mayorista_id uuid references public.pedidos_mayoristas (id);

-- El revendedor crea el pedido (reserva stock)
create or replace function public.crear_pedido_mayorista(
  p_producto uuid,
  p_talle text,
  p_cantidad int,
  p_precio_venta_gs bigint,
  p_cliente_nombre text,
  p_cliente_telefono text,
  p_direccion text,
  p_ciudad text,
  p_departamento text,
  p_notas text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_p public.productos_mayoristas;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if not exists (select 1 from public.vendedores where perfil_id = v_uid) then
    raise exception 'Primero registrate como vendedor (te pedimos cédula y cuenta para pagarte las ganancias)';
  end if;
  select * into v_p from public.productos_mayoristas where id = p_producto and activo for update;
  if not found then raise exception 'El producto ya no está disponible'; end if;
  if coalesce(p_cantidad, 0) < 1 or p_cantidad > 20 then raise exception 'Cantidad no válida'; end if;
  if v_p.stock < p_cantidad then raise exception 'No hay stock suficiente: quedan %', v_p.stock; end if;
  if cardinality(v_p.talles) > 0 and not (coalesce(p_talle, '') = any (v_p.talles)) then
    raise exception 'Elegí un talle';
  end if;
  if coalesce(p_precio_venta_gs, 0) < v_p.precio_mayorista_gs then
    raise exception 'El precio de venta no puede ser menor al precio mayorista';
  end if;
  if coalesce(trim(p_cliente_nombre), '') = '' or coalesce(trim(p_cliente_telefono), '') = ''
     or coalesce(trim(p_direccion), '') = '' or coalesce(trim(p_ciudad), '') = '' then
    raise exception 'Completá nombre, celular, dirección y ciudad del cliente';
  end if;

  insert into public.pedidos_mayoristas (revendedor_id, producto_id, titulo, foto, talle, cantidad,
    precio_mayorista_gs, precio_venta_gs, envio_gs, cliente_nombre, cliente_telefono, direccion, ciudad, departamento, notas)
  values (v_uid, v_p.id, v_p.titulo, v_p.fotos[1], coalesce(p_talle, ''), p_cantidad,
    v_p.precio_mayorista_gs, p_precio_venta_gs, public.ajuste('mayoristas_envio_gs', 5000)::bigint,
    left(trim(p_cliente_nombre), 80), left(trim(p_cliente_telefono), 30), left(trim(p_direccion), 200),
    left(trim(p_ciudad), 60), left(coalesce(p_departamento, ''), 40), left(coalesce(p_notas, ''), 300))
  returning id into v_id;

  update public.productos_mayoristas set stock = stock - p_cantidad, actualizado_en = now() where id = v_p.id;
  return v_id;
end;
$$;

-- El revendedor puede cancelar mientras el pedido está "nuevo"
create or replace function public.cancelar_pedido_mayorista(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.pedidos_mayoristas;
begin
  select * into v from public.pedidos_mayoristas where id = p_pedido for update;
  if not found or (v.revendedor_id <> auth.uid() and not public.es_admin()) then raise exception 'Pedido no encontrado'; end if;
  if v.estado <> 'nuevo' and not public.es_admin() then
    raise exception 'El pedido ya está en preparación: escribinos para cancelarlo';
  end if;
  if v.estado not in ('nuevo', 'confirmado', 'en_camino') then raise exception 'El pedido ya está cerrado'; end if;
  update public.pedidos_mayoristas set estado = 'cancelado', estado_desde = now() where id = p_pedido;
  update public.productos_mayoristas set stock = stock + v.cantidad, actualizado_en = now() where id = v.producto_id;
end;
$$;

-- Admin / Logística avanza el pedido. Entregado → ganancia disponible. Devuelto → vuelve el stock.
create or replace function public.avanzar_pedido_mayorista(p_pedido uuid, p_estado text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.pedidos_mayoristas;
begin
  if not public.es_logistica() then raise exception 'Solo el equipo de Pasamanos'; end if;
  select * into v from public.pedidos_mayoristas where id = p_pedido for update;
  if not found then raise exception 'Pedido no encontrado'; end if;

  if not (
    (v.estado = 'nuevo' and p_estado in ('confirmado', 'cancelado')) or
    (v.estado = 'confirmado' and p_estado in ('en_camino', 'cancelado')) or
    (v.estado = 'en_camino' and p_estado in ('entregado', 'devuelto'))
  ) then
    raise exception 'No se puede pasar de % a %', v.estado, p_estado;
  end if;

  update public.pedidos_mayoristas
  set estado = p_estado, estado_desde = now(), motivo = nullif(trim(coalesce(p_motivo, '')), '')
  where id = p_pedido;

  if p_estado in ('devuelto', 'cancelado') then
    update public.productos_mayoristas set stock = stock + v.cantidad, actualizado_en = now() where id = v.producto_id;
  end if;

  if p_estado = 'entregado' and v.ganancia_gs > 0 then
    insert into public.movimientos (vendedor_id, pedido_mayorista_id, tipo, monto_gs, estado)
    values (v.revendedor_id, v.id, 'reventa', v.ganancia_gs, 'disponible');
  end if;

  perform public.registrar_auditoria('pedido_mayorista_' || p_estado, 'pedidos_mayoristas', p_pedido::text);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Permisos para la API
-- ─────────────────────────────────────────────────────────────
grant select, insert, update, delete on public.proveedores to authenticated;
grant select, insert, update, delete on public.productos_mayoristas to authenticated;
grant select, insert, update, delete on public.productos_mayoristas_costos to authenticated;
grant select on public.pedidos_mayoristas to authenticated;

revoke execute on function public.crear_pedido_mayorista(uuid, text, int, bigint, text, text, text, text, text, text) from public, anon;
revoke execute on function public.cancelar_pedido_mayorista(uuid) from public, anon;
revoke execute on function public.avanzar_pedido_mayorista(uuid, text, text) from public, anon;
grant execute on function public.crear_pedido_mayorista(uuid, text, int, bigint, text, text, text, text, text, text) to authenticated;
grant execute on function public.cancelar_pedido_mayorista(uuid) to authenticated;
grant execute on function public.avanzar_pedido_mayorista(uuid, text, text) to authenticated;

select set_config('app.sistema', '', false);
