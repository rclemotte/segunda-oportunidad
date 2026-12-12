-- ─────────────────────────────────────────────────────────────
-- 0043 · Pasamanos Club, tanda 1 (spec "Pasamanos Club", decisiones de Riccardo 2026-12-12)
--
-- 1) Tiendas Club: solo tiendas con Plan Profesional vigente (incluye Tiendas Fundadoras y la prueba)
--    piden entrar al Club y el admin aprueba una por una. Estados: no adherida, solicitud pendiente,
--    aprobada, rechazada, suspendida; y calculados: "activa" (aprobada con un beneficio corriendo) y
--    "membresía profesional vencida" (aprobada pero sin Plan Profesional vigente).
-- 2) "Mis beneficios Club": descuentos exclusivos para socios que paga la tienda (% o monto fijo),
--    con productos y categorías, compra mínima, tope por pedido, fechas, usos, límite por comprador,
--    presupuesto y con qué se acumula. Salen solos; pasan por el admin si superan el 40%
--    (ajustes.club_aprobacion_pct). Se aplican después de Multiplica, sobre lo que queda.
--    Reemplazan el "beneficio de socios" de 0036: el que existía queda pausado.
-- 3) Sello "Tienda Club" en el catálogo y en la lista de tiendas (columnas nuevas al final de las vistas).
-- 4) Calzado de niños (prendas.genero = 'ninos').
-- 5) Condiciones del Club: al unirse queda registrada la versión aceptada.
--
-- Pasamanos no pone nada: estos beneficios los paga siempre la tienda y nunca activan un aporte propio.
-- Va después de 0042. Ejecutar en Supabase: SQL Editor > New query > "Run". Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

select set_config('app.sistema', 'si', false);

insert into public.ajustes (clave, valor) values
  ('club_aprobacion_pct', 40),   -- más de este % (o monto fijo sobre la compra mínima) pasa por el admin
  ('club_max_pct', 70)           -- tope duro de un descuento Club
on conflict (clave) do nothing;

-- ── 4) Calzado de niños ───────────────────────────────────────
alter table public.prendas drop constraint if exists prendas_genero_check;
alter table public.prendas add constraint prendas_genero_check check (genero in ('', 'mujer', 'hombre', 'unisex', 'ninos'));

-- ── 5) Condiciones del Club (comprador) ───────────────────────
alter table public.perfiles add column if not exists club_condiciones text;
alter table public.perfiles add column if not exists club_condiciones_en timestamptz;

create or replace function public.perfiles_fechas_consentimiento()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if new.club_socio then
      new.club_desde := now();
      new.club_condiciones := '1.0';
      new.club_condiciones_en := now();
    end if;
    if new.acepta_whatsapp then new.acepta_whatsapp_en := now(); end if;
    return new;
  end if;
  if new.club_socio and not old.club_socio then
    new.club_desde := now();
    new.club_condiciones := '1.0';         -- al unirse acepta las condiciones vigentes (/club/condiciones)
    new.club_condiciones_en := now();
  end if;
  if not new.club_socio then new.club_desde := null; end if;
  if new.acepta_whatsapp is distinct from old.acepta_whatsapp then new.acepta_whatsapp_en := now(); end if;
  return new;
end;
$$;

-- ── 1) Estado de cada tienda en el Club ───────────────────────
alter table public.vendedores add column if not exists club_estado text not null default 'no_adherido';
alter table public.vendedores drop constraint if exists vendedores_club_estado_check;
alter table public.vendedores add constraint vendedores_club_estado_check
  check (club_estado in ('no_adherido', 'pendiente', 'aprobada', 'rechazada', 'suspendida'));
alter table public.vendedores add column if not exists club_estado_en timestamptz;
alter table public.vendedores add column if not exists club_motivo text not null default '';
alter table public.vendedores add column if not exists club_destacada boolean not null default false;

-- La tienda no puede cambiarse sola el estado del Club ni destacarse
create or replace function public.proteger_club_tienda()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') and not public.es_admin()
     and current_setting('app.sistema', true) is distinct from 'si' then
    if tg_op = 'INSERT' then
      new.club_estado := 'no_adherido';
      new.club_estado_en := null;
      new.club_motivo := '';
      new.club_destacada := false;
    elsif new.club_estado is distinct from old.club_estado or new.club_motivo is distinct from old.club_motivo
          or new.club_destacada is distinct from old.club_destacada or new.club_estado_en is distinct from old.club_estado_en then
      raise exception 'Solo un administrador puede cambiar el estado de una Tienda Club';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists vendedores_proteger_club on public.vendedores;
create trigger vendedores_proteger_club
  before insert or update on public.vendedores
  for each row execute function public.proteger_club_tienda();

-- Tienda Club que puede dar beneficios ahora: aprobada, con Profesional vigente y sin suspensión
create or replace function public.club_tienda_activa(p_vendedor uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select v.club_estado = 'aprobada'
       and public.plan_vigente(v.plan, v.plan_vence_en) = 'pro'
       and not public.vendedor_suspendido(v.perfil_id)
    from public.vendedores v where v.perfil_id = p_vendedor), false);
$$;
grant execute on function public.club_tienda_activa(uuid) to anon, authenticated;

-- ── 2) Beneficios Club de cada tienda ─────────────────────────
create table if not exists public.club_beneficios (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  nombre text not null check (char_length(trim(nombre)) between 3 and 60),
  descripcion text not null default '',
  tipo text not null check (tipo in ('pct', 'monto')),
  valor numeric not null check (valor > 0),
  prendas uuid[],                       -- null = todas las de la tienda
  categorias text[],                    -- null = todas las categorías
  minimo_gs bigint not null default 0 check (minimo_gs >= 0),
  tope_gs bigint check (tope_gs is null or tope_gs > 0),          -- descuento máximo por pedido
  desde timestamptz,
  hasta timestamptz,
  usos_max int check (usos_max is null or usos_max > 0),
  por_comprador int check (por_comprador is null or por_comprador > 0),
  presupuesto_gs bigint check (presupuesto_gs is null or presupuesto_gs > 0),
  acumula_multiplica boolean not null default true,
  acumula_individual boolean not null default true,
  acumula_club boolean not null default false,
  estado text not null default 'activa' check (estado in ('activa', 'pausada', 'pendiente', 'rechazada')),
  aprobado boolean not null default false,   -- el admin ya aprobó estos valores (si superan el límite)
  motivo text not null default '',
  revisado_por uuid references public.perfiles (id) on delete set null,
  revisado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (tipo <> 'pct' or valor <= 70),
  check (hasta is null or desde is null or hasta > desde)
);
create index if not exists club_beneficios_vendedor on public.club_beneficios (vendedor_id, estado);
alter table public.club_beneficios enable row level security;
drop policy if exists club_beneficios_ver on public.club_beneficios;
create policy club_beneficios_ver on public.club_beneficios for select using (vendedor_id = auth.uid() or public.es_admin());
grant select on public.club_beneficios to authenticated;

