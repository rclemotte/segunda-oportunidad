-- 0049 · Mayoristas: remates y liquidaciones · Tanda 2: comprar lotes
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0048.
--
-- Modalidades de compra (todas descuentan del mismo inventario maestro):
--   completo  → todo lo que queda disponible del lote
--   microlote → N unidades surtidas: el sistema reparte en proporción a lo disponible (liquidación equilibrada)
--   surtido   → paquetes predefinidos por el proveedor (composición garantizada)
--   elegir    → el comprador elige variantes, dentro de las reglas de composición del proveedor
-- Compran solo los planes con planes.revende (Profesional). Pago por transferencia validada por el admin.
-- Las unidades quedan reservadas hasta que vence el plazo de pago (24 h, editable); al validar el pago pasan a vendidas.
-- Envío: si pesa más de log_peso_max_kg (5 kg) o es flete, Logística cotiza antes de que el comprador pague.

select set_config('app.sistema', 'si', false);

insert into public.ajustes (clave, valor) values
  ('lot_reserva_horas', 24)   -- plazo para pagar una vez reservado (o cotizado el envío)
on conflict (clave) do nothing;

-- Contadores para inventario agrupado (sin variantes)
alter table public.lotes add column if not exists reservadas int not null default 0 check (reservadas >= 0);
alter table public.lotes add column if not exists vendidas int not null default 0 check (vendidas >= 0);

-- ─────────────────────────────────────────────────────────────
-- Surtidos predefinidos (paquetes) y reglas de composición
-- ─────────────────────────────────────────────────────────────
create table if not exists public.lote_paquetes (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.lotes (id) on delete cascade,
  nombre text not null check (char_length(trim(nombre)) between 2 and 80),
  garantizado text not null default '',          -- características garantizadas de cada paquete
  unidades int not null check (unidades between 1 and 10000),   -- prendas por paquete
  cantidad int not null check (cantidad between 1 and 10000),   -- paquetes ofrecidos
  reservados int not null default 0 check (reservados >= 0),
  vendidos int not null default 0 check (vendidos >= 0),
  neto_gs bigint check (neto_gs is null or neto_gs >= 0),        -- por paquete; null = suma de su composición
  creado_en timestamptz not null default now(),
  check (reservados + vendidos <= cantidad)
);
create index if not exists lote_paquetes_lote_idx on public.lote_paquetes (lote_id);

-- Composición del paquete (inventario detallado). Agrupado: el paquete solo descuenta unidades del lote.
create table if not exists public.lote_paquete_items (
  paquete_id uuid not null references public.lote_paquetes (id) on delete cascade,
  item_id uuid not null references public.lote_items (id) on delete cascade,
  cantidad int not null check (cantidad between 1 and 10000),
  primary key (paquete_id, item_id)
);

create table if not exists public.lote_reglas (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.lotes (id) on delete cascade,
  dimension text not null check (dimension in ('talle', 'marca', 'modelo', 'tipo', 'color', 'condicion')),
  valor text not null check (char_length(trim(valor)) between 1 and 100),
  min_pct numeric(5,2) not null default 0 check (min_pct between 0 and 100),
  max_pct numeric(5,2) not null default 100 check (max_pct between 0 and 100),
  check (min_pct <= max_pct)
);
create index if not exists lote_reglas_lote_idx on public.lote_reglas (lote_id);

-- Solo el sistema toca reservados / vendidos de los paquetes
create or replace function public.lote_paquetes_proteger()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.es_admin() or current_setting('app.sistema', true) = 'si' then return new; end if;
  if tg_op = 'INSERT' then
    new.reservados := 0; new.vendidos := 0;
  elsif new.reservados <> old.reservados or new.vendidos <> old.vendidos then
    raise exception 'Los paquetes reservados o vendidos no se editan a mano';
  end if;
  return new;
end;
$$;
drop trigger if exists lote_paquetes_proteger on public.lote_paquetes;
create trigger lote_paquetes_proteger before insert or update on public.lote_paquetes
  for each row execute function public.lote_paquetes_proteger();

-- Igual para los contadores del lote (agrupado)
create or replace function public.lotes_proteger_contadores()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.es_admin() or current_setting('app.sistema', true) = 'si' then return new; end if;
  if tg_op = 'INSERT' then
    new.reservadas := 0; new.vendidas := 0;
  elsif new.reservadas <> old.reservadas or new.vendidas <> old.vendidas then
    raise exception 'Las unidades reservadas o vendidas no se editan a mano';
  end if;
  return new;
end;
$$;
drop trigger if exists lotes_proteger_contadores on public.lotes;
create trigger lotes_proteger_contadores before insert or update on public.lotes
  for each row execute function public.lotes_proteger_contadores();

alter table public.lote_paquetes enable row level security;
drop policy if exists lote_paquetes_ver on public.lote_paquetes;
create policy lote_paquetes_ver on public.lote_paquetes for select using (public.es_admin() or public.lote_propio(lote_id));
drop policy if exists lote_paquetes_escribir on public.lote_paquetes;
create policy lote_paquetes_escribir on public.lote_paquetes for all
  using (public.es_admin() or public.lote_editable(lote_id)) with check (public.es_admin() or public.lote_editable(lote_id));

alter table public.lote_paquete_items enable row level security;
drop policy if exists lote_paquete_items_ver on public.lote_paquete_items;
create policy lote_paquete_items_ver on public.lote_paquete_items for select
  using (public.es_admin() or exists (select 1 from public.lote_paquetes p where p.id = paquete_id and public.lote_propio(p.lote_id)));
drop policy if exists lote_paquete_items_escribir on public.lote_paquete_items;
create policy lote_paquete_items_escribir on public.lote_paquete_items for all
  using (public.es_admin() or exists (select 1 from public.lote_paquetes p where p.id = paquete_id and public.lote_editable(p.lote_id)))
  with check (public.es_admin() or exists (select 1 from public.lote_paquetes p join public.lote_items i on i.lote_id = p.lote_id
                                            where p.id = paquete_id and i.id = item_id and public.lote_editable(p.lote_id)));

