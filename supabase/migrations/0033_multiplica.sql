-- ─────────────────────────────────────────────────────────────
-- 0033 · Pasamanos Multiplica, tanda 1 (spec "Nuevo sistema de descuentos", Riccardo 2026-12-11)
--
-- 1) Ofertas de precio apagadas: interruptor ajustes.ofertas_activas (0 = apagadas). Se cancelan las
--    pendientes; las ya aceptadas se respetan hasta que vencen. El código de ofertas queda intacto.
-- 2) Descuento individual por prenda: precio_lista_gs (precio "antes"), descuento_pct (0–90) y
--    descuento_activo. Un trigger calcula precio_gs = precio vigente, así catálogo, filtros, carrito y
--    compra siguen usando precio_gs sin cambios. multiplica = la prenda participa del descuento progresivo.
-- 3) Pasamanos Multiplica (descuento progresivo de la tienda): además de los % de 2ª/3ª/4ª+ (0031),
--    el vendedor elige activo, monto mínimo (sobre precios vigentes, sin envío), fechas y si se acumula
--    con el descuento individual. Tope por escalón: 50% (antes 20%).
--    Solo cuentan las prendas participantes: se ordenan de la más cara a la más barata y la 1ª va sin descuento.
-- 4) cotizar_carrito: el carrito y el checkout muestran el cálculo hecho en la base (el mismo de crear_compra).
--
-- El aporte de Pasamanos, el motor de rentabilidad y el presupuesto vienen en la tanda 2.
-- Va después de 0032. Ejecutar en Supabase: SQL Editor > New query > "Run". Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

select set_config('app.sistema', 'si', false);

-- ── 1) Ofertas apagadas ───────────────────────────────────────
insert into public.ajustes (clave, valor) values ('ofertas_activas', 0)
on conflict (clave) do nothing;

update public.ofertas set estado = 'cancelada'
where estado = 'pendiente'
  and coalesce((select valor from public.ajustes where clave = 'ofertas_activas'), 1) = 0;

create or replace function public.ofertas_habilitadas()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select valor from public.ajustes where clave = 'ofertas_activas'), 1) <> 0;
$$;

create or replace function public.bloquear_ofertas_apagadas()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not public.ofertas_habilitadas() then
    raise exception 'Por ahora no se puede ofertar: comprá directo y aprovechá los descuentos por llevar varias prendas.';
  end if;
  return new;
end;
$$;

drop trigger if exists ofertas_bloquear_apagadas on public.ofertas;
create trigger ofertas_bloquear_apagadas
  before insert on public.ofertas
  for each row execute function public.bloquear_ofertas_apagadas();

-- Admin → Promociones: prender o apagar las ofertas. Al apagar se cancelan las pendientes.
create or replace function public.admin_ofertas_activas(p_activas boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin puede cambiar esto'; end if;
  insert into public.ajustes (clave, valor) values ('ofertas_activas', case when p_activas then 1 else 0 end)
  on conflict (clave) do update set valor = excluded.valor;
  if not p_activas then
    update public.ofertas set estado = 'cancelada' where estado = 'pendiente';
  end if;
end;
$$;

-- ── 2) Descuento individual por prenda ────────────────────────
alter table public.prendas add column if not exists precio_lista_gs bigint;
alter table public.prendas add column if not exists descuento_pct int not null default 0;
alter table public.prendas add column if not exists descuento_activo boolean not null default false;
alter table public.prendas add column if not exists multiplica boolean not null default true;
alter table public.prendas drop constraint if exists prendas_descuento_individual_check;
alter table public.prendas add constraint prendas_descuento_individual_check
  check (descuento_pct between 0 and 90 and (precio_lista_gs is null or precio_lista_gs > 0));

-- precio_gs siempre es el precio vigente. Si alguien cambia precio_gs directo (sin tocar la lista ni el
-- descuento), ese pasa a ser el precio de lista y el descuento individual se apaga.
create or replace function public.calcular_precio_vigente()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and new.precio_gs is distinct from old.precio_gs
     and new.precio_lista_gs is not distinct from old.precio_lista_gs
     and new.descuento_pct is not distinct from old.descuento_pct
     and new.descuento_activo is not distinct from old.descuento_activo then
    new.precio_lista_gs := null;
    new.descuento_activo := false;
  end if;
  if new.precio_lista_gs is null and new.descuento_activo and new.descuento_pct > 0 then
    new.precio_lista_gs := new.precio_gs;
  end if;
  if new.precio_lista_gs is not null then
    new.precio_gs := case when new.descuento_activo and new.descuento_pct > 0
                          then round(new.precio_lista_gs * (100 - new.descuento_pct) / 100.0)::bigint
                          else new.precio_lista_gs end;
  end if;
  return new;
end;
$$;

drop trigger if exists prendas_precio_vigente on public.prendas;
create trigger prendas_precio_vigente
  before insert or update on public.prendas
  for each row execute function public.calcular_precio_vigente();

-- Misma vista que 0024 + precio de lista, % individual vigente y si participa en Multiplica (al final)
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
  p.multiplica
from public.prendas p
join public.vendedores v on v.perfil_id = p.vendedor_id
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en);

grant select on public.catalogo to anon, authenticated;

-- ── 3) Pasamanos Multiplica de la tienda ──────────────────────
alter table public.vendedores add column if not exists multiplica_activo boolean not null default true;
alter table public.vendedores add column if not exists multiplica_minimo_gs bigint not null default 0;
alter table public.vendedores add column if not exists multiplica_desde timestamptz;
alter table public.vendedores add column if not exists multiplica_hasta timestamptz;
alter table public.vendedores add column if not exists multiplica_acumula boolean not null default true;