create table if not exists public.club_beneficio_usos (
  id uuid primary key default gen_random_uuid(),
  beneficio_id uuid not null references public.club_beneficios (id) on delete cascade,
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  compra_id uuid references public.compras (id) on delete set null,
  comprador_id uuid not null references public.perfiles (id) on delete cascade,
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  monto_gs bigint not null default 0,
  estado text not null default 'usado' check (estado in ('usado', 'liberado')),
  creado_en timestamptz not null default now(),
  unique (beneficio_id, pedido_id)
);
create index if not exists club_usos_beneficio on public.club_beneficio_usos (beneficio_id) where estado = 'usado';
create index if not exists club_usos_comprador on public.club_beneficio_usos (comprador_id, beneficio_id) where estado = 'usado';
alter table public.club_beneficio_usos enable row level security;
drop policy if exists club_usos_ver on public.club_beneficio_usos;
create policy club_usos_ver on public.club_beneficio_usos for select
  using (public.es_admin() or vendedor_id = auth.uid() or comprador_id = auth.uid());
grant select on public.club_beneficio_usos to authenticated;

-- Beneficio que corre ahora (estado, fechas, usos). Sin mirar al comprador.
create or replace function public.club_beneficio_corre(b public.club_beneficios)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select b.estado = 'activa'
     and (b.desde is null or b.desde <= now())
     and (b.hasta is null or b.hasta > now())
     and (b.usos_max is null
          or (select count(*) from public.club_beneficio_usos u where u.beneficio_id = b.id and u.estado = 'usado') < b.usos_max)
     and (b.presupuesto_gs is null
          or (select coalesce(sum(u.monto_gs), 0) from public.club_beneficio_usos u where u.beneficio_id = b.id and u.estado = 'usado') < b.presupuesto_gs);
$$;

