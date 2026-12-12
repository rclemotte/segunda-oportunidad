-- ─────────────────────────────────────────────────────────────
-- 0047 · Pasamanos Club, tanda 5 (spec "Pasamanos Club", decisiones de Riccardo 2026-12-12)
--
-- 1) Cupones de las tiendas: para la primera compra en la tienda, para clientas que ya compraron N veces,
--    y cupón automático "para tu próxima compra" que la tienda regala cuando se entrega un pedido.
-- 2) Referidos: cada usuario tiene un código. Si alguien entra con ese código y completa una compra
--    elegible, los dos ganan puntos (pendientes hasta 7 días después de la entrega). Las campañas las
--    crea una Tienda Club (los puntos se descuentan de esa venta y valen en su tienda) o el admin
--    (los paga Pasamanos, valen en cualquier tienda, con presupuesto en puntos). Nunca por registrarse.
-- 3) Avisos automáticos (campanita + email): ganaste puntos, ya están disponibles, por vencer, cupón nuevo,
--    nueva promo de una tienda donde compraste. Cada usuario elige qué recibe y si quiere email.
-- 4) Antifraude: puntos bloqueados por revisión cuando alguien cancela muchos pedidos seguidos,
--    referidos con el mismo teléfono o con compras previas rechazados, autoinvitación imposible,
--    un premio por persona (índices únicos), cupones de próxima compra uno por pedido.
--
-- Va después de 0046. Se puede correr más de una vez. Agrega una tarea de pg_cron cada hora.
-- ─────────────────────────────────────────────────────────────

insert into public.ajustes (clave, valor) values
  ('club_fraude_cancelaciones', 3),   -- cancelaciones en el período que bloquean los puntos para revisión
  ('club_fraude_dias', 30),
  ('club_avisos_promo_dias', 3),      -- como mucho un aviso de promo cada 3 días por persona
  ('club_pts_aviso_vence_dias', 15),  -- aviso de puntos por vencer
  ('club_ref_max_dias', 30)           -- el código de quien invita se carga en los primeros 30 días de la cuenta
on conflict (clave) do nothing;

-- ── Puntos: origen, bloqueo y avisos ──
alter table public.puntos_movimientos add column if not exists origen text not null default 'compra';
alter table public.puntos_movimientos add column if not exists bloqueado boolean not null default false;
alter table public.puntos_movimientos add column if not exists avisado_disp boolean not null default false;
alter table public.puntos_movimientos add column if not exists avisado_vence boolean not null default false;
update public.puntos_movimientos set origen = 'cashback' where origen = 'compra' and tipo = 'gana' and vendedor_id is not null;
alter table public.puntos_movimientos drop constraint if exists puntos_movimientos_origen_check;
alter table public.puntos_movimientos add constraint puntos_movimientos_origen_check
  check (origen in ('compra', 'cashback', 'referido', 'devolucion', 'ajuste'));
-- Un premio de cada origen por pedido y persona (el comprador y quien lo invitó)
drop index if exists public.puntos_un_gana_por_pedido;
create unique index if not exists puntos_un_gana_por_pedido_origen on public.puntos_movimientos (pedido_id, perfil_id, origen) where tipo = 'gana';
update public.puntos_movimientos set disponible_en = creado_en where disponible_en is null and vendedor_id is null and tipo <> 'gana';
update public.puntos_movimientos set avisado_disp = true where disponible_en <= now();

alter table public.pedidos add column if not exists referido_pts int not null default 0;   -- puntos de referidos que paga la tienda

-- ── Preferencias de avisos ──
alter table public.perfiles add column if not exists avisos_email boolean not null default true;
alter table public.perfiles add column if not exists avisos_puntos boolean not null default true;
alter table public.perfiles add column if not exists avisos_promos boolean not null default true;
alter table public.perfiles add column if not exists avisos_cupones boolean not null default true;
alter table public.perfiles add column if not exists codigo_referido text unique;
alter table public.notificaciones add column if not exists tipo text;

-- ── Cupones: para quién, cupón de próxima compra ──
alter table public.cupones add column if not exists para text not null default 'todos';
alter table public.cupones drop constraint if exists cupones_para_check;
alter table public.cupones add constraint cupones_para_check check (para in ('todos', 'primera_tienda', 'recurrentes'));
alter table public.cupones add column if not exists compras_min int check (compras_min is null or compras_min between 1 and 50);
alter table public.cupones add column if not exists plantilla boolean not null default false;  -- "próxima compra": no se usa, se copia
alter table public.cupones add column if not exists dias_validez int check (dias_validez is null or dias_validez between 1 and 365);
alter table public.cupones add column if not exists emitir_desde_gs bigint;                    -- se regala en pedidos desde este monto
alter table public.cupones add column if not exists pedido_origen uuid references public.pedidos (id) on delete set null;
create unique index if not exists cupones_un_por_pedido on public.cupones (pedido_origen) where pedido_origen is not null;
alter table public.cupones drop constraint if exists cupones_origen_check;
alter table public.cupones add constraint cupones_origen_check check (origen in ('manual', 'bienvenida', 'carrito', 'tienda', 'proxima'));

-- ── Referidos ──
create table if not exists public.referido_campanas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(trim(nombre)) between 3 and 60),
  vendedor_id uuid references public.vendedores (perfil_id) on delete cascade,   -- null = la paga Pasamanos
  compra_min_gs bigint not null default 0 check (compra_min_gs >= 0),
  premio_nuevo_pts int not null default 0 check (premio_nuevo_pts between 0 and 200000),
  premio_invita_pts int not null default 0 check (premio_invita_pts between 0 and 200000),
  presupuesto_pts bigint check (presupuesto_pts is null or presupuesto_pts > 0),
  max_por_invitador int check (max_por_invitador is null or max_por_invitador > 0),
  desde timestamptz,
  hasta timestamptz,
  activo boolean not null default true,
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  check (premio_nuevo_pts + premio_invita_pts > 0)
);
create table if not exists public.referidos (
  id uuid primary key default gen_random_uuid(),
  invitador_id uuid not null references public.perfiles (id) on delete cascade,
  invitado_id uuid not null unique references public.perfiles (id) on delete cascade,
  codigo text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'premiado', 'rechazado')),
  motivo text not null default '',
  campana_id uuid references public.referido_campanas (id) on delete set null,
  pedido_id uuid references public.pedidos (id) on delete set null,
  puntos_total int not null default 0,
  creado_en timestamptz not null default now(),
  premiado_en timestamptz,
  check (invitador_id <> invitado_id)
);
create index if not exists referidos_invitador on public.referidos (invitador_id);
alter table public.referido_campanas enable row level security;
alter table public.referidos enable row level security;
drop policy if exists referido_campanas_ver on public.referido_campanas;
create policy referido_campanas_ver on public.referido_campanas for select
  using (public.es_admin() or vendedor_id = auth.uid() or activo);
drop policy if exists referidos_ver on public.referidos;
create policy referidos_ver on public.referidos for select
  using (public.es_admin() or invitador_id = auth.uid() or invitado_id = auth.uid());
