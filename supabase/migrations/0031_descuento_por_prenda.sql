-- ─────────────────────────────────────────────────────────────
-- 0031 · Descuento progresivo prenda por prenda (PDF de Ángel "Promociones y planes",
--        decisión de Riccardo 2026-12-09)
--
-- Antes (0026/0028): un % sobre todo el subtotal de la tienda según la cantidad.
-- Ahora: dentro de cada tienda las prendas se ordenan de la más cara a la más barata
-- (empate por id). La 1ª va a precio normal, la 2ª con descuento_2_pct, la 3ª con
-- descuento_3_pct y la 4ª y siguientes con descuento_4_pct. Cada vendedor elige sus %
-- (0 a 20; sugerido 5/10/15). Lo pone el vendedor; el aporte de Pasamanos arranca en 0
-- (no hay aporte implementado todavía). La comisión se calcula sobre el precio con descuento.
-- Se guarda el % y el descuento de cada línea en pedido_items.
-- También: no se puede comprar a un vendedor suspendido (0030), aunque tenga stock > 1.
--
-- Va después de 0030. Ejecutar en Supabase: SQL Editor > New query > "Run". Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

select set_config('app.sistema', 'si', false);

alter table public.pedido_items add column if not exists descuento_pct numeric not null default 0;
alter table public.pedido_items add column if not exists descuento_gs bigint not null default 0;

-- % de la prenda en la posición p_pos (1 = la más cara) para esa tienda; 0 si su plan no lo permite.
create or replace function public.descuento_posicion_pct(p_vendedor uuid, p_pos int)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not coalesce((public.plan_de(p_vendedor)).descuento_cantidad, false) then 0
    when p_pos >= 4 then v.descuento_4_pct
    when p_pos = 3 then v.descuento_3_pct
    when p_pos = 2 then v.descuento_2_pct
    else 0
  end
  from public.vendedores v where v.perfil_id = p_vendedor;
$$;

-- Escalones de varias tiendas (carrito, checkout, ficha): ahora % por posición, sin "el mayor de los anteriores"
create or replace function public.descuentos_cantidad(p_vendedores uuid[])
returns table (vendedor_id uuid, pct_2 numeric, pct_3 numeric, pct_4 numeric)
language sql
stable
security definer
set search_path = public
as $$
  select v.perfil_id,
         public.descuento_posicion_pct(v.perfil_id, 2),
         public.descuento_posicion_pct(v.perfil_id, 3),
         public.descuento_posicion_pct(v.perfil_id, 4)
  from public.vendedores v
  where v.perfil_id = any (p_vendedores);
$$;

-- Las prendas de una tienda dentro de una compra, con su posición y descuento (uso interno de crear_compra)
create or replace function public.lineas_descuento(p_prendas uuid[], p_vendedor uuid, p_comprador uuid)
returns table (prenda_id uuid, titulo text, talle text, foto text, precio bigint, pct numeric, descuento bigint)
language sql
stable
security definer
set search_path = public
as $$
  select x.id, x.titulo, x.talle, x.foto, x.precio,
         public.descuento_posicion_pct(p_vendedor, x.pos::int),
         round(x.precio * public.descuento_posicion_pct(p_vendedor, x.pos::int) / 100)::bigint
  from (
    select p.id, p.titulo, p.talle, p.fotos[1] as foto, public.precio_para_comprador(p.id, p_comprador)::bigint as precio,
           row_number() over (order by public.precio_para_comprador(p.id, p_comprador) desc, p.id) as pos
    from public.prendas p
    where p.id = any (p_prendas) and p.vendedor_id = p_vendedor
  ) x;
$$;

revoke execute on function public.lineas_descuento(uuid[], uuid, uuid) from public, anon, authenticated;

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

  insert into public.compras (comprador_id, subtotal_gs, envio_gs, total_gs, metodo_envio,
                              nombre_contacto, telefono, direccion, comprobante_path)
  values (v_uid, 0, 0, 0, p_metodo_envio, coalesce(p_nombre, ''), trim(p_telefono),
          coalesce(p_direccion, '{}'::jsonb), p_comprobante_path)
  returning id into v_compra;

  for r in
    select distinct p.vendedor_id from public.prendas p where p.id = any (p_prendas)
  loop
    -- Descuento progresivo por prenda (0031): dentro de la tienda, de la más cara a la más barata
    -- (empate por id); 1ª a precio normal, 2ª/3ª/4ª+ con el % que eligió el vendedor.
    -- Lo pone el vendedor: la comisión se calcula sobre el subtotal ya con descuento.
    select coalesce(sum(precio), 0), coalesce(sum(descuento), 0) into v_neto, v_desc
    from public.lineas_descuento(p_prendas, r.vendedor_id, v_uid);
    v_neto := v_neto - v_desc;

    insert into public.pedidos (compra_id, vendedor_id, subtotal_gs, descuento_gs, envio_gs, comision_gs, metodo_envio,
                                ciudad_destino, departamento_destino)
    values (v_compra, r.vendedor_id, v_neto, v_desc, v_tarifa.precio_gs,
            round(v_neto * public.comision_vendedor(r.vendedor_id) / 100),
            p_metodo_envio, coalesce(p_direccion ->> 'ciudad', ''), v_depto)
    returning id into v_pedido;

    -- precio_gs = precio antes del descuento (publicado u oferta); el descuento queda por línea
    insert into public.pedido_items (pedido_id, prenda_id, titulo, talle, foto, precio_gs, descuento_pct, descuento_gs)
    select v_pedido, prenda_id, titulo, talle, foto, precio, pct, descuento
    from public.lineas_descuento(p_prendas, r.vendedor_id, v_uid);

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
grant execute on function public.descuento_posicion_pct(uuid, int) to anon, authenticated;
grant execute on function public.descuentos_cantidad(uuid[]) to anon, authenticated;

select set_config('app.sistema', '', false);
