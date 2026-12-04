-- Pasamanos · 0019 · Planes Ocasional, Habitual y Profesional
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0018 antes.
--
-- Pedido de Riccardo (2026-12-04):
--   Ocasional    (antes Free,    código 'ninguno')   30 productos, sin destacados, vencen cada 7 días
--   Habitual     (antes Normal,  código 'emprende')  100 productos, 1 destacado,  vencen cada 15 días
--   Profesional  (antes Premium, código 'pro')       sin límite,   3 destacados,  vencen cada 15 días, Mayoristas (revender)
-- Mayoristas es solo para Profesional (decisión de Riccardo 2026-12-04).
-- Precios y comisiones no cambian. Todo se sigue editando en Admin → Planes
-- (ahora también los días de cada publicación y si el plan puede revender).

select set_config('app.sistema', 'si', false);

-- ─────────────────────────────────────────────────────────────
-- 1. Columnas nuevas de `planes`
-- ─────────────────────────────────────────────────────────────
alter table public.planes
  add column if not exists dias_publicacion int not null default 7,   -- días que se ve cada publicación
  add column if not exists revende boolean not null default false;    -- puede revender productos de Mayoristas

alter table public.planes drop constraint if exists planes_dias_publicacion_check;
alter table public.planes add constraint planes_dias_publicacion_check check (dias_publicacion between 1 and 90);

-- ─────────────────────────────────────────────────────────────
-- 2. Nombres y límites
-- ─────────────────────────────────────────────────────────────
update public.planes set nombre = 'Ocasional' where codigo = 'ninguno' and nombre in ('Free', 'Gratis');
update public.planes set nombre = 'Habitual' where codigo = 'emprende' and nombre in ('Normal', 'Emprende');
update public.planes set nombre = 'Profesional' where codigo = 'pro' and nombre in ('Premium', 'Pro');

update public.planes set max_productos = 30,   max_destacados = 0, vence_publicacion = true, dias_publicacion = 7,  revende = false where codigo = 'ninguno';
update public.planes set max_productos = 100,  max_destacados = 1, vence_publicacion = true, dias_publicacion = 15, revende = false where codigo = 'emprende';
update public.planes set max_productos = null, max_destacados = 3, vence_publicacion = true, dias_publicacion = 15, revende = true  where codigo = 'pro';
update public.planes set dias_publicacion = 15, revende = true where codigo = 'business';

update public.planes set descripcion = 'Para vender de vez en cuando lo que ya no usás'
where codigo = 'ninguno' and descripcion in ('', 'Para vender lo que ya no usás');

-- ─────────────────────────────────────────────────────────────
-- 3. Ajustes por el cambio
-- ─────────────────────────────────────────────────────────────
-- Si alguien tenía más destacados que los que permite su plan ahora, quedan los más recientes
update public.prendas p set destacada = false
from (
  select p2.id,
         row_number() over (partition by p2.vendedor_id order by p2.actualizado_en desc) as n,
         coalesce((public.plan_de(p2.vendedor_id)).max_destacados, 0) as maximo
  from public.prendas p2
  where p2.destacada
) x
where x.id = p.id and x.n > x.maximo;

-- Antes los planes pagos no vencían: sus publicaciones activas arrancan hoy con 15 días
-- (así nada desaparece de golpe). Solo una vez: se marca en `ajustes`.
do $$
begin
  if not exists (select 1 from public.ajustes where clave = 'migracion_0019_republicado') then
    update public.prendas p set publicada_en = now()
    from public.vendedores v
    where v.perfil_id = p.vendedor_id
      and p.estado in ('activa', 'pausada')
      and public.plan_vigente(v.plan, v.plan_vence_en) <> 'ninguno';
    insert into public.ajustes (clave, valor) values ('migracion_0019_republicado', 1);
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────
-- 4. Vencimiento según los días del plan
-- ─────────────────────────────────────────────────────────────
-- ¿Ya venció esta publicación? (según el plan que el vendedor tiene hoy)
create or replace function public.publicacion_vencida(p_vendedor uuid, p_publicada timestamptz)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(pl.vence_publicacion, true)
     and p_publicada <= now() - make_interval(days => greatest(coalesce(pl.dias_publicacion, 7), 1))
  from (select (public.plan_de(p_vendedor)).*) pl;
