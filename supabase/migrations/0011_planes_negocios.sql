-- Pasamanos · Fase 1 de "Pasamanos Negocios": planes nuevos, tienda propia e inventario
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0005 a 0009 y, si existe en el repo, 0010_tipo_prenda_y_filtros.sql ANTES que esta
-- (esta vista `catalogo` ya incluye la columna `tipo` de 0010; si 0010 todavía no se corrió,
--  la columna se crea vacía acá y 0010 la completa después sin problema... salvo su vista:
--  por eso, correr 0010 primero).
--
-- 1) Planes nuevos (reemplazan Tienda Gs. 300.000 y Premium Gs. 500.000):
--      Free      Gs. 0        20% de comisión  (código interno 'ninguno')
--      Emprende  Gs. 49.000   15%
--      Pro       Gs. 129.000  10%
--      Business  Gs. 299.000   7%
--    Precios, comisiones y límites quedan en la tabla `planes` (editable en Admin → Planes).
--    La comisión de cada venta ahora depende del plan del vendedor en el momento de la compra.
--    Quien tenía plan Tienda pasa a Pro y quien tenía Premium pasa a Business, con el mismo vencimiento.
-- 2) Tienda propia: cada tienda tiene un nombre corto (slug) → pasamanos.com.py/tienda/<slug>
-- 3) Inventario: cantidad en stock por producto, SKU y costo (privados) e historial de stock.
--    Una prenda usada sigue siendo stock 1, como hasta ahora.
-- 4) Productos destacados (cantidad según el plan) y límite de productos publicados por plan.
-- 5) Prueba gratis: 30 días del plan Pro (antes 15 días de Tienda). Sigue siendo una sola vez por tienda.

-- Las funciones y triggers dejan pasar cambios cuando app.sistema = 'si'.
-- Lo activamos solo para esta ejecución (se apaga al final).
select set_config('app.sistema', 'si', false);

-- ─────────────────────────────────────────────────────────────
-- 1. Planes
-- ─────────────────────────────────────────────────────────────
create table if not exists public.planes (
  codigo text primary key check (codigo in ('ninguno', 'emprende', 'pro', 'business')),
  nombre text not null,
  precio_gs bigint not null default 0 check (precio_gs >= 0),
  comision_pct numeric not null check (comision_pct >= 0 and comision_pct <= 50),
  max_productos int check (max_productos is null or max_productos > 0),   -- null = sin límite
  max_destacados int not null default 0 check (max_destacados >= 0),
  muestra_tienda boolean not null default false,     -- nombre visible + página /tienda/<slug>
  destaca boolean not null default false,            -- sale primero y en "Tiendas de tu ciudad"
  tendencias boolean not null default false,         -- panel de tendencias del mercado
  inventario boolean not null default false,         -- stock, SKU y costo
  vence_publicacion boolean not null default true,   -- las publicaciones vencen a los 7 días
  orden int not null default 0
);

insert into public.planes
  (codigo, nombre, precio_gs, comision_pct, max_productos, max_destacados, muestra_tienda, destaca, tendencias, inventario, vence_publicacion, orden)
values
  ('ninguno',  'Free',      0,      20, 20,   0,  false, false, false, false, true,  0),
  ('emprende', 'Emprende',  49000,  15, 100,  3,  true,  false, false, true,  false, 1),
  ('pro',      'Pro',       129000, 10, 500,  10, true,  true,  true,  true,  false, 2),
  ('business', 'Business',  299000, 7,  null, 30, true,  true,  true,  true,  false, 3)
on conflict (codigo) do nothing;

alter table public.planes enable row level security;
drop policy if exists planes_ver on public.planes;
create policy planes_ver on public.planes for select using (true);
drop policy if exists planes_admin on public.planes;
create policy planes_admin on public.planes for update using (public.es_admin()) with check (public.es_admin());

-- Tope de comisión para promociones (p. ej. 10% de lanzamiento). 0 = sin tope.
insert into public.ajustes (clave, valor) values ('comision_tope_pct', 0) on conflict (clave) do nothing;
-- Prueba gratis: 30 días de Pro
insert into public.ajustes (clave, valor) values ('dias_prueba', 30)
on conflict (clave) do update set valor = 30 where public.ajustes.valor = 15;