-- Estado que se muestra (con "activa" y "vencida" calculados)
create or replace function public.club_estado_tienda(p_vendedor uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when v.club_estado = 'aprobada' and public.vendedor_suspendido(v.perfil_id) then 'suspendida'
    when v.club_estado = 'aprobada' and public.plan_vigente(v.plan, v.plan_vence_en) <> 'pro' then 'vencida'
    when v.club_estado = 'aprobada' and exists (
      select 1 from public.club_beneficios b where b.vendedor_id = v.perfil_id and public.club_beneficio_corre(b)) then 'activa'
    else v.club_estado end
  from public.vendedores v where v.perfil_id = p_vendedor;
$$;
grant execute on function public.club_estado_tienda(uuid) to authenticated;

-- ── Cálculo del descuento Club (después de Multiplica, sobre lo que queda) ──
-- Lo que un beneficio descuenta en cada línea. p_netos = precio después del descuento individual y Multiplica.
create or replace function public.club_lineas_beneficio(p_b uuid, p_ids uuid[], p_netos bigint[], p_indiv boolean[], p_multi boolean[], p_cats text[])
returns bigint[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  b public.club_beneficios;
  n int := coalesce(array_length(p_ids, 1), 0);
  res bigint[];
  elig boolean[];
  base bigint := 0;
  total bigint;
  resto bigint;
  ultimo int := 0;
  usado bigint;
  i int;
begin
  res := array_fill(0::bigint, array[greatest(n, 1)]);
  if n = 0 then return res; end if;
  select * into b from public.club_beneficios where id = p_b;
  if b.id is null then return res; end if;
  elig := array_fill(false, array[n]);
  for i in 1..n loop
    elig[i] := coalesce(p_netos[i], 0) > 0
      and (b.prendas is null or p_ids[i] = any (b.prendas))
      and (b.categorias is null or p_cats[i] = any (b.categorias))
      and (b.acumula_multiplica or not coalesce(p_multi[i], false))
      and (b.acumula_individual or not coalesce(p_indiv[i], false));
    if elig[i] then
      base := base + p_netos[i];
      ultimo := i;
    end if;
  end loop;
  -- La compra mínima se mide sobre las prendas que participan, después de Multiplica
  if base = 0 or base < b.minimo_gs then return res; end if;
  total := case when b.tipo = 'pct' then round(base * b.valor / 100) else least(b.valor::bigint, base) end;
  if b.tope_gs is not null then total := least(total, b.tope_gs); end if;
  if b.presupuesto_gs is not null then
    select coalesce(sum(monto_gs), 0) into usado from public.club_beneficio_usos where beneficio_id = b.id and estado = 'usado';
    total := least(total, greatest(b.presupuesto_gs - usado, 0));
  end if;
  if total <= 0 then return res; end if;
  -- Reparto proporcional en guaraníes enteros; el resto, a la última prenda
  resto := total;
  for i in 1..n loop
    if elig[i] then
      if i = ultimo then
        res[i] := resto;
      else
        res[i] := floor(total * p_netos[i]::numeric / base);
        resto := resto - res[i];
      end if;
    end if;
  end loop;
  return res;
end;
$$;
revoke execute on function public.club_lineas_beneficio(uuid, uuid[], bigint[], boolean[], boolean[], text[]) from public, anon, authenticated;

-- Beneficios Club de una tienda para un socio: el mejor; si ese se acumula con otros Club, se suman los que también se acumulan
create or replace function public.club_calcular(p_vendedor uuid, p_comprador uuid, p_ids uuid[], p_netos bigint[], p_indiv boolean[], p_multi boolean[])
returns table (prenda_id uuid, beneficio_id uuid, gs bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  n int := coalesce(array_length(p_ids, 1), 0);
  netos bigint[] := p_netos;
  cats text[];
  cand_ids uuid[] := '{}';
  cand_val bigint[] := '{}';
  orden uuid[];
  lin bigint[];
  primero_acumula boolean;
  acumula boolean;
  k int;
  i int;
  b record;
begin
  if n = 0 or p_comprador is null then return; end if;
  if not coalesce((select pf.club_socio from public.perfiles pf where pf.id = p_comprador), false) then return; end if;
  if not public.club_tienda_activa(p_vendedor) then return; end if;
  cats := array_fill(''::text, array[n]);
  for i in 1..n loop
    cats[i] := coalesce((select p.categoria from public.prendas p where p.id = p_ids[i]), '');
  end loop;

  for b in
    select cb.id from public.club_beneficios cb
    where cb.vendedor_id = p_vendedor and public.club_beneficio_corre(cb)
      and (cb.por_comprador is null
           or (select count(*) from public.club_beneficio_usos u
               where u.beneficio_id = cb.id and u.comprador_id = p_comprador and u.estado = 'usado') < cb.por_comprador)
  loop
    lin := public.club_lineas_beneficio(b.id, p_ids, netos, p_indiv, p_multi, cats);
    cand_ids := cand_ids || b.id;
    cand_val := cand_val || (select coalesce(sum(x), 0)::bigint from unnest(lin) x);
  end loop;

  orden := array(select x.id from unnest(cand_ids, cand_val) as x(id, v) where x.v > 0 order by x.v desc, x.id);
  if cardinality(orden) = 0 then return; end if;

  for k in 1..cardinality(orden) loop
    select cb.acumula_club into acumula from public.club_beneficios cb where cb.id = orden[k];
    if k = 1 then
      primero_acumula := acumula;
    elsif not (primero_acumula and acumula) then
      continue;
    end if;
    lin := public.club_lineas_beneficio(orden[k], p_ids, netos, p_indiv, p_multi, cats);
    for i in 1..n loop
      if lin[i] > 0 then
        prenda_id := p_ids[i];
        beneficio_id := orden[k];
        gs := lin[i];
        netos[i] := netos[i] - lin[i];
        return next;
      end if;
    end loop;
  end loop;
end;
$$;
revoke execute on function public.club_calcular(uuid, uuid, uuid[], bigint[], boolean[], boolean[]) from public, anon, authenticated;

-- ── Líneas de una tienda: lo de 0036 sin el socio, y el Club nuevo encima ──
create or replace function public.lineas_promo_base(p_prendas uuid[], p_vendedor uuid, p_comprador uuid)
returns table (prenda_id uuid, titulo text, talle text, foto text, precio bigint, pct numeric, descuento bigint,
               participa boolean, posicion int, minimo_gs bigint, base_minimo_gs bigint,
               monto_pct numeric, monto_gs bigint, monto_base_gs bigint, indiv boolean)
language sql
stable
security definer
set search_path = public
as $$
  with v as (
    select v.monto_activo as activo, v.monto_acumula as acumula,
           v.monto_1_desde_gs d1, v.monto_1_pct p1, v.monto_2_desde_gs d2, v.monto_2_pct p2, v.monto_3_desde_gs d3, v.monto_3_pct p3
    from public.vendedores v where v.perfil_id = p_vendedor
  ), l as (
    select l.*, (p.descuento_activo and p.descuento_pct > 0) as indiv
    from public.lineas_descuento(p_prendas, p_vendedor, p_comprador) l
    join public.prendas p on p.id = l.prenda_id
  ), e as (
    select l.*, (v.activo and (v.acumula or not l.indiv)) as elegible, v.acumula
    from l cross join v
  ), b as (
    select coalesce(sum(e.precio) filter (where e.elegible), 0)::bigint as base from e
  ), t as (
    select coalesce((
      select x.pct
      from v, b, lateral (values (v.d1, v.p1), (v.d2, v.p2), (v.d3, v.p3)) as x(desde, pct)
      where v.activo and x.pct > 0 and x.desde > 0 and b.base >= x.desde
      order by x.desde desc limit 1), 0)::numeric as pct
  ), c as (
    select e.*, t.pct as mpct,
           case when e.elegible and t.pct > 0
                then round((e.precio - case when e.acumula then e.descuento else 0 end) * t.pct / 100)::bigint
                else 0 end as mgs
    from e cross join t
  ), g as (
    select coalesce(sum(c.descuento), 0) as prog, coalesce(sum(c.mgs), 0) as mon, coalesce(bool_or(c.acumula), false) as acum from c
  ), f as (
    select c.*,
           case when g.acum or g.mon <= g.prog then c.pct else 0 end as fpct,
           case when g.acum or g.mon <= g.prog then c.descuento else 0 end as fdesc,
           case when (g.acum or g.mon > g.prog) and c.mgs > 0 then c.mpct else 0 end as fmpct,
           case when g.acum or g.mon > g.prog then c.mgs else 0 end as fmgs
    from c cross join g
  )
  select f.prenda_id, f.titulo, f.talle, f.foto, f.precio, f.fpct, f.fdesc,
         f.participa, f.posicion, f.minimo_gs, f.base_minimo_gs, f.fmpct, f.fmgs, b.base, coalesce(f.indiv, false)
  from f cross join b;
$$;
revoke execute on function public.lineas_promo_base(uuid[], uuid, uuid) from public, anon, authenticated;

-- Detalle del Club por prenda y beneficio (lo usan las líneas y el registro de usos)
create or replace function public.club_detalle(p_prendas uuid[], p_vendedor uuid, p_comprador uuid)
returns table (prenda_id uuid, beneficio_id uuid, gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  with f as (
    select * from public.lineas_promo_base(p_prendas, p_vendedor, p_comprador)
  ), arr as (
    select array_agg(f.prenda_id order by f.prenda_id) as ids,
           array_agg(greatest(f.precio - f.descuento - f.monto_gs, 0)::bigint order by f.prenda_id) as netos,
           array_agg(f.indiv order by f.prenda_id) as indiv,
           array_agg((f.descuento + f.monto_gs) > 0 order by f.prenda_id) as multi
    from f
  )
  select x.prenda_id, x.beneficio_id, x.gs
  from arr cross join lateral public.club_calcular(p_vendedor, p_comprador, arr.ids, arr.netos, arr.indiv, arr.multi) x
  where arr.ids is not null;
$$;
revoke execute on function public.club_detalle(uuid[], uuid, uuid) from public, anon, authenticated;

-- Mismas columnas que 0036: cotizar_tienda, crear_compra y el carrito no cambian
create or replace function public.lineas_promo(p_prendas uuid[], p_vendedor uuid, p_comprador uuid)
returns table (prenda_id uuid, titulo text, talle text, foto text, precio bigint, pct numeric, descuento bigint,
               participa boolean, posicion int, minimo_gs bigint, base_minimo_gs bigint,
               monto_pct numeric, monto_gs bigint, monto_base_gs bigint, club_pct numeric, club_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  with f as (
    select * from public.lineas_promo_base(p_prendas, p_vendedor, p_comprador)
  ), k as (
    select d.prenda_id, sum(d.gs)::bigint as gs from public.club_detalle(p_prendas, p_vendedor, p_comprador) d group by d.prenda_id
  )
  select f.prenda_id, f.titulo, f.talle, f.foto, f.precio, f.pct, f.descuento,
         f.participa, f.posicion, f.minimo_gs, f.base_minimo_gs, f.monto_pct, f.monto_gs, f.monto_base_gs,
         case when coalesce(k.gs, 0) > 0 and f.precio - f.descuento - f.monto_gs > 0
              then round(k.gs * 100.0 / (f.precio - f.descuento - f.monto_gs), 2) else 0 end,
         coalesce(k.gs, 0)
  from f left join k on k.prenda_id = f.prenda_id;
$$;
revoke execute on function public.lineas_promo(uuid[], uuid, uuid) from public, anon, authenticated;

-- Al crear el pedido queda registrado qué beneficio Club se usó (usos, límite por comprador, presupuesto)
create or replace function public.club_registrar_usos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in select n.pedido_id from nuevos n group by n.pedido_id having sum(n.club_gs) > 0 loop
    insert into public.club_beneficio_usos (beneficio_id, pedido_id, compra_id, comprador_id, vendedor_id, monto_gs)
    select x.beneficio_id, p.id, p.compra_id, c.comprador_id, p.vendedor_id, sum(x.gs)
    from public.pedidos p
    join public.compras c on c.id = p.compra_id
    cross join lateral public.club_detalle(
      array(select i.prenda_id from public.pedido_items i where i.pedido_id = p.id), p.vendedor_id, c.comprador_id) x
    where p.id = r.pedido_id
    group by x.beneficio_id, p.id, p.compra_id, c.comprador_id, p.vendedor_id
    having sum(x.gs) > 0
    on conflict (beneficio_id, pedido_id) do nothing;
  end loop;
  return null;
end;
$$;
drop trigger if exists pedido_items_club_usos on public.pedido_items;
create trigger pedido_items_club_usos
  after insert on public.pedido_items
  referencing new table as nuevos
  for each statement execute function public.club_registrar_usos();

-- Pedido cancelado: el uso vuelve a quedar libre
create or replace function public.club_liberar_usos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado = 'cancelado' and old.estado is distinct from 'cancelado' then
    update public.club_beneficio_usos set estado = 'liberado' where pedido_id = new.id and estado = 'usado';
  end if;
  return new;
end;
$$;
drop trigger if exists pedidos_club_liberar on public.pedidos;
create trigger pedidos_club_liberar
  after update of estado on public.pedidos
  for each row execute function public.club_liberar_usos();

-- ── Lo que ven compradores y visitantes ───────────────────────
-- Mejor beneficio Club de una prenda (sin mirar la compra mínima) y si la tienda es Tienda Club
create or replace function public.club_prenda(p_prenda uuid, p_vendedor uuid, p_categoria text)
returns table (tienda_club boolean, club_tipo text, club_valor numeric, club_minimo_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  select public.club_tienda_activa(p_vendedor), b.tipo, b.valor, b.minimo_gs
  from (select 1) uno
  left join lateral (
    select cb.tipo, cb.valor, cb.minimo_gs
    from public.club_beneficios cb
    where cb.vendedor_id = p_vendedor
      and public.club_tienda_activa(p_vendedor)
      and public.club_beneficio_corre(cb)
      and (cb.prendas is null or p_prenda = any (cb.prendas))
      and (cb.categorias is null or p_categoria = any (cb.categorias))
    order by (cb.tipo = 'pct') desc, cb.valor desc, cb.minimo_gs
    limit 1
  ) b on true;
$$;
grant execute on function public.club_prenda(uuid, uuid, text) to anon, authenticated;

-- Beneficio de socios por tienda (misma forma que 0036: lo usan el carrito y Mi Club)
create or replace function public.club_tiendas(p_vendedores uuid[])
returns table (vendedor_id uuid, alias text, pct numeric, minimo_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  select v.perfil_id, v.alias, b.valor, b.minimo_gs
  from public.vendedores v
  join lateral (
    select cb.valor, cb.minimo_gs from public.club_beneficios cb
    where cb.vendedor_id = v.perfil_id and cb.tipo = 'pct' and cb.prendas is null and cb.categorias is null
      and public.club_beneficio_corre(cb)
    order by cb.valor desc, cb.minimo_gs limit 1
  ) b on true
  where (p_vendedores is null or v.perfil_id = any (p_vendedores))
    and public.club_tienda_activa(v.perfil_id)
  order by b.valor desc
  limit 100;
$$;

-- Tiendas Club con sus beneficios (página /club, Mi Club, ficha de tienda)
create or replace function public.club_tiendas_detalle(p_vendedor uuid default null)
returns table (vendedor_id uuid, alias text, slug text, ciudad text, verificada boolean, destacada boolean,
               prendas_activas int, beneficios jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select v.perfil_id, v.alias, v.slug, v.ciudad, (v.estado_kyc = 'aprobado'), v.club_destacada,
         (select count(*) from public.prendas p where p.vendedor_id = v.perfil_id and p.estado = 'activa' and p.stock > 0)::int,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'id', cb.id, 'nombre', cb.nombre, 'descripcion', cb.descripcion, 'tipo', cb.tipo, 'valor', cb.valor,
                    'minimo_gs', cb.minimo_gs, 'tope_gs', cb.tope_gs, 'hasta', cb.hasta,
                    'prendas', coalesce(cardinality(cb.prendas), 0), 'categorias', cb.categorias,
                    'acumula_multiplica', cb.acumula_multiplica)
                  order by (cb.tipo = 'pct') desc, cb.valor desc)
           from public.club_beneficios cb
           where cb.vendedor_id = v.perfil_id and public.club_beneficio_corre(cb)), '[]'::jsonb)
  from public.vendedores v
  where public.club_tienda_activa(v.perfil_id)
    and (p_vendedor is null or v.perfil_id = p_vendedor)
  order by v.club_destacada desc, v.alias
  limit 200;
$$;
grant execute on function public.club_tiendas_detalle(uuid) to anon, authenticated;

-- Catálogo: igual que 0036 + Club (al final)
create or replace view public.catalogo
with (security_invoker = true)
as
select
  p.id, p.vendedor_id, p.titulo, p.descripcion, p.categoria, p.talle, p.marca, p.color,
  p.estado_prenda, p.precio_gs, p.precio_original_gs, p.fotos,
  case when p.estado = 'activa' and p.moderacion = 'revisar' then 'en_revision'
       when p.estado = 'activa' and pl.vence_publicacion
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
  p.origen,
  p.genero,
  case when p.descuento_activo and p.descuento_pct > 0 then p.precio_lista_gs end as precio_lista_gs,
  case when p.descuento_activo and p.descuento_pct > 0 then p.descuento_pct else 0 end as descuento_pct,
  p.multiplica,
  cp.pct as campana_pct,
  cp.tipo as campana_tipo,
  cp.hasta as campana_hasta,
  coalesce(cl.tienda_club, false) as tienda_club,
  cl.club_tipo,
  cl.club_valor,
  cl.club_minimo_gs
from public.prendas p
join public.vendedores v on v.perfil_id = p.vendedor_id
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en)
left join lateral public.campana_prenda(p.id) cp on true
left join lateral public.club_prenda(p.id, p.vendedor_id, p.categoria) cl on true;

grant select on public.catalogo to anon, authenticated;

-- Tiendas: igual que 0032 + Tienda Club (al final)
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
  v.descripcion_tienda as descripcion,
  (v.fundadora_desde is not null) as fundadora,
  public.club_tienda_activa(v.perfil_id) as club
from public.vendedores v
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en)
where pl.muestra_tienda
  and not public.vendedor_suspendido(v.perfil_id);

grant select on public.tiendas to anon, authenticated;

-- ── Solicitudes de entrada al Club ────────────────────────────
create table if not exists public.club_solicitudes (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  ruc text not null default '',
  razon_social text not null default '',
  mensaje text not null default '',
  acepta_condiciones boolean not null default false,
  condiciones_version text not null default '',
  requisitos jsonb not null default '{}'::jsonb,   -- foto de los requisitos al pedir
  motivo text not null default '',
  revisado_por uuid references public.perfiles (id) on delete set null,
  revisado_en timestamptz,
  creado_en timestamptz not null default now()
);
create unique index if not exists club_solicitudes_una_pendiente on public.club_solicitudes (vendedor_id) where estado = 'pendiente';
alter table public.club_solicitudes enable row level security;
drop policy if exists club_solicitudes_ver on public.club_solicitudes;
create policy club_solicitudes_ver on public.club_solicitudes for select using (vendedor_id = auth.uid() or public.es_admin());
grant select on public.club_solicitudes to authenticated;

-- Requisitos que se pueden medir solos
create or replace function public.club_requisitos(p_vendedor uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when p_vendedor = auth.uid() or public.es_admin() then
    jsonb_build_object(
      'plan_profesional', public.plan_vigente(v.plan, v.plan_vence_en) = 'pro',
      'plan_vence_en', v.plan_vence_en,
      'fundadora', coalesce(v.fundadora_hasta > now(), false),
      'identidad', v.estado_kyc = 'aprobado',
      'prendas_activas', (select count(*) from public.prendas p where p.vendedor_id = v.perfil_id and p.estado = 'activa' and p.stock > 0),
      'ventas_entregadas', (select count(*) from public.pedidos p where p.vendedor_id = v.perfil_id and p.estado = 'entregado'),
      'reclamos_abiertos', (select count(*) from public.incidencias i join public.pedidos p on p.id = i.pedido_id
                            where p.vendedor_id = v.perfil_id and i.estado in ('abierta', 'en_gestion')),
      'suspendida', public.vendedor_suspendido(v.perfil_id))
  end
  from public.vendedores v where v.perfil_id = p_vendedor;
$$;
grant execute on function public.club_requisitos(uuid) to authenticated;

create or replace function public.club_solicitar(p_ruc text, p_razon_social text, p_mensaje text, p_acepta boolean, p_version text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.vendedores;
  r jsonb;
  v_id uuid;
begin
  select * into v from public.vendedores where perfil_id = auth.uid() for update;
  if v.perfil_id is null then raise exception 'Primero registrate como vendedor'; end if;
  if v.club_estado = 'pendiente' then raise exception 'Ya tenés una solicitud en revisión'; end if;
  if v.club_estado = 'aprobada' then raise exception 'Tu tienda ya es Tienda Club'; end if;
  if v.club_estado = 'suspendida' then raise exception 'Tu tienda está suspendida del Club. Escribinos para revisarlo.'; end if;
  r := public.club_requisitos(v.perfil_id);
  if not (r ->> 'plan_profesional')::boolean then raise exception 'Pasamanos Club es para tiendas con Plan Profesional'; end if;
  if not (r ->> 'identidad')::boolean then raise exception 'Primero tienen que estar aprobados tus datos (cédula y cuenta)'; end if;
  if (r ->> 'suspendida')::boolean then raise exception 'Tu tienda está suspendida'; end if;
  if (r ->> 'prendas_activas')::int < 1 then raise exception 'Publicá al menos un producto antes de pedir la entrada'; end if;
  p_ruc := upper(regexp_replace(coalesce(p_ruc, ''), '\s', '', 'g'));
  if p_ruc !~ '^[0-9]{5,9}-[0-9]$' then raise exception 'Revisá el RUC (ejemplo: 1234567-8)'; end if;
  if char_length(trim(coalesce(p_razon_social, ''))) < 3 then raise exception 'Escribí la razón social o el nombre comercial'; end if;
  if not coalesce(p_acepta, false) then raise exception 'Para pedir la entrada tenés que aceptar las condiciones del Club'; end if;

  insert into public.club_solicitudes (vendedor_id, ruc, razon_social, mensaje, acepta_condiciones, condiciones_version, requisitos)
  values (v.perfil_id, p_ruc, trim(p_razon_social), left(trim(coalesce(p_mensaje, '')), 600), true, coalesce(p_version, ''), r)
  returning id into v_id;

  perform set_config('app.sistema', 'si', true);
  update public.vendedores set club_estado = 'pendiente', club_estado_en = now(), club_motivo = '' where perfil_id = v.perfil_id;
  perform set_config('app.sistema', '', true);

  perform public.notificar_equipo('Pasamanos Club: nueva solicitud', v.alias || ' pidió entrar al Club', '/admin/club', null, true);
  return v_id;
end;
$$;
grant execute on function public.club_solicitar(text, text, text, boolean, text) to authenticated;

create or replace function public.admin_club_resolver(p_solicitud uuid, p_aprobar boolean, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.club_solicitudes;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into s from public.club_solicitudes where id = p_solicitud for update;
  if s.id is null or s.estado <> 'pendiente' then raise exception 'Esa solicitud ya fue resuelta'; end if;
  if not p_aprobar and char_length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escribí el motivo para la tienda'; end if;
  update public.club_solicitudes
  set estado = case when p_aprobar then 'aprobada' else 'rechazada' end,
      motivo = trim(coalesce(p_motivo, '')), revisado_por = auth.uid(), revisado_en = now()
  where id = s.id;
  perform set_config('app.sistema', 'si', true);
  update public.vendedores
  set club_estado = case when p_aprobar then 'aprobada' else 'rechazada' end, club_estado_en = now(),
      club_motivo = case when p_aprobar then '' else trim(p_motivo) end
  where perfil_id = s.vendedor_id;
  perform set_config('app.sistema', '', true);
  if p_aprobar then
    perform public.notificar(s.vendedor_id, 'Tu tienda ya es Tienda Club',
      'Ya podés crear tus beneficios exclusivos para los socios de Pasamanos Club.', '/vender/club', null, true);
  else
    perform public.notificar(s.vendedor_id, 'Tu solicitud a Pasamanos Club no fue aprobada',
      trim(p_motivo), '/vender/club', null, true);
  end if;
end;
$$;
grant execute on function public.admin_club_resolver(uuid, boolean, text) to authenticated;

-- Suspender, reactivar, quitar del Club o destacar una tienda
create or replace function public.admin_club_tienda(p_vendedor uuid, p_accion text, p_motivo text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.vendedores;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into v from public.vendedores where perfil_id = p_vendedor for update;
  if v.perfil_id is null then raise exception 'La tienda no existe'; end if;
  perform set_config('app.sistema', 'si', true);
  if p_accion = 'suspender' then
    if v.club_estado <> 'aprobada' then raise exception 'Solo se suspende una Tienda Club aprobada'; end if;
    if char_length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escribí el motivo para la tienda'; end if;
    update public.vendedores set club_estado = 'suspendida', club_estado_en = now(), club_motivo = trim(p_motivo) where perfil_id = p_vendedor;
    perform public.notificar(p_vendedor, 'Tu tienda fue suspendida de Pasamanos Club', trim(p_motivo), '/vender/club', null, true);
  elsif p_accion = 'reactivar' then
    if v.club_estado not in ('suspendida', 'rechazada') then raise exception 'Esa tienda no está suspendida'; end if;
    update public.vendedores set club_estado = 'aprobada', club_estado_en = now(), club_motivo = '' where perfil_id = p_vendedor;
    perform public.notificar(p_vendedor, 'Tu tienda volvió a Pasamanos Club', 'Tus beneficios para socios vuelven a correr.', '/vender/club', null, true);
  elsif p_accion = 'quitar' then
    update public.vendedores set club_estado = 'no_adherido', club_estado_en = now(), club_motivo = trim(coalesce(p_motivo, '')), club_destacada = false
    where perfil_id = p_vendedor;
  elsif p_accion in ('destacar', 'no_destacar') then
    update public.vendedores set club_destacada = (p_accion = 'destacar') where perfil_id = p_vendedor;
  else
    raise exception 'Acción no válida';
  end if;
  perform set_config('app.sistema', '', true);
end;
$$;
grant execute on function public.admin_club_tienda(uuid, text, text) to authenticated;

-- ── Guardar, pausar y aprobar beneficios ──────────────────────
-- ¿Estos valores necesitan al admin? Más del 40% (o monto fijo mayor al 40% de la compra mínima)
create or replace function public.club_necesita_aprobacion(p_tipo text, p_valor numeric, p_minimo bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case when p_tipo = 'pct' then p_valor > public.pm_param('club_aprobacion_pct', 40)
              else p_minimo <= 0 or p_valor * 100 > p_minimo * public.pm_param('club_aprobacion_pct', 40) end;
$$;

create or replace function public.club_guardar_beneficio(p_id uuid, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  b public.club_beneficios;
  v_tipo text := p ->> 'tipo';
  v_valor numeric := nullif(p ->> 'valor', '')::numeric;
  v_minimo bigint := coalesce(nullif(p ->> 'minimo_gs', '')::bigint, 0);
  v_tope bigint := nullif(nullif(p ->> 'tope_gs', '')::bigint, 0);
  v_desde timestamptz := nullif(p ->> 'desde', '')::timestamptz;
  v_hasta timestamptz := nullif(p ->> 'hasta', '')::timestamptz;
  v_usos int := nullif(nullif(p ->> 'usos_max', '')::int, 0);
  v_porc int := nullif(nullif(p ->> 'por_comprador', '')::int, 0);
  v_pres bigint := nullif(nullif(p ->> 'presupuesto_gs', '')::bigint, 0);
  v_prendas uuid[] := case when jsonb_typeof(p -> 'prendas') = 'array' and jsonb_array_length(p -> 'prendas') > 0
                           then array(select x::uuid from jsonb_array_elements_text(p -> 'prendas') x) end;
  v_cats text[] := case when jsonb_typeof(p -> 'categorias') = 'array' and jsonb_array_length(p -> 'categorias') > 0
                        then array(select x from jsonb_array_elements_text(p -> 'categorias') x) end;
  v_nombre text := trim(coalesce(p ->> 'nombre', ''));
  v_aprob boolean;
  v_estado text;
  v_aprobado boolean := false;
begin
  if v_uid is null then raise exception 'Tu sesión expiró'; end if;
  if not public.club_tienda_activa(v_uid) then
    raise exception '%', case public.club_estado_tienda(v_uid)
      when 'vencida' then 'Tu Plan Profesional venció: renovalo para crear o cambiar beneficios Club'
      when 'suspendida' then 'Tu tienda está suspendida del Club'
      else 'Primero tu tienda tiene que ser aprobada como Tienda Club' end;
  end if;
  if char_length(v_nombre) < 3 or char_length(v_nombre) > 60 then raise exception 'Poné un nombre de 3 a 60 letras'; end if;
  if v_tipo not in ('pct', 'monto') then raise exception 'Elegí el tipo de descuento'; end if;
  if v_valor is null or v_valor <= 0 then raise exception 'Poné el valor del descuento'; end if;
  if v_tipo = 'pct' then
    v_valor := round(v_valor, 1);
    if v_valor > public.pm_param('club_max_pct', 70) then raise exception 'El descuento Club puede ser hasta %', public.pm_param('club_max_pct', 70) || '%'; end if;
  else
    v_valor := round(v_valor);
    if v_minimo <= 0 then raise exception 'Un descuento en guaraníes necesita una compra mínima'; end if;
    if v_valor >= v_minimo then raise exception 'El descuento tiene que ser menor que la compra mínima'; end if;
  end if;
  if v_minimo < 0 or v_minimo > 100000000 then raise exception 'Revisá la compra mínima'; end if;
  if v_hasta is not null and v_hasta <= coalesce(v_desde, now()) then raise exception 'La fecha de fin tiene que ser posterior al inicio'; end if;
  if v_prendas is not null and exists (
       select 1 from unnest(v_prendas) x left join public.prendas pr on pr.id = x where pr.id is null or pr.vendedor_id <> v_uid) then
    raise exception 'Alguno de los productos elegidos no es de tu tienda';
  end if;
  if v_cats is not null and exists (select 1 from unnest(v_cats) c where c not in (select slug from public.categorias)) then
    raise exception 'Revisá las categorías';
  end if;

  v_aprob := public.club_necesita_aprobacion(v_tipo, v_valor, v_minimo);

  if p_id is not null then
    select * into b from public.club_beneficios where id = p_id and vendedor_id = v_uid for update;
    if b.id is null then raise exception 'Ese beneficio no existe'; end if;
    -- Si cambia lo que el admin aprobó, vuelve a pasar por él
    v_aprobado := b.aprobado and b.tipo = v_tipo and b.valor >= v_valor and b.minimo_gs <= v_minimo;
    v_estado := case when v_aprob and not v_aprobado then 'pendiente'
                     when b.estado = 'pausada' then 'pausada' else 'activa' end;
    update public.club_beneficios set
      nombre = v_nombre, descripcion = left(trim(coalesce(p ->> 'descripcion', '')), 300), tipo = v_tipo, valor = v_valor,
      prendas = v_prendas, categorias = v_cats, minimo_gs = v_minimo, tope_gs = v_tope, desde = v_desde, hasta = v_hasta,
      usos_max = v_usos, por_comprador = v_porc, presupuesto_gs = v_pres,
      acumula_multiplica = coalesce((p ->> 'acumula_multiplica')::boolean, true),
      acumula_individual = coalesce((p ->> 'acumula_individual')::boolean, true),
      acumula_club = coalesce((p ->> 'acumula_club')::boolean, false),
      estado = v_estado, aprobado = v_aprobado, motivo = case when v_estado = 'pendiente' then '' else motivo end,
      actualizado_en = now()
    where id = b.id;
  else
    v_estado := case when v_aprob then 'pendiente' else 'activa' end;
    insert into public.club_beneficios (vendedor_id, nombre, descripcion, tipo, valor, prendas, categorias, minimo_gs, tope_gs,
                                        desde, hasta, usos_max, por_comprador, presupuesto_gs,
                                        acumula_multiplica, acumula_individual, acumula_club, estado)
    values (v_uid, v_nombre, left(trim(coalesce(p ->> 'descripcion', '')), 300), v_tipo, v_valor, v_prendas, v_cats, v_minimo, v_tope,
            v_desde, v_hasta, v_usos, v_porc, v_pres,
            coalesce((p ->> 'acumula_multiplica')::boolean, true), coalesce((p ->> 'acumula_individual')::boolean, true),
            coalesce((p ->> 'acumula_club')::boolean, false), v_estado)
    returning id into p_id;
  end if;

  if v_estado = 'pendiente' then
    perform public.notificar_equipo('Pasamanos Club: beneficio para aprobar',
      (select alias from public.vendedores where perfil_id = v_uid) || ': ' || v_nombre, '/admin/club', null, true);
  end if;
  return jsonb_build_object('id', p_id, 'estado', v_estado);
end;
$$;
grant execute on function public.club_guardar_beneficio(uuid, jsonb) to authenticated;

create or replace function public.club_cambiar_beneficio(p_id uuid, p_accion text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.club_beneficios;
  v_estado text;
begin
  select * into b from public.club_beneficios where id = p_id and vendedor_id = auth.uid() for update;
  if b.id is null then raise exception 'Ese beneficio no existe'; end if;
  if p_accion = 'pausar' then
    v_estado := 'pausada';
  elsif p_accion = 'activar' then
    if not public.club_tienda_activa(auth.uid()) then raise exception 'Tu tienda no está activa en el Club'; end if;
    v_estado := case when public.club_necesita_aprobacion(b.tipo, b.valor, b.minimo_gs) and not b.aprobado then 'pendiente' else 'activa' end;
  elsif p_accion = 'borrar' then
    if exists (select 1 from public.club_beneficio_usos where beneficio_id = b.id) then
      raise exception 'Este beneficio ya se usó en compras: pausalo en lugar de borrarlo';
    end if;
    delete from public.club_beneficios where id = b.id;
    return 'borrado';
  else
    raise exception 'Acción no válida';
  end if;
  update public.club_beneficios set estado = v_estado, actualizado_en = now() where id = b.id;
  return v_estado;
end;
$$;
grant execute on function public.club_cambiar_beneficio(uuid, text) to authenticated;

create or replace function public.admin_club_beneficio(p_id uuid, p_accion text, p_motivo text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.club_beneficios;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into b from public.club_beneficios where id = p_id for update;
  if b.id is null then raise exception 'Ese beneficio no existe'; end if;
  if p_accion = 'aprobar' then
    update public.club_beneficios set estado = 'activa', aprobado = true, motivo = '', revisado_por = auth.uid(), revisado_en = now(), actualizado_en = now()
    where id = b.id;
    perform public.notificar(b.vendedor_id, 'Aprobamos tu beneficio Club', b.nombre || ' ya está corriendo.', '/vender/club', null, false);
  elsif p_accion in ('rechazar', 'pausar') then
    if char_length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escribí el motivo para la tienda'; end if;
    update public.club_beneficios
    set estado = case when p_accion = 'rechazar' then 'rechazada' else 'pausada' end,
        motivo = trim(p_motivo), revisado_por = auth.uid(), revisado_en = now(), actualizado_en = now()
    where id = b.id;
    perform public.notificar(b.vendedor_id,
      case when p_accion = 'rechazar' then 'Tu beneficio Club no fue aprobado' else 'Pausamos tu beneficio Club' end,
      b.nombre || ': ' || trim(p_motivo), '/vender/club', null, true);
  else
    raise exception 'Acción no válida';
  end if;
end;
$$;
grant execute on function public.admin_club_beneficio(uuid, text, text) to authenticated;

-- ── Números del Club ──────────────────────────────────────────
create or replace function public.admin_club_resumen()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when public.es_admin() then jsonb_build_object(
    'socios', (select count(*) from public.perfiles where club_socio),
    'socios_mes', (select count(*) from public.perfiles where club_socio and club_desde >= date_trunc('month', now())),
    'tiendas_aprobadas', (select count(*) from public.vendedores where club_estado = 'aprobada'),
    'tiendas_activas', (select count(*) from public.vendedores v where public.club_estado_tienda(v.perfil_id) = 'activa'),
    'tiendas_vencidas', (select count(*) from public.vendedores v where v.club_estado = 'aprobada' and public.club_estado_tienda(v.perfil_id) = 'vencida'),
    'solicitudes_pendientes', (select count(*) from public.club_solicitudes where estado = 'pendiente'),
    'beneficios_activos', (select count(*) from public.club_beneficios b where public.club_beneficio_corre(b)),
    'beneficios_pendientes', (select count(*) from public.club_beneficios where estado = 'pendiente'),
    'beneficios_por_vencer', (select count(*) from public.club_beneficios b where public.club_beneficio_corre(b) and b.hasta <= now() + interval '7 days'),
    'pedidos_club', (select count(*) from public.pedidos p where p.club_gs > 0 and p.estado <> 'cancelado'),
    'ventas_club_gs', (select coalesce(sum(p.subtotal_gs), 0) from public.pedidos p where p.club_gs > 0 and p.estado <> 'cancelado'),
    'descuento_club_gs', (select coalesce(sum(p.club_gs), 0) from public.pedidos p where p.club_gs > 0 and p.estado <> 'cancelado'),
    'aporte_pasamanos_club_gs', 0) end;
$$;
grant execute on function public.admin_club_resumen() to authenticated;

-- ── El "beneficio de socios" de 0036 pasa al Club nuevo, pausado ──
insert into public.club_beneficios (vendedor_id, nombre, descripcion, tipo, valor, minimo_gs, estado)
select v.perfil_id, 'Descuento para socios', 'El beneficio que tenías antes del nuevo Club', 'pct', least(v.club_pct, 70), v.club_minimo_gs, 'pausada'
from public.vendedores v
where v.club_activo and v.club_pct > 0
  and not exists (select 1 from public.club_beneficios b where b.vendedor_id = v.perfil_id);

-- Las que ya tienen Profesional quedan con la solicitud hecha para que el admin las apruebe con un clic
insert into public.club_solicitudes (vendedor_id, mensaje, acepta_condiciones, requisitos)
select v.perfil_id, 'Ya tenía descuento para socios antes del nuevo Club (solicitud creada al actualizar).', false,
       jsonb_build_object('plan_profesional', true, 'identidad', v.estado_kyc = 'aprobado')
from public.vendedores v
where v.club_activo and v.club_pct > 0 and v.club_estado = 'no_adherido'
  and public.plan_vigente(v.plan, v.plan_vence_en) = 'pro'
on conflict do nothing;
update public.vendedores v set club_estado = 'pendiente', club_estado_en = now()
where v.club_estado = 'no_adherido' and exists (select 1 from public.club_solicitudes s where s.vendedor_id = v.perfil_id and s.estado = 'pendiente');

update public.vendedores set club_activo = false where club_activo;

select set_config('app.sistema', '', false);
