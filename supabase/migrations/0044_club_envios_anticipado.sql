-- ─────────────────────────────────────────────────────────────
-- 0044 · Pasamanos Club, tanda 2 (spec "Pasamanos Club", decisiones de Riccardo 2026-12-12)
--
-- 1) Envío para socios que paga la tienda: envío gratis, envío a precio fijo o un % del envío.
--    Se puede limitar por compra mínima, forma de entrega, departamento o ciudad, fechas, usos,
--    veces por comprador, tope y presupuesto. Solo en entregas con tarifa fija (no Bolt/Uber).
--    El comprador paga menos de envío; la transportadora cobra lo mismo de siempre y la diferencia
--    se descuenta de lo que cobra la tienda (pedidos.envio_tienda_gs) al aprobarse el pago.
-- 2) Acceso anticipado: durante X horas, las prendas nuevas (o las elegidas) solo las pueden
--    comprar los socios del Club. Los demás las ven con el aviso y la hora en que se liberan.
-- 3) Lo anterior no pasa por el admin (no es un descuento sobre el precio) y no activa aportes de Pasamanos.
--
-- Va después de 0043. Ejecutar en Supabase: SQL Editor > New query > "Run". Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

select set_config('app.sistema', 'si', false);

-- ── Tipos nuevos de beneficio Club ────────────────────────────
--   envio_gratis (valor 100) · envio_fijo (valor = lo que paga el socio) · envio_pct (valor = % del envío que paga la tienda)
--   anticipado (valor = horas de exclusividad)
alter table public.club_beneficios drop constraint if exists club_beneficios_tipo_check;
alter table public.club_beneficios add constraint club_beneficios_tipo_check
  check (tipo in ('pct', 'monto', 'envio_gratis', 'envio_fijo', 'envio_pct', 'anticipado'));
alter table public.club_beneficios drop constraint if exists club_beneficios_envio_check;
alter table public.club_beneficios add constraint club_beneficios_envio_check
  check ((tipo <> 'envio_pct' or valor <= 100) and (tipo <> 'anticipado' or valor between 1 and 168));
alter table public.club_beneficios add column if not exists metodos text[];        -- formas de entrega (null = todas las de tarifa fija)
alter table public.club_beneficios add column if not exists departamentos text[];  -- null = todo el país
alter table public.club_beneficios add column if not exists ciudades text[];       -- null = todas (se comparan sin mayúsculas)

alter table public.pedidos add column if not exists envio_tienda_gs bigint not null default 0;  -- parte del envío que paga la tienda
alter table public.pedidos add column if not exists envio_beneficio_id uuid references public.club_beneficios (id) on delete set null;

-- Solo los descuentos sobre el precio pasan por el admin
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

-- ── El cálculo del descuento Club solo mira descuentos sobre el precio ──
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
    where cb.vendedor_id = p_vendedor and cb.tipo in ('pct', 'monto') and public.club_beneficio_corre(cb)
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
      and cb.tipo in ('pct', 'monto')
      and public.club_tienda_activa(p_vendedor)
      and public.club_beneficio_corre(cb)
      and (cb.prendas is null or p_prenda = any (cb.prendas))
      and (cb.categorias is null or p_categoria = any (cb.categorias))
    order by (cb.tipo = 'pct') desc, cb.valor desc, cb.minimo_gs
    limit 1
  ) b on true;
$$;
grant execute on function public.club_prenda(uuid, uuid, text) to anon, authenticated;

-- ── Envío que paga la tienda ──────────────────────────────────
-- El mejor beneficio de envío de una tienda para un socio, con la forma de entrega, destino y monto (B) de su pedido
create or replace function public.club_envio_bonif(p_vendedor uuid, p_comprador uuid, p_tarifa text, p_base bigint,
                                                   p_ciudad text, p_departamento text)