grant select on public.referido_campanas, public.referidos to authenticated;

-- ── Alertas de fraude del Club ──
create table if not exists public.club_alertas (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid references public.perfiles (id) on delete cascade,
  tipo text not null check (tipo in ('cancelaciones', 'referido')),
  detalle jsonb not null default '{}'::jsonb,
  estado text not null default 'abierta' check (estado in ('abierta', 'liberada', 'anulada', 'vista')),
  resuelto_por uuid references public.perfiles (id) on delete set null,
  resuelto_en timestamptz,
  creado_en timestamptz not null default now()
);
alter table public.club_alertas enable row level security;
drop policy if exists club_alertas_admin on public.club_alertas;
create policy club_alertas_admin on public.club_alertas for select using (public.es_admin());
grant select on public.club_alertas to authenticated;

-- ── Ayudas ──
create or replace function public.club_miles(n numeric)
returns text
language sql
immutable
as $$
  select replace(to_char(round(coalesce(n, 0)), 'FM999,999,999,999'), ',', '.');
$$;

-- Aviso según lo que eligió la persona (tipo: puntos, promos, cupones, referidos)
create or replace function public.club_avisar(p_usuario uuid, p_tipo text, p_titulo text, p_texto text, p_ruta text, p_pedido uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  pf public.perfiles;
  v_email text := 'no';
begin
  select * into pf from public.perfiles where id = p_usuario;
  if pf.id is null then return; end if;
  if (p_tipo = 'puntos' and not pf.avisos_puntos) or (p_tipo = 'promos' and not pf.avisos_promos)
     or (p_tipo = 'cupones' and not pf.avisos_cupones) then
    return;
  end if;
  if p_tipo = 'promos' and exists (
       select 1 from public.notificaciones n where n.usuario_id = p_usuario and n.tipo = 'promos'
         and n.creado_en > now() - make_interval(days => public.pm_param('club_avisos_promo_dias', 3)::int)) then
    return;
  end if;
  if pf.avisos_email then
    v_email := public.ent_email(p_usuario, '[Pasamanos] ' || p_titulo, p_titulo, p_texto, p_ruta);
  end if;
  insert into public.notificaciones (usuario_id, titulo, texto, ruta, pedido_id, email, tipo)
  values (p_usuario, p_titulo, p_texto, p_ruta, p_pedido, v_email, p_tipo);
end;
$$;
revoke execute on function public.club_avisar(uuid, text, text, text, text, uuid) from public, anon, authenticated;

-- ── Puntos disponibles (sin los bloqueados; los de Pasamanos valen en todas las tiendas) ──
create or replace function public.club_puntos_disponibles(p_perfil uuid, p_vendedor uuid default null)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(restantes), 0)::int from public.puntos_movimientos
  where perfil_id = p_perfil and tipo in ('gana', 'devuelve', 'ajuste') and restantes > 0 and not anulado and not bloqueado
    and disponible_en <= now() and (vence_en is null or vence_en > now())
    and (p_vendedor is null or vendedor_id = p_vendedor or vendedor_id is null);
$$;
revoke execute on function public.club_puntos_disponibles(uuid, uuid) from public, anon, authenticated;

create or replace function public.club_puntos_compartidos(p_perfil uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(restantes), 0)::int from public.puntos_movimientos
  where perfil_id = p_perfil and tipo in ('gana', 'devuelve', 'ajuste') and restantes > 0 and not anulado and not bloqueado
    and disponible_en <= now() and (vence_en is null or vence_en > now()) and vendedor_id is null;
$$;
revoke execute on function public.club_puntos_compartidos(uuid) from public, anon, authenticated;

create or replace function public.mis_puntos()
returns table (saldo int, valor_gs bigint, vencen_pronto int, proximo_vencimiento timestamptz, activo boolean)
language sql
stable
security definer
set search_path = public
as $$
  select public.saldo_puntos(auth.uid()),
         public.saldo_puntos(auth.uid())::bigint,
         coalesce((select sum(restantes) from public.puntos_movimientos
                   where perfil_id = auth.uid() and restantes > 0 and not anulado and not bloqueado and disponible_en <= now()
                     and vence_en > now() and vence_en <= now() + interval '30 days'), 0)::int,
         (select min(vence_en) from public.puntos_movimientos
          where perfil_id = auth.uid() and restantes > 0 and not anulado and not bloqueado and disponible_en <= now() and vence_en > now()),
         public.pm_param('club_pts_activo', 1) <> 0;
$$;

create or replace function public.mis_puntos_detalle()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with m as (
    select pm.*, coalesce(pm.disponible_en <= now(), false) as listo
    from public.puntos_movimientos pm
    where pm.perfil_id = auth.uid() and pm.tipo in ('gana', 'devuelve', 'ajuste') and pm.restantes > 0 and not pm.anulado
      and not pm.bloqueado and (pm.vence_en is null or pm.vence_en > now())
  )
  select jsonb_build_object(
    'disponibles', coalesce((select sum(restantes) from m where listo), 0),
    'pendientes', coalesce((select sum(restantes) from m where not listo), 0),
    'en_revision', coalesce((select sum(restantes) from public.puntos_movimientos
                             where perfil_id = auth.uid() and bloqueado and restantes > 0 and not anulado), 0),
    'tiendas', coalesce((
      select jsonb_agg(x order by (x ->> 'vendedor_id') is not null, x ->> 'alias') from (
        select jsonb_build_object(
          'vendedor_id', m.vendedor_id,
          'alias', coalesce(v.alias, 'Pasamanos (todas las tiendas)'),
          'slug', v.slug,
          'disponibles', coalesce(sum(m.restantes) filter (where m.listo), 0),
          'pendientes', coalesce(sum(m.restantes) filter (where not m.listo), 0),
          'libera_en', min(m.disponible_en) filter (where not m.listo and m.disponible_en is not null),
          'vence_en', min(m.vence_en) filter (where m.listo)) as x
        from m left join public.vendedores v on v.perfil_id = m.vendedor_id
        group by m.vendedor_id, v.alias, v.slug) t), '[]'::jsonb),
    'reglas', jsonb_build_object(
      'activo', public.pm_param('club_pts_activo', 1) <> 0,
      'canje_pct', public.pm_param('club_pts_canje_pct', 10),
      'min_canje', public.pm_param('club_pts_min_canje', 5000),
      'compra_min_gs', public.pm_param('club_pts_compra_min_gs', 100000),
      'dias_pendiente', public.pm_param('club_pts_dias_pendiente', 7),
      'vence_dias', public.pm_param('club_pts_vence_dias', 180),
      'canje_global', public.pm_param('club_pts_canje_global', 0) <> 0));
$$;
grant execute on function public.mis_puntos_detalle() to authenticated;

-- El cashback nunca para la propia tienda
create or replace function public.club_cashback(p_vendedor uuid, p_comprador uuid, p_base bigint)
returns table (beneficio_id uuid, nombre text, pct numeric, puntos int)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cb record;
  v_pts bigint;
  v_usado bigint;
  v_mejor uuid; v_nombre text; v_pct numeric;
  v_max bigint := 0;
