-- 0036: Pasamanos Multiplica, Segunda etapa (decisiones de Riccardo, 2026-12-11)
--   1) Pasamanos Club (gratis, el comprador se une) y consentimiento para avisos por WhatsApp.
--   2) Beneficio de socios que pone cada tienda ("5% para socios desde Gs 300.000").
--   3) Campañas de la tienda: oferta flash (horario) y liquidación por antigüedad.
--   4) Cupones (tienda, Pasamanos o compartidos; generales o personales; bienvenida; carrito abandonado).
--   5) Puntos (1 por cada Gs 1.000, punto = Gs 10, vencen a los 12 meses, canje hasta 20%). Lo paga Pasamanos: apagado.
--   6) Carritos abandonados: lista para escribir por WhatsApp (opción A) y aviso a las tiendas.
-- Regla: Pasamanos no paga dos beneficios en la misma compra (aporte, cupón de Pasamanos o puntos).
-- Todo lo que paga Pasamanos arranca apagado o en Gs 0. Va después de 0035. Se puede correr más de una vez.

select set_config('app.sistema', 'si', false);

-- ── Parámetros (Admin → Promociones) ──────────────────────────
insert into public.ajustes (clave, valor) values
  ('pm_pts_activo', 0),                 -- 0 = no se ganan ni se usan puntos
  ('pm_pts_por_mil', 1),                -- puntos por cada Gs 1.000 pagados en prendas
  ('pm_pts_valor_gs', 10),              -- cuánto vale un punto al usarlo
  ('pm_pts_vence_meses', 12),
  ('pm_pts_tope_pct', 20),              -- máximo del total de la compra que se paga con puntos
  ('pm_pts_presupuesto_mensual_gs', 0), -- 0 = no se pueden usar puntos
  ('pm_cupon_carrito_activo', 0),       -- cupón automático para carritos abandonados
  ('pm_cupon_carrito_pct', 5),
  ('pm_cupon_carrito_dias', 3)
on conflict (clave) do nothing;

-- ── 1) Club y consentimiento ──────────────────────────────────
alter table public.perfiles add column if not exists club_socio boolean not null default false;
alter table public.perfiles add column if not exists club_desde timestamptz;
alter table public.perfiles add column if not exists acepta_whatsapp boolean not null default false;
alter table public.perfiles add column if not exists acepta_whatsapp_en timestamptz;

create or replace function public.perfiles_fechas_consentimiento()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if new.club_socio then new.club_desde := now(); end if;
    if new.acepta_whatsapp then new.acepta_whatsapp_en := now(); end if;
    return new;
  end if;
  if new.club_socio and not old.club_socio then new.club_desde := now(); end if;
  if not new.club_socio then new.club_desde := null; end if;
  if new.acepta_whatsapp is distinct from old.acepta_whatsapp then new.acepta_whatsapp_en := now(); end if;
  return new;
end;
$$;
drop trigger if exists perfiles_consentimiento on public.perfiles;
create trigger perfiles_consentimiento
  before insert or update of club_socio, acepta_whatsapp on public.perfiles
  for each row execute function public.perfiles_fechas_consentimiento();

-- El registro manda club y WhatsApp en user_metadata (igual que 0025 con talles e intereses)
create or replace function public.crear_perfil_nuevo_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.perfiles (id, nombre, email, departamento, ciudad, generos, talles_ropa, talles_calzado, intereses,
                               club_socio, acepta_whatsapp)
  values (
    new.id,
    coalesce(m ->> 'nombre', ''),
    new.email,
    left(coalesce(m ->> 'departamento', ''), 40),
    left(trim(coalesce(m ->> 'ciudad', '')), 60),
    array(select g from unnest(public.lista_texto_json(m -> 'generos', 3)) g where g in ('mujer', 'hombre', 'ninos')),
    public.lista_texto_json(m -> 'talles_ropa', 10),
    public.lista_texto_json(m -> 'talles_calzado', 12),
    public.lista_texto_json(m -> 'intereses', 40),
    coalesce((m ->> 'club')::boolean, false),
    coalesce((m ->> 'acepta_whatsapp')::boolean, false)
  )
  on conflict (id) do nothing;
  return new;
exception when invalid_text_representation then
  insert into public.perfiles (id, nombre, email) values (new.id, coalesce(m ->> 'nombre', ''), new.email) on conflict (id) do nothing;
  return new;
end;
$$;

-- ── 2) Beneficio de socios de cada tienda (lo paga la tienda) ──
alter table public.vendedores add column if not exists club_activo boolean not null default false;
alter table public.vendedores add column if not exists club_pct numeric not null default 0;
alter table public.vendedores add column if not exists club_minimo_gs bigint not null default 0;
alter table public.vendedores drop constraint if exists vendedores_club_check;
alter table public.vendedores add constraint vendedores_club_check check (club_pct between 0 and 50 and club_minimo_gs >= 0);

-- Beneficio de socios de varias tiendas (carrito, ficha y Mi Club)
create or replace function public.club_tiendas(p_vendedores uuid[])
returns table (vendedor_id uuid, alias text, pct numeric, minimo_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  select v.perfil_id, v.alias, v.club_pct, v.club_minimo_gs
  from public.vendedores v
  where v.club_activo and v.club_pct > 0
    and (p_vendedores is null or v.perfil_id = any (p_vendedores))
    and not public.vendedor_suspendido(v.perfil_id)
  order by v.club_pct desc
  limit 100;
$$;

-- ── 3) Campañas de la tienda: flash y liquidación ─────────────
create table if not exists public.campanas (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  tipo text not null check (tipo in ('flash', 'liquidacion')),
  nombre text not null default '',
  pct numeric not null check (pct between 1 and 70),
  desde timestamptz,
  hasta timestamptz,
  dias_min int check (dias_min is null or dias_min between 1 and 3650),
  prendas uuid[],                        -- null = todas las prendas de la tienda
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  check (tipo <> 'flash' or (desde is not null and hasta is not null and hasta > desde)),
  check (tipo <> 'liquidacion' or dias_min is not null)
);
create index if not exists campanas_vendedor on public.campanas (vendedor_id) where activo;
alter table public.campanas enable row level security;
drop policy if exists campanas_propias on public.campanas;
create policy campanas_propias on public.campanas for all
  using (vendedor_id = auth.uid() or public.es_admin())
  with check (vendedor_id = auth.uid() or public.es_admin());
grant select, insert, update, delete on public.campanas to authenticated;

-- La mejor campaña que corre ahora para una prenda (0 si ninguna)
create or replace function public.campana_prenda(p_prenda uuid)
returns table (campana_id uuid, tipo text, pct numeric, hasta timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.tipo, c.pct, c.hasta
  from public.prendas p
  join public.campanas c on c.vendedor_id = p.vendedor_id and c.activo
  where p.id = p_prenda
    and (c.prendas is null or p.id = any (c.prendas))
    and ((c.tipo = 'flash' and c.desde <= now() and c.hasta > now())
      or (c.tipo = 'liquidacion' and p.creado_en <= now() - make_interval(days => c.dias_min)
          and (c.desde is null or c.desde <= now()) and (c.hasta is null or c.hasta > now())))
  order by c.pct desc, c.hasta nulls last
  limit 1;
$$;

-- Precio para el comprador: oferta aceptada, o precio vigente con la campaña que corre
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
    (select round(p.precio_gs * (100 - coalesce((select c.pct from public.campana_prenda(p.id) c), 0)) / 100)::bigint
     from public.prendas p where p.id = p_prenda)
  );
$$;

-- Catálogo: igual que 0033 + la campaña que corre (al final)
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
  cp.hasta as campana_hasta
from public.prendas p
join public.vendedores v on v.perfil_id = p.vendedor_id
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en)
left join lateral public.campana_prenda(p.id) cp on true;

grant select on public.catalogo to anon, authenticated;