returns table (beneficio_id uuid, nombre text, tarifa_gs bigint, bonificado_gs bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  t public.tarifas_envio%rowtype;
  cb record;
  v_bon bigint;
  v_usado bigint;
  v_mejor uuid;
  v_nombre text;
  v_max bigint := 0;
begin
  if p_comprador is null or p_vendedor is null then return; end if;
  if not coalesce((select pf.club_socio from public.perfiles pf where pf.id = p_comprador), false) then return; end if;
  if not public.club_tienda_activa(p_vendedor) then return; end if;
  select * into t from public.tarifas_envio where codigo = p_tarifa and activo;
  if t.codigo is null or t.precio_variable or coalesce(t.precio_gs, 0) <= 0 then return; end if;

  for cb in
    select b.* from public.club_beneficios b
    where b.vendedor_id = p_vendedor and b.tipo in ('envio_gratis', 'envio_fijo', 'envio_pct')
      and public.club_beneficio_corre(b)
      and coalesce(p_base, 0) > 0 and coalesce(p_base, 0) >= b.minimo_gs
      and (b.metodos is null or p_tarifa = any (b.metodos))
      and (b.departamentos is null or coalesce(p_departamento, '') = any (b.departamentos))
      and (b.ciudades is null or lower(trim(coalesce(p_ciudad, ''))) in (select lower(trim(c)) from unnest(b.ciudades) c))
      and (b.por_comprador is null
           or (select count(*) from public.club_beneficio_usos u
               where u.beneficio_id = b.id and u.comprador_id = p_comprador and u.estado = 'usado') < b.por_comprador)
  loop
    v_bon := case cb.tipo when 'envio_gratis' then t.precio_gs
                          when 'envio_fijo' then greatest(t.precio_gs - cb.valor::bigint, 0)
                          else round(t.precio_gs * cb.valor / 100) end;
    if cb.tope_gs is not null then v_bon := least(v_bon, cb.tope_gs); end if;
    if cb.presupuesto_gs is not null then
      select coalesce(sum(u.monto_gs), 0) into v_usado from public.club_beneficio_usos u where u.beneficio_id = cb.id and u.estado = 'usado';
      v_bon := least(v_bon, greatest(cb.presupuesto_gs - v_usado, 0));
    end if;
    if v_bon > v_max then
      v_max := v_bon; v_mejor := cb.id; v_nombre := cb.nombre;
    end if;
  end loop;
  if v_max > 0 then
    beneficio_id := v_mejor; nombre := v_nombre; tarifa_gs := t.precio_gs; bonificado_gs := v_max;
    return next;
  end if;
end;
$$;
revoke execute on function public.club_envio_bonif(uuid, uuid, text, bigint, text, text) from public, anon, authenticated;

-- Envío del checkout, tienda por tienda (mismo cálculo que crear_compra)
create or replace function public.envio_checkout(p_prendas uuid[], p_tarifa text, p_ciudad text, p_departamento text, p_cupon text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
  t public.tarifas_envio%rowtype;
  v jsonb := '[]'::jsonb;
  v_total bigint := 0;
  v_bon_total bigint := 0;
  r record;
  e record;
begin
  select * into t from public.tarifas_envio where codigo = p_tarifa and activo;
  if t.codigo is null then return jsonb_build_object('envio', 0, 'bonificado', 0, 'tiendas', '[]'::jsonb); end if;
  v_ids := array(select p.id from public.prendas p
                 where p.id = any (p_prendas) and p.estado = 'activa' and p.stock > 0
                   and not public.publicacion_vencida(p.vendedor_id, p.publicada_en)
                   and not public.vendedor_suspendido(p.vendedor_id));
  if cardinality(v_ids) = 0 then return jsonb_build_object('envio', 0, 'bonificado', 0, 'tiendas', '[]'::jsonb); end if;
  for r in select * from public.beneficios_compra(v_ids, auth.uid(), p_cupon, false) loop
    select * into e from public.club_envio_bonif(r.vendedor_id, auth.uid(), p_tarifa, r.b - r.cupon_vend_gs, p_ciudad, p_departamento);
    v_total := v_total + coalesce(t.precio_gs, 0) - coalesce(e.bonificado_gs, 0);
    v_bon_total := v_bon_total + coalesce(e.bonificado_gs, 0);
    v := v || jsonb_build_object('vendedor_id', r.vendedor_id,
                                 'alias', (select alias from public.vendedores where perfil_id = r.vendedor_id),
                                 'tarifa', coalesce(t.precio_gs, 0), 'bonificado', coalesce(e.bonificado_gs, 0),
                                 'beneficio', e.nombre);
  end loop;
  return jsonb_build_object('envio', v_total, 'bonificado', v_bon_total, 'tiendas', v);
end;
$$;
grant execute on function public.envio_checkout(uuid[], text, text, text, text) to authenticated;

-- Beneficios de envío de las tiendas del carrito (para avisar "te falta X para envío gratis")
create or replace function public.club_envio_tiendas(p_vendedores uuid[])
returns table (vendedor_id uuid, nombre text, tipo text, valor numeric, minimo_gs bigint,
               metodos text[], departamentos text[], ciudades text[])
language sql
stable
security definer
set search_path = public
as $$
  select b.vendedor_id, b.nombre, b.tipo, b.valor, b.minimo_gs, b.metodos, b.departamentos, b.ciudades
  from public.club_beneficios b
  where b.vendedor_id = any (p_vendedores)
    and b.tipo in ('envio_gratis', 'envio_fijo', 'envio_pct')
    and public.club_tienda_activa(b.vendedor_id)
    and public.club_beneficio_corre(b)
  order by b.vendedor_id, b.minimo_gs;
$$;
grant execute on function public.club_envio_tiendas(uuid[]) to anon, authenticated;

-- ── Acceso anticipado ─────────────────────────────────────────
-- Hasta cuándo una prenda es solo para socios (null = libre).
--   Toda la tienda/categorías: las prendas publicadas desde que empieza el beneficio, durante X horas desde su publicación.
--   Productos elegidos: X horas desde que empieza el beneficio.
create or replace function public.club_anticipado_hasta(p_prenda uuid)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select max(h.hasta) from (
    select case when cb.prendas is null then p.creado_en else greatest(coalesce(cb.desde, cb.creado_en), cb.creado_en) end
           + make_interval(hours => cb.valor::int) as hasta
    from public.prendas p
    join public.club_beneficios cb on cb.vendedor_id = p.vendedor_id and cb.tipo = 'anticipado'
    where p.id = p_prenda
      and public.club_beneficio_corre(cb)
      and public.club_tienda_activa(p.vendedor_id)
      and (cb.prendas is null or p.id = any (cb.prendas))
      and (cb.categorias is null or p.categoria = any (cb.categorias))
      and (cb.prendas is not null or p.creado_en >= coalesce(cb.desde, cb.creado_en))
  ) h
  where h.hasta > now();
$$;
grant execute on function public.club_anticipado_hasta(uuid) to anon, authenticated;

-- Tiendas Club con sus beneficios (ahora con los de envío y acceso anticipado)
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
                    'acumula_multiplica', cb.acumula_multiplica,
                    'metodos', cb.metodos, 'departamentos', cb.departamentos, 'ciudades', cb.ciudades)
                  order by (cb.tipo = 'pct') desc, (cb.tipo = 'monto') desc, cb.tipo, cb.valor desc)
           from public.club_beneficios cb
           where cb.vendedor_id = v.perfil_id and public.club_beneficio_corre(cb)), '[]'::jsonb)
  from public.vendedores v
  where public.club_tienda_activa(v.perfil_id)
    and (p_vendedor is null or v.perfil_id = p_vendedor)
  order by v.club_destacada desc, v.alias
  limit 200;