begin
  if p_comprador is null or p_vendedor is null or p_comprador = p_vendedor or coalesce(p_base, 0) <= 0 then return; end if;
  if public.pm_param('club_pts_activo', 1) = 0 then return; end if;
  if not coalesce((select pf.club_socio from public.perfiles pf where pf.id = p_comprador), false) then return; end if;
  if not public.club_tienda_activa(p_vendedor) then return; end if;
  for cb in
    select b.* from public.club_beneficios b
    where b.vendedor_id = p_vendedor and b.tipo = 'cashback' and public.club_beneficio_corre(b)
      and p_base >= b.minimo_gs
      and (b.por_comprador is null
           or (select count(*) from public.club_beneficio_usos u
               where u.beneficio_id = b.id and u.comprador_id = p_comprador and u.estado = 'usado') < b.por_comprador)
  loop
    v_pts := floor(p_base * least(cb.valor, public.pm_param('club_cashback_max_pct', 20)) / 100);
    if cb.tope_gs is not null then v_pts := least(v_pts, cb.tope_gs); end if;
    if cb.presupuesto_gs is not null then
      select coalesce(sum(u.monto_gs), 0) into v_usado from public.club_beneficio_usos u where u.beneficio_id = cb.id and u.estado = 'usado';
      v_pts := least(v_pts, greatest(cb.presupuesto_gs - v_usado, 0));
    end if;
    if v_pts > v_max then v_max := v_pts; v_mejor := cb.id; v_nombre := cb.nombre; v_pct := cb.valor; end if;
  end loop;
  if v_max > 0 then
    beneficio_id := v_mejor; nombre := v_nombre; pct := v_pct; puntos := v_max::int;
    return next;
  end if;
end;
$$;
revoke execute on function public.club_cashback(uuid, uuid, bigint) from public, anon, authenticated;

-- ── beneficios_compra: cupones para primera compra en la tienda / clientas recurrentes; puntos de Pasamanos en todas ──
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
  v_glob boolean := public.pm_param('club_pts_canje_global', 0) <> 0;
  v_own int; v_shared int := 0; v_shared_usado int := 0;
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
    select * into v_cupon from public.cupones where codigo = v_codigo and not plantilla;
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
    elsif v_cupon.vendedor_id is not null and v_cupon.para = 'primera_tienda' and exists (
          select 1 from public.compras c join public.pedidos p on p.compra_id = c.id
          where c.comprador_id = p_comprador and p.vendedor_id = v_cupon.vendedor_id and p.estado <> 'cancelado') then
      v_msg_c := 'Ese cupón es para tu primera compra en esta tienda';
    elsif v_cupon.vendedor_id is not null and v_cupon.para = 'recurrentes' and (
          select count(*) from public.compras c join public.pedidos p on p.compra_id = c.id
          where c.comprador_id = p_comprador and p.vendedor_id = v_cupon.vendedor_id and p.estado = 'entregado') < coalesce(v_cupon.compras_min, 1) then
      v_msg_c := case when coalesce(v_cupon.compras_min, 1) = 1 then 'Ese cupón es para clientas que ya compraron en esta tienda'
                      else 'Ese cupón es para clientas que ya compraron ' || v_cupon.compras_min || ' veces o más en esta tienda' end;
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

  -- Puntos Club (0046): 1 punto = Gs 1. Los respaldó la tienda que los dio; en cada tienda se usan hasta el
  -- 10% de su compra, con un saldo mínimo de 5.000 y una compra mínima de Gs 100.000. Solo los de esa tienda,
  -- salvo que el admin abra el canje a toda la plataforma (ajustes.club_pts_canje_global).
  if p_usar_puntos then
    if public.pm_param('club_pts_activo', 1) = 0 then
      v_msg_p := 'Los puntos no están disponibles ahora';
    elsif public.saldo_puntos(p_comprador) <= 0 then
      v_msg_p := 'Todavía no tenés puntos disponibles';
    else
      v_pts_monto := 0;
      v_msg_p := '';
      -- Puntos de Pasamanos (sin tienda: referidos y campañas propias) valen en cualquier tienda
      v_shared := public.club_puntos_compartidos(p_comprador);
      for r in select x.vendedor_id, x.b - x.cupon_gs as neto from _benef x order by x.b desc, x.vendedor_id loop
        if v_glob then
          v_own := 0;
          v_pts_saldo := public.club_puntos_disponibles(p_comprador, null) - v_pts_monto;
        else
          v_own := public.club_puntos_disponibles(p_comprador, r.vendedor_id) - v_shared;
          v_pts_saldo := v_own + v_shared - v_shared_usado;
        end if;
        if r.neto < public.pm_param('club_pts_compra_min_gs', 100000) then
          if v_msg_p = '' then v_msg_p := 'Los puntos se usan en compras desde Gs. ' || replace(to_char(public.pm_param('club_pts_compra_min_gs', 100000), 'FM999,999,999'), ',', '.') || ' por tienda'; end if;
        elsif v_pts_saldo < public.pm_param('club_pts_min_canje', 5000) then
          if v_msg_p = '' or v_msg_p like 'Los puntos se usan en compras%' then
            v_msg_p := case when v_glob or v_shared > 0 then 'Necesitás al menos ' || replace(to_char(public.pm_param('club_pts_min_canje', 5000), 'FM999,999,999'), ',', '.') || ' puntos para usarlos'
                            else 'Necesitás al menos ' || replace(to_char(public.pm_param('club_pts_min_canje', 5000), 'FM999,999,999'), ',', '.') || ' puntos de esta tienda para usarlos' end;
          end if;
        else
          v_pts := least(v_pts_saldo, floor(r.neto * public.pm_param('club_pts_canje_pct', 10) / 100))::int;
          if v_pts > 0 then
            update _benef set puntos_gs = v_pts where _benef.vendedor_id = r.vendedor_id;
            v_pts_monto := v_pts_monto + v_pts;
            if not v_glob then v_shared_usado := v_shared_usado + greatest(0, v_pts - v_own); end if;
          end if;
        end if;
      end loop;
      if v_pts_monto > 0 then v_msg_p := 'ok'; end if;
      if v_msg_p = '' then v_msg_p := 'Los puntos no se pueden usar en esta compra'; end if;
      v_pts := v_pts_monto;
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
$$;revoke execute on function public.beneficios_compra(uuid[], uuid, text, boolean) from public, anon, authenticated;