alter table public.vendedores drop constraint if exists vendedores_descuento_cantidad_check;
alter table public.vendedores add constraint vendedores_descuento_cantidad_check
  check (descuento_2_pct between 0 and 50 and descuento_3_pct between 0 and 50 and descuento_4_pct between 0 and 50);
alter table public.vendedores drop constraint if exists vendedores_multiplica_check;
alter table public.vendedores add constraint vendedores_multiplica_check
  check (multiplica_minimo_gs >= 0 and (multiplica_desde is null or multiplica_hasta is null or multiplica_hasta > multiplica_desde));

-- ¿La promoción de la tienda corre ahora? (plan lo permite + activa + dentro de las fechas)
create or replace function public.multiplica_vigente(p_vendedor uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select coalesce((public.plan_de(v.perfil_id)).descuento_cantidad, false)
       and v.multiplica_activo
       and (v.multiplica_desde is null or v.multiplica_desde <= now())
       and (v.multiplica_hasta is null or v.multiplica_hasta > now())
    from public.vendedores v where v.perfil_id = p_vendedor), false);
$$;

-- % de la posición p_pos (1 = la más cara) si la promoción corre; 0 si no
create or replace function public.descuento_posicion_pct(p_vendedor uuid, p_pos int)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not public.multiplica_vigente(p_vendedor) then 0
    when p_pos >= 4 then v.descuento_4_pct
    when p_pos = 3 then v.descuento_3_pct
    when p_pos = 2 then v.descuento_2_pct
    else 0
  end
  from public.vendedores v where v.perfil_id = p_vendedor;
$$;

-- Promoción de varias tiendas, para la ficha, el carrito y la tienda
create or replace function public.multiplica_tiendas(p_vendedores uuid[])
returns table (vendedor_id uuid, pct_2 numeric, pct_3 numeric, pct_4 numeric, minimo_gs bigint, acumula boolean, hasta timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select v.perfil_id,
         public.descuento_posicion_pct(v.perfil_id, 2),
         public.descuento_posicion_pct(v.perfil_id, 3),
         public.descuento_posicion_pct(v.perfil_id, 4),
         v.multiplica_minimo_gs,
         v.multiplica_acumula,
         v.multiplica_hasta
  from public.vendedores v
  where v.perfil_id = any (p_vendedores);
$$;

-- Las prendas de una tienda dentro de una compra, con posición y descuento (lo usa crear_compra, sin cambios).
-- Participa = la prenda está en Multiplica y (la tienda acumula o la prenda no tiene descuento individual).
-- Si las participantes no llegan al mínimo de la tienda, ninguna lleva descuento.
drop function if exists public.lineas_descuento(uuid[], uuid, uuid);
create function public.lineas_descuento(p_prendas uuid[], p_vendedor uuid, p_comprador uuid)
returns table (prenda_id uuid, titulo text, talle text, foto text, precio bigint, pct numeric, descuento bigint,
               participa boolean, posicion int, minimo_gs bigint, base_minimo_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  with b as (
    select p.id, p.titulo, p.talle, p.fotos[1] as foto,
           public.precio_para_comprador(p.id, p_comprador)::bigint as precio,
           (p.multiplica and (v.multiplica_acumula or not (p.descuento_activo and p.descuento_pct > 0))) as participa,
           v.multiplica_minimo_gs as minimo
    from public.prendas p
    join public.vendedores v on v.perfil_id = p.vendedor_id
    where p.id = any (p_prendas) and p.vendedor_id = p_vendedor
  ), o as (
    select b.*,
           case when b.participa then row_number() over (partition by b.participa order by b.precio desc, b.id) end::int as pos,
           coalesce(sum(b.precio) filter (where b.participa) over (), 0)::bigint as base
    from b
  ), c as (
    select o.*,
           case when o.participa and o.base >= o.minimo then public.descuento_posicion_pct(p_vendedor, o.pos) else 0 end as p
    from o
  )
  select c.id, c.titulo, c.talle, c.foto, c.precio, c.p, round(c.precio * c.p / 100)::bigint,
         c.participa, c.pos, c.minimo, c.base
  from c;
$$;

revoke execute on function public.lineas_descuento(uuid[], uuid, uuid) from public, anon, authenticated;

-- ── 4) Cotización del carrito, calculada en la base ───────────
-- Devuelve cada prenda disponible con su precio vigente (oferta aceptada o precio publicado) y el descuento.
create or replace function public.cotizar_carrito(p_prendas uuid[])
returns table (prenda_id uuid, vendedor_id uuid, precio bigint, pct numeric, descuento bigint,
               participa boolean, posicion int, minimo_gs bigint, base_minimo_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  select l.prenda_id, t.vendedor_id, l.precio, l.pct, l.descuento, l.participa, l.posicion, l.minimo_gs, l.base_minimo_gs
  from (
    select distinct p.vendedor_id
    from public.prendas p
    where p.id = any (p_prendas)
  ) t
  cross join lateral public.lineas_descuento(
    array(select p.id from public.prendas p
          where p.id = any (p_prendas) and p.vendedor_id = t.vendedor_id
            and p.estado = 'activa' and p.stock > 0
            and not public.publicacion_vencida(p.vendedor_id, p.publicada_en)
            and not public.vendedor_suspendido(p.vendedor_id)),
    t.vendedor_id, auth.uid()) l;
$$;

grant execute on function public.ofertas_habilitadas() to anon, authenticated;
grant execute on function public.admin_ofertas_activas(boolean) to authenticated;
grant execute on function public.multiplica_vigente(uuid) to anon, authenticated;
grant execute on function public.descuento_posicion_pct(uuid, int) to anon, authenticated;
grant execute on function public.multiplica_tiendas(uuid[]) to anon, authenticated;
grant execute on function public.cotizar_carrito(uuid[]) to anon, authenticated;

select set_config('app.sistema', '', false);