alter table public.lote_reglas enable row level security;
drop policy if exists lote_reglas_ver on public.lote_reglas;
create policy lote_reglas_ver on public.lote_reglas for select using (public.es_admin() or public.lote_propio(lote_id));
drop policy if exists lote_reglas_escribir on public.lote_reglas;
create policy lote_reglas_escribir on public.lote_reglas for all
  using (public.es_admin() or public.lote_editable(lote_id)) with check (public.es_admin() or public.lote_editable(lote_id));

-- ─────────────────────────────────────────────────────────────
-- Pedidos de lotes
-- ─────────────────────────────────────────────────────────────
create table if not exists public.pedidos_lote (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  lote_id uuid not null references public.lotes (id),
  comprador_id uuid not null references public.vendedores (perfil_id),
  modalidad text not null check (modalidad in ('completo', 'microlote', 'surtido', 'elegir')),
  unidades int not null check (unidades >= 1),
  neto_gs bigint not null,                 -- lo que recibe el proveedor
  preparacion_gs bigint not null default 0,
  cotizacion jsonb not null,               -- desglose de lote_cotizar al momento de la compra
  precio_gs bigint not null,               -- mercadería + servicio (sin envío)
  envio_modalidad text not null,
  peso_kg numeric(10,2),
  envio_a_cotizar boolean not null default false,
  envio_gs bigint,                         -- null mientras se cotiza
  total_gs bigint,                         -- precio + envío (null mientras se cotiza)
  entrega jsonb not null default '{}',     -- nombre, ci, telefono, ciudad, departamento, direccion, referencia
  estado text not null default 'esperando_pago'
    check (estado in ('cotizando_envio', 'esperando_pago', 'pago_en_revision', 'pagado', 'cancelado', 'vencido')),
  reservado_hasta timestamptz,
  comprobante_path text,
  motivo text,
  estado_desde timestamptz not null default now(),
  pagado_en timestamptz,
  creado_en timestamptz not null default now()
);
create index if not exists pedidos_lote_comprador_idx on public.pedidos_lote (comprador_id, creado_en desc);
create index if not exists pedidos_lote_lote_idx on public.pedidos_lote (lote_id, estado);
create index if not exists pedidos_lote_estado_idx on public.pedidos_lote (estado, creado_en);

create table if not exists public.pedido_lote_items (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos_lote (id) on delete cascade,
  item_id uuid references public.lote_items (id) on delete set null,
  paquete_id uuid references public.lote_paquetes (id) on delete set null,
  cantidad int not null check (cantidad >= 1),
  descripcion text not null default '',
  neto_unidad_gs bigint not null default 0
);
create index if not exists pedido_lote_items_pedido_idx on public.pedido_lote_items (pedido_id);

alter table public.pedidos_lote enable row level security;
drop policy if exists pedidos_lote_ver on public.pedidos_lote;
-- El comprador no lee la tabla directo (tiene el neto del proveedor): usa mis_pedidos_lote()
create policy pedidos_lote_ver on public.pedidos_lote for select
  using (public.es_admin() or public.es_logistica());
alter table public.pedido_lote_items enable row level security;
drop policy if exists pedido_lote_items_ver on public.pedido_lote_items;
create policy pedido_lote_items_ver on public.pedido_lote_items for select
  using (public.es_admin() or public.es_logistica());