-- Pasar los planes viejos a los nuevos
alter table public.vendedores drop constraint if exists vendedores_plan_check;
update public.vendedores set plan = case plan when 'tienda' then 'pro' when 'premium' then 'business' end
where plan in ('tienda', 'premium');
alter table public.vendedores
  add constraint vendedores_plan_check check (plan in ('ninguno', 'emprende', 'pro', 'business'));

alter table public.pagos_suscripcion drop constraint if exists pagos_suscripcion_plan_check;
update public.pagos_suscripcion set plan = case plan when 'tienda' then 'pro' when 'premium' then 'business' end
where plan in ('tienda', 'premium');
alter table public.pagos_suscripcion
  add constraint pagos_suscripcion_plan_check check (plan in ('emprende', 'pro', 'business'));

-- Plan que rige hoy (si venció, es "ninguno" = Free)
create or replace function public.plan_vigente(p_plan text, p_vence timestamptz)
returns text
language sql
stable
as $$
  select case when p_plan in ('emprende', 'pro', 'business') and p_vence > now() then p_plan else 'ninguno' end;
$$;

-- Fila de `planes` que rige hoy para un vendedor
create or replace function public.plan_de(p_vendedor uuid)
returns public.planes
language sql
stable
security definer
set search_path = public
as $$
  select pl.* from public.planes pl
  where pl.codigo = coalesce(
    (select public.plan_vigente(v.plan, v.plan_vence_en) from public.vendedores v where v.perfil_id = p_vendedor),
    'ninguno');
$$;