-- ── 4) Líneas con beneficio de socios (sobre 0035) ────────────
drop function if exists public.cotizar_carrito(uuid[]);
drop function if exists public.cotizar_tienda(uuid[], uuid, uuid);
drop function if exists public.cotizar_tienda(uuid[], uuid, uuid, boolean);
drop function if exists public.lineas_promo(uuid[], uuid, uuid);
create function public.lineas_promo(p_prendas uuid[], p_vendedor uuid, p_comprador uuid)
returns table (prenda_id uuid, titulo text, talle text, foto text, precio bigint, pct numeric, descuento bigint,
               participa boolean, posicion int, minimo_gs bigint, base_minimo_gs bigint,
               monto_pct numeric, monto_gs bigint, monto_base_gs bigint, club_pct numeric, club_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  with v as (
    select v.monto_activo as activo, v.monto_acumula as acumula,
           v.monto_1_desde_gs d1, v.monto_1_pct p1, v.monto_2_desde_gs d2, v.monto_2_pct p2, v.monto_3_desde_gs d3, v.monto_3_pct p3,
           (v.club_activo and v.club_pct > 0
            and coalesce((select pf.club_socio from public.perfiles pf where pf.id = p_comprador), false)) as club,
           v.club_pct, v.club_minimo_gs
    from public.vendedores v where v.perfil_id = p_vendedor
  ), l as (
    select l.*, (p.descuento_activo and p.descuento_pct > 0) as indiv
    from public.lineas_descuento(p_prendas, p_vendedor, p_comprador) l
    join public.prendas p on p.id = l.prenda_id
  ), e as (
    select l.*, (v.activo and (v.acumula or not l.indiv)) as elegible, v.acumula
    from l cross join v
  ), b as (
    select coalesce(sum(e.precio) filter (where e.elegible), 0)::bigint as base, coalesce(sum(e.precio), 0)::bigint as total from e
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
         f.participa, f.posicion, f.minimo_gs, f.base_minimo_gs, f.fmpct, f.fmgs, b.base,
         case when v.club and b.total >= v.club_minimo_gs then v.club_pct else 0 end,
         case when v.club and b.total >= v.club_minimo_gs then round((f.precio - f.fdesc - f.fmgs) * v.club_pct / 100)::bigint else 0 end
  from f cross join b cross join v;
$$;

revoke execute on function public.lineas_promo(uuid[], uuid, uuid) from public, anon, authenticated;

-- Cotización de una tienda (igual que 0035 + socios; p_sin_aporte = Pasamanos ya paga otro beneficio en esta compra)
create function public.cotizar_tienda(p_prendas uuid[], p_vendedor uuid, p_comprador uuid, p_sin_aporte boolean default false)
returns table (prenda_id uuid, titulo text, talle text, foto text, precio bigint, pct numeric, descuento bigint,
               participa boolean, posicion int, minimo_gs bigint, base_minimo_gs bigint,
               pm_pct numeric, pm_gs bigint, pm_motivo text, comision_pct numeric, margen_gs bigint,
               monto_pct numeric, monto_gs bigint, monto_base_gs bigint, club_pct numeric, club_gs bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_plan public.planes;
  v_com numeric;
  v_s bigint; v_dv bigint; v_b bigint; v_req bigint; v_base bigint;
  v_c numeric; v_max_rent numeric; v_dmax bigint;
  v_proc numeric := public.pm_param('pm_procesamiento_pct', 0) / 100;
  v_iva numeric := public.pm_param('pm_iva_pct', 10) / 100;
  v_costos numeric := public.pm_param('pm_costos_gs', 2500);
  v_margen numeric := public.pm_param('pm_margen_min_pct', 5) / 100;
  v_tope numeric := public.pm_param('pm_tope_pedido_pct', 7) / 100;
  v_min_pm bigint;
  v_comprador_tope bigint := public.pm_param('pm_tope_comprador_mes_gs', 0)::bigint;
  v_comprador_usado bigint := 0;
  v_motivo text := '';
  v_factor numeric := 0;
begin
  v_plan := public.plan_de(p_vendedor);
  v_com := public.comision_vendedor(p_vendedor);

  select coalesce(sum(l.precio), 0), coalesce(sum(l.descuento + l.monto_gs + l.club_gs), 0), max(l.base_minimo_gs),
         coalesce(sum(case when l.participa and l.pct > 0
                           then round(l.precio * least(l.pct, case when l.posicion >= 4 then public.pm_param('pm_aporte_4_pct', 15)
                                                                  when l.posicion = 3 then public.pm_param('pm_aporte_3_pct', 10)
                                                                  else public.pm_param('pm_aporte_2_pct', 5) end) / 100)
                           else 0 end), 0)
    into v_s, v_dv, v_base, v_req
  from public.lineas_promo(p_prendas, p_vendedor, p_comprador) l;

  v_b := v_s - v_dv;
  v_c := v_b * v_com / 100;
  v_min_pm := greatest(public.pm_param('pm_minimo_gs', 150000)::bigint,
                       coalesce((select multiplica_minimo_gs from public.vendedores where perfil_id = p_vendedor), 0));

  if v_req <= 0 then
    v_motivo := '';
  elsif not coalesce(v_plan.aporte_pasamanos, false) then
    v_motivo := 'plan';
  elsif public.pm_param('pm_activo', 1) = 0 then
    v_motivo := 'apagado';
  elsif p_sin_aporte then
    v_motivo := 'otro_beneficio';
  elsif coalesce(v_base, 0) < v_min_pm then
    v_motivo := 'minimo';
  else
    v_max_rent := (v_c / (1 + v_iva) - v_b * v_proc - v_costos - v_s * v_margen) / (1 - v_proc);
    if p_comprador is not null and v_comprador_tope > 0 then
      select coalesce(sum(monto_gs), 0) into v_comprador_usado from public.promo_consumos
      where comprador_id = p_comprador and estado <> 'liberado'
        and (creado_en at time zone 'America/Asuncion') >= date_trunc('month', now() at time zone 'America/Asuncion');
    end if;
    v_dmax := greatest(0, floor(least(
      v_req::numeric,
      v_s * v_tope,
      v_max_rent,
      public.pm_presupuesto_disponible()::numeric,
      case when v_comprador_tope > 0 then (v_comprador_tope - v_comprador_usado)::numeric else v_req::numeric end)))::bigint;
    v_motivo := case when v_max_rent <= 0 then 'margen'
                     when public.pm_presupuesto_disponible() <= 0 then 'presupuesto'
                     when v_dmax <= 0 then 'limite'
                     when v_dmax < v_req then 'parcial'
                     else 'ok' end;
    v_factor := case when v_req > 0 then v_dmax::numeric / v_req else 0 end;
  end if;

  return query
  select l.prenda_id, l.titulo, l.talle, l.foto, l.precio, l.pct, l.descuento, l.participa, l.posicion, l.minimo_gs, l.base_minimo_gs,
         case when x.pedido > 0 and v_factor > 0 then round(x.pedido * v_factor * 100.0 / nullif(l.precio, 0), 2) else 0 end,
         floor(x.pedido * v_factor)::bigint,
         v_motivo,
         v_com,
         null::bigint,
         l.monto_pct, l.monto_gs, l.monto_base_gs, l.club_pct, l.club_gs
  from public.lineas_promo(p_prendas, p_vendedor, p_comprador) l
  cross join lateral (
    select case when l.participa and l.pct > 0
                then round(l.precio * least(l.pct, case when l.posicion >= 4 then public.pm_param('pm_aporte_4_pct', 15)
                                                       when l.posicion = 3 then public.pm_param('pm_aporte_3_pct', 10)
                                                       else public.pm_param('pm_aporte_2_pct', 5) end) / 100)::bigint
                else 0 end as pedido
  ) x;
end;
$$;

revoke execute on function public.cotizar_tienda(uuid[], uuid, uuid, boolean) from public, anon, authenticated;

-- Carrito (mismas columnas que 0035 + socios al final)
create function public.cotizar_carrito(p_prendas uuid[])
returns table (prenda_id uuid, vendedor_id uuid, precio bigint, pct numeric, descuento bigint,
               participa boolean, posicion int, minimo_gs bigint, base_minimo_gs bigint,
               pm_pct numeric, pm_gs bigint, pm_motivo text, pm_minimo_gs bigint,
               monto_pct numeric, monto_gs bigint, monto_base_gs bigint, club_pct numeric, club_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  select l.prenda_id, t.vendedor_id, l.precio, l.pct, l.descuento, l.participa, l.posicion, l.minimo_gs, l.base_minimo_gs,
         l.pm_pct, l.pm_gs, l.pm_motivo,
         case when coalesce((public.plan_de(t.vendedor_id)).aporte_pasamanos, false) and public.pm_param('pm_activo', 1) <> 0
                   and public.pm_param('pm_presupuesto_mensual_gs', 0) > 0
              then greatest(public.pm_param('pm_minimo_gs', 150000)::bigint, l.minimo_gs) end,
         l.monto_pct, l.monto_gs, l.monto_base_gs, l.club_pct, l.club_gs
  from (
    select distinct p.vendedor_id
    from public.prendas p
    where p.id = any (p_prendas)
  ) t
  cross join lateral public.cotizar_tienda(
    array(select p.id from public.prendas p
          where p.id = any (p_prendas) and p.vendedor_id = t.vendedor_id
            and p.estado = 'activa' and p.stock > 0
            and not public.publicacion_vencida(p.vendedor_id, p.publicada_en)
            and not public.vendedor_suspendido(p.vendedor_id)),
    t.vendedor_id, auth.uid(), false) l;
$$;

-- ── 5) Cupones ────────────────────────────────────────────────
create table if not exists public.cupones (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^[A-Z0-9_-]{3,30}$'),
  descripcion text not null default '',
  tipo text not null check (tipo in ('pct', 'monto')),
  valor numeric not null check (valor > 0),
  minimo_gs bigint not null default 0 check (minimo_gs >= 0),
  tope_gs bigint check (tope_gs is null or tope_gs > 0),      -- máximo a descontar (para %)
  desde timestamptz,
  hasta timestamptz,
  usos_max int check (usos_max is null or usos_max > 0),
  por_persona int not null default 1 check (por_persona > 0),
  comprador_id uuid references public.perfiles (id) on delete cascade,   -- personal
  vendedor_id uuid references public.vendedores (perfil_id) on delete cascade, -- solo esa tienda
  financia text not null check (financia in ('vendedor', 'pasamanos', 'compartido')),
  pasamanos_pct numeric not null default 0 check (pasamanos_pct between 0 and 100),
  planes text[],                       -- campaña de Pasamanos: solo tiendas de estos planes
  primera_compra boolean not null default false,
  solo_club boolean not null default false,
  origen text not null default 'manual' check (origen in ('manual', 'bienvenida', 'carrito', 'tienda')),
  activo boolean not null default true,
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  check (tipo <> 'pct' or valor <= 70),
  check ((financia = 'pasamanos') = (vendedor_id is null)),
  check (financia <> 'compartido' or pasamanos_pct between 1 and 99)
);

create table if not exists public.cupon_usos (
  id uuid primary key default gen_random_uuid(),
  cupon_id uuid not null references public.cupones (id) on delete cascade,
  compra_id uuid references public.compras (id) on delete set null,
  pedido_id uuid references public.pedidos (id) on delete set null,
  comprador_id uuid not null references public.perfiles (id) on delete cascade,
  monto_gs bigint not null default 0,
  pasamanos_gs bigint not null default 0,
  estado text not null default 'usado' check (estado in ('usado', 'liberado')),
  creado_en timestamptz not null default now()
);
create index if not exists cupon_usos_cupon on public.cupon_usos (cupon_id) where estado = 'usado';

alter table public.cupones enable row level security;
alter table public.cupon_usos enable row level security;
drop policy if exists cupones_ver on public.cupones;
create policy cupones_ver on public.cupones for select
  using (public.es_admin() or vendedor_id = auth.uid() or comprador_id = auth.uid());
drop policy if exists cupones_tienda on public.cupones;
create policy cupones_tienda on public.cupones for all
  using (public.es_admin() or (vendedor_id = auth.uid() and financia = 'vendedor'))
  with check (public.es_admin() or (vendedor_id = auth.uid() and financia = 'vendedor' and comprador_id is null and planes is null));
drop policy if exists cupon_usos_ver on public.cupon_usos;
create policy cupon_usos_ver on public.cupon_usos for select
  using (public.es_admin() or comprador_id = auth.uid()
         or exists (select 1 from public.cupones c where c.id = cupon_id and c.vendedor_id = auth.uid()));
grant select, insert, update, delete on public.cupones to authenticated;
grant select on public.cupon_usos to authenticated;

-- Bienvenida: un solo cupón general para la primera compra, apagado hasta que el admin lo encienda
insert into public.cupones (codigo, descripcion, tipo, valor, tope_gs, financia, primera_compra, origen, activo)
values ('BIENVENIDA', 'Tu primera compra en Pasamanos', 'pct', 10, 20000, 'pasamanos', true, 'bienvenida', false)
on conflict (codigo) do nothing;

-- ── 6) Puntos ─────────────────────────────────────────────────
create table if not exists public.puntos_movimientos (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfiles (id) on delete cascade,
  tipo text not null check (tipo in ('gana', 'usa', 'devuelve', 'ajuste')),
  puntos int not null,                  -- + gana/devuelve, − usa
  restantes int not null default 0,     -- de un 'gana'/'devuelve': cuánto queda sin usar
  valor_gs bigint not null default 0,   -- de un 'usa': cuánto descontó
  pedido_id uuid references public.pedidos (id) on delete set null,
  compra_id uuid references public.compras (id) on delete set null,
  vence_en timestamptz,
  nota text not null default '',
  creado_en timestamptz not null default now()
);
create index if not exists puntos_perfil on public.puntos_movimientos (perfil_id, vence_en);
create unique index if not exists puntos_un_gana_por_pedido on public.puntos_movimientos (pedido_id) where tipo = 'gana';
alter table public.puntos_movimientos enable row level security;
drop policy if exists puntos_ver on public.puntos_movimientos;
create policy puntos_ver on public.puntos_movimientos for select using (perfil_id = auth.uid() or public.es_admin());
grant select on public.puntos_movimientos to authenticated;

create or replace function public.saldo_puntos(p_perfil uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(restantes), 0)::int from public.puntos_movimientos
  where perfil_id = p_perfil and tipo in ('gana', 'devuelve', 'ajuste') and restantes > 0 and (vence_en is null or vence_en > now());
$$;

create or replace function public.mis_puntos()
returns table (saldo int, valor_gs bigint, vencen_pronto int, proximo_vencimiento timestamptz, activo boolean)
language sql
stable
security definer
set search_path = public
as $$
  select public.saldo_puntos(auth.uid()),
         (public.saldo_puntos(auth.uid()) * public.pm_param('pm_pts_valor_gs', 10))::bigint,
         coalesce((select sum(restantes) from public.puntos_movimientos
                   where perfil_id = auth.uid() and restantes > 0 and vence_en > now() and vence_en <= now() + interval '30 days'), 0)::int,
         (select min(vence_en) from public.puntos_movimientos where perfil_id = auth.uid() and restantes > 0 and vence_en > now()),
         public.pm_param('pm_pts_activo', 0) <> 0;
$$;

-- Puntos usados este mes (Gs), para el presupuesto de puntos
create or replace function public.pts_usado_mes()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(valor_gs), 0)::bigint from public.puntos_movimientos
  where tipo = 'usa' and (creado_en at time zone 'America/Asuncion') >= date_trunc('month', now() at time zone 'America/Asuncion');
$$;

-- ── 7) Beneficios de una compra: cupón y puntos, por tienda ───
-- La usan el checkout (cotizar_checkout) y crear_compra: el mismo cálculo en los dos.
create or replace function public.beneficios_compra(p_prendas uuid[], p_comprador uuid, p_cupon text, p_usar_puntos boolean)
returns table (vendedor_id uuid, s bigint, dv bigint, b bigint, dp bigint, comision_pct numeric,
               cupon_id uuid, cupon_vend_gs bigint, cupon_pm_gs bigint, puntos_gs bigint, puntos int,
               cupon_msg text, puntos_msg text, sin_aporte boolean)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_cupon public.cupones;
  v_codigo text := upper(trim(coalesce(p_cupon, '')));
  v_msg_c text := '';
  v_msg_p text := '';
  v_base bigint := 0;
  v_monto bigint := 0;
  v_resto bigint;
  v_share numeric := 0;
  v_pm_total bigint := 0;
  v_sin_aporte boolean := false;
  v_pts_saldo int; v_pts_valor numeric; v_pts_monto bigint := 0; v_pts int := 0; v_pts_tope bigint; v_pts_pres bigint;
  v_dp_total bigint;
  v_n int; v_i int;
  v_proc numeric := public.pm_param('pm_procesamiento_pct', 0) / 100;
  v_iva numeric := public.pm_param('pm_iva_pct', 10) / 100;
  v_costos numeric := public.pm_param('pm_costos_gs', 2500);
  v_margen numeric := public.pm_param('pm_margen_min_pct', 5) / 100;
  v_disp bigint;
  r record;