-- ─────────────────────────────────────────────────────────────
-- Disponibilidad
-- ─────────────────────────────────────────────────────────────
create or replace function public.lote_disponibles(p_lote uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select case when l.inventario = 'agrupado' then greatest(l.cantidad_total - l.reservadas - l.vendidas, 0)
    else coalesce((select sum(cantidad - reservada - vendida) from public.lote_items where lote_id = l.id), 0)::int end
  from public.lotes l where l.id = p_lote;
$$;

-- Paquetes que todavía se pueden armar con lo disponible
create or replace function public.lote_paquete_disponibles(p_paquete uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select greatest(0, least(
    p.cantidad - p.reservados - p.vendidos,
    case when l.inventario = 'agrupado'
      then (greatest(l.cantidad_total - l.reservadas - l.vendidas, 0) / p.unidades)
      else coalesce((select min((i.cantidad - i.reservada - i.vendida) / pi.cantidad)
                     from public.lote_paquete_items pi join public.lote_items i on i.id = pi.item_id
                     where pi.paquete_id = p.id), 0)
    end))::int
  from public.lote_paquetes p join public.lotes l on l.id = p.lote_id where p.id = p_paquete;
$$;

-- Modalidades que el proveedor habilitó
create or replace function public.lote_modalidades(p_lote uuid)
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select array_remove(array[
    'completo',
    case when not l.solo_completo and not l.solo_surtidos and (l.acepta_parciales or l.divide_paquetes) then 'microlote' end,
    case when not l.solo_completo and (l.divide_paquetes or l.solo_surtidos)
              and exists (select 1 from public.lote_paquetes p where p.lote_id = l.id) then 'surtido' end,
    case when not l.solo_completo and not l.solo_surtidos and l.compradores_eligen and l.inventario = 'detallado' then 'elegir' end
  ], null)
  from public.lotes l where l.id = p_lote;
$$;

-- ─────────────────────────────────────────────────────────────
-- Armar un pedido: valida y calcula líneas, unidades y neto. No reserva.
-- p_datos: { "unidades": N } (microlote) · { "paquete": uuid, "paquetes": n } (surtido)
--          { "seleccion": [{ "item": uuid, "cantidad": n }, …] } (elegir) · {} (completo)
-- ─────────────────────────────────────────────────────────────
create or replace function public.lote_armar_pedido(p_lote uuid, p_modalidad text, p_datos jsonb, p_comprador uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  l public.lotes;
  v_disp int;
  v_lineas jsonb := '[]';
  v_u int := 0;
  v_neto bigint := 0;
  v_neto_u bigint;
  v_previas int;
  v_n int;
  v_paq public.lote_paquetes;
  v_paq_disp int;
  v_rest int;
  r record;
  v_regla public.lote_reglas;
  v_cant_regla int;
  v_pct numeric;
begin
  select * into l from public.lotes where id = p_lote;
  if not found or l.estado <> 'aprobado' then raise exception 'Este lote no está disponible'; end if;
  if l.fecha_limite is not null and l.fecha_limite < current_date then raise exception 'Este lote ya cerró su fecha límite'; end if;
  if not (p_modalidad = any (public.lote_modalidades(p_lote))) then raise exception 'El proveedor no habilitó esta forma de compra'; end if;
  v_disp := public.lote_disponibles(p_lote);
  if v_disp < 1 then raise exception 'El lote ya no tiene unidades disponibles'; end if;

  if p_modalidad = 'completo' then
    if l.inventario = 'agrupado' then
      v_u := v_disp;
      v_lineas := jsonb_build_array(jsonb_build_object('cantidad', v_u, 'descripcion', 'Lote completo (surtido)', 'neto_unidad', l.neto_unidad_gs));
      v_neto := l.neto_unidad_gs * v_u;
    else
      v_neto_u := public.lote_neto_unidad(p_lote, v_disp);
      for r in select * from public.lote_items where lote_id = p_lote and cantidad - reservada - vendida > 0 order by creado_en loop
        v_n := r.cantidad - r.reservada - r.vendida;
        v_lineas := v_lineas || jsonb_build_object('item', r.id, 'cantidad', v_n,
          'descripcion', concat_ws(' · ', nullif(r.marca, ''), nullif(r.modelo, ''), nullif(r.talle, ''), nullif(r.color, '')),
          'neto_unidad', coalesce(r.neto_unidad_gs, v_neto_u));
        v_u := v_u + v_n;
        v_neto := v_neto + v_n * coalesce(r.neto_unidad_gs, v_neto_u);
      end loop;
    end if;
    -- Precio especial por el lote entero, si nadie compró nada todavía
    if l.neto_completo_gs is not null and v_u = l.cantidad_total then v_neto := l.neto_completo_gs; end if;

  elsif p_modalidad = 'microlote' then
    v_u := coalesce((p_datos->>'unidades')::int, 0);
    if v_u < 1 then raise exception 'Indicá cuántas unidades querés'; end if;
    if v_u > v_disp then raise exception 'Quedan % unidades disponibles', v_disp; end if;
    v_neto_u := public.lote_neto_unidad(p_lote, v_u);
    if l.inventario = 'agrupado' then
      v_lineas := jsonb_build_array(jsonb_build_object('cantidad', v_u, 'descripcion', 'Unidades surtidas', 'neto_unidad', l.neto_unidad_gs));
      v_neto := public.lote_neto_unidad(p_lote, v_u) * v_u;
    else
      -- Reparto proporcional a lo disponible (método del resto mayor): nadie se lleva solo lo mejor
      v_rest := v_u;
      for r in
        with d as (
          select i.*, (i.cantidad - i.reservada - i.vendida) as disp from public.lote_items i
          where i.lote_id = p_lote and i.cantidad - i.reservada - i.vendida > 0),
        c as (select d.*, v_u::numeric * disp / v_disp as ideal from d),
        b as (select c.*, floor(ideal)::int as base, ideal - floor(ideal) as frac from c),
        o as (select b.*, row_number() over (order by frac desc, disp desc, creado_en) as orden from b),
        f as (select o.*, base + case when orden <= v_u - (select sum(base) from b) then 1 else 0 end as asignado from o)
        select * from f where asignado > 0 order by creado_en
      loop
        v_lineas := v_lineas || jsonb_build_object('item', r.id, 'cantidad', r.asignado,
          'descripcion', concat_ws(' · ', nullif(r.marca, ''), nullif(r.modelo, ''), nullif(r.talle, ''), nullif(r.color, '')),
          'neto_unidad', coalesce(r.neto_unidad_gs, v_neto_u));
        v_neto := v_neto + r.asignado * coalesce(r.neto_unidad_gs, v_neto_u);
        v_rest := v_rest - r.asignado;
      end loop;
      if v_rest <> 0 then raise exception 'No pudimos repartir las unidades: probá con otra cantidad'; end if;
    end if;

  elsif p_modalidad = 'surtido' then
    select * into v_paq from public.lote_paquetes where id = (p_datos->>'paquete')::uuid and lote_id = p_lote;
    if not found then raise exception 'Elegí un surtido'; end if;
    v_n := coalesce((p_datos->>'paquetes')::int, 0);
    if v_n < 1 then raise exception 'Indicá cuántos paquetes querés'; end if;
    v_paq_disp := public.lote_paquete_disponibles(v_paq.id);
    if v_n > v_paq_disp then raise exception 'Quedan % paquetes de "%"', v_paq_disp, v_paq.nombre; end if;
    v_u := v_n * v_paq.unidades;
    if v_paq.neto_gs is not null then
      v_neto := v_paq.neto_gs * v_n;
    elsif l.inventario = 'agrupado' then
      v_neto := public.lote_neto_unidad(p_lote, v_u) * v_u;
    else
      select coalesce(sum(pi.cantidad * coalesce(i.neto_unidad_gs, public.lote_neto_unidad(p_lote, v_u))), 0) * v_n into v_neto
      from public.lote_paquete_items pi join public.lote_items i on i.id = pi.item_id where pi.paquete_id = v_paq.id;
    end if;
    v_lineas := jsonb_build_array(jsonb_build_object('paquete', v_paq.id, 'cantidad', v_n,
      'descripcion', v_paq.nombre || ' (' || v_paq.unidades || ' prendas c/u)', 'neto_unidad', v_neto / v_n));

  elsif p_modalidad = 'elegir' then
    select coalesce(sum((e->>'cantidad')::int), 0) into v_u from jsonb_array_elements(coalesce(p_datos->'seleccion', '[]')) e
    where coalesce((e->>'cantidad')::int, 0) > 0;
    if v_u < 1 then raise exception 'Elegí al menos una prenda'; end if;
    v_neto_u := public.lote_neto_unidad(p_lote, v_u);
    for r in
      select i.*, s.cant from (
        select (e->>'item')::uuid as item, sum((e->>'cantidad')::int)::int as cant
        from jsonb_array_elements(p_datos->'seleccion') e where coalesce((e->>'cantidad')::int, 0) > 0 group by 1) s
      left join public.lote_items i on i.id = s.item and i.lote_id = p_lote
    loop
      if r.id is null then raise exception 'Una de las prendas elegidas no es de este lote'; end if;
      if r.cant > r.cantidad - r.reservada - r.vendida then
        raise exception 'De % quedan %', concat_ws(' · ', r.marca, r.modelo, r.talle, r.color), r.cantidad - r.reservada - r.vendida;
      end if;
      v_lineas := v_lineas || jsonb_build_object('item', r.id, 'cantidad', r.cant,
        'descripcion', concat_ws(' · ', nullif(r.marca, ''), nullif(r.modelo, ''), nullif(r.talle, ''), nullif(r.color, '')),
        'neto_unidad', coalesce(r.neto_unidad_gs, v_neto_u));
      v_neto := v_neto + r.cant * coalesce(r.neto_unidad_gs, v_neto_u);
    end loop;
    -- Reglas de composición del proveedor
    for v_regla in select * from public.lote_reglas where lote_id = p_lote loop
      select coalesce(sum((x->>'cantidad')::int), 0) into v_cant_regla
      from jsonb_array_elements(v_lineas) x join public.lote_items i on i.id = (x->>'item')::uuid
      where lower(trim(case v_regla.dimension when 'talle' then i.talle when 'marca' then i.marca when 'modelo' then i.modelo
                         when 'tipo' then i.tipo when 'color' then i.color else i.condicion end)) = lower(trim(v_regla.valor));
      v_pct := v_cant_regla * 100.0 / v_u;
      if v_pct < v_regla.min_pct then
        raise exception 'Este lote pide que al menos el % de tu pedido sea % "%": hoy es %, %.',
          rtrim(to_char(v_regla.min_pct, 'FM990.##'), '.') || '%', v_regla.dimension, v_regla.valor, v_cant_regla, round(v_pct) || '%';
      end if;
      if v_pct > v_regla.max_pct then
        raise exception 'Este lote permite como máximo el % de % "%" por pedido: hoy es %, %.',
          rtrim(to_char(v_regla.max_pct, 'FM990.##'), '.') || '%', v_regla.dimension, v_regla.valor, v_cant_regla, round(v_pct) || '%';
      end if;
    end loop;
  else
    raise exception 'Forma de compra no válida';
  end if;

  if p_modalidad <> 'completo' and v_u < l.compra_minima then
    raise exception 'La compra mínima de este lote es de % unidades', l.compra_minima;
  end if;
  if l.maximo_comprador is not null then
    select coalesce(sum(unidades), 0) into v_previas from public.pedidos_lote
    where lote_id = p_lote and comprador_id = p_comprador and estado in ('cotizando_envio', 'esperando_pago', 'pago_en_revision', 'pagado');
    if v_previas + v_u > l.maximo_comprador then
      raise exception 'Cada comprador puede llevar hasta % unidades de este lote (ya tenés %)', l.maximo_comprador, v_previas;
    end if;
  end if;

  return jsonb_build_object('lineas', v_lineas, 'unidades', v_u, 'neto_gs', v_neto,
    'preparacion_gs', l.costo_preparacion_gs, 'peso_kg', case when l.peso_unidad_kg is null then null else round(l.peso_unidad_kg * v_u, 2) end);
end;
$$;

-- Compradores habilitados: vendedor con plan que revende, contrato aceptado, sin suspensión
create or replace function public.lote_puede_comprar(p_uid uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_uid is null then return 'Tenés que iniciar sesión'; end if;
  if not exists (select 1 from public.vendedores where perfil_id = p_uid) then
    return 'Para comprar lotes primero registrate como vendedor';
  end if;
  if not coalesce((public.plan_de(p_uid)).revende, false) then
    return 'Comprar lotes mayoristas es parte del plan Profesional';
  end if;
  if not public.contrato_aceptado(p_uid) then
    return 'Antes de operar tenés que aceptar el contrato de adhesión (pasamanos.com.py/contrato)';
  end if;
  if public.vendedor_suspendido(p_uid) then return 'Tu cuenta está suspendida'; end if;
  return null;
end;
$$;

-- Cotización completa: mercadería + servicio + envío (interna: incluye el neto del proveedor)
create or replace function public.lote_cotizar_pedido_interno(p_lote uuid, p_modalidad text, p_datos jsonb, p_envio text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  l public.lotes;
  a jsonb;
  c jsonb;
  v_envio bigint;
  v_cotizar boolean;
  v_peso numeric;
begin
  if auth.uid() is null then raise exception 'Tenés que iniciar sesión'; end if;
  select * into l from public.lotes where id = p_lote;
  a := public.lote_armar_pedido(p_lote, p_modalidad, p_datos, auth.uid());
  c := public.lote_cotizar((a->>'neto_gs')::bigint, (a->>'unidades')::int,
         case when p_modalidad = 'completo' then 'completo' else 'microlote' end, (a->>'preparacion_gs')::bigint);
  if p_envio is null or not (p_envio = any (l.logistica)) then raise exception 'Elegí una forma de envío'; end if;
  v_peso := (a->>'peso_kg')::numeric;
  v_cotizar := p_envio = 'flete' or v_peso is null or v_peso > public.pm_param('log_peso_max_kg', 5);
  if not v_cotizar then
    select precio_gs into v_envio from public.tarifas_envio where codigo = p_envio and activo;
    if v_envio is null then v_cotizar := true; end if;
  end if;
  return jsonb_build_object('armado', a, 'cotizacion', c, 'envio_a_cotizar', v_cotizar,
    'envio_gs', case when v_cotizar then null else v_envio end,
    'total_gs', case when v_cotizar then null else (c->>'total_gs')::bigint + v_envio end,
    'puede_comprar', public.lote_puede_comprar(auth.uid()));
end;
$$;

-- Lo que ve el comprador: sin el neto del proveedor ni el desglose de Pasamanos
create or replace function public.cotizar_pedido_lote(p_lote uuid, p_modalidad text, p_datos jsonb, p_envio text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q jsonb := public.lote_cotizar_pedido_interno(p_lote, p_modalidad, p_datos, p_envio);
begin
  return jsonb_build_object(
    'armado', jsonb_build_object('unidades', q->'armado'->'unidades', 'peso_kg', q->'armado'->'peso_kg',
      'lineas', (select coalesce(jsonb_agg(jsonb_build_object('cantidad', x->'cantidad', 'descripcion', x->'descripcion')), '[]')
                 from jsonb_array_elements(q->'armado'->'lineas') x)),
    'cotizacion', jsonb_build_object('total_gs', q->'cotizacion'->'total_gs', 'por_unidad_gs', q->'cotizacion'->'por_unidad_gs', 'unidades', q->'cotizacion'->'unidades'),
    'envio_a_cotizar', q->'envio_a_cotizar', 'envio_gs', q->'envio_gs', 'total_gs', q->'total_gs', 'puede_comprar', q->'puede_comprar');
end;
$$;

-- Pedidos del comprador (sin neto ni desglose)
create or replace function public.mis_pedidos_lote()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'lote_id', p.lote_id, 'modalidad', p.modalidad,
      'unidades', p.unidades, 'precio_gs', p.precio_gs, 'envio_modalidad', p.envio_modalidad, 'peso_kg', p.peso_kg,
      'envio_a_cotizar', p.envio_a_cotizar, 'envio_gs', p.envio_gs, 'total_gs', p.total_gs, 'entrega', p.entrega, 'estado', p.estado,
      'reservado_hasta', p.reservado_hasta, 'comprobante_path', p.comprobante_path, 'motivo', p.motivo, 'estado_desde', p.estado_desde,
      'pagado_en', p.pagado_en, 'creado_en', p.creado_en,
      'lotes', jsonb_build_object('numero', l.numero, 'nombre', l.nombre, 'fotos', to_jsonb(l.fotos), 'garantia', l.garantia),
      'pedido_lote_items', (select coalesce(jsonb_agg(jsonb_build_object('cantidad', i.cantidad, 'descripcion', i.descripcion)), '[]')
                            from public.pedido_lote_items i where i.pedido_id = p.id))
    order by p.creado_en desc), '[]')
  from public.pedidos_lote p join public.lotes l on l.id = p.lote_id
  where p.comprador_id = auth.uid();
$$;

-- ─────────────────────────────────────────────────────────────
-- Reservar / liberar / confirmar unidades
-- ─────────────────────────────────────────────────────────────
create or replace function public.lote_mover_unidades(p_pedido uuid, p_accion text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
  l public.lotes;
  li record;
  v_sig int;   -- reservadas: +1 reservar, -1 liberar/confirmar
  v_vend int;  -- vendidas: +1 confirmar
begin
  perform set_config('app.sistema', 'si', true);
  select * into p from public.pedidos_lote where id = p_pedido;
  select * into l from public.lotes where id = p.lote_id;
  v_sig := case p_accion when 'reservar' then 1 else -1 end;
  v_vend := case p_accion when 'confirmar' then 1 else 0 end;
  for li in select * from public.pedido_lote_items where pedido_id = p_pedido loop
    if li.paquete_id is not null then
      update public.lote_paquetes set reservados = reservados + v_sig * li.cantidad, vendidos = vendidos + v_vend * li.cantidad
      where id = li.paquete_id;
      if l.inventario = 'agrupado' then
        update public.lotes set reservadas = reservadas + v_sig * li.cantidad * (select unidades from public.lote_paquetes where id = li.paquete_id),
          vendidas = vendidas + v_vend * li.cantidad * (select unidades from public.lote_paquetes where id = li.paquete_id)
        where id = l.id;
      else
        update public.lote_items i set reservada = reservada + v_sig * li.cantidad * pi.cantidad, vendida = vendida + v_vend * li.cantidad * pi.cantidad
        from public.lote_paquete_items pi where pi.paquete_id = li.paquete_id and i.id = pi.item_id;
      end if;
    elsif li.item_id is not null then
      update public.lote_items set reservada = reservada + v_sig * li.cantidad, vendida = vendida + v_vend * li.cantidad where id = li.item_id;
    else
      update public.lotes set reservadas = reservadas + v_sig * li.cantidad, vendidas = vendidas + v_vend * li.cantidad where id = l.id;
    end if;
  end loop;
  perform set_config('app.sistema', '', true);
end;
$$;

-- El comprador crea el pedido: se reservan las unidades
create or replace function public.crear_pedido_lote(p_lote uuid, p_modalidad text, p_datos jsonb, p_envio text, p_entrega jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_motivo text;
  l public.lotes;
  q jsonb;
  a jsonb;
  c jsonb;
  x jsonb;
  v_id uuid;
  v_cotizar boolean;
  v_horas int := public.pm_param('lot_reserva_horas', 24)::int;
begin
  v_motivo := public.lote_puede_comprar(v_uid);
  if v_motivo is not null then raise exception '%', v_motivo; end if;
  perform public.vencer_reservas_lotes();
  -- Un pedido a la vez por lote: evita vender dos veces la misma unidad
  select * into l from public.lotes where id = p_lote for update;
  if not found then raise exception 'Lote no encontrado'; end if;
  if coalesce(trim(p_entrega->>'nombre'), '') = '' or coalesce(trim(p_entrega->>'telefono'), '') = ''
     or coalesce(trim(p_entrega->>'ci'), '') = '' or coalesce(trim(p_entrega->>'ciudad'), '') = ''
     or (p_envio <> 'multienvios_sucursal' and coalesce(trim(p_entrega->>'direccion'), '') = '') then
    raise exception 'Completá nombre, cédula, celular, ciudad y dirección de entrega';
  end if;
  q := public.lote_cotizar_pedido_interno(p_lote, p_modalidad, p_datos, p_envio);
  a := q->'armado';
  c := q->'cotizacion';
  v_cotizar := (q->>'envio_a_cotizar')::boolean;

  insert into public.pedidos_lote (lote_id, comprador_id, modalidad, unidades, neto_gs, preparacion_gs, cotizacion, precio_gs,
    envio_modalidad, peso_kg, envio_a_cotizar, envio_gs, total_gs, entrega, estado, reservado_hasta)
  values (p_lote, v_uid, p_modalidad, (a->>'unidades')::int, (a->>'neto_gs')::bigint, (a->>'preparacion_gs')::bigint, c,
    (c->>'total_gs')::bigint, p_envio, (a->>'peso_kg')::numeric, v_cotizar, (q->>'envio_gs')::bigint, (q->>'total_gs')::bigint,
    jsonb_build_object(
      'nombre', left(trim(p_entrega->>'nombre'), 80), 'ci', left(trim(p_entrega->>'ci'), 20), 'telefono', left(trim(p_entrega->>'telefono'), 30),
      'ciudad', left(trim(p_entrega->>'ciudad'), 60), 'departamento', left(coalesce(p_entrega->>'departamento', ''), 40),
      'direccion', left(coalesce(trim(p_entrega->>'direccion'), ''), 200), 'referencia', left(coalesce(trim(p_entrega->>'referencia'), ''), 200)),
    case when v_cotizar then 'cotizando_envio' else 'esperando_pago' end,
    case when v_cotizar then null else now() + make_interval(hours => v_horas) end)
  returning id into v_id;

  for x in select * from jsonb_array_elements(a->'lineas') loop
    insert into public.pedido_lote_items (pedido_id, item_id, paquete_id, cantidad, descripcion, neto_unidad_gs)
    values (v_id, (x->>'item')::uuid, (x->>'paquete')::uuid, (x->>'cantidad')::int, coalesce(x->>'descripcion', ''), coalesce((x->>'neto_unidad')::bigint, 0));
  end loop;
  perform public.lote_mover_unidades(v_id, 'reservar');

  perform public.notificar_equipo(
    case when v_cotizar then 'Cotizar envío de lote' else 'Pedido de lote nuevo' end,
    'Lote #' || l.numero || ' · ' || (a->>'unidades') || ' unidades' || case when v_cotizar then ': hay que cotizar el envío' else ': esperando el pago' end,
    '/admin/mayoristas/lotes/pedidos', null, not v_cotizar);
  return v_id;
end;
$$;

create or replace function public.lote_cancelar_interno(p_pedido uuid, p_estado text, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
begin
  select * into p from public.pedidos_lote where id = p_pedido for update;
  if p.estado not in ('cotizando_envio', 'esperando_pago', 'pago_en_revision') then raise exception 'Este pedido ya no se puede cancelar'; end if;
  perform public.lote_mover_unidades(p_pedido, 'liberar');
  update public.pedidos_lote set estado = p_estado, motivo = p_motivo, estado_desde = now() where id = p_pedido;
  perform public.notificar(p.comprador_id,
    case p_estado when 'vencido' then 'Venció la reserva de tu pedido de lote' else 'Pedido de lote cancelado' end,
    coalesce(p_motivo, ''), '/mayoristas/lotes/pedidos', null, true);
end;
$$;

-- Reservas sin pagar a tiempo: se liberan (también corre cada 10 minutos)
create or replace function public.vencer_reservas_lotes()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v uuid;
  n int := 0;
begin
  for v in select id from public.pedidos_lote where estado = 'esperando_pago' and reservado_hasta < now() for update skip locked loop
    perform public.lote_cancelar_interno(v, 'vencido', 'No recibimos el pago dentro del plazo: las unidades volvieron al lote.');
    n := n + 1;
  end loop;
  return n;
end;
$$;

do $$ begin
  perform cron.unschedule('pasamanos-lotes-reservas');
exception when others then null;
end $$;
select cron.schedule('pasamanos-lotes-reservas', '*/10 * * * *', 'select public.vencer_reservas_lotes()');

-- El comprador cancela (antes de pagar) o el admin cancela
create or replace function public.cancelar_pedido_lote(p_pedido uuid, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
begin
  select * into p from public.pedidos_lote where id = p_pedido;
  if not found or (p.comprador_id <> auth.uid() and not public.es_admin()) then raise exception 'Pedido no encontrado'; end if;
  if not public.es_admin() and p.estado = 'pago_en_revision' then raise exception 'Ya informaste el pago: escribinos para cancelarlo'; end if;
  perform public.lote_cancelar_interno(p_pedido, 'cancelado',
    coalesce(nullif(trim(p_motivo), ''), case when public.es_admin() then 'Cancelado por Pasamanos' else 'Cancelado por el comprador' end));
end;
$$;

-- Logística / admin cotiza el envío: empieza el plazo para pagar
create or replace function public.cotizar_envio_lote(p_pedido uuid, p_envio_gs bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
begin
  if not (public.es_admin() or public.es_logistica()) then raise exception 'Solo Logística o el admin'; end if;
  if coalesce(p_envio_gs, -1) < 0 then raise exception 'Poné el costo del envío'; end if;
  update public.pedidos_lote set envio_gs = p_envio_gs, total_gs = precio_gs + p_envio_gs, estado = 'esperando_pago', estado_desde = now(),
    reservado_hasta = now() + make_interval(hours => public.pm_param('lot_reserva_horas', 24)::int)
  where id = p_pedido and estado = 'cotizando_envio' returning * into p;
  if not found then raise exception 'Este pedido no está esperando cotización'; end if;
  perform public.notificar(p.comprador_id, 'Ya cotizamos el envío de tu lote',
    'Total a pagar: Gs. ' || to_char(p.total_gs, 'FM999G999G999G999') || '. Tenés ' || public.pm_param('lot_reserva_horas', 24) || ' horas para pagar.',
    '/mayoristas/lotes/pedidos', null, true);
end;
$$;

-- El comprador informa la transferencia
create or replace function public.informar_pago_lote(p_pedido uuid, p_comprobante text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
begin
  perform public.vencer_reservas_lotes();
  if coalesce(p_comprobante, '') not like auth.uid()::text || '/%' then raise exception 'Adjuntá el comprobante'; end if;
  update public.pedidos_lote set comprobante_path = p_comprobante, estado = 'pago_en_revision', estado_desde = now(), motivo = null
  where id = p_pedido and comprador_id = auth.uid() and estado = 'esperando_pago' returning * into p;
  if not found then raise exception 'Este pedido no está esperando el pago (puede que haya vencido la reserva)'; end if;
  perform public.notificar_equipo('Pago de lote para validar', 'Pedido de lote #' || p.numero || ' · Gs. ' || to_char(p.total_gs, 'FM999G999G999G999'),
    '/admin/mayoristas/lotes/pedidos', null, true);
end;
$$;

-- Admin valida o rechaza el comprobante
create or replace function public.validar_pago_lote(p_pedido uuid, p_aprobar boolean, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
  l public.lotes;
  v_prov uuid;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into p from public.pedidos_lote where id = p_pedido for update;
  if not found or p.estado <> 'pago_en_revision' then raise exception 'Este pago no está en revisión'; end if;
  select * into l from public.lotes where id = p.lote_id;
  if p_aprobar then
    perform public.lote_mover_unidades(p_pedido, 'confirmar');
    update public.pedidos_lote set estado = 'pagado', pagado_en = now(), estado_desde = now() where id = p_pedido;
    perform public.notificar(p.comprador_id, 'Pago confirmado: pedido de lote #' || p.numero,
      'Ya avisamos al proveedor para que prepare tu pedido.', '/mayoristas/lotes/pedidos', null, true);
    select perfil_id into v_prov from public.proveedores where id = l.proveedor_id;
    perform public.notificar(v_prov, 'Vendiste ' || p.unidades || ' unidades del lote #' || l.numero,
      'Pedido #' || p.numero || ' pagado. Preparalo y embalalo: te avisamos cuándo pasa la transportadora.', '/proveedor/lotes/' || l.id, null, true);
  else
    if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí qué pasó con el comprobante'; end if;
    update public.pedidos_lote set estado = 'esperando_pago', motivo = trim(p_motivo), estado_desde = now(),
      reservado_hasta = now() + make_interval(hours => public.pm_param('lot_reserva_horas', 24)::int)
    where id = p_pedido;
    perform public.notificar(p.comprador_id, 'Revisá el pago de tu pedido de lote #' || p.numero, trim(p_motivo), '/mayoristas/lotes/pedidos', null, true);
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Lo que ve el comprador (sin proveedor, sin precio neto)
-- ─────────────────────────────────────────────────────────────
create or replace function public.lotes_disponibles()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb := '[]';
  l public.lotes;
  v_disp int;
  v_u int;
  v_c jsonb;
  v_mods text[];
begin
  if auth.uid() is null then return v; end if;
  for l in select * from public.lotes where estado = 'aprobado' and (fecha_limite is null or fecha_limite >= current_date) order by revisado_en desc nulls last loop
    v_disp := public.lote_disponibles(l.id);
    v_mods := public.lote_modalidades(l.id);
    -- Precio de referencia por unidad: la compra mínima en microlote, o el lote completo
    if 'microlote' = any (v_mods) or 'elegir' = any (v_mods) then
      v_u := least(l.compra_minima, greatest(v_disp, 1));
      v_c := public.lote_cotizar(public.lote_neto_unidad(l.id, v_u) * v_u, v_u, 'microlote', l.costo_preparacion_gs);
    else
      v_u := greatest(v_disp, 1);
      v_c := public.lote_cotizar(coalesce(case when v_disp = l.cantidad_total then l.neto_completo_gs end, public.lote_neto_unidad(l.id, v_u) * v_u),
        v_u, 'completo', l.costo_preparacion_gs);
    end if;
    v := v || jsonb_build_object('id', l.id, 'numero', l.numero, 'nombre', l.nombre, 'categoria', l.categoria,
      'estado_mercaderia', l.estado_mercaderia, 'fotos', to_jsonb(l.fotos), 'cantidad_total', l.cantidad_total, 'disponibles', v_disp,
      'marcas', to_jsonb(l.marcas), 'talles', to_jsonb(l.talles), 'colores', to_jsonb(l.colores),
      'compra_minima', l.compra_minima, 'fecha_limite', l.fecha_limite, 'modalidades', to_jsonb(v_mods),
      'desde_por_unidad_gs', (v_c->>'por_unidad_gs')::bigint, 'desde_unidades', v_u);
  end loop;
  return v;
end;
$$;

create or replace function public.lote_publico(p_lote uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  l public.lotes;
  v_items jsonb;
  v_paqs jsonb;
  v_reglas jsonb;
begin
  if auth.uid() is null then raise exception 'Tenés que iniciar sesión'; end if;
  select * into l from public.lotes where id = p_lote and (estado = 'aprobado' or public.es_admin());
  if not found then raise exception 'Este lote no está disponible'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'marca', marca, 'modelo', modelo, 'tipo', tipo, 'talle', talle, 'color', color,
      'condicion', condicion, 'disponible', cantidad - reservada - vendida) order by marca, modelo, talle, color), '[]')
    into v_items from public.lote_items where lote_id = p_lote and cantidad - reservada - vendida > 0;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'garantizado', p.garantizado, 'unidades', p.unidades,
      'disponibles', public.lote_paquete_disponibles(p.id),
      'precio_gs', (public.lote_cotizar(coalesce(p.neto_gs,
          case when l.inventario = 'agrupado' then public.lote_neto_unidad(l.id, p.unidades) * p.unidades
               else (select coalesce(sum(pi.cantidad * coalesce(i.neto_unidad_gs, public.lote_neto_unidad(l.id, p.unidades))), 0)
                     from public.lote_paquete_items pi join public.lote_items i on i.id = pi.item_id where pi.paquete_id = p.id) end)::bigint,
          p.unidades, 'microlote', l.costo_preparacion_gs)->>'total_gs')::bigint,
      'composicion', (select coalesce(jsonb_agg(jsonb_build_object('cantidad', pi.cantidad,
          'descripcion', concat_ws(' · ', nullif(i.marca, ''), nullif(i.modelo, ''), nullif(i.talle, ''), nullif(i.color, ''))) order by i.marca, i.talle), '[]')
        from public.lote_paquete_items pi join public.lote_items i on i.id = pi.item_id where pi.paquete_id = p.id)) order by p.creado_en), '[]')
    into v_paqs from public.lote_paquetes p where p.lote_id = p_lote;
  select coalesce(jsonb_agg(jsonb_build_object('dimension', dimension, 'valor', valor, 'min_pct', min_pct, 'max_pct', max_pct)), '[]')
    into v_reglas from public.lote_reglas where lote_id = p_lote;
  return jsonb_build_object('id', l.id, 'numero', l.numero, 'nombre', l.nombre, 'categoria', l.categoria, 'estado_mercaderia', l.estado_mercaderia,
    'descripcion', l.descripcion, 'fotos', to_jsonb(l.fotos), 'inventario', l.inventario, 'cantidad_total', l.cantidad_total,
    'disponibles', public.lote_disponibles(l.id), 'marcas', to_jsonb(l.marcas), 'modelos', to_jsonb(l.modelos), 'talles', to_jsonb(l.talles),
    'colores', to_jsonb(l.colores), 'compra_minima', l.compra_minima, 'maximo_comprador', l.maximo_comprador, 'garantia', l.garantia,
    'fecha_limite', l.fecha_limite, 'peso_unidad_kg', l.peso_unidad_kg, 'logistica', to_jsonb(l.logistica),
    'modalidades', to_jsonb(public.lote_modalidades(l.id)), 'items', v_items, 'paquetes', v_paqs, 'reglas', v_reglas,
    'puede_comprar', public.lote_puede_comprar(auth.uid()));
end;
$$;

-- Lo que ve el proveedor de sus ventas (sin datos del comprador: no hay contacto directo)
create or replace function public.ventas_de_lote(p_lote uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('numero', p.numero, 'modalidad', p.modalidad, 'unidades', p.unidades, 'neto_gs', p.neto_gs,
      'preparacion_gs', p.preparacion_gs, 'estado', p.estado, 'creado_en', p.creado_en, 'pagado_en', p.pagado_en, 'ciudad', p.entrega->>'ciudad',
      'lineas', (select coalesce(jsonb_agg(jsonb_build_object('cantidad', i.cantidad, 'descripcion', i.descripcion)), '[]') from public.pedido_lote_items i where i.pedido_id = p.id))
    order by p.creado_en desc), '[]')
  from public.pedidos_lote p
  where p.lote_id = p_lote and p.estado in ('esperando_pago', 'cotizando_envio', 'pago_en_revision', 'pagado')
    and (public.es_admin() or public.lote_propio(p_lote));
$$;

-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
grant select, insert, update, delete on public.lote_paquetes, public.lote_paquete_items, public.lote_reglas to authenticated;
grant select on public.pedidos_lote, public.pedido_lote_items to authenticated;

revoke execute on function public.lote_disponibles(uuid) from public, anon;
revoke execute on function public.lote_paquete_disponibles(uuid) from public, anon;
revoke execute on function public.lote_modalidades(uuid) from public, anon;
revoke execute on function public.lote_armar_pedido(uuid, text, jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.lote_puede_comprar(uuid) from public, anon, authenticated;
revoke execute on function public.lote_mover_unidades(uuid, text) from public, anon, authenticated;
revoke execute on function public.lote_cancelar_interno(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.vencer_reservas_lotes() from public, anon, authenticated;
revoke execute on function public.cotizar_pedido_lote(uuid, text, jsonb, text) from public, anon;
revoke execute on function public.lote_cotizar_pedido_interno(uuid, text, jsonb, text) from public, anon, authenticated;
revoke execute on function public.mis_pedidos_lote() from public, anon;
revoke execute on function public.crear_pedido_lote(uuid, text, jsonb, text, jsonb) from public, anon;
revoke execute on function public.cancelar_pedido_lote(uuid, text) from public, anon;
revoke execute on function public.cotizar_envio_lote(uuid, bigint) from public, anon;
revoke execute on function public.informar_pago_lote(uuid, text) from public, anon;
revoke execute on function public.validar_pago_lote(uuid, boolean, text) from public, anon;
revoke execute on function public.lotes_disponibles() from public, anon;
revoke execute on function public.lote_publico(uuid) from public, anon;
revoke execute on function public.ventas_de_lote(uuid) from public, anon;
grant execute on function public.lote_disponibles(uuid) to authenticated;
grant execute on function public.lote_paquete_disponibles(uuid) to authenticated;
grant execute on function public.lote_modalidades(uuid) to authenticated;
grant execute on function public.cotizar_pedido_lote(uuid, text, jsonb, text) to authenticated;
grant execute on function public.mis_pedidos_lote() to authenticated;
grant execute on function public.crear_pedido_lote(uuid, text, jsonb, text, jsonb) to authenticated;
grant execute on function public.cancelar_pedido_lote(uuid, text) to authenticated;
grant execute on function public.cotizar_envio_lote(uuid, bigint) to authenticated;
grant execute on function public.informar_pago_lote(uuid, text) to authenticated;
grant execute on function public.validar_pago_lote(uuid, boolean, text) to authenticated;
grant execute on function public.lotes_disponibles() to authenticated;
grant execute on function public.lote_publico(uuid) to authenticated;
grant execute on function public.ventas_de_lote(uuid) to authenticated;

select set_config('app.sistema', '', false);