-- Comisión que se cobra hoy a un vendedor (la de su plan, con el tope de promoción si hay)
create or replace function public.comision_vendedor(p_vendedor uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case when t.tope > 0 then least(c.pct, t.tope) else c.pct end
  from (select coalesce((public.plan_de(p_vendedor)).comision_pct, public.comision_pct()) as pct) c,
       (select public.ajuste('comision_tope_pct', 0) as tope) t;
$$;

-- ─────────────────────────────────────────────────────────────
-- Suscripción con los planes nuevos (mismas funciones de 0007/0009)
-- ─────────────────────────────────────────────────────────────
create or replace function public.solicitar_suscripcion(p_plan text, p_comprobante_path text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_monto bigint;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if not exists (select 1 from public.vendedores where perfil_id = v_uid) then
    raise exception 'Primero registrá tu tienda';
  end if;
  if p_plan not in ('emprende', 'pro', 'business') then raise exception 'Plan no válido'; end if;
  if p_comprobante_path is null or p_comprobante_path not like v_uid::text || '/%' then
    raise exception 'Falta el comprobante de la transferencia';
  end if;
  if exists (select 1 from public.pagos_suscripcion where vendedor_id = v_uid and estado = 'en_revision') then
    raise exception 'Ya tenés un pago en revisión. Te avisamos apenas lo validemos.';
  end if;

  select precio_gs into v_monto from public.planes where codigo = p_plan;

  insert into public.pagos_suscripcion (vendedor_id, plan, monto_gs, comprobante_path)
  values (v_uid, p_plan, v_monto, p_comprobante_path)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.extender_plan(p_vendedor uuid, p_plan text, p_dias int)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actual text;
  v_vence timestamptz;
  v_desde timestamptz;
  v_hasta timestamptz;
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
  if p_plan not in ('emprende', 'pro', 'business') then raise exception 'Plan no válido'; end if;
  if coalesce(p_dias, 0) <= 0 then raise exception 'La cantidad de días tiene que ser mayor a cero'; end if;

  select plan, plan_vence_en into v_actual, v_vence from public.vendedores where perfil_id = p_vendedor for update;
  if not found then raise exception 'Vendedor no encontrado'; end if;

  v_desde := case when public.plan_vigente(v_actual, v_vence) = p_plan then v_vence else now() end;
  v_hasta := v_desde + make_interval(days => p_dias);

  perform set_config('app.sistema', 'si', true);
  update public.vendedores set plan = p_plan, plan_vence_en = v_hasta where perfil_id = p_vendedor;
  return v_hasta;
end;
$$;

create or replace function public.activar_prueba()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_dias int := public.ajuste('dias_prueba', 30)::int;
  v_v public.vendedores;
  v_hasta timestamptz;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  select * into v_v from public.vendedores where perfil_id = v_uid for update;
  if not found then raise exception 'Primero registrá tu tienda'; end if;
  if v_v.prueba_usada_en is not null then raise exception 'Ya usaste tu prueba gratis'; end if;
  if public.plan_vigente(v_v.plan, v_v.plan_vence_en) <> 'ninguno' then
    raise exception 'Tu tienda ya tiene un plan activo';
  end if;

  v_hasta := now() + make_interval(days => v_dias);
  perform set_config('app.sistema', 'si', true);
  update public.vendedores
  set plan = 'pro', plan_vence_en = v_hasta, prueba_usada_en = now()
  where perfil_id = v_uid;
  return v_hasta;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2. Tienda propia: pasamanos.com.py/tienda/<slug>
-- ─────────────────────────────────────────────────────────────
alter table public.vendedores
  add column if not exists slug text,
  add column if not exists descripcion_tienda text not null default '';

create or replace function public.slugificar(p_texto text)
returns text
language sql
immutable
as $$
  select trim(both '-' from regexp_replace(
    translate(lower(coalesce(p_texto, '')), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc'),
    '[^a-z0-9]+', '-', 'g'));
$$;

-- Nombres que no puede usar una tienda (rutas de la app y palabras confusas)
create or replace function public.slug_reservado(p_slug text)
returns boolean
language sql
immutable
as $$
  select p_slug = any (array[
    'admin', 'api', 'tienda', 'tiendas', 'vender', 'cuenta', 'carrito', 'checkout', 'buscar', 'prenda',
    'logistica', 'pasamanos', 'soporte', 'ayuda', 'nuevo', 'nueva', 'editar', 'configuracion', 'mayoristas', 'negocios'
  ]);
$$;

create or replace function public.vendedores_slug()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_base text;
  v_cand text;
  n int := 1;
begin
  if tg_op = 'UPDATE' and new.slug is not distinct from old.slug and new.slug is not null then
    return new;
  end if;

  if coalesce(trim(new.slug), '') = '' then
    -- Se genera a partir del alias: "Mi Ropero" → mi-ropero (o mi-ropero-2 si ya existe)
    v_base := left(public.slugificar(new.alias), 36);
    if char_length(v_base) < 3 or public.slug_reservado(v_base) then v_base := 'tienda-' || v_base; end if;
    v_base := trim(both '-' from v_base);
    v_cand := v_base;
    while exists (select 1 from public.vendedores where slug = v_cand and perfil_id <> new.perfil_id) loop
      n := n + 1;
      v_cand := v_base || '-' || n;
    end loop;
    new.slug := v_cand;
    return new;
  end if;

  new.slug := public.slugificar(new.slug);
  if char_length(new.slug) < 3 or char_length(new.slug) > 40 then
    raise exception 'El nombre de la dirección tiene que tener entre 3 y 40 letras o números';
  end if;
  if public.slug_reservado(new.slug) then
    raise exception 'Ese nombre está reservado, probá con otro';
  end if;
  if exists (select 1 from public.vendedores where slug = new.slug and perfil_id <> new.perfil_id) then
    raise exception 'Esa dirección ya la usa otra tienda, probá con otra';
  end if;
  return new;
end;
$$;

drop trigger if exists vendedores_slug on public.vendedores;
create trigger vendedores_slug
  before insert or update on public.vendedores
  for each row execute function public.vendedores_slug();

-- Las tiendas que ya existen reciben su dirección a partir del alias
update public.vendedores set slug = null where slug is null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'vendedores_slug_formato') then
    alter table public.vendedores
      add constraint vendedores_slug_formato check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 40);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vendedores_descripcion_tienda_largo') then
    alter table public.vendedores
      add constraint vendedores_descripcion_tienda_largo check (char_length(descripcion_tienda) <= 300);
  end if;
end $$;
alter table public.vendedores alter column slug set not null;
create unique index if not exists vendedores_slug_idx on public.vendedores (slug);

-- ─────────────────────────────────────────────────────────────
-- 3. Inventario: stock, destacados, SKU/costo privados e historial
-- ─────────────────────────────────────────────────────────────
alter table public.prendas
  add column if not exists stock int not null default 1,
  add column if not exists destacada boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'prendas_stock_check') then
    alter table public.prendas add constraint prendas_stock_check check (stock between 0 and 99999);
  end if;
