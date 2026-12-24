-- ─────────────────────────────────────────────────────────────
-- 0105 · Pasamanos Profesional, etapa 1: ventas por canal, cuotas, cobranzas y resumen del negocio
-- (pedido de Riccardo, 2026-12-24). Amplía el punto de venta de 0012; no crea un sistema aparte.
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
--
-- * Ventas: canal Facebook, renglones de productos que no están cargados en Pasamanos y venta a crédito.
-- * Crédito: la venta genera cuotas (venta_cuotas). La plata que entra es un cobro (venta_cobros):
--   la entrega inicial y cada pago. Un pago puede ser parcial y se aplica a la cuota más vieja.
-- * Sin duplicar: la venta cuenta una sola vez como venta; la caja suma solo los cobros en efectivo.
-- * resumen_negocio(): los números del panel, juntando lo vendido en Pasamanos y afuera.
-- * Aviso diario en la campanita: cuotas que vencen en 3 días, hoy, o que vencieron ayer.
-- ─────────────────────────────────────────────────────────────

alter table public.ventas_locales drop constraint if exists ventas_locales_canal_check;
alter table public.ventas_locales add constraint ventas_locales_canal_check
  check (canal in ('local', 'instagram', 'whatsapp', 'facebook', 'otro'));
alter table public.ventas_locales drop constraint if exists ventas_locales_medio_pago_check;
alter table public.ventas_locales add constraint ventas_locales_medio_pago_check
  check (medio_pago in ('efectivo', 'transferencia', 'tarjeta', 'qr', 'otro', 'credito'));

-- ── Cuotas y cobros ─────────────────────────────────────────
create table if not exists public.venta_cuotas (
  id uuid primary key default gen_random_uuid(),
  venta_id uuid not null references public.ventas_locales (id) on delete cascade,
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  numero int not null check (numero > 0),
  vence_el date not null,
  monto_gs bigint not null check (monto_gs > 0),
  pagado_gs bigint not null default 0 check (pagado_gs >= 0 and pagado_gs <= monto_gs),
  recordada_en timestamptz,
  unique (venta_id, numero)
);
create index if not exists venta_cuotas_pendientes_idx on public.venta_cuotas (vendedor_id, vence_el) where pagado_gs < monto_gs;

create table if not exists public.venta_cobros (
  id uuid primary key default gen_random_uuid(),
  venta_id uuid not null references public.ventas_locales (id) on delete cascade,
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  turno_id uuid references public.caja_turnos (id) on delete set null,
  monto_gs bigint not null check (monto_gs > 0),
  medio_pago text not null check (medio_pago in ('efectivo', 'transferencia', 'tarjeta', 'qr', 'otro')),
  es_entrega boolean not null default false,
  nota text not null default '' check (char_length(nota) <= 200),
  anulado_en timestamptz,
  creado_en timestamptz not null default now()
);
create index if not exists venta_cobros_venta_idx on public.venta_cobros (venta_id);
create index if not exists venta_cobros_turno_idx on public.venta_cobros (turno_id);
create index if not exists venta_cobros_vendedor_idx on public.venta_cobros (vendedor_id, creado_en desc);

alter table public.venta_cuotas enable row level security;
drop policy if exists venta_cuotas_ver on public.venta_cuotas;
create policy venta_cuotas_ver on public.venta_cuotas for select using (vendedor_id = auth.uid() or public.es_admin());
alter table public.venta_cobros enable row level security;
drop policy if exists venta_cobros_ver on public.venta_cobros;
create policy venta_cobros_ver on public.venta_cobros for select using (vendedor_id = auth.uid() or public.es_admin());
revoke all on public.venta_cuotas, public.venta_cobros from anon, authenticated;
grant select on public.venta_cuotas, public.venta_cobros to authenticated;

create or replace function public.hoy_py()
returns date language sql stable as $$ select (now() at time zone 'America/Asuncion')::date $$;

-- Reparte lo cobrado (sin la entrega inicial) entre las cuotas, de la más vieja a la más nueva
create or replace function public.aplicar_cobros(p_venta uuid)
returns void
language sql
security definer
set search_path = public
as $$
  with cobrado as (
    select coalesce(sum(monto_gs), 0) as total from public.venta_cobros
    where venta_id = p_venta and not es_entrega and anulado_en is null
  ),
  orden as (
    select id, monto_gs, sum(monto_gs) over (order by numero) - monto_gs as antes
    from public.venta_cuotas where venta_id = p_venta
  )
  update public.venta_cuotas q
  set pagado_gs = greatest(0, least(o.monto_gs, c.total - o.antes))
  from orden o, cobrado c
  where q.id = o.id;
