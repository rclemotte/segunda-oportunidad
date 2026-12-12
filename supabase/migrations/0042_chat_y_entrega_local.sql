-- 0042 · Logística tanda 4: entregas locales hasta 40 km (pin del comprador y del vendedor)
-- y chat del pedido después del pago (comprador, vendedor y Pasamanos).
-- Va después de la 0041. Se puede correr más de una vez.

-- ─────────────────────────────────────────────────────────────
-- 1. Entregas locales: Moto Bolt, Uber Envíos y entrega en mano solo con los dos pines y a 40 km o menos
-- ─────────────────────────────────────────────────────────────
insert into public.ajustes (clave, valor) values ('local_km_max', 40) on conflict (clave) do nothing;

alter table public.tarifas_envio add column if not exists max_km boolean not null default false;

insert into public.tarifas_envio (codigo, nombre, descripcion, precio_gs, activo, orden, precio_variable, mismo_departamento)
values ('entrega_en_mano', 'Entrega en mano', 'Coordinás con el vendedor por el chat del pedido un punto de encuentro cercano', 0, true, 0, false, false)
on conflict (codigo) do nothing;

-- La regla vieja (mismo departamento) se reemplaza por la distancia
update public.tarifas_envio set mismo_departamento = false, max_km = true where codigo in ('moto_bolt', 'uber_envios', 'entrega_en_mano');

create or replace function public.km_entre(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric)
returns numeric
language sql
immutable
as $$
  select (2 * 6371 * asin(sqrt(
    power(sin(radians((lat2 - lat1) / 2)), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians((lng2 - lng1) / 2)), 2)
  )))::numeric;
$$;

