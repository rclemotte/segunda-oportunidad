-- Pasamanos Ads · tanda 4: medición, antifraude y estadísticas
-- Requiere 0063–0065.
-- · Impresiones y clics se guardan SOLO como totales por campaña, pieza y día (ads_metricas_dia).
-- · Para filtrar repeticiones y clics inválidos se usa un identificador anónimo del navegador (cookie al azar),
--   que llega ya convertido en hash y se borra a las 48 h (ads_actividad). No se guarda IP, usuario ni dispositivo.
-- · Clic inválido: el mismo navegador repite el clic en el mismo anuncio dentro de la ventana, supera el máximo
--   de clics por hora, es el propio anunciante o es un robot conocido. Se cuenta aparte y nunca se cobra.

insert into public.ajustes (clave, valor) values
  ('ads_clic_repetido_horas', 24),   -- el mismo anuncio, mismo navegador: un clic válido cada tantas horas
  ('ads_clics_max_hora', 20),        -- más clics por hora desde un navegador = inválidos
  ('ads_impresion_repetida_min', 30) -- la misma persona viendo el mismo anuncio: cuenta una impresión cada tantos minutos
on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Totales por día (lo único que queda guardado)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.ads_metricas_dia (
  campana_id uuid not null references public.ads_campanas (id) on delete cascade,
  pieza_id uuid not null references public.ads_piezas (id) on delete cascade,
  dia date not null,
  impresiones int not null default 0,
  clics int not null default 0,              -- válidos
  clics_invalidos int not null default 0,    -- filtrados por el antifraude
  primary key (campana_id, pieza_id, dia)
);
create index if not exists ads_metricas_dia_dia_idx on public.ads_metricas_dia (dia);

-- ¿La campaña es del usuario actual? (para leer sus números)
create or replace function public.ads_es_mia(p_campana uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.ads_campanas c join public.ads_anunciantes a on a.id = c.anunciante_id
                 where c.id = p_campana and a.perfil_id = auth.uid());
$$;
revoke all on function public.ads_es_mia(uuid) from public;
grant execute on function public.ads_es_mia(uuid) to authenticated;

alter table public.ads_metricas_dia enable row level security;
drop policy if exists ads_metricas_ver on public.ads_metricas_dia;
create policy ads_metricas_ver on public.ads_metricas_dia for select
  using (public.es_admin() or public.ads_es_mia(campana_id));
grant select on public.ads_metricas_dia to authenticated;

-- Actividad reciente para el antifraude: hash anónimo, sin datos personales, se borra a las 48 h
create table if not exists public.ads_actividad (
  id bigint generated always as identity primary key,
  visitante text not null check (char_length(visitante) between 16 and 128),
  pieza_id uuid not null,
  tipo text not null check (tipo in ('impresion', 'clic')),
  valido boolean not null default true,
  creado_en timestamptz not null default now()
);
create index if not exists ads_actividad_visitante_idx on public.ads_actividad (visitante, tipo, creado_en desc);
create index if not exists ads_actividad_creado_idx on public.ads_actividad (creado_en);
alter table public.ads_actividad enable row level security;
-- Sin políticas: solo la leen las funciones de abajo
revoke all on public.ads_actividad from anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- Registrar impresiones (lote de piezas mostradas en una página)
-- ─────────────────────────────────────────────────────────────
create or replace function public.ads_registrar_impresiones(p_piezas uuid[], p_visitante text, p_robot boolean default false)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_min int := greatest(public.ads_param('ads_impresion_repetida_min', 30)::int, 0);
  v_uid uuid := auth.uid();
  v_n int := 0;
  r record;
begin
  if p_robot or p_visitante is null or char_length(p_visitante) not between 16 and 128 then return 0; end if;
  if coalesce(array_length(p_piezas, 1), 0) = 0 then return 0; end if;
  -- Un navegador que manda cientos de impresiones por hora no cuenta
  if (select count(*) from public.ads_actividad where visitante = p_visitante and tipo = 'impresion' and creado_en > now() - interval '1 hour') > 300 then
    return 0;
  end if;
  for r in
    select distinct pz.id as pieza_id, c.id as campana_id, a.perfil_id
    from unnest(p_piezas[1:24]) u(id)
    join public.ads_piezas pz on pz.id = u.id
    join public.ads_campanas c on c.id = pz.campana_id and c.estado = 'activa' and now() >= c.inicio and now() < c.fin
    join public.ads_anunciantes a on a.id = c.anunciante_id
  loop
    -- El anunciante viendo su propio anuncio no suma
    continue when v_uid is not null and v_uid = r.perfil_id;
    continue when exists (select 1 from public.ads_actividad x where x.visitante = p_visitante and x.pieza_id = r.pieza_id
      and x.tipo = 'impresion' and x.creado_en > now() - make_interval(mins => v_min));
    insert into public.ads_actividad (visitante, pieza_id, tipo) values (p_visitante, r.pieza_id, 'impresion');
    insert into public.ads_metricas_dia (campana_id, pieza_id, dia, impresiones) values (r.campana_id, r.pieza_id, public.ads_hoy(), 1)
    on conflict (campana_id, pieza_id, dia) do update set impresiones = ads_metricas_dia.impresiones + 1;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Registrar un clic y devolver a dónde ir