end $$;

-- Lo reservado o vendido antes de esta migración ya no tiene unidades disponibles
update public.prendas set stock = 0 where estado in ('reservada', 'vendida') and stock <> 0;

-- SKU y costo: solo los ve el dueño (y admin)
create table if not exists public.inventario (
  prenda_id uuid primary key references public.prendas (id) on delete cascade,
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  sku text not null default '' check (char_length(sku) <= 40),
  costo_gs bigint check (costo_gs is null or costo_gs >= 0),
  actualizado_en timestamptz not null default now()
);
create index if not exists inventario_vendedor_idx on public.inventario (vendedor_id);

alter table public.inventario enable row level security;
drop policy if exists inventario_ver on public.inventario;
create policy inventario_ver on public.inventario for select using (vendedor_id = auth.uid() or public.es_admin());
drop policy if exists inventario_crear on public.inventario;
create policy inventario_crear on public.inventario for insert with check (
  vendedor_id = auth.uid() and exists (select 1 from public.prendas p where p.id = prenda_id and p.vendedor_id = auth.uid())
);
drop policy if exists inventario_editar on public.inventario;
create policy inventario_editar on public.inventario for update using (vendedor_id = auth.uid() or public.es_admin())
  with check (vendedor_id = auth.uid() or public.es_admin());

-- Historial de stock (cada cambio queda registrado; nadie lo edita)
create table if not exists public.movimientos_stock (
  id bigint generated always as identity primary key,
  prenda_id uuid not null references public.prendas (id) on delete cascade,
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  cantidad int not null,             -- positivo entra, negativo sale
  stock_resultante int not null,
  motivo text not null check (motivo in ('alta', 'ajuste', 'venta', 'devolucion', 'venta_local')),
  creado_en timestamptz not null default now()
);
create index if not exists movimientos_stock_prenda_idx on public.movimientos_stock (prenda_id, creado_en desc);
create index if not exists movimientos_stock_vendedor_idx on public.movimientos_stock (vendedor_id, creado_en desc);

alter table public.movimientos_stock enable row level security;
drop policy if exists movimientos_stock_ver on public.movimientos_stock;
create policy movimientos_stock_ver on public.movimientos_stock for select using (vendedor_id = auth.uid() or public.es_admin());

create or replace function public.registrar_movimiento_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_motivo text := nullif(current_setting('app.motivo_stock', true), '');
begin
  if tg_op = 'INSERT' then
    insert into public.movimientos_stock (prenda_id, vendedor_id, cantidad, stock_resultante, motivo)
    values (new.id, new.vendedor_id, new.stock, new.stock, 'alta');
  elsif new.stock is distinct from old.stock then
    insert into public.movimientos_stock (prenda_id, vendedor_id, cantidad, stock_resultante, motivo)
    values (new.id, new.vendedor_id, new.stock - old.stock, new.stock, coalesce(v_motivo, 'ajuste'));
  end if;
  return null;
end;
$$;

drop trigger if exists prendas_movimiento_stock on public.prendas;
create trigger prendas_movimiento_stock
  after insert or update of stock on public.prendas
  for each row execute function public.registrar_movimiento_stock();

-- ─────────────────────────────────────────────────────────────
-- Reglas de la prenda: estado, vencimiento (según plan) y stock
-- (reemplaza la función de 0005)
-- ─────────────────────────────────────────────────────────────
create or replace function public.proteger_estado_prenda()
returns trigger
language plpgsql
as $$
declare
  v_sistema boolean := public.es_admin() or current_setting('app.sistema', true) = 'si';
  v_vence boolean := coalesce((public.plan_de(new.vendedor_id)).vence_publicacion, true);
  v_vencida boolean;