$$;
grant execute on function public.publicacion_vencida(uuid, timestamptz) to anon, authenticated;

-- Reglas de la prenda (igual que 0011, con los días del plan)
create or replace function public.proteger_estado_prenda()
returns trigger
language plpgsql
as $$
declare
  v_sistema boolean := public.es_admin() or current_setting('app.sistema', true) = 'si';
  v_plan public.planes := public.plan_de(new.vendedor_id);
  v_vence boolean := coalesce(v_plan.vence_publicacion, true);
  v_dias int := greatest(coalesce(v_plan.dias_publicacion, 7), 1);
  v_vencida boolean;
begin
  if tg_op = 'INSERT' then
    new.publicada_en := now();
  else
    v_vencida := v_vence and old.publicada_en <= now() - make_interval(days => v_dias);

    -- Una publicación vencida no se puede comprar
    if new.estado = 'reservada' and old.estado = 'activa' and v_vencida then
      raise exception 'Alguna prenda del carrito ya no está disponible. Actualizá el carrito.';
    end if;

    if new.publicada_en is distinct from old.publicada_en then
      -- Republicar: vuelve a contar los días del plan (7 o 15) y sube al principio del catálogo.
      -- Con vencimiento, el vendedor puede hacerlo cuando faltan 2 días o menos, o ya venció.
      if not v_sistema and v_vence and old.publicada_en > now() - make_interval(days => greatest(v_dias - 2, 0)) then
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

-- Ofertas (igual que 0016, con los días del plan)
create or replace function public.hacer_oferta(p_prenda uuid, p_monto bigint, p_mensaje text default '')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_p public.prendas%rowtype;
  v_minimo bigint;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión para ofertar'; end if;

  select * into v_p from public.prendas where id = p_prenda;
  if v_p.id is null then raise exception 'La prenda no existe'; end if;
  if v_p.vendedor_id = v_uid then raise exception 'No podés ofertar por tu propia prenda'; end if;
  if v_p.estado <> 'activa' or v_p.stock < 1
     or public.publicacion_vencida(v_p.vendedor_id, v_p.publicada_en) then
    raise exception 'Esta prenda ya no está disponible';
  end if;

  v_minimo := greatest(5000, ceil(v_p.precio_gs / 2.0)::bigint);
  if p_monto is null or p_monto >= v_p.precio_gs then
    raise exception 'La oferta tiene que ser menor al precio publicado';
  end if;
  if p_monto < v_minimo then
    raise exception 'La oferta mínima para esta prenda es Gs. %', replace(to_char(v_minimo, 'FM999,999,999'), ',', '.');
  end if;

  if exists (
    select 1 from public.ofertas
    where prenda_id = p_prenda and comprador_id = v_uid
      and estado in ('pendiente', 'aceptada') and vence_en > now()
  ) then
    raise exception 'Ya tenés una oferta abierta por esta prenda';
  end if;

  if (select count(*) from public.ofertas where prenda_id = p_prenda and comprador_id = v_uid) >= 3 then
    raise exception 'Llegaste al máximo de 3 ofertas por esta prenda';
  end if;

  insert into public.ofertas (prenda_id, comprador_id, vendedor_id, monto_gs, precio_publicado_gs, mensaje)
  values (p_prenda, v_uid, v_p.vendedor_id, p_monto, v_p.precio_gs, left(coalesce(trim(p_mensaje), ''), 200))
  returning id into v_id;

  return v_id;
end;
$$;