$$;
grant execute on function public.club_tiendas_detalle(uuid) to anon, authenticated;

-- Para cambiar un beneficio: ahora también de envío y acceso anticipado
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
  if v_tipo not in ('pct', 'monto', 'envio_gratis', 'envio_fijo', 'envio_pct', 'anticipado') then raise exception 'Elegí el tipo de beneficio'; end if;
  v_envio := v_tipo like 'envio%';
  if v_tipo = 'envio_gratis' then v_valor := 100; end if;
  if v_valor is null or v_valor <= 0 then
    raise exception '%', case v_tipo when 'envio_fijo' then 'Poné cuánto paga el socio por el envío (para envío gratis elegí "Envío gratis")'
                                     when 'anticipado' then 'Poné cuántas horas dura el acceso anticipado'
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

-- Catálogo: igual que 0043 + hasta cuándo la prenda es solo para socios (al final)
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
  cl.club_minimo_gs,
  public.club_anticipado_hasta(p.id) as club_anticipado_hasta
from public.prendas p
join public.vendedores v on v.perfil_id = p.vendedor_id
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en)
left join lateral public.campana_prenda(p.id) cp on true
left join lateral public.club_prenda(p.id, p.vendedor_id, p.categoria) cl on true;

grant select on public.catalogo to anon, authenticated;