begin
  if tg_op = 'INSERT' then
    new.publicada_en := now();
  else
    v_vencida := v_vence and old.publicada_en <= now() - interval '7 days';

    -- Una publicación vencida no se puede comprar
    if new.estado = 'reservada' and old.estado = 'activa' and v_vencida then
      raise exception 'Alguna prenda del carrito ya no está disponible. Actualizá el carrito.';
    end if;

    if new.publicada_en is distinct from old.publicada_en then
      -- Republicar: vuelve a contar 7 días y sube al principio del catálogo.
      -- Con vencimiento, el vendedor puede hacerlo cuando faltan 2 días o menos, o ya venció.
      if not v_sistema and v_vence and old.publicada_en > now() - interval '5 days' then
        raise exception 'Vas a poder republicar cuando falten 2 días o menos para que venza';
      end if;
      new.publicada_en := now();
    elsif new.estado = 'activa' and old.estado is distinct from 'activa' then
      if old.estado in ('reservada', 'vendida') or v_vencida then
        new.publicada_en := now();
      end if;
    end if;
  end if;

  if v_sistema then
    new.actualizado_en := now();
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.estado := 'activa';
    new.stock := greatest(coalesce(new.stock, 1), 1);
  elsif old.estado = 'reservada' then
    raise exception 'No se puede editar una prenda reservada';
  elsif old.estado = 'vendida' then
    -- Reponer stock de un producto agotado lo vuelve a publicar
    if new.stock > 0 and new.estado in ('vendida', 'activa') then
      new.estado := 'activa';
      new.publicada_en := now();
    else
      raise exception 'No se puede editar una prenda vendida';
    end if;
  elsif new.estado is distinct from old.estado and new.estado not in ('activa', 'pausada', 'retirada') then
    raise exception 'No se puede cambiar a ese estado';
  end if;

  if new.estado = 'activa' and new.stock = 0 then
    raise exception 'Sin stock: cargá al menos una unidad para publicarla';
  end if;

  new.actualizado_en := now();
  return new;
end;
$$;

-- Límites del plan: productos publicados y destacados
create or replace function public.validar_limites_prenda()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan public.planes := public.plan_de(new.vendedor_id);
  v_cant int;
begin
  if public.es_admin() or current_setting('app.sistema', true) = 'si' then
    return new;
  end if;

  -- Productos publicados: al crear uno nuevo o al volver a publicar uno retirado
  if v_plan.max_productos is not null
     and (tg_op = 'INSERT' or (old.estado = 'retirada' and new.estado <> 'retirada')) then
    select count(*) into v_cant from public.prendas
    where vendedor_id = new.vendedor_id and estado in ('activa', 'pausada', 'reservada')
      and id <> new.id;
    if v_cant >= v_plan.max_productos then
      raise exception 'Tu plan % permite hasta % productos publicados. Pasate a un plan más alto para publicar más.',
        v_plan.nombre, v_plan.max_productos;
    end if;
  end if;

  -- Destacados
  if new.destacada and (tg_op = 'INSERT' or not old.destacada) then
    if v_plan.max_destacados = 0 then
      raise exception 'Los productos destacados son parte de los planes pagos';
    end if;
    select count(*) into v_cant from public.prendas
    where vendedor_id = new.vendedor_id and destacada and estado in ('activa', 'pausada') and id <> new.id;
    if v_cant >= v_plan.max_destacados then
      raise exception 'Tu plan % permite hasta % productos destacados. Quitá uno para destacar este.',
        v_plan.nombre, v_plan.max_destacados;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists prendas_validar_limites on public.prendas;
create trigger prendas_validar_limites
  before insert or update on public.prendas
  for each row execute function public.validar_limites_prenda();