-- ¿El comprador (en ese punto) está a 40 km o menos de todos los vendedores del carrito?
-- No devuelve distancias ni ubicaciones: solo si se puede y por qué no.
create or replace function public.entrega_local_posible(p_prendas uuid[], p_lat numeric, p_lng numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_max numeric := coalesce((select valor from public.ajustes where clave = 'local_km_max'), 40);
  v_vend int;
  v_sin_pin int;
  v_lejos int;
begin
  select count(distinct p.vendedor_id),
         count(distinct p.vendedor_id) filter (where vp.lat_retiro is null or vp.lng_retiro is null),
         count(distinct p.vendedor_id) filter (where vp.lat_retiro is not null and p_lat is not null
                                                 and public.km_entre(p_lat, p_lng, vp.lat_retiro, vp.lng_retiro) > v_max)
    into v_vend, v_sin_pin, v_lejos
  from public.prendas p
  left join public.vendedores_privado vp on vp.perfil_id = p.vendedor_id
  where p.id = any (p_prendas);
  return jsonb_build_object(
    'ok', p_lat is not null and v_vend > 0 and v_sin_pin = 0 and v_lejos = 0,
    'km_max', v_max,
    'sin_pin_comprador', p_lat is null,
    'vendedores_sin_pin', v_sin_pin,
    'vendedores_lejos', v_lejos);
end;
$$;

-- Control en la base: un pedido con entrega local necesita los dos pines a 40 km o menos
create or replace function public.pedidos_validar_local()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_local boolean;
  v_dir jsonb;
  v_lat numeric;
  v_lng numeric;
  vp record;
  v_max numeric := coalesce((select valor from public.ajustes where clave = 'local_km_max'), 40);
begin
  select max_km into v_local from public.tarifas_envio where codigo = new.metodo_envio;
  if not coalesce(v_local, false) then return new; end if;
  select direccion into v_dir from public.compras where id = new.compra_id;
  v_lat := nullif(v_dir ->> 'lat', '')::numeric;
  v_lng := nullif(v_dir ->> 'lng', '')::numeric;
  if v_lat is null or v_lng is null then
    raise exception 'Para esta forma de entrega marcá tu ubicación en el mapa';
  end if;
  select lat_retiro, lng_retiro into vp from public.vendedores_privado where perfil_id = new.vendedor_id;
  if vp.lat_retiro is null or vp.lng_retiro is null then
    raise exception 'Esta forma de entrega no está disponible para este vendedor (no marcó su ubicación)';
  end if;
  if public.km_entre(v_lat, v_lng, vp.lat_retiro, vp.lng_retiro) > v_max then
    raise exception 'Esta forma de entrega es solo para distancias de hasta % km', v_max;
  end if;
  return new;
end;
$$;

drop trigger if exists pedidos_validar_local on public.pedidos;
create trigger pedidos_validar_local before insert on public.pedidos
  for each row execute function public.pedidos_validar_local();

-- ─────────────────────────────────────────────────────────────
-- 2. Chat del pedido (se abre con el pago aprobado y queda abierto hasta 15 días después de la entrega)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.pedido_mensajes (
  id bigserial primary key,
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  autor uuid references public.perfiles (id) on delete set null,
  rol text not null check (rol in ('comprador', 'vendedor', 'pasamanos')),
  texto text not null check (char_length(trim(texto)) between 1 and 1000),
  creado_en timestamptz not null default now()
);
create index if not exists pedido_mensajes_pedido_idx on public.pedido_mensajes (pedido_id, creado_en);

-- Rol del usuario actual en el chat de un pedido (null si no participa)
create or replace function public.chat_rol(p_pedido uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p.vendedor_id = auth.uid() then 'vendedor'
    when c.comprador_id = auth.uid() then 'comprador'
    when exists (select 1 from public.perfiles pf where pf.id = auth.uid() and pf.rol in ('admin', 'logistica')) then 'pasamanos'
  end
  from public.pedidos p join public.compras c on c.id = p.compra_id
  where p.id = p_pedido;
$$;

create or replace function public.chat_abierto(p_pedido uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select c.estado_pago = 'aprobado'
     and (p.estado not in ('entregado', 'cancelado')
          or coalesce(p.entregado_en, p.creado_en) > now() - interval '15 days')
  from public.pedidos p join public.compras c on c.id = p.compra_id
  where p.id = p_pedido;
$$;

alter table public.pedido_mensajes enable row level security;
drop policy if exists pedido_mensajes_ver on public.pedido_mensajes;
create policy pedido_mensajes_ver on public.pedido_mensajes for select using (public.chat_rol(pedido_id) is not null);
grant select on public.pedido_mensajes to authenticated;

create or replace function public.chat_enviar(p_pedido uuid, p_texto text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_rol(p_pedido);
  v_id bigint;
  p record;
  v_corto text := left(trim(p_texto), 140);
begin
  if v_rol is null then raise exception 'No participás de este pedido'; end if;
  if not coalesce(public.chat_abierto(p_pedido), false) then
    raise exception 'El chat se abre cuando se aprueba el pago y se cierra 15 días después de la entrega';
  end if;
  if coalesce(trim(p_texto), '') = '' then raise exception 'Escribí un mensaje'; end if;
  insert into public.pedido_mensajes (pedido_id, autor, rol, texto) values (p_pedido, auth.uid(), v_rol, trim(left(p_texto, 1000)))
  returning id into v_id;

  select pe.id, pe.vendedor_id, c.comprador_id, c.numero into p
  from public.pedidos pe join public.compras c on c.id = pe.compra_id where pe.id = p_pedido;
  -- Aviso a las otras partes (sin email: es una conversación)
  if v_rol <> 'comprador' then
    perform public.notificar(p.comprador_id, 'Mensaje sobre tu compra #' || p.numero, v_corto, '/cuenta/compras', p_pedido, false);
  end if;
  if v_rol <> 'vendedor' then
    perform public.notificar(p.vendedor_id, 'Mensaje sobre tu venta #' || p.numero, v_corto, '/vender/ventas/' || p_pedido, p_pedido, false);
  end if;
  return v_id;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
revoke execute on function public.entrega_local_posible(uuid[], numeric, numeric) from public, anon;
revoke execute on function public.pedidos_validar_local() from public, anon, authenticated;
revoke execute on function public.chat_enviar(uuid, text) from public, anon;
grant execute on function public.entrega_local_posible(uuid[], numeric, numeric) to authenticated;
grant execute on function public.chat_enviar(uuid, text) to authenticated;
grant execute on function public.chat_rol(uuid) to authenticated;
grant execute on function public.chat_abierto(uuid) to authenticated;
