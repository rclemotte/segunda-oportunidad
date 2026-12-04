-- 0017 · Descuento por cantidad (varias prendas de la misma tienda)
--
-- Idea de Ángel (2026-12-04): que convenga llevar varias prendas de una misma tienda.
-- • El vendedor lo activa si quiere: % para 2 prendas y % para 3 o más (0 = apagado, tope 20%).
-- • Se aplica al subtotal de esa tienda dentro de la compra.
-- • La comisión de Pasamanos se calcula sobre el subtotal YA con descuento:
--   el descuento lo pone el vendedor y Pasamanos solo deja de cobrar comisión sobre lo descontado.
-- • Admin → Planes decide qué planes pueden usarlo (planes.descuento_cantidad).
-- • El envío ya se cobra una vez por tienda (no por prenda): no cambia.
--
-- pedidos.subtotal_gs y compras.subtotal_gs pasan a ser el monto CON descuento (así saldo,
-- ventas y liquidaciones siguen igual); el descuento queda aparte en descuento_gs.
-- pedido_items.precio_gs sigue siendo el precio de cada prenda antes del descuento por cantidad
-- (el publicado o el de la oferta aceptada, 0016). El descuento se suma encima de las ofertas.
--
-- Va después de 0016_ofertas.sql (también redefine crear_compra).

select set_config('app.sistema', 'si', false);

alter table public.planes add column if not exists descuento_cantidad boolean not null default true;

alter table public.vendedores add column if not exists descuento_2_pct numeric not null default 0;
alter table public.vendedores add column if not exists descuento_3_pct numeric not null default 0;
alter table public.vendedores drop constraint if exists vendedores_descuento_cantidad_check;
alter table public.vendedores add constraint vendedores_descuento_cantidad_check
  check (descuento_2_pct between 0 and 20 and descuento_3_pct between 0 and 20);

alter table public.pedidos add column if not exists descuento_gs bigint not null default 0;
alter table public.compras add column if not exists descuento_gs bigint not null default 0;

-- % de descuento que corresponde a una tienda por llevar p_cantidad prendas (0 si no tiene).
create or replace function public.descuento_cantidad_pct(p_vendedor uuid, p_cantidad int)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not coalesce((public.plan_de(p_vendedor)).descuento_cantidad, false) then 0
    when p_cantidad >= 3 then greatest(v.descuento_2_pct, v.descuento_3_pct)
    when p_cantidad = 2 then v.descuento_2_pct
    else 0
  end
  from public.vendedores v where v.perfil_id = p_vendedor;
$$;

-- Escalones vigentes de varias tiendas a la vez (para carrito, checkout y ficha de prenda).
create or replace function public.descuentos_cantidad(p_vendedores uuid[])
returns table (vendedor_id uuid, pct_2 numeric, pct_3 numeric)
language sql
stable
security definer
set search_path = public
as $$
  select v.perfil_id, public.descuento_cantidad_pct(v.perfil_id, 2), public.descuento_cantidad_pct(v.perfil_id, 3)
  from public.vendedores v
  where v.perfil_id = any (p_vendedores);
$$;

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
  v_desc bigint;
  v_neto bigint;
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
    -- Precio de cada prenda para este comprador (oferta aceptada o publicado, 0016)
    select p.vendedor_id, sum(public.precio_para_comprador(p.id, v_uid))::bigint as bruto, count(*)::int as cantidad
    from public.prendas p where p.id = any (p_prendas)
    group by p.vendedor_id
  loop
    -- Descuento por cantidad de la tienda (lo pone el vendedor). La comisión se calcula
    -- sobre el subtotal ya con descuento: Pasamanos no pone plata.
    v_desc := round(r.bruto * public.descuento_cantidad_pct(r.vendedor_id, r.cantidad) / 100);
    v_neto := r.bruto - v_desc;

    insert into public.pedidos (compra_id, vendedor_id, subtotal_gs, descuento_gs, envio_gs, comision_gs, metodo_envio,
                                ciudad_destino, departamento_destino)
    values (v_compra, r.vendedor_id, v_neto, v_desc, v_tarifa.precio_gs,
            round(v_neto * public.comision_vendedor(r.vendedor_id) / 100),
            p_metodo_envio, coalesce(p_direccion ->> 'ciudad', ''), v_depto)
    returning id into v_pedido;

    insert into public.pedido_items (pedido_id, prenda_id, titulo, talle, foto, precio_gs)
    select v_pedido, p.id, p.titulo, p.talle, p.fotos[1], public.precio_para_comprador(p.id, v_uid)
    from public.prendas p
    where p.id = any (p_prendas) and p.vendedor_id = r.vendedor_id;

    v_subtotal := v_subtotal + v_neto;
    v_descuento := v_descuento + v_desc;
    v_envio_total := v_envio_total + v_tarifa.precio_gs;
  end loop;

  update public.compras
  set subtotal_gs = v_subtotal, descuento_gs = v_descuento, envio_gs = v_envio_total, total_gs = v_subtotal + v_envio_total
  where id = v_compra;

  -- Las ofertas aceptadas que se usaron quedan "compradas" (0016)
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


grant execute on function public.crear_compra(uuid[], text, text, text, jsonb, text) to authenticated;
grant execute on function public.descuento_cantidad_pct(uuid, int) to anon, authenticated;
grant execute on function public.descuentos_cantidad(uuid[]) to anon, authenticated;

select set_config('app.sistema', '', false);