-- ─────────────────────────────────────────────────────────────
-- Compra: comisión según el plan de cada vendedor y descuento de stock
-- (reemplaza crear_compra de 0006; mismas validaciones)
-- ─────────────────────────────────────────────────────────────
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
  -- Una unidad de cada producto por compra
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

  -- Bloquea las prendas para que nadie más las compre a la vez
  perform 1 from public.prendas where id = any (p_prendas) for update;

  select count(*) into v_no_disponibles
  from unnest(p_prendas) as x(id)
  left join public.prendas p on p.id = x.id
  where p.id is null or p.estado <> 'activa' or p.stock < 1 or p.vendedor_id = v_uid
     or (coalesce((public.plan_de(p.vendedor_id)).vence_publicacion, true)
         and p.publicada_en <= now() - interval '7 days');

  if v_no_disponibles > 0 then
    raise exception 'Alguna prenda del carrito ya no está disponible. Actualizá el carrito.';
  end if;

  if v_tarifa.mismo_departamento and exists (
    select 1 from public.prendas p join public.vendedores v on v.perfil_id = p.vendedor_id
    where p.id = any (p_prendas) and coalesce(v.departamento, '') <> v_depto
  ) then
    raise exception '% solo está disponible si el vendedor está en tu mismo departamento', v_tarifa.nombre;
  end if;

  insert into public.compras (comprador_id, subtotal_gs, envio_gs, total_gs, metodo_envio,
                              nombre_contacto, telefono, direccion, comprobante_path)
  values (v_uid, 0, 0, 0, p_metodo_envio, coalesce(p_nombre, ''), trim(p_telefono),
          coalesce(p_direccion, '{}'::jsonb), p_comprobante_path)
  returning id into v_compra;

  for r in
    select vendedor_id, sum(precio_gs)::bigint as subtotal
    from public.prendas where id = any (p_prendas)
    group by vendedor_id
  loop
    insert into public.pedidos (compra_id, vendedor_id, subtotal_gs, envio_gs, comision_gs, metodo_envio,
                                ciudad_destino, departamento_destino)
    values (v_compra, r.vendedor_id, r.subtotal, v_tarifa.precio_gs,
            round(r.subtotal * public.comision_vendedor(r.vendedor_id) / 100),
            p_metodo_envio, coalesce(p_direccion ->> 'ciudad', ''), v_depto)
    returning id into v_pedido;

    insert into public.pedido_items (pedido_id, prenda_id, titulo, talle, foto, precio_gs)
    select v_pedido, p.id, p.titulo, p.talle, p.fotos[1], p.precio_gs
    from public.prendas p
    where p.id = any (p_prendas) and p.vendedor_id = r.vendedor_id;

    v_subtotal := v_subtotal + r.subtotal;
    v_envio_total := v_envio_total + v_tarifa.precio_gs;
  end loop;

  update public.compras
  set subtotal_gs = v_subtotal, envio_gs = v_envio_total, total_gs = v_subtotal + v_envio_total
  where id = v_compra;

  -- Descuenta una unidad. La última unidad queda reservada (como una prenda única).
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

