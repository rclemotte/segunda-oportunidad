-- ─────────────────────────────────────────────────────────────
-- 0046 · Pasamanos Club, tanda 4: puntos nuevos (spec "Pasamanos Club", decisiones de Riccardo 2026-12-12)
--
-- 1 punto = Gs. 1. Los puntos son el cashback que da una Tienda Club a sus socios y los respalda esa
-- tienda: se descuentan de lo que cobra por la venta y Pasamanos los guarda hasta que el socio los usa.
--  · La tienda crea un beneficio "Puntos (cashback)": un % de la compra (hasta 20%), con compra mínima,
--    tope por pedido, presupuesto en puntos, fechas y usos por socio. No pasa por el admin.
--  · Los puntos ganados quedan PENDIENTES hasta 7 días después de la entrega confirmada; después están
--    DISPONIBLES y vencen a los 180 días. Si el pedido se cancela o se devuelve, se anulan.
--  · Se usan en el checkout: hasta el 10% de la compra en esa tienda, con al menos 5.000 puntos
--    disponibles y una compra de Gs. 100.000 o más. Solo en la tienda que los dio, salvo que el admin
--    abra el canje a toda la plataforma (interruptor apagado hasta el OK del contador).
--  · Los puntos viejos de 0036 (los pagaba Pasamanos) siguen apagados; si alguien tenía, valen igual.
--
-- Va después de 0045. Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

insert into public.ajustes (clave, valor) values
  ('club_pts_activo', 1),            -- puntos Club encendidos
  ('club_cashback_max_pct', 20),     -- tope del cashback que puede dar una tienda
  ('club_pts_canje_pct', 10),        -- máximo de la compra (por tienda) que se paga con puntos
  ('club_pts_min_canje', 5000),      -- puntos disponibles mínimos para usarlos
  ('club_pts_compra_min_gs', 100000),-- compra mínima (por tienda) para usar puntos
  ('club_pts_dias_pendiente', 7),    -- días después de la entrega confirmada hasta que se pueden usar
  ('club_pts_vence_dias', 180),      -- vencen a los 180 días de estar disponibles
  ('club_pts_canje_global', 0)       -- 1 = se usan en cualquier tienda (cuando lo apruebe el contador)
on conflict (clave) do nothing;

-- ── Movimientos: de qué tienda vienen, desde cuándo se pueden usar, anulados ──
alter table public.puntos_movimientos add column if not exists vendedor_id uuid references public.vendedores (perfil_id) on delete set null;
alter table public.puntos_movimientos add column if not exists disponible_en timestamptz;   -- null = pendiente (si es cashback)
alter table public.puntos_movimientos add column if not exists anulado boolean not null default false;
-- Los de antes (0036) ya estaban disponibles
update public.puntos_movimientos set disponible_en = creado_en where disponible_en is null and vendedor_id is null;
create index if not exists puntos_perfil_tienda on public.puntos_movimientos (perfil_id, vendedor_id) where restantes > 0;

alter table public.pedidos add column if not exists cashback_pts int not null default 0;     -- puntos que regaló la tienda
alter table public.pedidos add column if not exists cashback_beneficio_id uuid references public.club_beneficios (id) on delete set null;

-- ── Nuevo tipo de beneficio: cashback en puntos ──
alter table public.club_beneficios drop constraint if exists club_beneficios_tipo_check;
alter table public.club_beneficios add constraint club_beneficios_tipo_check
  check (tipo in ('pct', 'monto', 'envio_gratis', 'envio_fijo', 'envio_pct', 'anticipado', 'cashback'));
alter table public.club_beneficios drop constraint if exists club_beneficios_envio_check;
alter table public.club_beneficios add constraint club_beneficios_envio_check
  check ((tipo <> 'envio_pct' or valor <= 100) and (tipo <> 'anticipado' or valor between 1 and 168)
         and (tipo <> 'cashback' or valor <= 20));

-- ── Puntos disponibles (de una tienda, o de todas con null) ──
create or replace function public.club_puntos_disponibles(p_perfil uuid, p_vendedor uuid default null)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(restantes), 0)::int from public.puntos_movimientos
  where perfil_id = p_perfil and tipo in ('gana', 'devuelve', 'ajuste') and restantes > 0 and not anulado
    and (disponible_en is null and vendedor_id is null or disponible_en <= now())
    and (vence_en is null or vence_en > now())
    and (p_vendedor is null or vendedor_id = p_vendedor);
$$;
revoke execute on function public.club_puntos_disponibles(uuid, uuid) from public, anon, authenticated;