-- Compra (igual que 0016, con los días del plan)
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
     or public.publicacion_vencida(p.vendedor_id, p.publicada_en);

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
    -- Precio de cada prenda para este comprador (oferta aceptada o publicado)
    select p.vendedor_id, sum(public.precio_para_comprador(p.id, v_uid))::bigint as subtotal
    from public.prendas p where p.id = any (p_prendas)
    group by p.vendedor_id
  loop
    insert into public.pedidos (compra_id, vendedor_id, subtotal_gs, envio_gs, comision_gs, metodo_envio,
                                ciudad_destino, departamento_destino)
    values (v_compra, r.vendedor_id, r.subtotal, v_tarifa.precio_gs,
            round(r.subtotal * public.comision_vendedor(r.vendedor_id) / 100),
            p_metodo_envio, coalesce(p_direccion ->> 'ciudad', ''), v_depto)
    returning id into v_pedido;

    insert into public.pedido_items (pedido_id, prenda_id, titulo, talle, foto, precio_gs)
    select v_pedido, p.id, p.titulo, p.talle, p.fotos[1], public.precio_para_comprador(p.id, v_uid)
    from public.prendas p
    where p.id = any (p_prendas) and p.vendedor_id = r.vendedor_id;

    v_subtotal := v_subtotal + r.subtotal;
    v_envio_total := v_envio_total + v_tarifa.precio_gs;
  end loop;

  update public.compras
  set subtotal_gs = v_subtotal, envio_gs = v_envio_total, total_gs = v_subtotal + v_envio_total
  where id = v_compra;

  -- Las ofertas aceptadas que se usaron quedan "compradas"
  update public.ofertas
  set estado = 'comprada', compra_id = v_compra
  where comprador_id = v_uid and prenda_id = any (p_prendas)
    and estado = 'aceptada' and vence_en > now();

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

-- Catálogo: igual que 0018, con los días del plan
create or replace view public.catalogo
with (security_invoker = true)
as
select
  p.id, p.vendedor_id, p.titulo, p.descripcion, p.categoria, p.talle, p.marca, p.color,
  p.estado_prenda, p.precio_gs, p.precio_original_gs, p.fotos,
  case when p.estado = 'activa' and pl.vence_publicacion
            and p.publicada_en <= now() - make_interval(days => greatest(pl.dias_publicacion, 1))
       then 'vencida' else p.estado end as estado,
  p.creado_en,
  case when pl.muestra_tienda then v.alias end as vendedor_alias,
  v.ciudad as vendedor_ciudad,
  (v.estado_kyc = 'aprobado') as vendedor_verificado,
  p.publicada_en,
  case when pl.vence_publicacion then p.publicada_en + make_interval(days => greatest(pl.dias_publicacion, 1)) end as vence_en,
  pl.muestra_tienda as vendedor_suscripto,
  pl.destaca as vendedor_premium,
  p.detalles,
  p.detalles_nota,
  p.tipo,
  p.stock,
  (p.destacada and pl.max_destacados > 0) as destacada,
  case when pl.muestra_tienda then v.slug end as vendedor_slug,
  p.origen
from public.prendas p
join public.vendedores v on v.perfil_id = p.vendedor_id
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en);

-- Tiendas: igual que 0011, con los días del plan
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
      and (not pl.vence_publicacion
           or p.publicada_en > now() - make_interval(days => greatest(pl.dias_publicacion, 1))))::int as prendas_activas,
  v.creado_en,
  v.slug,
  v.descripcion_tienda as descripcion
from public.vendedores v
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en)
where pl.muestra_tienda;

grant select on public.catalogo, public.tiendas to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 5. Mayoristas: revender es solo para Profesional (planes.revende, editable en Admin → Planes)
-- ─────────────────────────────────────────────────────────────
create or replace function public.validar_plan_revendedor()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.es_admin() or current_setting('app.sistema', true) = 'si' then
    return new;
  end if;
  if not coalesce((public.plan_de(new.revendedor_id)).revende, false) then
    raise exception 'Revender productos de Mayoristas es parte del plan Profesional';
  end if;
  return new;
end;
$$;

drop trigger if exists pedidos_mayoristas_plan on public.pedidos_mayoristas;
create trigger pedidos_mayoristas_plan
  before insert on public.pedidos_mayoristas
  for each row execute function public.validar_plan_revendedor();

select set_config('app.sistema', '', false);