-- Admin aprueba el pago: solo pasan a "vendida" las que se quedaron sin stock
create or replace function public.aprobar_pago(p_compra uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;

  update public.compras
  set estado_pago = 'aprobado', validado_por = auth.uid(), validado_en = now(), motivo_rechazo = null
  where id = p_compra and estado_pago = 'en_revision';
  if not found then raise exception 'La compra no está pendiente de validación'; end if;

  update public.pedidos set estado = 'coordinar_vendedor' where compra_id = p_compra;

  perform set_config('app.sistema', 'si', true);
  update public.prendas set estado = 'vendida'
  where estado = 'reservada'
    and id in (select i.prenda_id from public.pedido_items i join public.pedidos p on p.id = i.pedido_id where p.compra_id = p_compra);

  -- Lo que le corresponde al vendedor queda retenido hasta la entrega
  insert into public.movimientos (vendedor_id, pedido_id, tipo, monto_gs, estado)
  select p.vendedor_id, p.id, 'venta', p.subtotal_gs - p.comision_gs, 'retenido'
  from public.pedidos p where p.compra_id = p_compra;

  perform public.registrar_auditoria('aprobar_pago', 'compras', p_compra::text);
end;
$$;

-- Pago rechazado: la unidad vuelve al stock
create or replace function public.rechazar_pago(p_compra uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;

  update public.compras
  set estado_pago = 'rechazado', motivo_rechazo = p_motivo, validado_por = auth.uid(), validado_en = now()
  where id = p_compra and estado_pago = 'en_revision';
  if not found then raise exception 'La compra no está pendiente de validación'; end if;

  update public.pedidos set estado = 'cancelado' where compra_id = p_compra;

  perform set_config('app.sistema', 'si', true);
  perform set_config('app.motivo_stock', 'devolucion', true);
  -- (si otra compra ya la había dejado "vendida" sin stock, vuelve a estar disponible)
  update public.prendas
  set stock = stock + 1,
      estado = case when estado in ('reservada', 'vendida') then 'activa' else estado end
  where estado <> 'retirada'
    and id in (select i.prenda_id from public.pedido_items i join public.pedidos p on p.id = i.pedido_id where p.compra_id = p_compra);
  perform set_config('app.motivo_stock', '', true);

  perform public.registrar_auditoria('rechazar_pago', 'compras', p_compra::text);
end;
$$;

-- Pedido cancelado: la unidad vuelve al stock; si estaba agotada queda pausada
create or replace function public.cancelar_pedido(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;

  update public.pedidos set estado = 'cancelado'
  where id = p_pedido and estado not in ('entregado', 'cancelado');
  if not found then raise exception 'El pedido no se puede cancelar'; end if;

  update public.movimientos set estado = 'anulado'
  where pedido_id = p_pedido and estado in ('retenido', 'disponible');

  perform set_config('app.sistema', 'si', true);
  perform set_config('app.motivo_stock', 'devolucion', true);
  update public.prendas
  set stock = stock + 1,
      estado = case when estado in ('reservada', 'vendida') then 'pausada' else estado end
  where id in (select prenda_id from public.pedido_items where pedido_id = p_pedido)
    and estado <> 'retirada';
  perform set_config('app.motivo_stock', '', true);

  perform public.registrar_auditoria('cancelar_pedido', 'pedidos', p_pedido::text);
end;
$$;

-- Columna de 0010_tipo_prenda_y_filtros.sql (por si todavía no se corrió)
alter table public.prendas add column if not exists tipo text not null default '';

-- ─────────────────────────────────────────────────────────────
-- 4. Vistas públicas
-- ─────────────────────────────────────────────────────────────
-- Catálogo: igual que 0010 (con `tipo`) + stock, destacada y slug de la tienda al final.
-- El vencimiento a 7 días depende del plan (planes.vence_publicacion).
create or replace view public.catalogo
with (security_invoker = true)
as
select
  p.id, p.vendedor_id, p.titulo, p.descripcion, p.categoria, p.talle, p.marca, p.color,
  p.estado_prenda, p.precio_gs, p.precio_original_gs, p.fotos,
  case when p.estado = 'activa' and pl.vence_publicacion and p.publicada_en <= now() - interval '7 days'
       then 'vencida' else p.estado end as estado,
  p.creado_en,
  case when pl.muestra_tienda then v.alias end as vendedor_alias,
  v.ciudad as vendedor_ciudad,
  (v.estado_kyc = 'aprobado') as vendedor_verificado,
  p.publicada_en,
  case when pl.vence_publicacion then p.publicada_en + interval '7 days' end as vence_en,
  pl.muestra_tienda as vendedor_suscripto,
  pl.destaca as vendedor_premium,
  p.detalles,
  p.detalles_nota,
  p.tipo,
  p.stock,
  (p.destacada and pl.max_destacados > 0) as destacada,
  case when pl.muestra_tienda then v.slug end as vendedor_slug
from public.prendas p
join public.vendedores v on v.perfil_id = p.vendedor_id
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en);

-- Tiendas visibles: las de planes con tienda propia
create or replace view public.tiendas
with (security_invoker = true)
as
select
  v.perfil_id as id,
  v.alias,
  v.ciudad,
  (v.estado_kyc = 'aprobado') as verificada,
  pl.destaca as premium,
  (select count(*) from public.prendas p
    where p.vendedor_id = v.perfil_id and p.estado = 'activa'
      and (not pl.vence_publicacion or p.publicada_en > now() - interval '7 days'))::int as prendas_activas,
  v.creado_en,
  v.slug,
  v.descripcion_tienda as descripcion
from public.vendedores v
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en)
where pl.muestra_tienda;

-- ─────────────────────────────────────────────────────────────
-- Panel de tendencias: ahora para los planes con `tendencias` (Pro y Business)
-- ─────────────────────────────────────────────────────────────
create or replace function public.estadisticas_mercado(p_dias int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_desde timestamptz := now() - make_interval(days => greatest(coalesce(p_dias, 30), 1));
  v_res jsonb;
begin
  if not public.es_admin() and not coalesce((public.plan_de(v_uid)).tendencias, false) then
    raise exception 'El panel de tendencias es parte de los planes Pro y Business';
  end if;

  with vendidos as (
    select i.precio_gs, i.talle, pr.categoria, nullif(trim(pr.marca), '') as marca,
           pe.vendedor_id, c.creado_en as vendido_en, pr.creado_en as publicado_en
    from public.pedido_items i
    join public.pedidos pe on pe.id = i.pedido_id
    join public.compras c on c.id = pe.compra_id
    join public.prendas pr on pr.id = i.prenda_id
    where c.estado_pago = 'aprobado' and pe.estado <> 'cancelado' and c.creado_en >= v_desde
  ),
  publicadas as (
    select categoria, precio_gs, vendedor_id
    from public.prendas
    where estado = 'activa' and publicada_en > now() - interval '7 days'
  )
  select jsonb_build_object(
    'dias', greatest(coalesce(p_dias, 30), 1),
    'total_vendidas', (select count(*) from vendidos),
    'ticket_promedio_gs', (select coalesce(round(avg(precio_gs)), 0) from vendidos),
    'por_categoria', coalesce((
      select jsonb_agg(x order by x.vendidas desc, x.categoria)
      from (
        select cat.slug as categoria, cat.nombre,
               coalesce(v.vendidas, 0) as vendidas,
               v.precio_vendido_gs,
               v.dias_en_venderse,
               p.precio_publicado_gs,
               p.publicadas,
               m.mi_precio_gs,
               coalesce(m.mis_publicadas, 0) as mis_publicadas
        from public.categorias cat
        left join (
          select categoria, count(*) as vendidas, round(avg(precio_gs)) as precio_vendido_gs,
                 round(avg(extract(epoch from (vendido_en - publicado_en)) / 86400)::numeric, 1) as dias_en_venderse
          from vendidos group by categoria
        ) v on v.categoria = cat.slug
        left join (
          select categoria, round(avg(precio_gs)) as precio_publicado_gs, count(*) as publicadas
          from publicadas where vendedor_id is distinct from v_uid group by categoria
        ) p on p.categoria = cat.slug
        left join (
          select categoria, round(avg(precio_gs)) as mi_precio_gs, count(*) as mis_publicadas
          from publicadas where vendedor_id = v_uid group by categoria
        ) m on m.categoria = cat.slug
        where coalesce(v.vendidas, 0) > 0 or coalesce(p.publicadas, 0) > 0 or coalesce(m.mis_publicadas, 0) > 0
      ) x
    ), '[]'::jsonb),
    'talles', coalesce((
      select jsonb_agg(t order by t.vendidas desc)
      from (select talle, count(*) as vendidas from vendidos group by talle order by count(*) desc limit 8) t
    ), '[]'::jsonb),
    'marcas', coalesce((
      select jsonb_agg(t order by t.vendidas desc)
      from (
        select initcap(lower(marca)) as marca, count(*) as vendidas, round(avg(precio_gs)) as precio_promedio_gs
        from vendidos where marca is not null
        group by initcap(lower(marca)) order by count(*) desc limit 8
      ) t
    ), '[]'::jsonb)
  ) into v_res;

  return v_res;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Permisos para la API
-- ─────────────────────────────────────────────────────────────
grant select on public.planes to anon, authenticated;
grant update on public.planes to authenticated;
grant select, insert, update on public.inventario to authenticated;
grant select on public.movimientos_stock to authenticated;
grant select on public.catalogo, public.tiendas to anon, authenticated;

grant execute on function public.plan_vigente(text, timestamptz) to anon, authenticated;
grant execute on function public.plan_de(uuid) to anon, authenticated;
grant execute on function public.comision_vendedor(uuid) to anon, authenticated;
grant execute on function public.slugificar(text) to anon, authenticated;
grant execute on function public.slug_reservado(text) to anon, authenticated;

select set_config('app.sistema', '', false);
