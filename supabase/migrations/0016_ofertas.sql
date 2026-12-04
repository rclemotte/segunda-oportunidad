-- ─────────────────────────────────────────────────────────────
-- 0016 · Ofertas por prenda
-- El comprador ofrece un precio menor; el vendedor acepta o rechaza.
-- Si acepta, el comprador tiene 24 h para comprarla a ese precio
-- (por el flujo normal: carrito → transferencia → admin → logística).
--
-- Reglas:
--  · la oferta es menor al precio y al menos la mitad (mínimo Gs. 5.000)
--  · una oferta abierta (pendiente o aceptada) por comprador y prenda
--  · hasta 3 ofertas por comprador y prenda
--  · el vendedor tiene 48 h para responder; si no, vence
--  · aceptar una oferta no reserva la prenda: si otro la compra antes, se pierde
--  · si el admin rechaza el pago, la oferta vuelve a quedar aceptada 24 h más
-- Reemplaza crear_compra de 0011 (mismas validaciones + precio de la oferta).
-- ─────────────────────────────────────────────────────────────

create table if not exists public.ofertas (
  id uuid primary key default gen_random_uuid(),
  prenda_id uuid not null references public.prendas (id) on delete cascade,
  comprador_id uuid not null references public.perfiles (id) on delete cascade,
  vendedor_id uuid not null references public.perfiles (id) on delete cascade,
  monto_gs bigint not null check (monto_gs >= 5000),
  precio_publicado_gs bigint not null,
  mensaje text not null default '' check (char_length(mensaje) <= 200),
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'aceptada', 'rechazada', 'cancelada', 'comprada')),
  motivo_rechazo text not null default '',
  vence_en timestamptz not null default now() + interval '48 hours',
  respondida_en timestamptz,
  compra_id uuid references public.compras (id) on delete set null,
  creado_en timestamptz not null default now()
);

create index if not exists ofertas_vendedor_idx on public.ofertas (vendedor_id, estado, creado_en desc);
create index if not exists ofertas_comprador_idx on public.ofertas (comprador_id, creado_en desc);
create index if not exists ofertas_prenda_idx on public.ofertas (prenda_id, comprador_id);

alter table public.ofertas enable row level security;

drop policy if exists ofertas_ver on public.ofertas;
create policy ofertas_ver on public.ofertas for select
  using (comprador_id = auth.uid() or vendedor_id = auth.uid() or public.es_admin());
-- Sin políticas de insert/update/delete: todo pasa por las funciones de abajo.

grant select on public.ofertas to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Hacer una oferta
-- ─────────────────────────────────────────────────────────────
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
     or (coalesce((public.plan_de(v_p.vendedor_id)).vence_publicacion, true)
         and v_p.publicada_en <= now() - interval '7 days') then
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

-- ─────────────────────────────────────────────────────────────
-- El vendedor acepta o rechaza
-- ─────────────────────────────────────────────────────────────
create or replace function public.responder_oferta(p_oferta uuid, p_aceptar boolean, p_motivo text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_o public.ofertas%rowtype;
  v_estado text;
begin
  select * into v_o from public.ofertas where id = p_oferta for update;
  if v_o.id is null or v_o.vendedor_id <> auth.uid() then
    raise exception 'Oferta no encontrada';
  end if;
  if v_o.estado <> 'pendiente' then raise exception 'Esta oferta ya fue respondida'; end if;
  if v_o.vence_en <= now() then raise exception 'Esta oferta ya venció'; end if;

  if p_aceptar then
    select estado into v_estado from public.prendas where id = v_o.prenda_id;
    if v_estado <> 'activa' then
      raise exception 'La prenda no está activa: no se puede aceptar la oferta';
    end if;
    update public.ofertas
    set estado = 'aceptada', respondida_en = now(), vence_en = now() + interval '24 hours'
    where id = p_oferta;
  else
    update public.ofertas
    set estado = 'rechazada', respondida_en = now(), motivo_rechazo = left(coalesce(trim(p_motivo), ''), 200)
    where id = p_oferta;
  end if;
end;
$$;

-- El comprador retira su oferta (pendiente o aceptada)
create or replace function public.cancelar_oferta(p_oferta uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.ofertas set estado = 'cancelada'
  where id = p_oferta and comprador_id = auth.uid() and estado in ('pendiente', 'aceptada');
  if not found then raise exception 'No se puede cancelar esta oferta'; end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Precio que paga el usuario actual (con su oferta aceptada, si tiene)
-- Lo usa el carrito para mostrar el monto correcto a transferir.
-- ─────────────────────────────────────────────────────────────
create or replace function public.precio_para_comprador(p_prenda uuid, p_comprador uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select min(o.monto_gs) from public.ofertas o
     where o.prenda_id = p_prenda and o.comprador_id = p_comprador
       and o.estado = 'aceptada' and o.vence_en > now()),
    (select precio_gs from public.prendas where id = p_prenda)
  );
$$;

create or replace function public.precios_vigentes(p_prendas uuid[])
returns table (id uuid, precio_gs bigint, con_oferta boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id,
         public.precio_para_comprador(p.id, auth.uid()),
         public.precio_para_comprador(p.id, auth.uid()) < p.precio_gs
  from public.prendas p
  where p.id = any (p_prendas);
$$;

-- ─────────────────────────────────────────────────────────────
-- Compra (reemplaza 0011): cada prenda se cobra al precio de la oferta
-- aceptada del comprador, si la tiene; la oferta queda "comprada".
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

-- Pago rechazado: la oferta vuelve a estar aceptada 24 h más
create or replace function public.reabrir_ofertas_pago_rechazado()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado_pago = 'rechazado' and old.estado_pago is distinct from 'rechazado' then
    update public.ofertas
    set estado = 'aceptada', compra_id = null, vence_en = now() + interval '24 hours'
    where compra_id = new.id and estado = 'comprada';
  end if;
  return new;
end;
$$;

drop trigger if exists compras_reabrir_ofertas on public.compras;
create trigger compras_reabrir_ofertas
  after update of estado_pago on public.compras
  for each row execute function public.reabrir_ofertas_pago_rechazado();

-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
revoke execute on function public.hacer_oferta(uuid, bigint, text) from public, anon;
revoke execute on function public.responder_oferta(uuid, boolean, text) from public, anon;
revoke execute on function public.cancelar_oferta(uuid) from public, anon;
revoke execute on function public.precio_para_comprador(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.reabrir_ofertas_pago_rechazado() from public, anon, authenticated;
revoke execute on function public.crear_compra(uuid[], text, text, text, jsonb, text) from public, anon;

grant execute on function public.hacer_oferta(uuid, bigint, text) to authenticated;
grant execute on function public.responder_oferta(uuid, boolean, text) to authenticated;
grant execute on function public.cancelar_oferta(uuid) to authenticated;
grant execute on function public.precios_vigentes(uuid[]) to anon, authenticated;
grant execute on function public.crear_compra(uuid[], text, text, text, jsonb, text) to authenticated;
