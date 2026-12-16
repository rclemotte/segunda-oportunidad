-- Pasamanos Social (rediseño de Ángel): enlaces con seguimiento para compartir productos y tiendas en Instagram,
-- WhatsApp, Facebook o TikTok, y sus números (clics, carritos, compras y monto). La compra siempre se hace en Pasamanos.
-- Sin Instagram Graph API todavía (eso es la tanda de Meta): acá se mide todo lo que entra por los enlaces.

create table if not exists public.enlaces_compartidos (
  codigo text primary key check (codigo ~ '^[a-zA-Z0-9]{8}$'),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  prenda_id uuid references public.prendas (id) on delete set null,
  fuente text not null check (fuente in ('instagram', 'whatsapp', 'facebook', 'tiktok', 'otro')),
  creador uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now()
);
create index if not exists enlaces_vendedor on public.enlaces_compartidos (vendedor_id, creado_en desc);

create table if not exists public.enlace_eventos (
  id bigint generated always as identity primary key,
  codigo text not null references public.enlaces_compartidos (codigo) on delete cascade,
  tipo text not null check (tipo in ('clic', 'carrito', 'compra')),
  compra_id uuid references public.compras (id) on delete set null,
  monto_gs bigint not null default 0,
  creado_en timestamptz not null default now()
);
create index if not exists enlace_eventos_codigo on public.enlace_eventos (codigo, tipo);
-- Una compra se atribuye una sola vez a cada enlace
create unique index if not exists enlace_eventos_compra on public.enlace_eventos (codigo, compra_id) where tipo = 'compra';

alter table public.enlaces_compartidos enable row level security;
alter table public.enlace_eventos enable row level security;
-- Sin políticas: todo pasa por las funciones de abajo

-- Crea (o reutiliza, si la misma persona ya lo creó hoy) el enlace de un producto o de una tienda
create or replace function public.crear_enlace(p_vendedor uuid, p_prenda uuid default null, p_fuente text default 'otro')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_codigo text;
  v_fuente text := case when p_fuente in ('instagram', 'whatsapp', 'facebook', 'tiktok') then p_fuente else 'otro' end;
begin
  if not exists (select 1 from public.vendedores where perfil_id = p_vendedor) then raise exception 'Tienda no válida'; end if;
  if p_prenda is not null and not exists (select 1 from public.prendas where id = p_prenda and vendedor_id = p_vendedor) then
    raise exception 'Producto no válido';
  end if;
  if auth.uid() is not null then
    select codigo into v_codigo from public.enlaces_compartidos
    where creador = auth.uid() and vendedor_id = p_vendedor and prenda_id is not distinct from p_prenda and fuente = v_fuente
      and creado_en > now() - interval '1 day'
    limit 1;
    if v_codigo is not null then return v_codigo; end if;
  end if;
  loop
    v_codigo := substr(md5(random()::text || clock_timestamp()::text), 1, 8);
    begin
      insert into public.enlaces_compartidos (codigo, vendedor_id, prenda_id, fuente, creador)
      values (v_codigo, p_vendedor, p_prenda, v_fuente, auth.uid());
      return v_codigo;
    exception when unique_violation then
      -- muy raro: se prueba otro código
    end;
  end loop;
end;
$$;
revoke all on function public.crear_enlace(uuid, uuid, text) from public;
grant execute on function public.crear_enlace(uuid, uuid, text) to anon, authenticated;

-- Abre un enlace: cuenta el clic y devuelve a dónde ir
create or replace function public.abrir_enlace(p_codigo text)
returns table (prenda_id uuid, vendedor_id uuid, slug text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.enlaces_compartidos e where e.codigo = p_codigo) then return; end if;
  insert into public.enlace_eventos (codigo, tipo) values (p_codigo, 'clic');
  return query
    select e.prenda_id, e.vendedor_id, coalesce(v.slug, v.perfil_id::text)
    from public.enlaces_compartidos e join public.vendedores v on v.perfil_id = e.vendedor_id
    where e.codigo = p_codigo;