begin
  create temporary table if not exists _benef (
    vendedor_id uuid, s bigint, dv bigint, b bigint, dp bigint, comision_pct numeric, aplica boolean default false,
    cupon_gs bigint default 0, cupon_vend_gs bigint default 0, cupon_pm_gs bigint default 0, puntos_gs bigint default 0
  ) on commit drop;
  delete from _benef;

  insert into _benef (vendedor_id, s, dv, b, dp, comision_pct)
  select t.vendedor_id, sum(c.precio), sum(c.descuento + c.monto_gs + c.club_gs),
         sum(c.precio) - sum(c.descuento + c.monto_gs + c.club_gs), sum(c.pm_gs), max(c.comision_pct)
  from (select distinct p.vendedor_id from public.prendas p where p.id = any (p_prendas)) t
  cross join lateral public.cotizar_tienda(p_prendas, t.vendedor_id, p_comprador, false) c
  group by t.vendedor_id;

  -- Cupón
  if v_codigo <> '' then
    select * into v_cupon from public.cupones where codigo = v_codigo;
    if v_cupon.id is null or not v_cupon.activo then
      v_msg_c := 'Ese cupón no existe o no está activo';
    elsif v_cupon.desde is not null and v_cupon.desde > now() then
      v_msg_c := 'Ese cupón todavía no empezó';
    elsif v_cupon.hasta is not null and v_cupon.hasta <= now() then
      v_msg_c := 'Ese cupón ya venció';
    elsif v_cupon.comprador_id is not null and v_cupon.comprador_id is distinct from p_comprador then
      v_msg_c := 'Ese cupón es de otra persona';
    elsif v_cupon.solo_club and not coalesce((select club_socio from public.perfiles where id = p_comprador), false) then
      v_msg_c := 'Ese cupón es para socios de Pasamanos Club';
    elsif v_cupon.usos_max is not null
          and (select count(*) from public.cupon_usos u where u.cupon_id = v_cupon.id and u.estado = 'usado') >= v_cupon.usos_max then
      v_msg_c := 'Ese cupón ya se usó todas las veces posibles';
    elsif (select count(distinct u.compra_id) from public.cupon_usos u
           where u.cupon_id = v_cupon.id and u.comprador_id = p_comprador and u.estado = 'usado') >= v_cupon.por_persona then
      v_msg_c := 'Ya usaste este cupón';
    elsif v_cupon.primera_compra and exists (
          select 1 from public.compras c join public.pedidos p on p.compra_id = c.id
          where c.comprador_id = p_comprador and p.estado <> 'cancelado') then
      v_msg_c := 'Ese cupón es para tu primera compra';
    else
      update _benef x set aplica = true
      where (v_cupon.vendedor_id is null or x.vendedor_id = v_cupon.vendedor_id)
        and (v_cupon.planes is null or public.plan_vigente_de(x.vendedor_id) = any (v_cupon.planes));
      select coalesce(sum(x.b), 0) into v_base from _benef x where x.aplica;
      if v_base = 0 then
        v_msg_c := case when v_cupon.vendedor_id is not null then 'Ese cupón es de otra tienda' else 'Ese cupón no vale para estas tiendas' end;
      elsif v_base < v_cupon.minimo_gs then
        v_msg_c := 'Te faltan ' || replace(to_char(v_cupon.minimo_gs - v_base, 'FM999,999,999'), ',', '.') || ' Gs. para usar este cupón';
        update _benef set aplica = false;
      else
        v_monto := case when v_cupon.tipo = 'pct' then round(v_base * v_cupon.valor / 100) else least(v_cupon.valor, v_base) end;
        if v_cupon.tope_gs is not null then v_monto := least(v_monto, v_cupon.tope_gs); end if;
        v_share := case v_cupon.financia when 'pasamanos' then 1 when 'compartido' then v_cupon.pasamanos_pct / 100 else 0 end;
        -- Reparto proporcional a lo que suma cada tienda (el resto, a la última)
        v_resto := v_monto;
        select count(*) into v_n from _benef where aplica;
        v_i := 0;
        for r in select x.vendedor_id, x.b from _benef x where x.aplica order by x.b, x.vendedor_id loop
          v_i := v_i + 1;
          update _benef set cupon_gs = case when v_i = v_n then v_resto else round(v_monto * r.b::numeric / v_base) end
          where _benef.vendedor_id = r.vendedor_id;
          v_resto := v_resto - (select cupon_gs from _benef where _benef.vendedor_id = r.vendedor_id);
        end loop;
        update _benef set cupon_pm_gs = round(cupon_gs * v_share), cupon_vend_gs = cupon_gs - round(cupon_gs * v_share) where aplica;
        -- Lo de Pasamanos: motor de rentabilidad por tienda y presupuesto (sin aporte progresivo en la misma compra)
        if exists (select 1 from _benef where cupon_pm_gs > 0) then
          if public.pm_param('pm_activo', 1) = 0 then
            update _benef set cupon_pm_gs = 0;
          else
            update _benef x set cupon_pm_gs = greatest(0, least(x.cupon_pm_gs, floor(
              ((x.b - x.cupon_vend_gs) * x.comision_pct / 100 / (1 + v_iva) - (x.b - x.cupon_vend_gs) * v_proc - v_costos - x.s * v_margen)
              / (1 - v_proc))))::bigint;
            v_disp := public.pm_presupuesto_disponible();
            select coalesce(sum(cupon_pm_gs), 0) into v_pm_total from _benef;
            if v_pm_total > v_disp then
              update _benef set cupon_pm_gs = floor(cupon_pm_gs * v_disp::numeric / v_pm_total)::bigint;
            end if;
          end if;
          select coalesce(sum(cupon_pm_gs), 0) into v_pm_total from _benef;
          if v_pm_total < (select coalesce(sum(round(cupon_gs * v_share)), 0) from _benef) then
            v_msg_c := case when v_pm_total = 0 and v_share = 1 then 'Ese cupón no está disponible ahora' else 'El cupón se aplicó en parte' end;
          end if;
          if v_pm_total > 0 then v_sin_aporte := true; end if;
        end if;
        update _benef set cupon_gs = cupon_vend_gs + cupon_pm_gs;
        if (select coalesce(sum(cupon_gs), 0) from _benef) = 0 then
          update _benef set aplica = false;
          if v_msg_c = '' then v_msg_c := 'Ese cupón no está disponible ahora'; end if;
        elsif v_msg_c = '' then
          v_msg_c := 'ok';
        end if;
      end if;
    end if;
  end if;

  -- Puntos (no con un cupón que pague Pasamanos)
  if p_usar_puntos then
    v_pts_saldo := public.saldo_puntos(p_comprador);
    v_pts_valor := greatest(public.pm_param('pm_pts_valor_gs', 10), 1);
    select coalesce(sum(dp), 0) into v_dp_total from _benef;
    if public.pm_param('pm_pts_activo', 0) = 0 then
      v_msg_p := 'Los puntos no están disponibles ahora';
    elsif v_sin_aporte then
      v_msg_p := 'Los puntos no se suman a un cupón de Pasamanos';
    elsif v_pts_saldo <= 0 then
      v_msg_p := 'Todavía no tenés puntos';
    else
      v_pts_tope := floor((select sum(b - cupon_gs) from _benef) * public.pm_param('pm_pts_tope_pct', 20) / 100);
      v_pts_pres := greatest(0, public.pm_param('pm_pts_presupuesto_mensual_gs', 0)::bigint - public.pts_usado_mes());
      -- Motor de rentabilidad: lo que Pasamanos puede poner en cada tienda sin bajar del margen mínimo
      v_pts_monto := least((v_pts_saldo * v_pts_valor)::bigint, v_pts_tope, v_pts_pres,
        (select coalesce(sum(greatest(0, floor(
           ((x.b - x.cupon_vend_gs) * x.comision_pct / 100 / (1 + v_iva) - (x.b - x.cupon_vend_gs) * v_proc - v_costos - x.s * v_margen)
           / (1 - v_proc)))), 0)::bigint from _benef x));
      v_pts := floor(v_pts_monto / v_pts_valor);
      v_pts_monto := (v_pts * v_pts_valor)::bigint;
      if v_pts_monto <= 0 then
        v_msg_p := 'Los puntos no están disponibles ahora';
        v_pts := 0; v_pts_monto := 0;
      elsif v_pts_monto <= v_dp_total then
        v_msg_p := 'Ya tenés un descuento de Pasamanos mayor en esta compra';
        v_pts := 0; v_pts_monto := 0;
      else
        v_msg_p := 'ok';
        v_sin_aporte := true;
        v_base := (select sum(b - cupon_gs) from _benef);
        v_resto := v_pts_monto;
        select count(*) into v_n from _benef;
        v_i := 0;
        for r in select x.vendedor_id, x.b - x.cupon_gs as neto from _benef x order by x.b, x.vendedor_id loop
          v_i := v_i + 1;
          update _benef set puntos_gs = case when v_i = v_n then v_resto else floor(v_pts_monto * r.neto::numeric / nullif(v_base, 0)) end
          where _benef.vendedor_id = r.vendedor_id;
          v_resto := v_resto - (select puntos_gs from _benef where _benef.vendedor_id = r.vendedor_id);
        end loop;
      end if;
    end if;
  end if;

  if v_sin_aporte then update _benef set dp = 0; end if;

  return query
  select x.vendedor_id, x.s, x.dv + x.cupon_vend_gs, x.b - x.cupon_vend_gs, x.dp, x.comision_pct,
         case when x.cupon_gs > 0 then v_cupon.id end, x.cupon_vend_gs, x.cupon_pm_gs, x.puntos_gs,
         case when v_pts_monto > 0 then round(v_pts * x.puntos_gs::numeric / v_pts_monto)::int else 0 end,
         v_msg_c, v_msg_p, v_sin_aporte
  from _benef x;