-- ── Al aprobar el pago, la tienda cobra lo suyo menos la parte del envío que regala ──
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
  select p.vendedor_id, p.id, 'venta', p.subtotal_gs - p.comision_gs - coalesce(p.envio_tienda_gs, 0), 'retenido'
  from public.pedidos p where p.compra_id = p_compra;

  perform public.registrar_auditoria('aprobar_pago', 'compras', p_compra::text);
end;
$$;

-- ── Números del Club (+ envíos que pagaron las tiendas) ───────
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
    'pedidos_club', (select count(*) from public.pedidos p where (p.club_gs > 0 or p.envio_tienda_gs > 0) and p.estado <> 'cancelado'),
    'ventas_club_gs', (select coalesce(sum(p.subtotal_gs), 0) from public.pedidos p where (p.club_gs > 0 or p.envio_tienda_gs > 0) and p.estado <> 'cancelado'),
    'descuento_club_gs', (select coalesce(sum(p.club_gs), 0) from public.pedidos p where p.club_gs > 0 and p.estado <> 'cancelado'),
    'envio_club_gs', (select coalesce(sum(p.envio_tienda_gs), 0) from public.pedidos p where p.envio_tienda_gs > 0 and p.estado <> 'cancelado'),
    'aporte_pasamanos_club_gs', 0) end;
$$;
grant execute on function public.admin_club_resumen() to authenticated;

-- ── crear_compra: igual que 0036 + acceso anticipado + envío que paga la tienda ──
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

    insert into public.pedidos (compra_id, vendedor_id, subtotal_gs, descuento_gs, envio_gs, comision_gs, metodo_envio,
                                ciudad_destino, departamento_destino, aporte_pasamanos_gs, comision_pct, margen_gs, descuento_monto_gs,
                                club_gs, cupon_id, cupon_gs, cupon_pasamanos_gs, puntos_gs, puntos_usados,
                                envio_tienda_gs, envio_beneficio_id)
    values (v_compra, r.vendedor_id, v_neto, v_desc, v_tarifa.precio_gs, v_comision,
            p_metodo_envio, coalesce(p_direccion ->> 'ciudad', ''), v_depto, v_dp, v_com,
            round(v_comision / (1 + public.pm_param('pm_iva_pct', 10) / 100)
                  - (v_neto - v_dp - r.cupon_pm_gs - r.puntos_gs) * public.pm_param('pm_procesamiento_pct', 0) / 100
                  - v_dp - r.cupon_pm_gs - r.puntos_gs - public.pm_param('pm_costos_gs', 2500)),
            v_monto, v_club, r.cupon_id, r.cupon_vend_gs, r.cupon_pm_gs, r.puntos_gs, r.puntos,
            v_bonif, case when v_bonif > 0 then v_benv end)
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

grant execute on function public.crear_compra(uuid[], text, text, text, jsonb, text, text, boolean) to authenticated;

select set_config('app.sistema', '', false);