$$;
revoke all on function public.aplicar_cobros(uuid) from public, anon, authenticated;

-- ── Registrar venta ─────────────────────────────────────────
-- p_items: [{"prenda_id": "...", "cantidad": 2, "precio_gs": 50000}]
--      o, si el producto no está cargado: [{"titulo": "Cinto", "cantidad": 1, "precio_gs": 30000, "costo_gs": 12000}]
-- Con p_medio_pago = 'credito' van también cuotas, primer vencimiento, frecuencia y entrega inicial.
drop function if exists public.registrar_venta_local(jsonb, text, uuid, bigint, text, text);
create or replace function public.registrar_venta_local(
  p_items jsonb,
  p_medio_pago text,
  p_cliente uuid default null,
  p_descuento_gs bigint default 0,
  p_canal text default 'local',
  p_nota text default '',
  p_cuotas int default null,
  p_primer_vence date default null,
  p_frecuencia text default 'mensual',
  p_entrega_gs bigint default 0,
  p_entrega_medio text default 'efectivo'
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
  v_total bigint;
  v_entrega bigint := coalesce(p_entrega_gs, 0);
  v_saldo bigint;
  r record;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if not public.tiene_punto_venta(v_uid) then
    raise exception 'El punto de venta es parte del plan Profesional';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agregá al menos un producto';
  end if;
  if p_medio_pago is null or p_medio_pago not in ('efectivo', 'transferencia', 'tarjeta', 'qr', 'otro', 'credito') then
    raise exception 'Medio de pago no válido';
  end if;
  if p_cliente is not null and not exists (select 1 from public.clientes where id = p_cliente and vendedor_id = v_uid) then
    raise exception 'Cliente no encontrado';
  end if;

  -- Agrupa por producto (si se cargó dos veces); los que no están cargados van uno por renglón
  create temp table if not exists _renglones_venta (prenda_id uuid, titulo text, cantidad int, precio_gs bigint, costo_gs bigint) on commit drop;
  truncate _renglones_venta;
  insert into _renglones_venta (prenda_id, titulo, cantidad, precio_gs, costo_gs)
  select nullif(x ->> 'prenda_id', '')::uuid, null, sum((x ->> 'cantidad')::int), max((x ->> 'precio_gs')::bigint), null
  from jsonb_array_elements(p_items) x
  where nullif(x ->> 'prenda_id', '') is not null
  group by 1
  union all
  select null, left(trim(coalesce(x ->> 'titulo', '')), 120), (x ->> 'cantidad')::int, (x ->> 'precio_gs')::bigint, (x ->> 'costo_gs')::bigint
  from jsonb_array_elements(p_items) x
  where nullif(x ->> 'prenda_id', '') is null;

  if exists (select 1 from _renglones_venta
             where cantidad is null or cantidad <= 0 or precio_gs is null or precio_gs < 0 or coalesce(costo_gs, 0) < 0) then
    raise exception 'Revisá las cantidades y los precios';
  end if;
  if exists (select 1 from _renglones_venta where prenda_id is null and titulo = '') then
    raise exception 'Escribí qué producto vendiste';
  end if;

  perform 1 from public.prendas where id in (select prenda_id from _renglones_venta) order by id for update;

  for r in
    select i.prenda_id, i.cantidad, p.titulo, p.stock, p.estado, p.vendedor_id
    from _renglones_venta i left join public.prendas p on p.id = i.prenda_id
    where i.prenda_id is not null
  loop
    if r.vendedor_id is distinct from v_uid then raise exception 'Producto no encontrado'; end if;
    if r.estado not in ('activa', 'pausada') then
      raise exception '"%" no está disponible (%)', r.titulo, r.estado;
    end if;
    if r.stock < r.cantidad then
      raise exception 'No hay stock suficiente de "%": quedan %', r.titulo, r.stock;
    end if;
  end loop;
  select sum(cantidad * precio_gs) into v_subtotal from _renglones_venta;

  if coalesce(p_descuento_gs, 0) < 0 or coalesce(p_descuento_gs, 0) > v_subtotal then
    raise exception 'El descuento no puede ser mayor que el total';
  end if;
  v_total := v_subtotal - coalesce(p_descuento_gs, 0);

  if p_medio_pago = 'credito' then
    if p_cliente is null then raise exception 'Para vender en cuotas elegí el cliente'; end if;
    if p_cuotas is null or p_cuotas not between 1 and 36 then raise exception 'Las cuotas van de 1 a 36'; end if;
    if p_frecuencia is null or p_frecuencia not in ('semanal', 'quincenal', 'mensual') then raise exception 'Frecuencia no válida'; end if;
    if p_primer_vence is null or p_primer_vence < public.hoy_py() or p_primer_vence > public.hoy_py() + 366 then
      raise exception 'Revisá la fecha de la primera cuota';
    end if;
    if v_entrega < 0 or v_entrega >= v_total then raise exception 'La entrega inicial tiene que ser menor que el total'; end if;
    if v_entrega > 0 and (p_entrega_medio is null or p_entrega_medio not in ('efectivo', 'transferencia', 'tarjeta', 'qr', 'otro')) then
      raise exception 'Medio de pago de la entrega no válido';
    end if;
    v_saldo := v_total - v_entrega;
    if v_saldo < p_cuotas then raise exception 'El monto es muy chico para esas cuotas'; end if;
  end if;

  select id into v_turno from public.caja_turnos where vendedor_id = v_uid and cerrada_en is null;

  insert into public.ventas_locales (vendedor_id, cliente_id, turno_id, subtotal_gs, descuento_gs, total_gs, medio_pago, canal, nota)
  values (v_uid, p_cliente, v_turno, v_subtotal, coalesce(p_descuento_gs, 0), v_total,
          p_medio_pago, coalesce(nullif(p_canal, ''), 'local'), left(coalesce(p_nota, ''), 300))
  returning id into v_venta;

  insert into public.ventas_locales_items (venta_id, prenda_id, titulo, talle, cantidad, precio_unit_gs, costo_unit_gs)
  select v_venta, p.id, coalesce(p.titulo, i.titulo), coalesce(p.talle, ''), i.cantidad, i.precio_gs,
         case when p.id is null then i.costo_gs else inv.costo_gs end
  from _renglones_venta i
  left join public.prendas p on p.id = i.prenda_id
  left join public.inventario inv on inv.prenda_id = p.id;

  if p_medio_pago = 'credito' then
    -- Cuotas parejas, redondeadas a la baja a Gs. 1.000 si se puede; la última lleva la diferencia
    insert into public.venta_cuotas (venta_id, vendedor_id, numero, vence_el, monto_gs)
    select v_venta, v_uid, n,
           case p_frecuencia
             when 'semanal' then p_primer_vence + 7 * (n - 1)
             when 'quincenal' then p_primer_vence + 15 * (n - 1)
             else (p_primer_vence + make_interval(months => n - 1))::date end,
           case when n < p_cuotas then b.base else v_saldo - b.base * (p_cuotas - 1) end
    from generate_series(1, p_cuotas) n,
         (select case when v_saldo / p_cuotas >= 1000 then (v_saldo / p_cuotas) / 1000 * 1000 else v_saldo / p_cuotas end as base) b;
    if v_entrega > 0 then
      insert into public.venta_cobros (venta_id, vendedor_id, turno_id, monto_gs, medio_pago, es_entrega)
      values (v_venta, v_uid, v_turno, v_entrega, p_entrega_medio, true);
    end if;
  end if;

  -- Descuenta stock (queda registrado como "venta en local"). Sin unidades, pasa a vendida.
  perform set_config('app.sistema', 'si', true);
  perform set_config('app.motivo_stock', 'venta_local', true);
  update public.prendas p
  set stock = p.stock - i.cantidad,
      estado = case when p.stock - i.cantidad = 0 then 'vendida' else p.estado end
  from _renglones_venta i
  where p.id = i.prenda_id;
  perform set_config('app.motivo_stock', '', true);
  perform set_config('app.sistema', '', true);

  return v_venta;
end;
$$;

-- ── Cobrar cuotas ───────────────────────────────────────────
create or replace function public.registrar_cobro(p_venta uuid, p_monto_gs bigint, p_medio_pago text, p_nota text default '')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v public.ventas_locales;
  v_saldo bigint;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  select * into v from public.ventas_locales where id = p_venta and vendedor_id = v_uid for update;
  if not found then raise exception 'Venta no encontrada'; end if;
  if v.anulada_en is not null then raise exception 'La venta está anulada'; end if;
  if p_medio_pago is null or p_medio_pago not in ('efectivo', 'transferencia', 'tarjeta', 'qr', 'otro') then
    raise exception 'Medio de pago no válido';
  end if;
  if coalesce(p_monto_gs, 0) <= 0 then raise exception 'Escribí cuánto te pagó'; end if;
  select coalesce(sum(monto_gs - pagado_gs), 0) into v_saldo from public.venta_cuotas where venta_id = p_venta;
  if v_saldo = 0 then raise exception 'Esta venta ya está pagada'; end if;
  if p_monto_gs > v_saldo then
    raise exception 'El cliente debe Gs. %, no podés cobrar más que eso', replace(to_char(v_saldo, 'FM999,999,999,999'), ',', '.');
  end if;

  insert into public.venta_cobros (venta_id, vendedor_id, turno_id, monto_gs, medio_pago, nota)
  values (p_venta, v_uid, (select id from public.caja_turnos where vendedor_id = v_uid and cerrada_en is null),
          p_monto_gs, p_medio_pago, left(coalesce(trim(p_nota), ''), 200))
  returning id into v_id;
  perform public.aplicar_cobros(p_venta);
  return v_id;
end;
$$;

create or replace function public.anular_cobro(p_cobro uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.venta_cobros;
begin
  select * into c from public.venta_cobros where id = p_cobro and vendedor_id = auth.uid();
  if not found then raise exception 'Cobro no encontrado'; end if;
  perform 1 from public.ventas_locales where id = c.venta_id for update;
  if c.es_entrega then raise exception 'La entrega inicial se anula junto con la venta'; end if;
  if c.creado_en < now() - interval '30 days' then raise exception 'Solo se pueden anular cobros de los últimos 30 días'; end if;
  update public.venta_cobros set anulado_en = now() where id = p_cobro and anulado_en is null;
  if not found then raise exception 'El cobro ya estaba anulado'; end if;
  perform public.aplicar_cobros(c.venta_id);
end;
$$;

create or replace function public.marcar_cuota_recordada(p_cuota uuid)
returns void language sql security definer set search_path = public
as $$ update public.venta_cuotas set recordada_en = now() where id = p_cuota and vendedor_id = auth.uid(); $$;

-- Cuotas con saldo, con el cliente y lo que falta de esa venta
create or replace function public.cuotas_pendientes()
returns table (cuota_id uuid, venta_id uuid, venta_numero bigint, cliente_id uuid, cliente text, telefono text, numero int, cuotas int,
               vence_el date, dias int, monto_gs bigint, saldo_gs bigint, saldo_venta_gs bigint, recordada_en timestamptz)
language sql stable security definer set search_path = public
as $$
  select q.id, v.id, v.numero, c.id, coalesce(c.nombre, 'Sin cliente'), coalesce(c.telefono, ''), q.numero, t.cuotas,
         q.vence_el, q.vence_el - public.hoy_py(), q.monto_gs, q.monto_gs - q.pagado_gs, t.saldo, q.recordada_en
  from public.venta_cuotas q
  join public.ventas_locales v on v.id = q.venta_id and v.anulada_en is null
  left join public.clientes c on c.id = v.cliente_id
  cross join lateral (select count(*)::int as cuotas, sum(x.monto_gs - x.pagado_gs)::bigint as saldo
                      from public.venta_cuotas x where x.venta_id = v.id) t
  where q.vendedor_id = auth.uid() and q.pagado_gs < q.monto_gs
  order by q.vence_el, v.numero, q.numero;
$$;

-- Anular una venta también anula sus cobros: deja de contar en caja y en cuentas por cobrar
create or replace function public.ventas_locales_anulada()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  update public.venta_cobros set anulado_en = new.anulada_en where venta_id = new.id and anulado_en is null;
  return null;
end;
$$;
drop trigger if exists ventas_locales_anulada on public.ventas_locales;
create trigger ventas_locales_anulada after update of anulada_en on public.ventas_locales
  for each row when (old.anulada_en is null and new.anulada_en is not null)
  execute function public.ventas_locales_anulada();

-- No se borra un cliente que todavía debe (sí cuando se borra la tienda entera, que llega en cascada)
create or replace function public.clientes_con_deuda()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if pg_trigger_depth() <= 1 and exists (
    select 1 from public.venta_cuotas q join public.ventas_locales v on v.id = q.venta_id
    where v.cliente_id = old.id and v.anulada_en is null and q.pagado_gs < q.monto_gs
  ) then
    raise exception 'Este cliente tiene cuotas pendientes. Cobralas o anulá la venta antes de borrarlo.';
  end if;
  return old;
end;
$$;
drop trigger if exists clientes_con_deuda on public.clientes;
create trigger clientes_con_deuda before delete on public.clientes
  for each row execute function public.clientes_con_deuda();

-- Efectivo de la caja: ventas en efectivo + cobros en efectivo (entrega y cuotas) ± movimientos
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
    + coalesce((select sum(c.monto_gs) from public.venta_cobros c
                where c.turno_id = t.id and c.medio_pago = 'efectivo' and c.anulado_en is null), 0)
    + coalesce((select sum(case when m.tipo = 'ingreso' then m.monto_gs else -m.monto_gs end)
                from public.caja_movimientos m where m.turno_id = t.id), 0)
  from public.caja_turnos t
  where t.id = p_turno and (t.vendedor_id = auth.uid() or public.es_admin());
$$;

-- ── Resumen del negocio ─────────────────────────────────────
-- Para reponer: tuvo más de 3 unidades y le quedan 2 o menos. Las prendas únicas no cuentan.
create or replace function public.productos_por_reponer()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select p.id from public.prendas p
  where p.vendedor_id = auth.uid() and p.estado <> 'retirada' and p.stock <= 2
    and exists (select 1 from public.movimientos_stock m where m.prenda_id = p.id and m.stock_resultante > 3);
$$;

create or replace function public.resumen_negocio()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with f as (
    select public.hoy_py() as hoy, date_trunc('week', public.hoy_py())::date as semana,
           date_trunc('month', public.hoy_py())::date as mes,
           (date_trunc('month', public.hoy_py()) - interval '1 month')::date as mes_ant
  ),
  -- Cada venta una sola vez: las de Pasamanos (pago aprobado) y las registradas por la tienda.
  -- "neto" es lo que le queda a la tienda antes del costo de la mercadería.
  ventas as (
    select (v.creado_en at time zone 'America/Asuncion')::date as dia, v.canal, v.total_gs as total, v.total_gs as neto,
           c.costo, c.unidades, c.sin_costo
    from public.ventas_locales v
    cross join lateral (
      select coalesce(sum(i.cantidad * i.costo_unit_gs), 0)::bigint as costo, coalesce(sum(i.cantidad), 0) as unidades,
             coalesce(sum(i.cantidad) filter (where i.costo_unit_gs is null), 0) as sin_costo
      from public.ventas_locales_items i where i.venta_id = v.id
    ) c
    where v.vendedor_id = auth.uid() and v.anulada_en is null and v.creado_en >= now() - interval '70 days'
    union all
    select (p.creado_en at time zone 'America/Asuncion')::date, 'pasamanos', p.subtotal_gs,
           coalesce((select sum(m.monto_gs) from public.movimientos m
                     where m.pedido_id = p.id and m.vendedor_id = p.vendedor_id and m.tipo = 'venta' and m.estado <> 'anulado'),
                    p.subtotal_gs - p.comision_gs),
           c.costo, c.unidades, c.sin_costo
    from public.pedidos p
    cross join lateral (
      select coalesce(sum(inv.costo_gs), 0)::bigint as costo, count(*) as unidades, count(*) filter (where inv.costo_gs is null) as sin_costo
      from public.pedido_items i left join public.inventario inv on inv.prenda_id = i.prenda_id
      where i.pedido_id = p.id
    ) c
    where p.vendedor_id = auth.uid() and p.estado not in ('pago_en_revision', 'cancelado') and p.creado_en >= now() - interval '70 days'
  ),
  cuotas as (
    select q.vence_el, q.monto_gs - q.pagado_gs as saldo, v.cliente_id
    from public.venta_cuotas q join public.ventas_locales v on v.id = q.venta_id and v.anulada_en is null
    where q.vendedor_id = auth.uid() and q.pagado_gs < q.monto_gs
  )
  select jsonb_build_object(
    'ventas_hoy', coalesce((select sum(total) from ventas, f where dia = hoy), 0),
    'ventas_semana', coalesce((select sum(total) from ventas, f where dia >= semana), 0),
    'ventas_mes', coalesce((select sum(total) from ventas, f where dia >= mes), 0),
    'ventas_mes_anterior', coalesce((select sum(total) from ventas, f where dia >= mes_ant and dia < mes), 0),
    'cantidad_mes', (select count(*) from ventas, f where dia >= mes),
    'canales', coalesce((select jsonb_object_agg(canal, t) from (select canal, sum(total) as t from ventas, f where dia >= mes group by canal) x), '{}'::jsonb),
    'ganancia_mes', coalesce((select sum(neto - costo) from ventas, f where dia >= mes), 0),
    'sin_costo_mes', coalesce((select sum(sin_costo) from ventas, f where dia >= mes), 0),
    'vendidas_mes', coalesce((select sum(unidades) from ventas, f where dia >= mes), 0),
    'stock', coalesce((select sum(stock) from public.prendas where vendedor_id = auth.uid() and estado in ('activa', 'pausada')), 0),
    'reservado', (select count(*) from public.pedido_items i join public.pedidos p on p.id = i.pedido_id
                  where p.vendedor_id = auth.uid() and p.estado not in ('entregado', 'cancelado')),
    'por_reponer', (select count(*) from public.productos_por_reponer()),
    'clientes', (select count(*) from public.clientes where vendedor_id = auth.uid()),
    'por_cobrar', coalesce((select sum(saldo) from cuotas), 0),
    'vencido', coalesce((select sum(saldo) from cuotas, f where vence_el < hoy), 0),
    'cuotas_vencidas', (select count(*) from cuotas, f where vence_el < hoy),
    'cuotas_proximas', (select count(*) from cuotas, f where vence_el between hoy and hoy + 3),
    'proximas_gs', coalesce((select sum(saldo) from cuotas, f where vence_el between hoy and hoy + 3), 0),
    'deudores', (select count(distinct cliente_id) from cuotas)
  );
$$;

-- ── Aviso diario de cuotas (9:05 de Paraguay) ───────────────
create or replace function public.avisar_cuotas()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select q.vendedor_id,
           count(*) filter (where q.vence_el = public.hoy_py() + 3) as en_3,
           count(*) filter (where q.vence_el = public.hoy_py()) as hoy,
           count(*) filter (where q.vence_el = public.hoy_py() - 1) as ayer
    from public.venta_cuotas q
    join public.ventas_locales v on v.id = q.venta_id and v.anulada_en is null
    where q.pagado_gs < q.monto_gs and q.vence_el in (public.hoy_py() - 1, public.hoy_py(), public.hoy_py() + 3)
    group by q.vendedor_id
  loop
    begin
      perform public.notificar(
        r.vendedor_id,
        case when r.ayer + r.hoy + r.en_3 = 1 then 'Tenés 1 cuota para revisar' else 'Tenés ' || (r.ayer + r.hoy + r.en_3) || ' cuotas para revisar' end,
        concat_ws(' · ',
          case when r.ayer > 0 then r.ayer || case when r.ayer = 1 then ' venció ayer' else ' vencieron ayer' end end,
          case when r.hoy > 0 then r.hoy || case when r.hoy = 1 then ' vence hoy' else ' vencen hoy' end end,
          case when r.en_3 > 0 then r.en_3 || case when r.en_3 = 1 then ' vence en 3 días' else ' vencen en 3 días' end end)
          || '. Desde Cobranzas les mandás el recordatorio por WhatsApp.',
        '/vender/cobranzas');
      n := n + 1;
    exception when others then
      raise warning 'avisar_cuotas %: %', r.vendedor_id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public.avisar_cuotas() from public, anon, authenticated;
select cron.schedule('pasamanos-cuotas', '5 12 * * *', 'select public.avisar_cuotas()');

-- ── Permisos ────────────────────────────────────────────────
revoke all on function public.registrar_venta_local(jsonb, text, uuid, bigint, text, text, int, date, text, bigint, text) from public, anon;
revoke all on function public.registrar_cobro(uuid, bigint, text, text) from public, anon;
revoke all on function public.anular_cobro(uuid) from public, anon;
revoke all on function public.marcar_cuota_recordada(uuid) from public, anon;
revoke all on function public.cuotas_pendientes() from public, anon;
revoke all on function public.productos_por_reponer() from public, anon;
revoke all on function public.resumen_negocio() from public, anon;
revoke all on function public.ventas_locales_anulada() from public, anon, authenticated;
revoke all on function public.clientes_con_deuda() from public, anon, authenticated;
grant execute on function public.registrar_venta_local(jsonb, text, uuid, bigint, text, text, int, date, text, bigint, text) to authenticated;
grant execute on function public.registrar_cobro(uuid, bigint, text, text) to authenticated;
grant execute on function public.anular_cobro(uuid) to authenticated;
grant execute on function public.marcar_cuota_recordada(uuid) to authenticated;
grant execute on function public.cuotas_pendientes() to authenticated;
grant execute on function public.productos_por_reponer() to authenticated;
grant execute on function public.resumen_negocio() to authenticated;

notify pgrst, 'reload schema';