-- ── crear_compra: igual que 0046; los puntos se descuentan sin tocar los bloqueados ni los pendientes ──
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
  v_benv uuid;
  v_bonif bigint;
  v_ciudad text := coalesce(p_direccion ->> 'ciudad', '');
  v_anticipada text;
  v_cb_ben uuid;
  v_cb_pts int;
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

  -- Acceso anticipado Club (0044): esas prendas solo las compran socios hasta que termine
  if not coalesce((select club_socio from public.perfiles where id = v_uid), false) then
    select p.titulo into v_anticipada
    from public.prendas p
    where p.id = any (p_prendas) and public.club_anticipado_hasta(p.id) > now()
    limit 1;
    if v_anticipada is not null then
      raise exception '"%" está en acceso anticipado para socios del Club. Sumate gratis al Club o esperá a que se libere.', v_anticipada;
    end if;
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

    -- Envío que paga la tienda para socios del Club (0044): se descuenta de lo que cobra la tienda
    v_benv := null; v_bonif := 0;
    select e.beneficio_id, e.bonificado_gs into v_benv, v_bonif
    from public.club_envio_bonif(r.vendedor_id, v_uid, p_metodo_envio, v_neto, v_ciudad, v_depto) e;
    v_bonif := coalesce(v_bonif, 0);

    -- Cashback en puntos de la tienda (0046): sobre lo que el socio paga por sus productos; lo respalda la tienda
    v_cb_ben := null; v_cb_pts := 0;
    select c.beneficio_id, c.puntos into v_cb_ben, v_cb_pts
    from public.club_cashback(r.vendedor_id, v_uid, v_neto - v_dp - r.cupon_pm_gs - r.puntos_gs) c;
    v_cb_pts := coalesce(v_cb_pts, 0);

    insert into public.pedidos (compra_id, vendedor_id, subtotal_gs, descuento_gs, envio_gs, comision_gs, metodo_envio,
                                ciudad_destino, departamento_destino, aporte_pasamanos_gs, comision_pct, margen_gs, descuento_monto_gs,
                                club_gs, cupon_id, cupon_gs, cupon_pasamanos_gs, puntos_gs, puntos_usados,
                                envio_tienda_gs, envio_beneficio_id, cashback_pts, cashback_beneficio_id)
    values (v_compra, r.vendedor_id, v_neto, v_desc, v_tarifa.precio_gs, v_comision,
            p_metodo_envio, coalesce(p_direccion ->> 'ciudad', ''), v_depto, v_dp, v_com,
            round(v_comision / (1 + public.pm_param('pm_iva_pct', 10) / 100)
                  - (v_neto - v_dp - r.cupon_pm_gs - r.puntos_gs) * public.pm_param('pm_procesamiento_pct', 0) / 100
                  - v_dp - r.cupon_pm_gs - public.pm_param('pm_costos_gs', 2500)),
            v_monto, v_club, r.cupon_id, r.cupon_vend_gs, r.cupon_pm_gs, r.puntos_gs, r.puntos,
            v_bonif, case when v_bonif > 0 then v_benv end, v_cb_pts, case when v_cb_pts > 0 then v_cb_ben end)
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

    if v_bonif > 0 then
      insert into public.club_beneficio_usos (beneficio_id, pedido_id, compra_id, comprador_id, vendedor_id, monto_gs)
      values (v_benv, v_pedido, v_compra, v_uid, r.vendedor_id, v_bonif)
      on conflict (beneficio_id, pedido_id) do nothing;
    end if;

    if v_cb_pts > 0 then
      insert into public.club_beneficio_usos (beneficio_id, pedido_id, compra_id, comprador_id, vendedor_id, monto_gs)
      values (v_cb_ben, v_pedido, v_compra, v_uid, r.vendedor_id, v_cb_pts)
      on conflict (beneficio_id, pedido_id) do nothing;
      -- Quedan pendientes: se liberan 7 días después de la entrega confirmada
      insert into public.puntos_movimientos (perfil_id, tipo, puntos, restantes, pedido_id, compra_id, vendedor_id, origen, nota)
      values (v_uid, 'gana', v_cb_pts, v_cb_pts, v_pedido, v_compra, r.vendedor_id, 'cashback', 'Cashback Club');
    end if;

    -- Puntos usados en esta tienda: primero los que vencen antes
    if r.puntos > 0 then
      v_falta := r.puntos;
      for m in
        select id, restantes from public.puntos_movimientos
        where perfil_id = v_uid and tipo in ('gana', 'devuelve', 'ajuste') and restantes > 0 and not anulado and not bloqueado
          and disponible_en <= now() and (vence_en is null or vence_en > now())
          and (public.pm_param('club_pts_canje_global', 0) <> 0 or vendedor_id = r.vendedor_id or vendedor_id is null)
        order by (vendedor_id is null), vence_en nulls last, creado_en
        for update
      loop
        exit when v_falta <= 0;
        update public.puntos_movimientos set restantes = restantes - least(m.restantes, v_falta) where id = m.id;
        v_falta := v_falta - least(m.restantes, v_falta);
      end loop;
      if v_falta > 0 then raise exception 'No te alcanzan los puntos. Actualizá la página.'; end if;
      insert into public.puntos_movimientos (perfil_id, tipo, puntos, valor_gs, pedido_id, compra_id, vendedor_id, nota)
      values (v_uid, 'usa', -r.puntos, r.puntos_gs, v_pedido, v_compra, r.vendedor_id, 'Usados en una compra');
    end if;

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
    v_envio_total := v_envio_total + v_tarifa.precio_gs - v_bonif;
  end loop;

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
$$;grant execute on function public.crear_compra(uuid[], text, text, text, jsonb, text, text, boolean) to authenticated;

-- ── aprobar_pago: + referidos ──
create or replace function public.aprobar_pago(p_compra uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;

  update public.compras
  set estado_pago = 'aprobado', validado_por = auth.uid(), validado_en = now(), motivo_rechazo = null
  where id = p_compra and estado_pago = 'en_revision';
  if not found then raise exception 'La compra no está pendiente de validación'; end if;

  update public.pedidos set estado = 'coordinar_vendedor' where compra_id = p_compra;

  perform set_config('app.sistema', 'si', true);
  update public.prendas set estado = 'vendida'
  where estado = 'reservada'
    and id in (select i.prenda_id from public.pedido_items i join public.pedidos p on p.id = i.pedido_id where p.compra_id = p_compra);

  -- Referidos (0047): si el comprador vino invitado y es su primera compra elegible, quedan los premios pendientes
  perform public.club_referido_premiar(p_compra);

  -- Lo que le corresponde al vendedor queda retenido hasta la entrega
  insert into public.movimientos (vendedor_id, pedido_id, tipo, monto_gs, estado)
  select p.vendedor_id, p.id, 'venta',
         p.subtotal_gs - p.comision_gs - coalesce(p.envio_tienda_gs, 0) - coalesce(p.cashback_pts, 0) - coalesce(p.referido_pts, 0), 'retenido'
  from public.pedidos p where p.compra_id = p_compra;

  perform public.registrar_auditoria('aprobar_pago', 'compras', p_compra::text);
end;
$$;
-- ── Referidos ─────────────────────────────────────────────────
-- Mi código (se crea la primera vez) y cómo voy
create or replace function public.mi_referido()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  pf public.perfiles;
  v_cod text;
  v_base text;
  r public.referidos;
begin
  if v_uid is null then return null; end if;
  select * into pf from public.perfiles where id = v_uid;
  v_cod := pf.codigo_referido;
  if v_cod is null then
    v_base := left(regexp_replace(upper(translate(coalesce(pf.nombre, ''), 'áéíóúñÁÉÍÓÚÑ', 'aeiounAEIOUN')), '[^A-Z]', '', 'g'), 6);
    if char_length(v_base) < 3 then v_base := 'AMIGA'; end if;
    loop
      v_cod := v_base || lpad((floor(random() * 10000))::int::text, 4, '0');
      exit when not exists (select 1 from public.perfiles where codigo_referido = v_cod);
    end loop;
    update public.perfiles set codigo_referido = v_cod where id = v_uid;
  end if;
  select * into r from public.referidos where invitado_id = v_uid;
  return jsonb_build_object(
    'codigo', v_cod,
    'invitadas', (select count(*) from public.referidos where invitador_id = v_uid and estado <> 'rechazado'),
    'premiadas', (select count(*) from public.referidos where invitador_id = v_uid and estado = 'premiado'),
    'puntos', coalesce((select sum(puntos) from public.puntos_movimientos
                        where perfil_id = v_uid and origen = 'referido' and tipo = 'gana' and not anulado), 0),
    'me_invito', case when r.id is not null then jsonb_build_object('estado', r.estado, 'motivo', r.motivo) end,
    'puedo_cargar', r.id is null and pf.creado_en > now() - make_interval(days => public.pm_param('club_ref_max_dias', 30)::int)
                    and not exists (select 1 from public.compras c join public.pedidos p on p.compra_id = c.id
                                    where c.comprador_id = v_uid and p.estado <> 'cancelado'),
    'campanas', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'tienda', v.alias, 'slug', v.slug,
                                          'compra_min_gs', c.compra_min_gs, 'premio_nuevo_pts', c.premio_nuevo_pts,
                                          'premio_invita_pts', c.premio_invita_pts, 'hasta', c.hasta)
                       order by c.vendedor_id nulls first, c.premio_invita_pts desc)
      from public.referido_campanas c left join public.vendedores v on v.perfil_id = c.vendedor_id
      where public.club_referido_corre(c)), '[]'::jsonb));