-- ─────────────────────────────────────────────────────────────
create or replace function public.ads_clic(p_pieza uuid, p_visitante text, p_robot boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  pz public.ads_piezas;
  c public.ads_campanas;
  v_perfil uuid;
  v_destino text;
  v_horas int := greatest(public.ads_param('ads_clic_repetido_horas', 24)::int, 0);
  v_max int := greatest(public.ads_param('ads_clics_max_hora', 20)::int, 1);
  v_valido boolean := true;
  v_motivo text := null;
  v_uid uuid := auth.uid();
begin
  select * into pz from public.ads_piezas where id = p_pieza;
  if not found then return jsonb_build_object('destino', null); end if;
  select * into c from public.ads_campanas where id = pz.campana_id;
  select perfil_id into v_perfil from public.ads_anunciantes where id = c.anunciante_id;

  -- Destino: siempre una página de Pasamanos o un https:// aprobado
  v_destino := case
    when pz.prenda_id is not null then '/prenda/' || pz.prenda_id
    when pz.lote_id is not null then '/mayoristas/lotes/' || pz.lote_id
    when pz.proveedor_id is not null then '/mayoristas/lotes?proveedor=' || pz.proveedor_id
    when pz.vendedor_id is not null then coalesce(nullif(pz.enlace, ''), '/tienda/' || (select slug from public.vendedores where perfil_id = pz.vendedor_id))
    when pz.enlace ~* '^(https://|/)' then pz.enlace
    else '/'
  end;

  -- Fuera de fecha o sin estar activa: se lleva igual, pero no se cuenta
  if c.estado <> 'activa' or now() < c.inicio or now() >= c.fin then
    return jsonb_build_object('destino', v_destino, 'contado', false);
  end if;
  if p_robot then
    return jsonb_build_object('destino', v_destino, 'contado', false, 'motivo', 'robot');
  end if;

  if p_visitante is null or char_length(p_visitante) not between 16 and 128 then
    v_valido := false; v_motivo := 'sin_identificador';
  elsif v_uid is not null and v_uid = v_perfil then
    v_valido := false; v_motivo := 'propio';
  elsif exists (select 1 from public.ads_actividad x where x.visitante = p_visitante and x.pieza_id = pz.id and x.tipo = 'clic'
      and x.valido and x.creado_en > now() - make_interval(hours => v_horas)) then
    v_valido := false; v_motivo := 'repetido';
  elsif (select count(*) from public.ads_actividad x where x.visitante = p_visitante and x.tipo = 'clic'
      and x.creado_en > now() - interval '1 hour') >= v_max then
    v_valido := false; v_motivo := 'rafaga';
  elsif (select count(*) from public.ads_actividad x where x.pieza_id = pz.id and x.tipo = 'clic'
      and x.creado_en > now() - interval '1 minute') >= 30 then
    -- Pico anormal sobre un mismo anuncio (muchos "navegadores" distintos en un minuto)
    v_valido := false; v_motivo := 'pico';
  end if;

  if p_visitante is not null and char_length(p_visitante) between 16 and 128 then
    insert into public.ads_actividad (visitante, pieza_id, tipo, valido) values (p_visitante, pz.id, 'clic', v_valido);
  end if;
  insert into public.ads_metricas_dia (campana_id, pieza_id, dia, clics, clics_invalidos)
  values (c.id, pz.id, public.ads_hoy(), case when v_valido then 1 else 0 end, case when v_valido then 0 else 1 end)
  on conflict (campana_id, pieza_id, dia) do update set
    clics = ads_metricas_dia.clics + excluded.clics,
    clics_invalidos = ads_metricas_dia.clics_invalidos + excluded.clics_invalidos;

  return jsonb_build_object('destino', v_destino, 'contado', true, 'valido', v_valido, 'motivo', v_motivo);
end;
$$;

revoke all on function public.ads_registrar_impresiones(uuid[], text, boolean) from public;
revoke all on function public.ads_clic(uuid, text, boolean) from public;
grant execute on function public.ads_registrar_impresiones(uuid[], text, boolean) to anon, authenticated;
grant execute on function public.ads_clic(uuid, text, boolean) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- Estadísticas de una campaña (anunciante dueño o admin): solo totales
-- ─────────────────────────────────────────────────────────────
create or replace function public.ads_estadisticas(p_campana uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c public.ads_campanas;
  v_tot record;
  v_dias jsonb;
  v_piezas jsonb;
  v_ventas int := 0;
  v_ventas_gs bigint := 0;
begin
  select * into c from public.ads_campanas where id = p_campana;
  if not found then raise exception 'Campaña no encontrada'; end if;
  if not (public.es_admin() or public.ads_es_mia(p_campana)) then raise exception 'No es tu campaña'; end if;

  select coalesce(sum(impresiones), 0) as imp, coalesce(sum(clics), 0) as cli, coalesce(sum(clics_invalidos), 0) as inv
  into v_tot from public.ads_metricas_dia where campana_id = p_campana;

  select coalesce(jsonb_agg(jsonb_build_object('dia', g.dia, 'impresiones', coalesce(m.imp, 0), 'clics', coalesce(m.cli, 0),
      'clics_invalidos', coalesce(m.inv, 0)) order by g.dia), '[]'::jsonb)
  into v_dias
  from generate_series(c.desde, least(c.hasta, greatest(public.ads_hoy(), c.desde)), interval '1 day') g(dia)
  left join (select dia, sum(impresiones) imp, sum(clics) cli, sum(clics_invalidos) inv
             from public.ads_metricas_dia where campana_id = p_campana group by dia) m on m.dia = g.dia::date;

  select coalesce(jsonb_agg(jsonb_build_object('pieza_id', pz.id, 'prenda_id', pz.prenda_id,
      'titulo', coalesce(pr.titulo, nullif(pz.titulo, ''), ''), 'impresiones', coalesce(m.imp, 0), 'clics', coalesce(m.cli, 0)) order by pz.orden), '[]'::jsonb)
  into v_piezas
  from public.ads_piezas pz
  left join public.prendas pr on pr.id = pz.prenda_id
  left join (select pieza_id, sum(impresiones) imp, sum(clics) cli from public.ads_metricas_dia where campana_id = p_campana group by pieza_id) m
    on m.pieza_id = pz.id
  where pz.campana_id = p_campana;

  -- Ventas de los productos anunciados mientras corrió la campaña (referencia, no se atribuyen solo al anuncio)
  if c.activada_en is not null then
    select count(*), coalesce(sum(pi.precio_gs), 0) into v_ventas, v_ventas_gs
    from public.pedido_items pi
    join public.pedidos pe on pe.id = pi.pedido_id and pe.estado <> 'cancelado'
    join public.ads_piezas pz on pz.prenda_id = pi.prenda_id and pz.campana_id = p_campana
    where pe.creado_en >= c.inicio and pe.creado_en < c.fin;
  end if;

  return jsonb_build_object(
    'impresiones', v_tot.imp, 'clics', v_tot.cli, 'clics_invalidos', v_tot.inv,
    'ctr', case when v_tot.imp > 0 then round(v_tot.cli * 100.0 / v_tot.imp, 2) else 0 end,
    'costo_por_clic_gs', case when v_tot.cli > 0 then round(c.total_gs::numeric / v_tot.cli) else null end,
    'costo_mil_gs', case when v_tot.imp > 0 then round(c.total_gs * 1000.0 / v_tot.imp) else null end,
    'ventas', v_ventas, 'ventas_gs', v_ventas_gs,
    'dias', v_dias, 'piezas', v_piezas);
end;
$$;
revoke all on function public.ads_estadisticas(uuid) from public;
grant execute on function public.ads_estadisticas(uuid) to authenticated;

-- Medición general para el admin, entre dos fechas
create or replace function public.ads_medicion_admin(p_desde date, p_hasta date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_esp jsonb;
  v_camp jsonb;
  v_tot record;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select coalesce(sum(impresiones), 0) imp, coalesce(sum(clics), 0) cli, coalesce(sum(clics_invalidos), 0) inv into v_tot
  from public.ads_metricas_dia where dia between p_desde and p_hasta;

  select coalesce(jsonb_agg(x order by (x ->> 'impresiones')::int desc), '[]'::jsonb) into v_esp from (
    select jsonb_build_object('espacio', c.espacio, 'impresiones', sum(m.impresiones), 'clics', sum(m.clics), 'clics_invalidos', sum(m.clics_invalidos)) x
    from public.ads_metricas_dia m join public.ads_campanas c on c.id = m.campana_id
    where m.dia between p_desde and p_hasta group by c.espacio
  ) s;

  select coalesce(jsonb_agg(x order by (x ->> 'impresiones')::int desc), '[]'::jsonb) into v_camp from (
    select jsonb_build_object('campana_id', c.id, 'numero', c.numero, 'nombre', c.nombre, 'espacio', c.espacio, 'anunciante', a.nombre,
      'estado', c.estado, 'impresiones', sum(m.impresiones), 'clics', sum(m.clics), 'clics_invalidos', sum(m.clics_invalidos),
      'pct_invalidos', case when sum(m.clics) + sum(m.clics_invalidos) > 0
        then round(sum(m.clics_invalidos) * 100.0 / (sum(m.clics) + sum(m.clics_invalidos)), 1) else 0 end) x
    from public.ads_metricas_dia m join public.ads_campanas c on c.id = m.campana_id join public.ads_anunciantes a on a.id = c.anunciante_id
    where m.dia between p_desde and p_hasta group by c.id, a.nombre
    limit 100
  ) s;

  return jsonb_build_object('impresiones', v_tot.imp, 'clics', v_tot.cli, 'clics_invalidos', v_tot.inv,
    'ctr', case when v_tot.imp > 0 then round(v_tot.cli * 100.0 / v_tot.imp, 2) else 0 end,
    'espacios', v_esp, 'campanas', v_camp);
end;
$$;
revoke all on function public.ads_medicion_admin(date, date) from public;
grant execute on function public.ads_medicion_admin(date, date) to authenticated;

-- Parámetros: suma los del antifraude
create or replace function public.ads_guardar_parametros(p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  k text;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  for k in select jsonb_object_keys(coalesce(p, '{}'::jsonb)) loop
    if k not in ('ads_activo', 'ads_mostrar', 'ads_desc_emprende_pct', 'ads_desc_pro_pct', 'ads_reserva_pago_horas', 'ads_max_dias',
                 'ads_anticipacion_max_dias', 'ads_patrocinados_cada', 'ads_frecuencia_dia', 'ads_aviso_renovar_dias',
                 'ads_rechazo_extiende_horas', 'ads_cpm_activo', 'ads_cpc_activo',
                 'ads_clic_repetido_horas', 'ads_clics_max_hora', 'ads_impresion_repetida_min') then
      raise exception 'Parámetro no válido: %', k;
    end if;
    if public.pe_num(p, k) is null or public.pe_num(p, k) < 0 then raise exception 'Valor no válido en %', k; end if;
    if k like 'ads_desc_%' and public.pe_num(p, k) > 90 then raise exception 'El descuento no puede pasar de 90%%'; end if;
    if k in ('ads_activo', 'ads_mostrar') and public.pe_num(p, k) not in (0, 1) then raise exception '% es 0 o 1', k; end if;
    if k = 'ads_patrocinados_cada' and public.pe_num(p, k) < 2 then raise exception 'Tiene que haber al menos 2 productos por cada patrocinado'; end if;
    if k in ('ads_cpm_activo', 'ads_cpc_activo') and public.pe_num(p, k) <> 0 then raise exception 'CPM y CPC todavía no están disponibles'; end if;
    if k = 'ads_clics_max_hora' and public.pe_num(p, k) < 1 then raise exception 'Al menos 1 clic por hora'; end if;
    insert into public.ajustes (clave, valor) values (k, public.pe_num(p, k))
    on conflict (clave) do update set valor = excluded.valor;
  end loop;
  perform public.ads_auditar('parametro', 'ads', 'guardado', p);
end;
$$;
grant execute on function public.ads_guardar_parametros(jsonb) to authenticated;

-- Limpieza diaria de la actividad anónima (48 h)
create or replace function public.ads_limpiar_actividad()
returns int
language sql
security definer
set search_path = public
as $$
  with b as (delete from public.ads_actividad where creado_en < now() - interval '48 hours' returning 1)
  select count(*)::int from b;
$$;
revoke execute on function public.ads_limpiar_actividad() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('pasamanos-ads-limpieza');
exception when others then null;
end $$;
select cron.schedule('pasamanos-ads-limpieza', '17 7 * * *', 'select public.ads_limpiar_actividad()');