end;
$$;

revoke execute on function public.beneficios_compra(uuid[], uuid, text, boolean) from public, anon, authenticated;

-- Plan vigente de una tienda (código)
create or replace function public.plan_vigente_de(p_vendedor uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select public.plan_vigente(v.plan, v.plan_vence_en) from public.vendedores v where v.perfil_id = p_vendedor;
$$;

-- Checkout: el resumen de cupón y puntos antes de pagar (es volátil porque usa una tabla temporal)
create or replace function public.cotizar_checkout(p_prendas uuid[], p_cupon text, p_usar_puntos boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v jsonb;
  v_ids uuid[];
begin
  v_ids := array(select p.id from public.prendas p
                 where p.id = any (p_prendas) and p.estado = 'activa' and p.stock > 0
                   and not public.publicacion_vencida(p.vendedor_id, p.publicada_en)
                   and not public.vendedor_suspendido(p.vendedor_id));
  if cardinality(v_ids) = 0 then return '{}'::jsonb; end if;
  select jsonb_build_object(
    'bruto', sum(s), 'descuento_tiendas', sum(dv), 'aporte', sum(dp),
    'cupon_gs', sum(cupon_vend_gs + cupon_pm_gs), 'cupon_pasamanos_gs', sum(cupon_pm_gs),
    'puntos_gs', sum(puntos_gs), 'puntos', sum(puntos),
    'neto', sum(b - dp - cupon_pm_gs - puntos_gs),
    'cupon_msg', max(cupon_msg), 'puntos_msg', max(puntos_msg),
    'saldo_puntos', public.saldo_puntos(auth.uid()),
    'tiendas', jsonb_agg(jsonb_build_object('vendedor_id', vendedor_id, 'cupon_gs', cupon_vend_gs + cupon_pm_gs, 'puntos_gs', puntos_gs, 'aporte', dp)))
  into v
  from public.beneficios_compra(v_ids, auth.uid(), p_cupon, coalesce(p_usar_puntos, false));
  return v;
end;
$$;

-- ── Lo que queda registrado ───────────────────────────────────
alter table public.pedidos add column if not exists club_gs bigint not null default 0;
alter table public.pedidos add column if not exists cupon_id uuid references public.cupones (id) on delete set null;
alter table public.pedidos add column if not exists cupon_gs bigint not null default 0;          -- lo que pone la tienda (ya en descuento_gs)
alter table public.pedidos add column if not exists cupon_pasamanos_gs bigint not null default 0;
alter table public.pedidos add column if not exists puntos_gs bigint not null default 0;
alter table public.pedidos add column if not exists puntos_usados int not null default 0;
alter table public.pedido_items add column if not exists club_pct numeric not null default 0;
alter table public.pedido_items add column if not exists club_gs bigint not null default 0;
alter table public.pedido_items add column if not exists campana_pct numeric not null default 0;
alter table public.compras add column if not exists cupon_id uuid references public.cupones (id) on delete set null;
alter table public.compras add column if not exists cupon_gs bigint not null default 0;
alter table public.compras add column if not exists puntos_gs bigint not null default 0;
alter table public.compras add column if not exists puntos_usados int not null default 0;

-- ── crear_compra: igual que 0035 + socios, cupón y puntos ─────
drop function if exists public.crear_compra(uuid[], text, text, text, jsonb, text);
create or replace function public.crear_compra(
  p_prendas uuid[],
  p_metodo_envio text,
  p_nombre text,
  p_telefono text,
  p_direccion jsonb,
  p_comprobante_path text,
  p_cupon text default null,
  p_usar_puntos boolean default false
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
  v_aporte_total bigint := 0;
  v_cupon_total bigint := 0;
  v_puntos_total bigint := 0;
  v_puntos_cant int := 0;
  v_cupon_id uuid;
  v_s bigint; v_desc bigint; v_monto bigint; v_club bigint; v_neto bigint; v_dp bigint; v_com numeric; v_comision bigint; v_motivo text;
  v_no_disponibles int;
  v_depto text := coalesce(p_direccion ->> 'departamento', '');
  v_falta int;
  r record;
  m record;
begin
  if v_uid is null then
    raise exception 'Tenés que iniciar sesión para comprar';
  end if;
  if p_prendas is null or array_length(p_prendas, 1) is null then
    raise exception 'El carrito está vacío';
  end if;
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

  -- Una compra a la vez toca presupuestos, cupones y puntos
  perform pg_advisory_xact_lock(hashtext('pasamanos_presupuesto_promos'));

  -- Cupón y puntos por tienda (mismo cálculo que el checkout)
  create temporary table if not exists _benef36 (
    vendedor_id uuid, s bigint, dv bigint, b bigint, dp bigint, comision_pct numeric, cupon_id uuid,
    cupon_vend_gs bigint, cupon_pm_gs bigint, puntos_gs bigint, puntos int, cupon_msg text, puntos_msg text, sin_aporte boolean
  ) on commit drop;
  delete from _benef36;
  insert into _benef36 select * from public.beneficios_compra(p_prendas, v_uid, p_cupon, coalesce(p_usar_puntos, false));
  if coalesce(trim(p_cupon), '') <> '' and not exists (select 1 from _benef36 where cupon_id is not null) then
    raise exception '%', coalesce((select max(cupon_msg) from _benef36), 'El cupón no es válido');
  end if;
  -- Puntos: si al final no se pueden usar, la compra sigue sin ellos (el checkout ya lo mostró)

  insert into public.compras (comprador_id, subtotal_gs, envio_gs, total_gs, metodo_envio,
                              nombre_contacto, telefono, direccion, comprobante_path)
  values (v_uid, 0, 0, 0, p_metodo_envio, coalesce(p_nombre, ''), trim(p_telefono),
          coalesce(p_direccion, '{}'::jsonb), p_comprobante_path)
  returning id into v_compra;

  for r in select * from _benef36 loop
    create temporary table if not exists _cotizacion36 (
      prenda_id uuid, titulo text, talle text, foto text, precio bigint, pct numeric, descuento bigint,
      pm_pct numeric, pm_gs bigint, pm_motivo text, comision_pct numeric, monto_pct numeric, monto_gs bigint,
      club_pct numeric, club_gs bigint
    ) on commit drop;
    delete from _cotizacion36;
    insert into _cotizacion36
    select c.prenda_id, c.titulo, c.talle, c.foto, c.precio, c.pct, c.descuento, c.pm_pct, c.pm_gs, c.pm_motivo, c.comision_pct,
           c.monto_pct, c.monto_gs, c.club_pct, c.club_gs
    from public.cotizar_tienda(p_prendas, r.vendedor_id, v_uid, r.sin_aporte) c;

    select coalesce(sum(precio), 0), coalesce(sum(descuento + monto_gs + club_gs), 0), coalesce(sum(monto_gs), 0), coalesce(sum(club_gs), 0),
           coalesce(sum(pm_gs), 0), max(comision_pct), max(pm_motivo)
      into v_s, v_desc, v_monto, v_club, v_dp, v_com, v_motivo
    from _cotizacion36;
    v_desc := v_desc + r.cupon_vend_gs;            -- el cupón que pone la tienda también baja la base
    v_neto := v_s - v_desc;                         -- B: base de la comisión y de lo que cobra el vendedor
    v_comision := round(v_neto * v_com / 100);

    insert into public.pedidos (compra_id, vendedor_id, subtotal_gs, descuento_gs, envio_gs, comision_gs, metodo_envio,
                                ciudad_destino, departamento_destino, aporte_pasamanos_gs, comision_pct, margen_gs, descuento_monto_gs,
                                club_gs, cupon_id, cupon_gs, cupon_pasamanos_gs, puntos_gs, puntos_usados)
    values (v_compra, r.vendedor_id, v_neto, v_desc, v_tarifa.precio_gs, v_comision,
            p_metodo_envio, coalesce(p_direccion ->> 'ciudad', ''), v_depto, v_dp, v_com,
            round(v_comision / (1 + public.pm_param('pm_iva_pct', 10) / 100)
                  - (v_neto - v_dp - r.cupon_pm_gs - r.puntos_gs) * public.pm_param('pm_procesamiento_pct', 0) / 100
                  - v_dp - r.cupon_pm_gs - r.puntos_gs - public.pm_param('pm_costos_gs', 2500)),
            v_monto, v_club, r.cupon_id, r.cupon_vend_gs, r.cupon_pm_gs, r.puntos_gs, r.puntos)
    returning id into v_pedido;

    insert into public.pedido_items (pedido_id, prenda_id, titulo, talle, foto, precio_gs, descuento_pct, descuento_gs,
                                     aporte_pasamanos_pct, aporte_pasamanos_gs, descuento_monto_pct, descuento_monto_gs,
                                     precio_lista_gs, descuento_individual_pct, club_pct, club_gs, campana_pct)
    select v_pedido, c.prenda_id, c.titulo, c.talle, c.foto, c.precio, c.pct, c.descuento, c.pm_pct, c.pm_gs, c.monto_pct, c.monto_gs,
           case when p.descuento_activo and p.descuento_pct > 0 then p.precio_lista_gs end,
           case when p.descuento_activo and p.descuento_pct > 0 then p.descuento_pct else 0 end,
           c.club_pct, c.club_gs,
           coalesce((select cp.pct from public.campana_prenda(p.id) cp), 0)
    from _cotizacion36 c join public.prendas p on p.id = c.prenda_id;

    -- Presupuesto de Pasamanos: aporte progresivo o la parte del cupón que pone Pasamanos
    if v_dp + r.cupon_pm_gs > 0 then
      insert into public.promo_consumos (pedido_id, compra_id, vendedor_id, comprador_id, monto_gs)
      values (v_pedido, v_compra, r.vendedor_id, v_uid, v_dp + r.cupon_pm_gs);
    elsif v_motivo = 'margen' then
      insert into public.alertas_promocion (tipo, vendedor_id, compra_id, detalle)
      values ('sin_margen', r.vendedor_id, v_compra, jsonb_build_object('subtotal_gs', v_s, 'descuento_vendedor_gs', v_desc, 'comision_gs', v_comision));
    elsif v_motivo = 'presupuesto' then
      insert into public.alertas_promocion (tipo, vendedor_id, compra_id, detalle)
      values ('presupuesto_agotado', r.vendedor_id, v_compra, jsonb_build_object('subtotal_gs', v_s));
    end if;

    if r.cupon_id is not null then
      insert into public.cupon_usos (cupon_id, compra_id, pedido_id, comprador_id, monto_gs, pasamanos_gs)
      values (r.cupon_id, v_compra, v_pedido, v_uid, r.cupon_vend_gs + r.cupon_pm_gs, r.cupon_pm_gs);
      v_cupon_id := r.cupon_id;
    end if;

    v_subtotal := v_subtotal + v_neto - v_dp - r.cupon_pm_gs - r.puntos_gs;   -- lo que paga el comprador por las prendas
    v_descuento := v_descuento + v_desc + v_dp + r.cupon_pm_gs + r.puntos_gs;
    v_aporte_total := v_aporte_total + v_dp;
    v_cupon_total := v_cupon_total + r.cupon_vend_gs + r.cupon_pm_gs;
    v_puntos_total := v_puntos_total + r.puntos_gs;
    v_puntos_cant := v_puntos_cant + r.puntos;
    v_envio_total := v_envio_total + v_tarifa.precio_gs;
  end loop;

  -- Puntos usados: se descuentan de los más viejos primero
  if v_puntos_cant > 0 then
    v_falta := v_puntos_cant;
    for m in
      select id, restantes from public.puntos_movimientos
      where perfil_id = v_uid and tipo in ('gana', 'devuelve', 'ajuste') and restantes > 0 and (vence_en is null or vence_en > now())
      order by vence_en nulls last, creado_en
      for update
    loop
      exit when v_falta <= 0;
      update public.puntos_movimientos set restantes = restantes - least(m.restantes, v_falta) where id = m.id;
      v_falta := v_falta - least(m.restantes, v_falta);
    end loop;
    if v_falta > 0 then raise exception 'No te alcanzan los puntos. Actualizá la página.'; end if;
    insert into public.puntos_movimientos (perfil_id, tipo, puntos, valor_gs, compra_id, nota)
    values (v_uid, 'usa', -v_puntos_cant, v_puntos_total, v_compra, 'Usados en una compra');
  end if;

  update public.compras
  set subtotal_gs = v_subtotal, descuento_gs = v_descuento, aporte_pasamanos_gs = v_aporte_total,
      envio_gs = v_envio_total, total_gs = v_subtotal + v_envio_total,
      cupon_id = v_cupon_id, cupon_gs = v_cupon_total, puntos_gs = v_puntos_total, puntos_usados = v_puntos_cant
  where id = v_compra;

  update public.ofertas
  set estado = 'comprada', compra_id = v_compra
  where comprador_id = v_uid and prenda_id = any (p_prendas)
    and estado = 'aceptada' and vence_en > now();

  update public.carritos
  set estado = 'comprado', compra_id = v_compra, cerrado_en = now(), actualizado_en = now()
  where comprador_id = v_uid and estado = 'abierto';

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

-- Al entregar: se ganan puntos. Al cancelar: se liberan cupón y puntos usados.
create or replace function public.club_seguir_pedido()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_comprador uuid;
  v_pts int;
begin
  if new.estado is not distinct from old.estado then return new; end if;
  select comprador_id into v_comprador from public.compras where id = new.compra_id;
  if new.estado = 'entregado' and public.pm_param('pm_pts_activo', 0) <> 0 then
    v_pts := floor(greatest(0, new.subtotal_gs - new.aporte_pasamanos_gs - new.cupon_pasamanos_gs - new.puntos_gs) / 1000.0
                   * public.pm_param('pm_pts_por_mil', 1))::int;
    if v_pts > 0 then
      insert into public.puntos_movimientos (perfil_id, tipo, puntos, restantes, pedido_id, compra_id, vence_en, nota)
      values (v_comprador, 'gana', v_pts, v_pts, new.id, new.compra_id,
              now() + make_interval(months => public.pm_param('pm_pts_vence_meses', 12)::int), 'Compra entregada')
      on conflict do nothing;
    end if;
  elsif new.estado = 'cancelado' then
    update public.cupon_usos set estado = 'liberado' where pedido_id = new.id and estado = 'usado';
    if new.puntos_usados > 0 then
      insert into public.puntos_movimientos (perfil_id, tipo, puntos, restantes, pedido_id, compra_id, vence_en, nota)
      values (v_comprador, 'devuelve', new.puntos_usados, new.puntos_usados, new.id, new.compra_id,
              now() + make_interval(months => public.pm_param('pm_pts_vence_meses', 12)::int), 'Pedido cancelado');
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists pedidos_club_seguir on public.pedidos;
create trigger pedidos_club_seguir
  after update on public.pedidos
  for each row execute function public.club_seguir_pedido();

-- ── 8) Carritos abandonados ───────────────────────────────────
alter table public.carritos add column if not exists contactado_en timestamptz;
alter table public.carritos add column if not exists cupon_id uuid references public.cupones (id) on delete set null;

create or replace function public.carrito_abandonado(c public.carritos)
returns boolean
language sql
stable
as $$
  select c.estado = 'abierto' and cardinality(c.prendas) > 0
     and c.actualizado_en < now() - make_interval(hours => greatest(public.pm_param('pm_carrito_abandono_horas', 24), 1)::int);
$$;

-- Crea (o devuelve) el cupón personal de un carrito abandonado, si la regla está encendida
create or replace function public._cupon_para_carrito(p_carrito uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.carritos;
  v_codigo text;
  v_id uuid;
begin
  select * into c from public.carritos where id = p_carrito;
  if c.id is null or public.pm_param('pm_cupon_carrito_activo', 0) = 0 then return null; end if;
  if c.cupon_id is not null then
    select codigo into v_codigo from public.cupones where id = c.cupon_id and activo and (hasta is null or hasta > now());
    if v_codigo is not null then return v_codigo; end if;
  end if;
  -- Uno por persona cada 30 días
  if exists (select 1 from public.cupones where comprador_id = c.comprador_id and origen = 'carrito' and creado_en > now() - interval '30 days') then
    return null;
  end if;
  v_codigo := 'VOLVE' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
  insert into public.cupones (codigo, descripcion, tipo, valor, financia, comprador_id, hasta, usos_max, origen)
  values (v_codigo, 'Para terminar tu compra', 'pct', public.pm_param('pm_cupon_carrito_pct', 5), 'pasamanos', c.comprador_id,
          now() + make_interval(days => greatest(public.pm_param('pm_cupon_carrito_dias', 3), 1)::int), 1, 'carrito')
  returning id into v_id;
  update public.carritos set cupon_id = v_id where id = c.id;
  return v_codigo;
end;
$$;
revoke execute on function public._cupon_para_carrito(uuid) from public, anon, authenticated;

-- Comprador: si su carrito quedó abandonado y la regla está encendida, recibe su cupón al volver
create or replace function public.mi_cupon_carrito()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.carritos;
begin
  select * into c from public.carritos where comprador_id = auth.uid() and estado = 'abierto';
  if c.id is null or not public.carrito_abandonado(c) then
    return (select cu.codigo from public.cupones cu where cu.id = c.cupon_id and cu.activo and (cu.hasta is null or cu.hasta > now()));
  end if;
  return public._cupon_para_carrito(c.id);
end;
$$;

-- Admin: carritos abandonados para escribir por WhatsApp (solo quienes aceptaron)
create or replace function public.admin_carritos_abandonados()
returns table (carrito_id uuid, comprador_id uuid, nombre text, telefono text, acepta_whatsapp boolean,
               prendas jsonb, valor_gs bigint, actualizado_en timestamptz, contactado_en timestamptz, cupon text)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.comprador_id, pf.nombre,
         coalesce(nullif(pf.telefono, ''), (select co.telefono from public.compras co where co.comprador_id = c.comprador_id order by co.creado_en desc limit 1)),
         pf.acepta_whatsapp,
         (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.titulo, 'precio_gs', p.precio_gs, 'foto', p.fotos[1], 'estado', p.estado)), '[]'::jsonb)
          from public.prendas p where p.id = any (c.prendas)),
         c.valor_gs, c.actualizado_en, c.contactado_en,
         (select cu.codigo from public.cupones cu where cu.id = c.cupon_id)
  from public.carritos c
  join public.perfiles pf on pf.id = c.comprador_id
  where public.es_admin() and public.carrito_abandonado(c)
  order by c.actualizado_en desc
  limit 300;