end;
$$;

create or replace function public.club_referido_corre(c public.referido_campanas)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select c.activo and (c.desde is null or c.desde <= now()) and (c.hasta is null or c.hasta > now())
     and (c.vendedor_id is null or public.club_tienda_activa(c.vendedor_id))
     and (c.presupuesto_pts is null
          or coalesce((select sum(r.puntos_total) from public.referidos r where r.campana_id = c.id and r.estado = 'premiado'), 0)
             + c.premio_nuevo_pts + c.premio_invita_pts <= c.presupuesto_pts);
$$;
grant execute on function public.mi_referido() to authenticated;

-- Cargar el código de quien me invitó (antes de la primera compra)
create or replace function public.registrar_referido(p_codigo text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cod text := upper(trim(coalesce(p_codigo, '')));
  yo public.perfiles;
  inv public.perfiles;
begin
  if v_uid is null then raise exception 'Tu sesión expiró'; end if;
  select * into yo from public.perfiles where id = v_uid;
  select * into inv from public.perfiles where codigo_referido = v_cod;
  if inv.id is null then raise exception 'Ese código no existe'; end if;
  if inv.id = v_uid then raise exception 'No podés usar tu propio código'; end if;
  if exists (select 1 from public.referidos where invitado_id = v_uid) then raise exception 'Ya cargaste un código de invitación'; end if;
  if yo.creado_en <= now() - make_interval(days => public.pm_param('club_ref_max_dias', 30)::int) then
    raise exception 'El código de invitación se carga en los primeros % días de tu cuenta', public.pm_param('club_ref_max_dias', 30);
  end if;
  if exists (select 1 from public.compras c join public.pedidos p on p.compra_id = c.id
             where c.comprador_id = v_uid and p.estado <> 'cancelado') then
    raise exception 'El código de invitación es para antes de tu primera compra';
  end if;
  if exists (select 1 from public.referidos where invitador_id = v_uid and invitado_id = inv.id) then
    raise exception 'No se pueden invitar entre las dos';
  end if;
  -- Antifraude: mismo teléfono → no hay premio
  if nullif(regexp_replace(coalesce(yo.telefono, ''), '\D', '', 'g'), '') = nullif(regexp_replace(coalesce(inv.telefono, ''), '\D', '', 'g'), '') then
    insert into public.referidos (invitador_id, invitado_id, codigo, estado, motivo)
    values (inv.id, v_uid, v_cod, 'rechazado', 'Misma persona (mismo teléfono)');
    insert into public.club_alertas (perfil_id, tipo, detalle)
    values (inv.id, 'referido', jsonb_build_object('invitado', v_uid, 'motivo', 'mismo teléfono'));
    return 'rechazado';
  end if;
  insert into public.referidos (invitador_id, invitado_id, codigo) values (inv.id, v_uid, v_cod);
  return 'ok';
end;
$$;
grant execute on function public.registrar_referido(text) to authenticated;

-- Al aprobar el pago: premios pendientes para la invitada y quien la invitó (los libera la entrega)
create or replace function public.club_referido_premiar(p_compra uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_comprador uuid;
  r public.referidos;
  c public.referido_campanas;
  v_pedido uuid;
  v_cid uuid;
  v_total bigint;
  v_alias text;
begin
  select comprador_id into v_comprador from public.compras where id = p_compra;
  select * into r from public.referidos where invitado_id = v_comprador and estado = 'pendiente' for update;
  if r.id is null then return; end if;
  -- Solo la primera compra
  if exists (select 1 from public.pedidos p join public.compras x on x.id = p.compra_id
             where x.comprador_id = v_comprador and p.compra_id <> p_compra and p.estado <> 'cancelado'
               and x.estado_pago = 'aprobado') then
    update public.referidos set estado = 'rechazado', motivo = 'La primera compra no entró en una campaña' where id = r.id;
    return;
  end if;
  -- Primero una campaña de una tienda de esta compra; si no, la de Pasamanos
  select cc.id, p.id into v_cid, v_pedido
  from public.referido_campanas cc join public.pedidos p on p.vendedor_id = cc.vendedor_id and p.compra_id = p_compra
  where public.club_referido_corre(cc) and p.subtotal_gs >= cc.compra_min_gs
    and (cc.max_por_invitador is null or (select count(*) from public.referidos x where x.campana_id = cc.id
                                          and x.invitador_id = r.invitador_id and x.estado = 'premiado') < cc.max_por_invitador)
  order by cc.premio_nuevo_pts + cc.premio_invita_pts desc limit 1;
  if v_cid is null then
    select cc.id, (select p.id from public.pedidos p where p.compra_id = p_compra order by p.subtotal_gs desc limit 1) into v_cid, v_pedido
    from public.referido_campanas cc
    where cc.vendedor_id is null and public.club_referido_corre(cc)
      and (select sum(p.subtotal_gs) from public.pedidos p where p.compra_id = p_compra) >= cc.compra_min_gs
      and (cc.max_por_invitador is null or (select count(*) from public.referidos x where x.campana_id = cc.id
                                            and x.invitador_id = r.invitador_id and x.estado = 'premiado') < cc.max_por_invitador)
    order by cc.premio_nuevo_pts + cc.premio_invita_pts desc limit 1;
  end if;
  if v_cid is null then return; end if;   -- sigue pendiente: puede entrar con otra campaña mientras no tenga compras

  select * into c from public.referido_campanas where id = v_cid;
  v_total := c.premio_nuevo_pts + c.premio_invita_pts;
  select alias into v_alias from public.vendedores where perfil_id = c.vendedor_id;
  if c.premio_nuevo_pts > 0 then
    insert into public.puntos_movimientos (perfil_id, tipo, puntos, restantes, pedido_id, compra_id, vendedor_id, origen, nota)
    values (v_comprador, 'gana', c.premio_nuevo_pts, c.premio_nuevo_pts, v_pedido, p_compra, c.vendedor_id, 'referido', 'Invitación: ' || c.nombre)
    on conflict do nothing;
  end if;
  if c.premio_invita_pts > 0 then
    insert into public.puntos_movimientos (perfil_id, tipo, puntos, restantes, pedido_id, compra_id, vendedor_id, origen, nota)
    values (r.invitador_id, 'gana', c.premio_invita_pts, c.premio_invita_pts, v_pedido, p_compra, c.vendedor_id, 'referido', 'Invitaste a una amiga: ' || c.nombre)
    on conflict do nothing;
  end if;
  if c.vendedor_id is not null then
    update public.pedidos set referido_pts = v_total where id = v_pedido;
  end if;
  update public.referidos set estado = 'premiado', campana_id = c.id, pedido_id = v_pedido, puntos_total = v_total, premiado_en = now()
  where id = r.id;
  if c.premio_invita_pts > 0 then
    perform public.club_avisar(r.invitador_id, 'puntos', 'Tu invitada hizo su primera compra',
      'Vas a ganar ' || public.club_miles(c.premio_invita_pts) || ' puntos' || coalesce(' para usar en ' || v_alias, '')
      || ' cuando reciba su compra.', '/cuenta/club', null);
  end if;
end;
$$;
revoke execute on function public.club_referido_premiar(uuid) from public, anon, authenticated;

-- Crear o cambiar una campaña: una Tienda Club (la paga ella) o el admin (la paga Pasamanos)
create or replace function public.club_referido_guardar(p_id uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean := public.es_admin();
  v_pm boolean := coalesce((p ->> 'pasamanos')::boolean, false);
  v_vend uuid;
  c public.referido_campanas;
  v_nombre text := trim(coalesce(p ->> 'nombre', ''));
  v_nuevo int := coalesce(nullif(p ->> 'premio_nuevo_pts', '')::int, 0);
  v_invita int := coalesce(nullif(p ->> 'premio_invita_pts', '')::int, 0);
  v_id uuid;
begin
  if v_uid is null then raise exception 'Tu sesión expiró'; end if;
  if v_pm and not v_admin then raise exception 'Solo el admin crea campañas que paga Pasamanos'; end if;
  if p_id is not null then
    select * into c from public.referido_campanas where id = p_id;
    if c.id is null or not (v_admin or c.vendedor_id = v_uid) then raise exception 'Esa campaña no existe'; end if;
    if p ? 'activo' and (p - 'activo') = '{}'::jsonb then
      update public.referido_campanas set activo = (p ->> 'activo')::boolean where id = p_id;
      return p_id;
    end if;
    v_vend := c.vendedor_id;
  else
    v_vend := case when v_pm then null else v_uid end;
  end if;
  if v_vend is not null and not public.club_tienda_activa(v_vend) then raise exception 'Solo las Tiendas Club activas pueden crear campañas de invitación'; end if;
  if char_length(v_nombre) < 3 or char_length(v_nombre) > 60 then raise exception 'Poné un nombre de 3 a 60 letras'; end if;
  if v_nuevo < 0 or v_invita < 0 or v_nuevo + v_invita <= 0 then raise exception 'Poné cuántos puntos gana cada una'; end if;
  if v_nuevo > 200000 or v_invita > 200000 then raise exception 'El premio puede ser hasta 200.000 puntos'; end if;
  if v_vend is null and nullif(p ->> 'presupuesto_pts', '') is null then raise exception 'Una campaña de Pasamanos necesita presupuesto'; end if;
  if p_id is null then
    insert into public.referido_campanas (nombre, vendedor_id, compra_min_gs, premio_nuevo_pts, premio_invita_pts, presupuesto_pts,
                                          max_por_invitador, desde, hasta, creado_por)
    values (v_nombre, v_vend, coalesce(nullif(p ->> 'compra_min_gs', '')::bigint, 0), v_nuevo, v_invita,
            nullif(nullif(p ->> 'presupuesto_pts', '')::bigint, 0), nullif(nullif(p ->> 'max_por_invitador', '')::int, 0),
            nullif(p ->> 'desde', '')::timestamptz, nullif(p ->> 'hasta', '')::timestamptz, v_uid)
    returning id into v_id;
  else
    update public.referido_campanas set nombre = v_nombre, compra_min_gs = coalesce(nullif(p ->> 'compra_min_gs', '')::bigint, 0),
      premio_nuevo_pts = v_nuevo, premio_invita_pts = v_invita, presupuesto_pts = nullif(nullif(p ->> 'presupuesto_pts', '')::bigint, 0),
      max_por_invitador = nullif(nullif(p ->> 'max_por_invitador', '')::int, 0),
      desde = nullif(p ->> 'desde', '')::timestamptz, hasta = nullif(p ->> 'hasta', '')::timestamptz
    where id = p_id;
    v_id := p_id;
  end if;
  perform public.registrar_auditoria('club_referido_campana', 'referido_campanas', v_id::text);
  return v_id;
end;
$$;
grant execute on function public.club_referido_guardar(uuid, jsonb) to authenticated;

-- Campañas de la tienda (o todas, para el admin) con cuántas invitaciones se premiaron
create or replace function public.club_referido_campanas()
returns table (id uuid, nombre text, vendedor_id uuid, alias text, compra_min_gs bigint, premio_nuevo_pts int, premio_invita_pts int,
               presupuesto_pts bigint, max_por_invitador int, hasta timestamptz, activo boolean, premiados int, usados_pts bigint)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.nombre, c.vendedor_id, v.alias, c.compra_min_gs, c.premio_nuevo_pts, c.premio_invita_pts, c.presupuesto_pts,
         c.max_por_invitador, c.hasta, c.activo,
         (select count(*) from public.referidos r where r.campana_id = c.id and r.estado = 'premiado')::int,
         coalesce((select sum(r.puntos_total) from public.referidos r where r.campana_id = c.id and r.estado = 'premiado'), 0)::bigint
  from public.referido_campanas c left join public.vendedores v on v.perfil_id = c.vendedor_id
  where public.es_admin() or c.vendedor_id = auth.uid()
  order by c.activo desc, c.creado_en desc;
$$;
grant execute on function public.club_referido_campanas() to authenticated;

-- ── Preferencias de avisos ──
create or replace function public.guardar_mis_avisos(p jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  update public.perfiles set
    avisos_email = coalesce((p ->> 'email')::boolean, avisos_email),
    avisos_puntos = coalesce((p ->> 'puntos')::boolean, avisos_puntos),
    avisos_promos = coalesce((p ->> 'promos')::boolean, avisos_promos),
    avisos_cupones = coalesce((p ->> 'cupones')::boolean, avisos_cupones)
  where id = auth.uid();
$$;
grant execute on function public.guardar_mis_avisos(jsonb) to authenticated;

-- ── Cada hora: puntos que se liberaron y puntos por vencer ──
create or replace function public.club_procesar_puntos()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
begin
  for t in select perfil_id, sum(restantes) as pts from public.puntos_movimientos
           where tipo = 'gana' and not avisado_disp and not anulado and not bloqueado and restantes > 0 and disponible_en <= now()
           group by perfil_id loop
    perform public.club_avisar(t.perfil_id, 'puntos', 'Tus puntos ya están disponibles',
      'Tenés ' || public.club_miles(t.pts) || ' puntos nuevos para usar en tu próxima compra (1 punto = Gs. 1).', '/cuenta/club', null);
  end loop;
  update public.puntos_movimientos set avisado_disp = true
  where tipo = 'gana' and not avisado_disp and disponible_en <= now();

  for t in select perfil_id, sum(restantes) as pts, min(vence_en) as vence from public.puntos_movimientos
           where not avisado_vence and not anulado and not bloqueado and restantes > 0 and disponible_en <= now()
             and vence_en > now() and vence_en <= now() + make_interval(days => public.pm_param('club_pts_aviso_vence_dias', 15)::int)
           group by perfil_id loop
    perform public.club_avisar(t.perfil_id, 'puntos', 'Tenés puntos por vencer',
      public.club_miles(t.pts) || ' puntos vencen el ' || to_char(t.vence at time zone 'America/Asuncion', 'DD/MM') || '. Usalos antes en tu próxima compra.',
      '/cuenta/club', null);
  end loop;
  update public.puntos_movimientos set avisado_vence = true
  where not avisado_vence and restantes > 0 and disponible_en <= now()
    and vence_en <= now() + make_interval(days => public.pm_param('club_pts_aviso_vence_dias', 15)::int);
end;
$$;
revoke execute on function public.club_procesar_puntos() from public, anon, authenticated;

select cron.schedule('pasamanos-club-puntos', '17 * * * *', 'select public.club_procesar_puntos()');

-- ── Nueva promo de una Tienda Club: aviso a socios que ya le compraron ──
create or replace function public.club_avisar_promo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v record;
  t record;
  v_txt text;
begin
  if new.estado <> 'activa' or (tg_op = 'UPDATE' and old.estado = 'activa') then return new; end if;
  if new.tipo = 'anticipado' or (new.desde is not null and new.desde > now()) or not public.club_tienda_activa(new.vendedor_id) then return new; end if;
  select alias, slug into v from public.vendedores where perfil_id = new.vendedor_id;
  v_txt := case new.tipo when 'pct' then new.valor || '% OFF' when 'monto' then 'Gs. ' || public.club_miles(new.valor) || ' OFF'
                         when 'cashback' then new.valor || '% en puntos' when 'envio_gratis' then 'envío gratis'
                         else 'beneficio en el envío' end;
  for t in select distinct c.comprador_id from public.pedidos p join public.compras c on c.id = p.compra_id
           join public.perfiles pf on pf.id = c.comprador_id
           where p.vendedor_id = new.vendedor_id and p.estado = 'entregado' and pf.club_socio limit 1000 loop
    perform public.club_avisar(t.comprador_id, 'promos', v.alias || ' tiene una promo para socios',
      new.nombre || ': ' || v_txt || '. Solo para socios del Club.', '/tienda/' || coalesce(v.slug, ''), null);
  end loop;
  return new;
end;
$$;
drop trigger if exists club_beneficios_avisar on public.club_beneficios;
create trigger club_beneficios_avisar
  after insert or update of estado on public.club_beneficios
  for each row execute function public.club_avisar_promo();

-- ── Admin: alertas de fraude (liberar o anular los puntos en revisión) ──
create or replace function public.admin_club_alerta(p_id uuid, p_accion text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.club_alertas;
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
  select * into a from public.club_alertas where id = p_id for update;
  if a.id is null or a.estado <> 'abierta' then raise exception 'Esa alerta ya está resuelta'; end if;
  if p_accion = 'liberar' then
    update public.puntos_movimientos set bloqueado = false where perfil_id = a.perfil_id and bloqueado;
  elsif p_accion = 'anular' then
    update public.puntos_movimientos set anulado = true, restantes = 0, bloqueado = false where perfil_id = a.perfil_id and bloqueado;
  elsif p_accion <> 'vista' then
    raise exception 'Acción no válida';
  end if;
  update public.club_alertas set estado = case p_accion when 'liberar' then 'liberada' when 'anular' then 'anulada' else 'vista' end,
    resuelto_por = auth.uid(), resuelto_en = now()
  where id = p_id;
  perform public.registrar_auditoria('club_alerta_' || p_accion, 'club_alertas', p_id::text);
end;
$$;
grant execute on function public.admin_club_alerta(uuid, text) to authenticated;

-- ── Liquidación: + puntos de invitaciones que paga la tienda ──
create or replace function public.liquidacion_detalle(p_pedido uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  p public.pedidos;
  v_lista bigint; v_venta bigint; v_multi bigint;
begin
  select * into p from public.pedidos where id = p_pedido;
  if p.id is null or not (p.vendedor_id = auth.uid() or public.es_admin()) then return null; end if;
  select coalesce(sum(coalesce(i.precio_lista_gs, i.precio_gs)), 0), coalesce(sum(i.precio_gs), 0),
         coalesce(sum(i.descuento_gs + coalesce(i.descuento_monto_gs, 0)), 0)
    into v_lista, v_venta, v_multi
  from public.pedido_items i where i.pedido_id = p.id;
  return jsonb_build_object(
    'precio_publicado', v_lista,
    'descuento_propio', v_lista - v_venta,
    'multiplica', v_multi,
    'club', coalesce(p.club_gs, 0),
    'cupon_tienda', coalesce(p.cupon_gs, 0),
    'vendiste', p.subtotal_gs,
    'comision_pct', p.comision_pct,
    'comision', p.comision_gs,
    'envio_club', coalesce(p.envio_tienda_gs, 0),
    'cashback', coalesce(p.cashback_pts, 0),
    'referidos', coalesce(p.referido_pts, 0),             -- puntos de tu campaña de invitaciones
    'para_vos', p.subtotal_gs - p.comision_gs - coalesce(p.envio_tienda_gs, 0) - coalesce(p.cashback_pts, 0) - coalesce(p.referido_pts, 0),
    'aporte_pasamanos', coalesce(p.aporte_pasamanos_gs, 0),
    'cupon_pasamanos', coalesce(p.cupon_pasamanos_gs, 0),
    'puntos', coalesce(p.puntos_gs, 0),
    'envio_cobrado', p.envio_gs);
end;
$$;
grant execute on function public.liquidacion_detalle(uuid) to authenticated;

-- ── Cada pedido sigue su camino (0046) + avisos, cupón de próxima compra, referidos y antifraude ──
create or replace function public.club_seguir_pedido()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_comprador uuid;
  v_pts int;
  v_alias text;
  v_lib timestamptz;
  t record;
  v_codigo text;
  v_cancel int;
begin
  if new.estado is not distinct from old.estado then return new; end if;
  select comprador_id into v_comprador from public.compras where id = new.compra_id;
  -- Puntos viejos de 0036 (los pagaba Pasamanos): siguen apagados
  if new.estado = 'entregado' and public.pm_param('pm_pts_activo', 0) <> 0 then
    v_pts := floor(greatest(0, new.subtotal_gs - new.aporte_pasamanos_gs - new.cupon_pasamanos_gs - new.puntos_gs) / 1000.0
                   * public.pm_param('pm_pts_por_mil', 1))::int;
    if v_pts > 0 then
      insert into public.puntos_movimientos (perfil_id, tipo, puntos, restantes, pedido_id, compra_id, vence_en, nota)
      values (v_comprador, 'gana', v_pts, v_pts, new.id, new.compra_id,
              now() + make_interval(months => public.pm_param('pm_pts_vence_meses', 12)::int), 'Compra entregada')
      on conflict do nothing;
    end if;
  end if;
  -- Cashback Club (0046): pendientes hasta 7 días después de la entrega confirmada; después vencen a los 180 días
  if new.estado = 'entregado' then
    v_lib := coalesce(new.entregado_en, now()) + make_interval(days => public.pm_param('club_pts_dias_pendiente', 7)::int);
    update public.puntos_movimientos
    set disponible_en = v_lib,
        vence_en = v_lib + make_interval(days => public.pm_param('club_pts_vence_dias', 180)::int)
    where pedido_id = new.id and tipo = 'gana' and origen in ('cashback', 'referido') and not anulado;
    select alias into v_alias from public.vendedores where perfil_id = new.vendedor_id;
    -- Avisos (0047): puntos ganados, al comprador y a quien lo invitó
    for t in select perfil_id, sum(puntos) as pts, bool_or(origen = 'referido') as ref from public.puntos_movimientos
             where pedido_id = new.id and tipo = 'gana' and origen in ('cashback', 'referido') and not anulado group by perfil_id loop
      perform public.club_avisar(t.perfil_id, 'puntos', 'Ganaste ' || public.club_miles(t.pts) || ' puntos',
        case when t.perfil_id = v_comprador then 'Por tu compra en ' || coalesce(v_alias, 'Pasamanos') else 'Tu invitada completó su compra' end
        || '. Los podés usar desde el ' || to_char(v_lib at time zone 'America/Asuncion', 'DD/MM') || '.', '/cuenta/club', new.id);
    end loop;
    -- Cupón para la próxima compra (0047): la tienda lo regala al entregar
    for t in select c.* from public.cupones c
             where c.vendedor_id = new.vendedor_id and c.plantilla and c.activo and (c.hasta is null or c.hasta > now())
               and (not c.solo_club or coalesce((select club_socio from public.perfiles where id = v_comprador), false))
               and new.subtotal_gs >= coalesce(c.emitir_desde_gs, 0)
             limit 1 loop
      v_codigo := 'GRACIAS-' || upper(substr(md5(random()::text || new.id::text), 1, 6));
      insert into public.cupones (codigo, descripcion, tipo, valor, minimo_gs, tope_gs, hasta, usos_max, por_persona, comprador_id,
                                  vendedor_id, financia, solo_club, origen, pedido_origen, activo)
      values (v_codigo, coalesce(nullif(t.descripcion, ''), 'Gracias por tu compra en ' || coalesce(v_alias, 'la tienda')), t.tipo, t.valor,
              t.minimo_gs, t.tope_gs, now() + make_interval(days => coalesce(t.dias_validez, 30)), 1, 1, v_comprador,
              new.vendedor_id, 'vendedor', t.solo_club, 'proxima', new.id, true)
      on conflict (pedido_origen) where pedido_origen is not null do nothing;
      if found then
        perform public.club_avisar(v_comprador, 'cupones', 'Tenés un cupón de ' || coalesce(v_alias, 'una tienda'),
          case when t.tipo = 'pct' then t.valor::int || '% OFF' else 'Gs. ' || public.club_miles(t.valor) || ' OFF' end
          || ' en tu próxima compra en ' || coalesce(v_alias, 'la tienda') || ' con el código ' || v_codigo || '.', '/cuenta/club', new.id);
      end if;
    end loop;
  elsif new.estado = 'cancelado' then
    update public.cupon_usos set estado = 'liberado' where pedido_id = new.id and estado = 'usado';
    -- Los puntos que generó se anulan; los que usó vuelven a su saldo de esa tienda
    update public.puntos_movimientos set anulado = true, restantes = 0
    where pedido_id = new.id and tipo = 'gana' and origen in ('cashback', 'referido');
    -- El referido vuelve a quedar pendiente: puede premiarse con otra compra
    update public.referidos set estado = 'pendiente', campana_id = null, pedido_id = null, puntos_total = 0, premiado_en = null
    where pedido_id = new.id and estado = 'premiado';
    -- Antifraude (0047): muchas cancelaciones seguidas → sus puntos quedan en revisión
    select count(*) into v_cancel from public.pedidos p join public.compras c on c.id = p.compra_id
    where c.comprador_id = v_comprador and p.estado = 'cancelado'
      and coalesce(p.estado_desde, p.creado_en) > now() - make_interval(days => public.pm_param('club_fraude_dias', 30)::int);
    if v_cancel >= public.pm_param('club_fraude_cancelaciones', 3)
       and not exists (select 1 from public.club_alertas a where a.perfil_id = v_comprador and a.tipo = 'cancelaciones' and a.estado = 'abierta') then
      update public.puntos_movimientos set bloqueado = true
      where perfil_id = v_comprador and restantes > 0 and not anulado;
      insert into public.club_alertas (perfil_id, tipo, detalle)
      values (v_comprador, 'cancelaciones', jsonb_build_object('cancelados', v_cancel, 'pedido_id', new.id));
      perform public.notificar_equipo('Puntos en revisión', 'Un comprador canceló ' || v_cancel || ' pedidos en '
        || public.pm_param('club_fraude_dias', 30) || ' días: sus puntos quedaron bloqueados hasta que lo revises.', '/admin/club', new.id, true);
    end if;
    if new.puntos_usados > 0 then
      insert into public.puntos_movimientos (perfil_id, tipo, puntos, restantes, pedido_id, compra_id, vendedor_id, disponible_en, vence_en, origen, nota)
      values (v_comprador, 'devuelve', new.puntos_usados, new.puntos_usados, new.id, new.compra_id, new.vendedor_id, now(),
              now() + make_interval(days => public.pm_param('club_pts_vence_dias', 180)::int), 'devolucion', 'Pedido cancelado');
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists pedidos_club_seguir on public.pedidos;
create trigger pedidos_club_seguir
  after update on public.pedidos
  for each row execute function public.club_seguir_pedido();