end;
$$;
revoke all on function public.abrir_enlace(text) from public;
grant execute on function public.abrir_enlace(text) to anon, authenticated;

-- Agregó al carrito algo de la tienda del enlace por el que llegó
create or replace function public.enlace_carrito(p_codigo text, p_prenda uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.enlace_eventos (codigo, tipo)
  select e.codigo, 'carrito' from public.enlaces_compartidos e
  join public.prendas p on p.id = p_prenda and p.vendedor_id = e.vendedor_id
  where e.codigo = p_codigo;
$$;
revoke all on function public.enlace_carrito(text, uuid) from public;
grant execute on function public.enlace_carrito(text, uuid) to anon, authenticated;

-- Compra que llegó por el enlace: se atribuye lo que compró de esa tienda (sin envío)
create or replace function public.enlace_compra(p_codigo text, p_compra uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.enlace_eventos (codigo, tipo, compra_id, monto_gs)
  select e.codigo, 'compra', c.id, sum(pe.subtotal_gs)
  from public.enlaces_compartidos e
  join public.compras c on c.id = p_compra and c.comprador_id = auth.uid()
  join public.pedidos pe on pe.compra_id = c.id and pe.vendedor_id = e.vendedor_id
  where e.codigo = p_codigo and e.creado_en > now() - interval '30 days'
  group by e.codigo, c.id
  on conflict do nothing;
$$;
revoke all on function public.enlace_compra(text, uuid) from public;
grant execute on function public.enlace_compra(text, uuid) to authenticated;

-- Números por red: la tienda del usuario, o todas si es admin (p_todas)
create or replace function public.social_resumen(p_dias int default 30, p_todas boolean default false)
returns table (fuente text, enlaces int, clics int, carritos int, compras int, monto_gs bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_todas and not public.es_admin() then raise exception 'Solo para administradores'; end if;
  return query
    select e.fuente,
      count(distinct e.codigo)::int,
      count(ev.id) filter (where ev.tipo = 'clic')::int,
      count(ev.id) filter (where ev.tipo = 'carrito')::int,
      count(ev.id) filter (where ev.tipo = 'compra')::int,
      coalesce(sum(ev.monto_gs) filter (where ev.tipo = 'compra'), 0)::bigint
    from public.enlaces_compartidos e
    left join public.enlace_eventos ev on ev.codigo = e.codigo and ev.creado_en > now() - make_interval(days => greatest(p_dias, 1))
    where (p_todas or e.vendedor_id = auth.uid())
      and (e.creado_en > now() - make_interval(days => greatest(p_dias, 1)) or ev.id is not null)
    group by e.fuente
    order by 4 desc;
end;
$$;
revoke all on function public.social_resumen(int, boolean) from public;
grant execute on function public.social_resumen(int, boolean) to authenticated;

-- Admin: las tiendas que más venden por enlaces compartidos
create or replace function public.social_tiendas(p_dias int default 30)
returns table (vendedor_id uuid, alias text, clics int, compras int, monto_gs bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo para administradores'; end if;
  return query
    select v.perfil_id, v.alias,
      count(ev.id) filter (where ev.tipo = 'clic')::int,
      count(ev.id) filter (where ev.tipo = 'compra')::int,
      coalesce(sum(ev.monto_gs) filter (where ev.tipo = 'compra'), 0)::bigint
    from public.enlace_eventos ev
    join public.enlaces_compartidos e on e.codigo = ev.codigo
    join public.vendedores v on v.perfil_id = e.vendedor_id
    where ev.creado_en > now() - make_interval(days => greatest(p_dias, 1))
    group by v.perfil_id, v.alias
    order by 5 desc, 3 desc
    limit 20;
end;
$$;
revoke all on function public.social_tiendas(int) from public;
grant execute on function public.social_tiendas(int) to authenticated;