$$;

create or replace function public.admin_marcar_contactado(p_carrito uuid, p_con_cupon boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_codigo text;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  update public.carritos set contactado_en = now() where id = p_carrito;
  if p_con_cupon then v_codigo := public._cupon_para_carrito(p_carrito); end if;
  return v_codigo;
end;
$$;

-- Tienda: cuántos carritos abandonados tienen prendas suyas (sin datos del comprador)
create or replace function public.carritos_con_mis_prendas()
returns table (carritos int, prendas int, valor_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  select count(distinct c.id)::int, count(*)::int, coalesce(sum(p.precio_gs), 0)::bigint
  from public.carritos c
  cross join lateral unnest(c.prendas) as x(id)
  join public.prendas p on p.id = x.id and p.vendedor_id = auth.uid() and p.estado = 'activa'
  where public.carrito_abandonado(c);
$$;

-- ── 9) Reporte: suma cupones, puntos y socios (sobre 0035) ────
create or replace function public.admin_reporte_promos(p_desde timestamptz, p_hasta timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_iva numeric := public.pm_param('pm_iva_pct', 10) / 100;
  v_proc numeric := public.pm_param('pm_procesamiento_pct', 0) / 100;
  v_costos numeric := public.pm_param('pm_costos_gs', 2500);
  v_horas numeric := greatest(public.pm_param('pm_carrito_abandono_horas', 24), 1);
  v jsonb;
begin
  if not public.es_admin() then raise exception 'Solo el admin puede ver los reportes'; end if;

  with ped as (
    select p.id, p.compra_id, c.comprador_id,
           p.subtotal_gs + p.descuento_gs as s,
           p.descuento_gs as dv,
           p.descuento_monto_gs as dm,
           p.aporte_pasamanos_gs + p.cupon_pasamanos_gs + p.puntos_gs as dp,
           p.cupon_gs + p.cupon_pasamanos_gs as cupon,
           p.puntos_gs as puntos,
           p.club_gs as club,
           p.subtotal_gs - p.aporte_pasamanos_gs - p.cupon_pasamanos_gs - p.puntos_gs as pagado,
           p.comision_gs as comision,
           round(p.comision_gs / (1 + v_iva)) as comision_neta,
           round((p.subtotal_gs - p.aporte_pasamanos_gs - p.cupon_pasamanos_gs - p.puntos_gs) * v_proc) as procesamiento,
           coalesce(p.margen_gs, round(p.comision_gs / (1 + v_iva) - (p.subtotal_gs - p.aporte_pasamanos_gs) * v_proc
                                       - p.aporte_pasamanos_gs - v_costos)) as margen,
           (select count(*) from public.pedido_items i where i.pedido_id = p.id) as prendas,
           exists (select 1 from public.pedido_items i where i.pedido_id = p.id and i.descuento_individual_pct > 0) as usa_individual,
           exists (select 1 from public.pedido_items i where i.pedido_id = p.id and i.descuento_gs > 0) as usa_progresivo,
           exists (select 1 from public.pedido_items i where i.pedido_id = p.id and i.campana_pct > 0) as usa_campana
    from public.pedidos p
    join public.compras c on c.id = p.compra_id
    where p.creado_en >= p_desde and p.creado_en < p_hasta
      and p.estado not in ('pago_en_revision', 'cancelado')
  ), ped2 as (
    select ped.*, (dv > 0 or dp > 0 or usa_individual or usa_campana) as con_descuento from ped
  ), resumen as (
    select count(*) as pedidos,
           count(distinct compra_id) as compras,
           count(distinct comprador_id) as compradores,
           coalesce(sum(pagado), 0) as ventas,
           coalesce(sum(s), 0) as bruto,
           coalesce(sum(dv), 0) as dv,
           coalesce(sum(dm), 0) as dm,
           coalesce(sum(dp), 0) as dp,
           coalesce(sum(cupon), 0) as cupones,
           coalesce(sum(puntos), 0) as puntos,
           coalesce(sum(club), 0) as club,
           coalesce(sum(comision), 0) as comision,
           coalesce(sum(comision_neta), 0) as comision_neta,
           coalesce(sum(procesamiento), 0) as procesamiento,
           coalesce(sum(margen), 0) as margen,
           coalesce(sum(prendas), 0) as prendas,
           count(*) filter (where con_descuento) as con_desc,
           count(*) filter (where not con_descuento) as sin_desc,
           coalesce(round(avg(pagado) filter (where con_descuento)), 0) as ticket_con,
           coalesce(round(avg(pagado) filter (where not con_descuento)), 0) as ticket_sin,
           coalesce(round(avg(prendas) filter (where con_descuento), 2), 0) as prendas_con,
           coalesce(round(avg(prendas) filter (where not con_descuento), 2), 0) as prendas_sin
    from ped2
  ), promos as (
    select x.promo, count(*) as pedidos, coalesce(sum(x.pagado), 0) as ventas, coalesce(round(avg(x.pagado)), 0) as ticket,
           coalesce(round(avg(x.prendas), 2), 0) as prendas, coalesce(sum(x.dv), 0) as dv, coalesce(sum(x.dp), 0) as dp,
           coalesce(sum(x.comision), 0) as comision, coalesce(sum(x.margen), 0) as margen
    from (
      select 'individual' as promo, ped2.* from ped2 where usa_individual
      union all select 'campana', ped2.* from ped2 where usa_campana
      union all select 'progresivo', ped2.* from ped2 where usa_progresivo
      union all select 'monto', ped2.* from ped2 where dm > 0
      union all select 'club', ped2.* from ped2 where club > 0
      union all select 'cupon', ped2.* from ped2 where cupon > 0
      union all select 'puntos', ped2.* from ped2 where puntos > 0
      union all select 'aporte', ped2.* from ped2 where dp - puntos > 0
      union all select 'sin_descuento', ped2.* from ped2 where not con_descuento
    ) x
    group by x.promo
  ), car as (
    select count(*) as creados,
           count(*) filter (where estado = 'comprado') as comprados,
           count(*) filter (where estado = 'vaciado') as vaciados,
           count(*) filter (where estado = 'abierto' and actualizado_en < now() - make_interval(hours => v_horas::int)) as abandonados,
           count(*) filter (where estado = 'abierto' and actualizado_en >= now() - make_interval(hours => v_horas::int)) as activos,
           coalesce(sum(valor_gs) filter (where estado = 'abierto' and actualizado_en < now() - make_interval(hours => v_horas::int)), 0) as valor_abandonado,
           count(*) filter (where contactado_en is not null) as contactados,
           count(*) filter (where contactado_en is not null and estado = 'comprado') as recuperados
    from public.carritos
    where creado_en >= p_desde and creado_en < p_hasta
  ), rec as (
    select count(*) filter (where n >= 2) as recurrentes, count(*) as total
    from (
      select b.comprador_id, (
        select count(distinct c2.id) from public.compras c2
        join public.pedidos p2 on p2.compra_id = c2.id and p2.estado not in ('pago_en_revision', 'cancelado')
        where c2.comprador_id = b.comprador_id and c2.creado_en < p_hasta) as n
      from (select distinct comprador_id from ped2) b
    ) z
  ), club as (
    select count(*) filter (where club_socio) as socios, count(*) filter (where acepta_whatsapp) as whatsapp from public.perfiles
  ), pts as (
    select coalesce(sum(puntos) filter (where tipo = 'gana' and creado_en >= p_desde and creado_en < p_hasta), 0) as ganados,
           coalesce(-sum(puntos) filter (where tipo = 'usa' and creado_en >= p_desde and creado_en < p_hasta), 0) as usados,
           coalesce(sum(restantes) filter (where restantes > 0 and (vence_en is null or vence_en > now())), 0) as vigentes
    from public.puntos_movimientos
  )
  select jsonb_build_object(
    'resumen', (select to_jsonb(resumen) from resumen),
    'promos', coalesce((select jsonb_agg(to_jsonb(promos)) from promos), '[]'::jsonb),
    'carritos', (select to_jsonb(car) from car),
    'recurrentes', (select to_jsonb(rec) from rec),
    'club', (select to_jsonb(club) from club),
    'puntos', (select to_jsonb(pts) from pts),
    'abandono_horas', v_horas
  ) into v;
  return v;
end;
$$;

grant execute on function public.campana_prenda(uuid) to anon, authenticated;
grant execute on function public.club_tiendas(uuid[]) to anon, authenticated;
grant execute on function public.cotizar_carrito(uuid[]) to anon, authenticated;
grant execute on function public.cotizar_checkout(uuid[], text, boolean) to authenticated;
grant execute on function public.crear_compra(uuid[], text, text, text, jsonb, text, text, boolean) to authenticated;
grant execute on function public.mis_puntos() to authenticated;
grant execute on function public.mi_cupon_carrito() to authenticated;
grant execute on function public.admin_carritos_abandonados() to authenticated;
grant execute on function public.admin_marcar_contactado(uuid, boolean) to authenticated;
grant execute on function public.carritos_con_mis_prendas() to authenticated;
grant execute on function public.admin_reporte_promos(timestamptz, timestamptz) to authenticated;
grant execute on function public.plan_vigente_de(uuid) to authenticated;
revoke execute on function public.saldo_puntos(uuid) from public, anon, authenticated;

select set_config('app.sistema', '', false);