create or replace function public.saldo_puntos(p_perfil uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select public.club_puntos_disponibles(p_perfil, null);
$$;

-- Lo que ve el socio arriba de todo (misma forma que 0036)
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
                   where perfil_id = auth.uid() and restantes > 0 and not anulado and disponible_en <= now()
                     and vence_en > now() and vence_en <= now() + interval '30 days'), 0)::int,
         (select min(vence_en) from public.puntos_movimientos
          where perfil_id = auth.uid() and restantes > 0 and not anulado and disponible_en <= now() and vence_en > now()),
         public.pm_param('club_pts_activo', 1) <> 0;
$$;

-- Detalle para "Mi Club": disponibles y pendientes por tienda, y las reglas
create or replace function public.mis_puntos_detalle()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with m as (
    select pm.*, (pm.disponible_en is not null and pm.disponible_en <= now()) or (pm.disponible_en is null and pm.vendedor_id is null) as listo
    from public.puntos_movimientos pm
    where pm.perfil_id = auth.uid() and pm.tipo in ('gana', 'devuelve', 'ajuste') and pm.restantes > 0 and not pm.anulado
      and (pm.vence_en is null or pm.vence_en > now())
  )
  select jsonb_build_object(
    'disponibles', coalesce((select sum(restantes) from m where listo), 0),
    'pendientes', coalesce((select sum(restantes) from m where not listo), 0),
    'tiendas', coalesce((
      select jsonb_agg(x order by x ->> 'alias') from (
        select jsonb_build_object(
          'vendedor_id', m.vendedor_id,
          'alias', coalesce(v.alias, 'Pasamanos'),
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

-- ── Cashback de una tienda para un socio: el mejor beneficio que corre ──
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
  if p_comprador is null or p_vendedor is null or coalesce(p_base, 0) <= 0 then return; end if;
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

-- Cashback que da cada tienda (para la ficha, la tienda y el carrito)
create or replace function public.club_cashback_tiendas(p_vendedores uuid[])
returns table (vendedor_id uuid, nombre text, valor numeric, minimo_gs bigint, tope_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  select distinct on (b.vendedor_id) b.vendedor_id, b.nombre, b.valor, b.minimo_gs, b.tope_gs
  from public.club_beneficios b
  where b.vendedor_id = any (p_vendedores) and b.tipo = 'cashback' and public.club_beneficio_corre(b)
    and public.club_tienda_activa(b.vendedor_id) and public.pm_param('club_pts_activo', 1) <> 0
  order by b.vendedor_id, b.valor desc;
$$;
grant execute on function public.club_cashback_tiendas(uuid[]) to anon, authenticated;

-- El cashback no pasa por el admin
create or replace function public.club_necesita_aprobacion(p_tipo text, p_valor numeric, p_minimo bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case when p_tipo = 'pct' then p_valor > public.pm_param('club_aprobacion_pct', 40)
              when p_tipo = 'monto' then p_minimo <= 0 or p_valor * 100 > p_minimo * public.pm_param('club_aprobacion_pct', 40)
              else false end;
$$;

-- ── Guardar beneficio: acepta "cashback" ──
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
  v_metodos text[] := case when jsonb_typeof(p -> 'metodos') = 'array' and jsonb_array_length(p -> 'metodos') > 0
                           then array(select x from jsonb_array_elements_text(p -> 'metodos') x) end;
  v_deptos text[] := case when jsonb_typeof(p -> 'departamentos') = 'array' and jsonb_array_length(p -> 'departamentos') > 0
                          then array(select x from jsonb_array_elements_text(p -> 'departamentos') x) end;
  v_ciudades text[] := case when jsonb_typeof(p -> 'ciudades') = 'array'
                            then nullif(array(select trim(x) from jsonb_array_elements_text(p -> 'ciudades') x where trim(x) <> ''), '{}') end;
  v_envio boolean;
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
  if v_tipo not in ('pct', 'monto', 'envio_gratis', 'envio_fijo', 'envio_pct', 'anticipado', 'cashback') then raise exception 'Elegí el tipo de beneficio'; end if;
  v_envio := v_tipo like 'envio%';
  if v_tipo = 'envio_gratis' then v_valor := 100; end if;
  if v_valor is null or v_valor <= 0 then
    raise exception '%', case v_tipo when 'envio_fijo' then 'Poné cuánto paga el socio por el envío (para envío gratis elegí "Envío gratis")'
                                     when 'anticipado' then 'Poné cuántas horas dura el acceso anticipado'
                                     when 'cashback' then 'Poné el % de la compra que devolvés en puntos'
                                     else 'Poné el valor del descuento' end;
  end if;
  if v_envio then
    v_valor := round(v_valor);
    if v_tipo = 'envio_pct' and v_valor > 100 then raise exception 'El porcentaje del envío puede ser hasta 100%%'; end if;
    if v_tipo = 'envio_pct' and v_valor = 100 then v_tipo := 'envio_gratis'; end if;
    if v_metodos is not null and exists (select 1 from unnest(v_metodos) m where m not in (
         select codigo from public.tarifas_envio where not precio_variable and precio_gs > 0)) then
      raise exception 'Revisá las formas de entrega';
    end if;
    v_prendas := null; v_cats := null;
  elsif v_tipo = 'cashback' then
    v_valor := round(v_valor, 1);
    if v_valor > public.pm_param('club_cashback_max_pct', 20) then
      raise exception 'El cashback en puntos puede ser hasta %', public.pm_param('club_cashback_max_pct', 20) || '%';
    end if;
    v_prendas := null; v_cats := null; v_metodos := null; v_deptos := null; v_ciudades := null;
  elsif v_tipo = 'anticipado' then
    v_valor := round(v_valor);
    if v_valor < 1 or v_valor > 168 then raise exception 'El acceso anticipado puede durar de 1 a 168 horas (7 días)'; end if;
    v_minimo := 0; v_tope := null; v_metodos := null; v_deptos := null; v_ciudades := null;
  elsif v_tipo = 'pct' then
    v_metodos := null; v_deptos := null; v_ciudades := null;
    v_valor := round(v_valor, 1);
    if v_valor > public.pm_param('club_max_pct', 70) then raise exception 'El descuento Club puede ser hasta %', public.pm_param('club_max_pct', 70) || '%'; end if;
  else
    v_metodos := null; v_deptos := null; v_ciudades := null;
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
      metodos = v_metodos, departamentos = v_deptos, ciudades = v_ciudades,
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
                                        acumula_multiplica, acumula_individual, acumula_club, estado,
                                        metodos, departamentos, ciudades)
    values (v_uid, v_nombre, left(trim(coalesce(p ->> 'descripcion', '')), 300), v_tipo, v_valor, v_prendas, v_cats, v_minimo, v_tope,
            v_desde, v_hasta, v_usos, v_porc, v_pres,
            coalesce((p ->> 'acumula_multiplica')::boolean, true), coalesce((p ->> 'acumula_individual')::boolean, true),
            coalesce((p ->> 'acumula_club')::boolean, false), v_estado,
            v_metodos, v_deptos, v_ciudades)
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

-- ── beneficios_compra: el bloque de puntos ahora usa los puntos Club de cada tienda ──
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
      for r in select x.vendedor_id, x.b - x.cupon_gs as neto from _benef x order by x.b desc, x.vendedor_id loop
        v_pts_saldo := public.club_puntos_disponibles(p_comprador,
                         case when public.pm_param('club_pts_canje_global', 0) <> 0 then null else r.vendedor_id end)
                       - case when public.pm_param('club_pts_canje_global', 0) <> 0 then v_pts_monto else 0 end;
        if r.neto < public.pm_param('club_pts_compra_min_gs', 100000) then
          if v_msg_p = '' then v_msg_p := 'Los puntos se usan en compras desde Gs. ' || replace(to_char(public.pm_param('club_pts_compra_min_gs', 100000), 'FM999,999,999'), ',', '.') || ' por tienda'; end if;
        elsif v_pts_saldo < public.pm_param('club_pts_min_canje', 5000) then
          if v_msg_p = '' or v_msg_p like 'Los puntos se usan en compras%' then
            v_msg_p := case when public.pm_param('club_pts_canje_global', 0) <> 0 then 'Necesitás al menos ' || replace(to_char(public.pm_param('club_pts_min_canje', 5000), 'FM999,999,999'), ',', '.') || ' puntos para usarlos'
                            else 'Necesitás al menos ' || replace(to_char(public.pm_param('club_pts_min_canje', 5000), 'FM999,999,999'), ',', '.') || ' puntos de esta tienda para usarlos' end;
          end if;
        else
          v_pts := least(v_pts_saldo, floor(r.neto * public.pm_param('club_pts_canje_pct', 10) / 100))::int;
          if v_pts > 0 then
            update _benef set puntos_gs = v_pts where _benef.vendedor_id = r.vendedor_id;
            v_pts_monto := v_pts_monto + v_pts;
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
$$;
revoke execute on function public.beneficios_compra(uuid[], uuid, text, boolean) from public, anon, authenticated;

-- ── crear_compra: igual que 0044 + puntos por tienda (usa y gana) ──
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
      insert into public.puntos_movimientos (perfil_id, tipo, puntos, restantes, pedido_id, compra_id, vendedor_id, nota)
      values (v_uid, 'gana', v_cb_pts, v_cb_pts, v_pedido, v_compra, r.vendedor_id, 'Cashback Club');
    end if;

    -- Puntos usados en esta tienda: primero los que vencen antes
    if r.puntos > 0 then
      v_falta := r.puntos;
      for m in
        select id, restantes from public.puntos_movimientos
        where perfil_id = v_uid and tipo in ('gana', 'devuelve', 'ajuste') and restantes > 0 and not anulado
          and (disponible_en is null or disponible_en <= now()) and (vence_en is null or vence_en > now())
          and (public.pm_param('club_pts_canje_global', 0) <> 0 or vendedor_id = r.vendedor_id)
        order by vence_en nulls last, creado_en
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
$$;
grant execute on function public.crear_compra(uuid[], text, text, text, jsonb, text, text, boolean) to authenticated;

-- ── Checkout: puntos que usa y que gana, tienda por tienda ──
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
  with x as (
    select bc.*, coalesce(cb.puntos, 0) as gana, cb.pct as gana_pct
    from public.beneficios_compra(v_ids, auth.uid(), p_cupon, coalesce(p_usar_puntos, false)) bc
    left join lateral public.club_cashback(bc.vendedor_id, auth.uid(), bc.b - bc.dp - bc.cupon_pm_gs - bc.puntos_gs) cb on true
  )
  select jsonb_build_object(
    'bruto', sum(s), 'descuento_tiendas', sum(dv), 'aporte', sum(dp),
    'cupon_gs', sum(cupon_vend_gs + cupon_pm_gs), 'cupon_pasamanos_gs', sum(cupon_pm_gs),
    'puntos_gs', sum(puntos_gs), 'puntos', sum(puntos),
    'neto', sum(b - dp - cupon_pm_gs - puntos_gs),
    'cupon_msg', max(cupon_msg), 'puntos_msg', max(puntos_msg),
    'saldo_puntos', public.saldo_puntos(auth.uid()),
    'gana_puntos', sum(gana),
    'tiendas', jsonb_agg(jsonb_build_object('vendedor_id', vendedor_id,
                                            'alias', (select alias from public.vendedores where perfil_id = x.vendedor_id),
                                            'cupon_gs', cupon_vend_gs + cupon_pm_gs, 'puntos_gs', puntos_gs, 'aporte', dp,
                                            'gana_puntos', gana, 'gana_pct', gana_pct)))
  into v
  from x;
  return v;
end;
$$;
grant execute on function public.cotizar_checkout(uuid[], text, boolean) to authenticated;

-- ── Aprobar pago: el cashback se descuenta de lo que cobra la tienda (Pasamanos lo guarda) ──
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

  -- Lo que le corresponde al vendedor queda retenido hasta la entrega
  insert into public.movimientos (vendedor_id, pedido_id, tipo, monto_gs, estado)
  select p.vendedor_id, p.id, 'venta',
         p.subtotal_gs - p.comision_gs - coalesce(p.envio_tienda_gs, 0) - coalesce(p.cashback_pts, 0), 'retenido'
  from public.pedidos p where p.compra_id = p_compra;

  perform public.registrar_auditoria('aprobar_pago', 'compras', p_compra::text);
end;
$$;

-- ── Liquidación desglosada (0045) + puntos que regaló la tienda ──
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
    'cashback', coalesce(p.cashback_pts, 0),             -- puntos que regalaste (1 punto = Gs. 1)
    'para_vos', p.subtotal_gs - p.comision_gs - coalesce(p.envio_tienda_gs, 0) - coalesce(p.cashback_pts, 0),
    'aporte_pasamanos', coalesce(p.aporte_pasamanos_gs, 0),
    'cupon_pasamanos', coalesce(p.cupon_pasamanos_gs, 0),
    'puntos', coalesce(p.puntos_gs, 0),
    'envio_cobrado', p.envio_gs);
end;
$$;
grant execute on function public.liquidacion_detalle(uuid) to authenticated;

-- ── Interruptores de puntos del admin: encendidos y canje en toda la plataforma ──
create or replace function public.admin_club_puntos_interruptor(p_clave text, p_activo boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin puede cambiar esto'; end if;
  if p_clave not in ('club_pts_activo', 'club_pts_canje_global') then raise exception 'Parámetro no válido'; end if;
  insert into public.ajustes (clave, valor) values (p_clave, case when p_activo then 1 else 0 end)
  on conflict (clave) do update set valor = excluded.valor;
  perform public.registrar_auditoria('club_puntos_' || p_clave, 'ajustes', case when p_activo then 'si' else 'no' end);
end;
$$;
grant execute on function public.admin_club_puntos_interruptor(text, boolean) to authenticated;

-- ── Puntos para el admin: emitidos, pendientes, disponibles, usados, vencidos, anulados ──
create or replace function public.admin_puntos_resumen()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when public.es_admin() then jsonb_build_object(
    'emitidos', coalesce((select sum(puntos) from public.puntos_movimientos where tipo = 'gana' and vendedor_id is not null and not anulado), 0),
    'pendientes', coalesce((select sum(restantes) from public.puntos_movimientos
                            where vendedor_id is not null and not anulado and restantes > 0 and (disponible_en is null or disponible_en > now())), 0),
    'disponibles', coalesce((select sum(restantes) from public.puntos_movimientos
                             where not anulado and restantes > 0 and disponible_en <= now() and (vence_en is null or vence_en > now())), 0),
    'usados', coalesce((select -sum(puntos) from public.puntos_movimientos where tipo = 'usa'), 0)
              - coalesce((select sum(puntos) from public.puntos_movimientos where tipo = 'devuelve'), 0),
    'vencidos', coalesce((select sum(restantes) from public.puntos_movimientos
                          where not anulado and restantes > 0 and vence_en <= now()), 0),
    'anulados', coalesce((select sum(puntos) from public.puntos_movimientos where tipo = 'gana' and anulado), 0),
    'canje_global', public.pm_param('club_pts_canje_global', 0) <> 0,
    'activo', public.pm_param('club_pts_activo', 1) <> 0,
    'tiendas', coalesce((
      select jsonb_agg(t order by (t ->> 'emitidos')::bigint desc) from (
        select jsonb_build_object('vendedor_id', m.vendedor_id, 'alias', v.alias,
                 'emitidos', coalesce(sum(m.puntos) filter (where m.tipo = 'gana' and not m.anulado), 0),
                 'sin_usar', coalesce(sum(m.restantes) filter (where not m.anulado and (m.vence_en is null or m.vence_en > now())), 0),
                 'usados_aqui', coalesce((select -sum(u.puntos) from public.puntos_movimientos u where u.tipo in ('usa', 'devuelve') and u.vendedor_id = m.vendedor_id), 0)) as t
        from public.puntos_movimientos m join public.vendedores v on v.perfil_id = m.vendedor_id
        where m.tipo in ('gana', 'devuelve')
        group by m.vendedor_id, v.alias
        limit 50) z), '[]'::jsonb)) end;
$$;
grant execute on function public.admin_puntos_resumen() to authenticated;

-- ── Cada pedido sigue su camino: puntos pendientes → disponibles; cancelado/devuelto → se anulan ──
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
    update public.puntos_movimientos
    set disponible_en = coalesce(new.entregado_en, now()) + make_interval(days => public.pm_param('club_pts_dias_pendiente', 7)::int),
        vence_en = coalesce(new.entregado_en, now()) + make_interval(days => (public.pm_param('club_pts_dias_pendiente', 7)
                                                                              + public.pm_param('club_pts_vence_dias', 180))::int)
    where pedido_id = new.id and tipo = 'gana' and vendedor_id is not null and not anulado;
  elsif new.estado = 'cancelado' then
    update public.cupon_usos set estado = 'liberado' where pedido_id = new.id and estado = 'usado';
    -- Los puntos que generó se anulan; los que usó vuelven a su saldo de esa tienda
    update public.puntos_movimientos set anulado = true, restantes = 0
    where pedido_id = new.id and tipo = 'gana' and vendedor_id is not null;
    if new.puntos_usados > 0 then
      insert into public.puntos_movimientos (perfil_id, tipo, puntos, restantes, pedido_id, compra_id, vendedor_id, disponible_en, vence_en, nota)
      values (v_comprador, 'devuelve', new.puntos_usados, new.puntos_usados, new.id, new.compra_id, new.vendedor_id, now(),
              now() + make_interval(days => public.pm_param('club_pts_vence_dias', 180)::int), 'Pedido cancelado');
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists pedidos_club_seguir on public.pedidos;
create trigger pedidos_club_seguir
  after update on public.pedidos
  for each row execute function public.club_seguir_pedido();
