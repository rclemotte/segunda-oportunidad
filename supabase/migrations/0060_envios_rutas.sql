-- 0060 · Pasamanos Envíos · Tanda 3: bloques horarios, rutas agrupadas, rentabilidad y publicación a conductores
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0058 (conductores, vehículos, parámetros) y 0059 (envíos pagados).
--
-- Decisiones de Riccardo (2026-12-13):
-- * Las rutas con ganancia se publican solas; las que dan pérdida esperan al admin.
-- * El primer conductor habilitado que acepta se queda con la ruta.
-- * Piloto Asunción y Central, todo en modo prueba.
-- Cómo se arma: al llegar la hora de corte de cada bloque, los envíos pagados de ese día se agrupan
-- por dirección (barrido alrededor del punto de retiro), respetando paradas, volumen, peso y valor máximo.
-- Las paradas se ordenan por cercanía (primero retiros, después entregas). La distancia es estimada
-- (línea recta × factor); el conductor ve el botón para abrir cada parada en Google Maps.

select set_config('app.sistema', 'si', false);

insert into public.ajustes (clave, valor) values
  ('pe_max_entregas_ruta', 12),   -- entregas máximas por ruta
  ('pe_velocidad_kmh', 22),       -- velocidad promedio en ciudad, para estimar el tiempo
  ('pe_minutos_parada', 6),       -- minutos por parada (estacionar, entregar, confirmar)
  ('pe_liberar_horas', 2)         -- hasta cuántas horas antes del retiro el conductor puede soltar una ruta
on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Bloques horarios (editables)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.bloques_pe (
  codigo text primary key,
  nombre text not null,
  orden int not null default 0,
  retiro_desde time not null,
  retiro_hasta time not null,
  entrega_desde time not null,
  entrega_hasta time not null,
  corte time not null,                               -- hora límite para que un envío pagado entre al bloque
  corte_dia_anterior boolean not null default false, -- el corte es el día anterior al retiro
  activo boolean not null default true,
  check (retiro_desde < retiro_hasta and entrega_desde < entrega_hasta)
);
insert into public.bloques_pe (codigo, nombre, orden, retiro_desde, retiro_hasta, entrega_desde, entrega_hasta, corte, corte_dia_anterior) values
  ('manana', 'Mañana', 1, '08:00', '10:30', '09:00', '13:00', '18:00', true),
  ('tarde', 'Tarde', 2, '13:00', '15:30', '14:00', '19:00', '11:00', false)
on conflict (codigo) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Rutas y paradas
-- ─────────────────────────────────────────────────────────────
create sequence if not exists public.rutas_pe_seq;

create table if not exists public.rutas_pe (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default ('RT' || lpad(nextval('public.rutas_pe_seq')::text, 6, '0')),
  fecha date not null,
  bloque text not null references public.bloques_pe (codigo),
  estado text not null default 'en_revision' check (estado in ('en_revision', 'publicada', 'asignada', 'en_curso', 'finalizada', 'cancelada')),
  zona text not null default '',
  paquetes int not null default 0,
  paradas int not null default 0,
  km numeric not null default 0,
  minutos numeric not null default 0,
  peso_kg numeric not null default 0,
  volumen_l numeric not null default 0,
  valor_gs bigint not null default 0,
  valor_max_paquete_gs bigint not null default 0,
  tipo_minimo text references public.tipos_vehiculo (codigo),
  distancia_fuente text not null default 'estimada' check (distancia_fuente in ('ors', 'estimada')),
  ingreso_gs bigint not null default 0,
  pago_conductor_gs bigint not null default 0,
  pago_ajustado boolean not null default false,   -- el admin fijó el pago a mano
  contribucion_gs bigint not null default 0,
  contribucion_obj_gs bigint not null default 0,
  motivo_revision text,
  conductor_id uuid references public.conductores (id) on delete set null,
  vehiculo_id uuid references public.vehiculos (id) on delete set null,
  publicada_en timestamptz,
  aceptada_en timestamptz,
  aviso_sin_conductor boolean not null default false,
  motivo_cancelacion text,
  prueba boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists rutas_pe_fecha_idx on public.rutas_pe (fecha, bloque);
create index if not exists rutas_pe_estado_idx on public.rutas_pe (estado);
create index if not exists rutas_pe_conductor_idx on public.rutas_pe (conductor_id);

create table if not exists public.ruta_pe_paradas (
  id uuid primary key default gen_random_uuid(),
  ruta_id uuid not null references public.rutas_pe (id) on delete cascade,
  orden int not null,
  tipo text not null check (tipo in ('retiro', 'entrega')),
  envio_id uuid not null references public.envios_pe (id) on delete cascade,
  lat numeric not null,
  lng numeric not null,
  direccion text not null default '',
  ciudad text not null default ''
);
create index if not exists ruta_pe_paradas_ruta_idx on public.ruta_pe_paradas (ruta_id, orden);

alter table public.envios_pe add column if not exists ruta_id uuid references public.rutas_pe (id) on delete set null;
alter table public.envios_pe add column if not exists bloque text references public.bloques_pe (codigo);
create index if not exists envios_pe_ruta_idx on public.envios_pe (ruta_id);

alter table public.bloques_pe enable row level security;
alter table public.rutas_pe enable row level security;
alter table public.ruta_pe_paradas enable row level security;
drop policy if exists bloques_pe_leer on public.bloques_pe;
create policy bloques_pe_leer on public.bloques_pe for select using (true);
drop policy if exists rutas_pe_ver on public.rutas_pe;
create policy rutas_pe_ver on public.rutas_pe for select using (public.es_admin() or public.es_logistica());
drop policy if exists ruta_pe_paradas_ver on public.ruta_pe_paradas;
create policy ruta_pe_paradas_ver on public.ruta_pe_paradas for select using (public.es_admin() or public.es_logistica());
-- Los conductores leen sus rutas solo por funciones (sin teléfonos ni datos de más)
grant select on public.bloques_pe to anon, authenticated;
grant select on public.rutas_pe, public.ruta_pe_paradas to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Utilidades
-- ─────────────────────────────────────────────────────────────
-- Hora de Paraguay (los bloques y cortes están en hora local)
create or replace function public.pe_ahora_local()
returns timestamp
language sql
stable
as $$
  select (now() at time zone 'America/Asuncion');
$$;

-- Momento local en que cierra el bloque para una fecha de retiro
create or replace function public.pe_corte(p_fecha date, p_bloque text)
returns timestamp
language sql
stable
as $$
  select (p_fecha - case when b.corte_dia_anterior then 1 else 0 end) + b.corte
  from public.bloques_pe b where b.codigo = p_bloque;
$$;

-- Lo que se le paga al conductor: combustible + desgaste + tiempo, redondeado a Gs 1.000 hacia arriba
create or replace function public.pe_costo_ruta(p_km numeric, p_minutos numeric, p_tipo text)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select (ceil((
      p_km / greatest(t.consumo_km_l, 1) * public.pe_param('pe_precio_combustible_gs', 7500)
    + p_km * t.desgaste_km_gs
    + p_minutos / 60.0 * t.remuneracion_hora_gs) / 1000.0) * 1000)::bigint
  from public.tipos_vehiculo t where t.codigo = p_tipo;
$$;

-- Vehículo más chico que alcanza para el volumen y el peso
create or replace function public.pe_tipo_minimo(p_volumen numeric, p_peso numeric)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select t.codigo from public.tipos_vehiculo t
  where t.activo and t.codigo <> 'otro' and t.capacidad_litros * t.factor_ocupacion >= p_volumen and t.peso_max_kg >= p_peso
  order by t.orden limit 1;
$$;

-- ─────────────────────────────────────────────────────────────
-- Construir una ruta: ordena paradas y calcula km, tiempo, vehículo y rentabilidad
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_construir_ruta(p_ruta uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe;
  b public.bloques_pe;
  v_lat numeric; v_lng numeric;
  v_km numeric := 0;
  v_paradas int := 0;
  v_orden int := 0;
  p record;
  v_factor numeric := public.pe_param('pe_factor_estimado', 1.35);
  v_min numeric;
  v_tipo text;
  v_motivo text;
  t record;
  v_pago bigint;
  v_ventana numeric;
  v_prev text := '';
begin
  select * into r from public.rutas_pe where id = p_ruta for update;
  select * into b from public.bloques_pe where codigo = r.bloque;
  delete from public.ruta_pe_paradas where ruta_id = p_ruta;

  create temp table if not exists _pe_pts (envio_id uuid, tipo text, lat numeric, lng numeric, direccion text, ciudad text, hecho boolean) on commit drop;
  truncate _pe_pts;
  insert into _pe_pts
    select e.id, 'retiro', e.retiro_lat, e.retiro_lng, e.retiro_direccion, '', false from public.envios_pe e where e.ruta_id = p_ruta
    union all
    select e.id, 'entrega', e.dest_lat, e.dest_lng, e.dest_direccion, e.dest_ciudad, false from public.envios_pe e where e.ruta_id = p_ruta;

  if not exists (select 1 from _pe_pts) then
    update public.rutas_pe set estado = 'cancelada', motivo_cancelacion = coalesce(motivo_cancelacion, 'Quedó sin envíos'),
      paquetes = 0, paradas = 0, km = 0, minutos = 0, actualizado_en = now() where id = p_ruta;
    return;
  end if;

  -- Primer retiro: el más cercano al centro de los retiros
  select avg(lat), avg(lng) into v_lat, v_lng from _pe_pts where tipo = 'retiro';
  for t in select unnest(array['retiro', 'entrega']) as tipo loop
    loop
      select * into p from _pe_pts where tipo = t.tipo and not hecho
        order by public.km_entre(v_lat, v_lng, lat, lng), envio_id limit 1;
      exit when not found;
      if v_orden > 0 then v_km := v_km + public.km_entre(v_lat, v_lng, p.lat, p.lng); end if;
      -- puntos a menos de 50 m cuentan como la misma parada
      if v_orden = 0 or public.km_entre(v_lat, v_lng, p.lat, p.lng) > 0.05 or p.tipo <> v_prev then v_paradas := v_paradas + 1; end if;
      v_prev := p.tipo;
      v_orden := v_orden + 1;
      insert into public.ruta_pe_paradas (ruta_id, orden, tipo, envio_id, lat, lng, direccion, ciudad)
      values (p_ruta, v_orden, p.tipo, p.envio_id, p.lat, p.lng, p.direccion, p.ciudad);
      update _pe_pts set hecho = true where envio_id = p.envio_id and tipo = p.tipo;
      v_lat := p.lat; v_lng := p.lng;
    end loop;
  end loop;

  v_km := round(v_km * v_factor, 1);
  v_min := round(v_km / greatest(public.pe_param('pe_velocidad_kmh', 22), 5) * 60 + v_paradas * public.pe_param('pe_minutos_parada', 6));

  select count(*) as n, coalesce(sum(e.peso_kg), 0) as peso, coalesce(sum(e.largo_cm * e.ancho_cm * e.alto_cm / 1000.0), 0) as vol,
         coalesce(sum(e.valor_declarado_gs), 0) as valor, coalesce(max(e.valor_declarado_gs), 0) as vmax,
         coalesce(sum(e.tarifa_gs), 0) as ingreso, coalesce(sum(e.contribucion_obj_gs), 0) as obj, bool_or(e.prueba) as prueba,
         coalesce(string_agg(distinct nullif(trim(e.dest_ciudad), ''), ', '), '') as zona
    into t from public.envios_pe e where e.ruta_id = p_ruta;

  v_tipo := public.pe_tipo_minimo(t.vol, t.peso);
  if v_tipo is null then
    v_tipo := (select codigo from public.tipos_vehiculo where activo and codigo <> 'otro' order by capacidad_litros desc limit 1);
    v_motivo := 'Ningún vehículo de la lista alcanza para el volumen o el peso';
  end if;
  v_ventana := extract(epoch from (b.entrega_hasta - b.retiro_desde)) / 60;
  if v_min > v_ventana then
    v_motivo := coalesce(v_motivo || '. ', '') || 'La ruta lleva unos ' || v_min || ' minutos y el bloque tiene ' || v_ventana;
  end if;

  v_pago := case when r.pago_ajustado then r.pago_conductor_gs else public.pe_costo_ruta(v_km, v_min, v_tipo) end;

  update public.rutas_pe set
    zona = left(t.zona, 200), paquetes = t.n, paradas = v_paradas, km = v_km, minutos = v_min,
    peso_kg = t.peso, volumen_l = round(t.vol, 1), valor_gs = t.valor, valor_max_paquete_gs = t.vmax,
    tipo_minimo = v_tipo, distancia_fuente = 'estimada',
    ingreso_gs = t.ingreso, pago_conductor_gs = v_pago, contribucion_gs = t.ingreso - v_pago, contribucion_obj_gs = t.obj,
    motivo_revision = v_motivo, prueba = coalesce(t.prueba, true), actualizado_en = now()
  where id = p_ruta;
end;
$$;

-- Avisa a los conductores habilitados que hay una ruta nueva
create or replace function public.pe_avisar_ruta(p_ruta uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe;
  b public.bloques_pe;
  c record;
begin
  select * into r from public.rutas_pe where id = p_ruta;
  select * into b from public.bloques_pe where codigo = r.bloque;
  for c in select perfil_id from public.conductores co where co.estado = 'aprobado' and public.pe_conductor_habilitado(co.id)
            and (r.conductor_id is null or co.id <> r.conductor_id) loop
    perform public.notificar(c.perfil_id, 'Nueva ruta disponible',
      r.codigo || ' · ' || to_char(r.fecha, 'DD/MM') || ' ' || lower(b.nombre) || ' · ' || r.paquetes || ' paquetes · pago Gs ' || public.pe_gs(r.pago_conductor_gs),
      '/envios/conductor/rutas', null, false);
  end loop;
end;
$$;

-- Decide si una ruta recién armada se publica sola o espera al admin
create or replace function public.pe_decidir_ruta(p_ruta uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe;
begin
  select * into r from public.rutas_pe where id = p_ruta;
  if r.estado = 'cancelada' then return; end if;
  if r.contribucion_gs > 0 and r.motivo_revision is null then
    update public.rutas_pe set estado = 'publicada', publicada_en = now(), actualizado_en = now() where id = p_ruta;
    perform public.pe_avisar_ruta(p_ruta);
  else
    update public.rutas_pe set estado = 'en_revision', actualizado_en = now() where id = p_ruta;
    perform public.notificar_equipo('Ruta para revisar', r.codigo || ': ' ||
      coalesce(r.motivo_revision, 'da pérdida de Gs ' || public.pe_gs(-r.contribucion_gs)) || '.', '/admin/pasamanos-envios/rutas', null, true);
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Armar rutas de un día y bloque
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_armar_rutas(p_fecha date, p_bloque text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bloques_pe;
  v_hoy date := public.pe_ahora_local()::date;
  v_clat numeric; v_clng numeric;
  v_n int; v_k int;
  v_max int := public.pe_param('pe_max_entregas_ruta', 12)::int;
  -- Valor máximo por ruta: el tope sin seguro, sin pasar el del nivel inicial (así cualquier conductor habilitado la puede tomar)
  v_tope bigint := least(public.pe_param('pe_tope_ruta_gs', 1000000)::bigint,
                         coalesce((select nullif(tope_ruta_gs, 0) from public.niveles_conductor where codigo = 'inicial'), 1000000000));
  v_cap_vol numeric; v_cap_peso numeric;
  cand record;
  v_ids uuid[] := '{}';
  v_vol numeric := 0; v_peso numeric := 0; v_val bigint := 0;
  v_rutas int := 0;
  v_ruta uuid;
  v_g text[] := '{}';
  i int;
begin
  if auth.uid() is not null and not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into b from public.bloques_pe where codigo = p_bloque;
  if not found then raise exception 'Bloque no válido'; end if;
  perform pg_advisory_xact_lock(hashtext('pe_rutas:' || p_fecha || ':' || p_bloque));

  -- Capacidad de referencia: el auto más grande (motos y autos), con su factor de ocupación
  select max(capacidad_litros * factor_ocupacion), max(peso_max_kg) into v_cap_vol, v_cap_peso
  from public.tipos_vehiculo where activo and clase in ('moto', 'auto') and codigo <> 'otro';

  create temp table if not exists _pe_cand (envio_id uuid, ang numeric, vol numeric, peso numeric, valor bigint, rn int, ord int) on commit drop;
  truncate _pe_cand;
  -- Envíos pagados de ese día que entran en el horario del bloque. Hoy también suma los atrasados.
  insert into _pe_cand (envio_id, vol, peso, valor)
    select e.id, e.largo_cm * e.ancho_cm * e.alto_cm / 1000.0, e.peso_kg, e.valor_declarado_gs
    from public.envios_pe e
    where e.estado = 'pagado' and e.ruta_id is null and e.dest_lat is not null
      and (e.retiro_fecha = p_fecha or (p_fecha = v_hoy and e.retiro_fecha < p_fecha))
      and (e.retiro_desde is null or e.retiro_desde < b.retiro_hasta)
      and (e.retiro_hasta is null or e.retiro_hasta > b.retiro_desde);
  select count(*) into v_n from _pe_cand;
  if v_n = 0 then return 0; end if;

  -- Barrido: ángulo de cada destino alrededor del centro de los retiros; se empieza después del hueco más grande
  select avg(e.retiro_lat), avg(e.retiro_lng) into v_clat, v_clng from public.envios_pe e join _pe_cand c on c.envio_id = e.id;
  update _pe_cand c set ang = atan2(e.dest_lat - v_clat, e.dest_lng - v_clng) from public.envios_pe e where e.id = c.envio_id;
  with s as (select envio_id, row_number() over (order by ang, envio_id) as rn from _pe_cand)
  update _pe_cand c set rn = s.rn from s where s.envio_id = c.envio_id;
  with s as (select rn, ang, lead(ang) over (order by rn) as nx from _pe_cand)
  select s.rn into v_k from s order by coalesce(s.nx, (select min(ang) from _pe_cand) + 2 * pi()) - s.ang desc, s.rn limit 1;
  update _pe_cand set ord = ((rn - (v_k + 1)) + v_n) % v_n;

  for cand in select * from _pe_cand order by ord loop
    if array_length(v_ids, 1) > 0 and (array_length(v_ids, 1) + 1 > v_max or v_vol + cand.vol > v_cap_vol
        or v_peso + cand.peso > v_cap_peso or v_val + cand.valor > v_tope) then
      v_g := v_g || array_to_string(v_ids, ',');
      v_ids := '{}'; v_vol := 0; v_peso := 0; v_val := 0;
    end if;
    v_ids := v_ids || cand.envio_id; v_vol := v_vol + cand.vol; v_peso := v_peso + cand.peso; v_val := v_val + cand.valor;
  end loop;
  if array_length(v_ids, 1) > 0 then v_g := v_g || array_to_string(v_ids, ','); end if;

  for i in 1 .. coalesce(array_length(v_g, 1), 0) loop
    insert into public.rutas_pe (fecha, bloque) values (p_fecha, p_bloque) returning id into v_ruta;
    update public.envios_pe set ruta_id = v_ruta, bloque = p_bloque, actualizado_en = now()
      where id = any (string_to_array(v_g[i], ',')::uuid[]);
    perform public.pe_log(e.id, e.estado, 'ruta', 'Agrupado en la ruta ' || (select codigo from public.rutas_pe where id = v_ruta), 'sistema', false)
      from public.envios_pe e where e.ruta_id = v_ruta;
    perform public.pe_construir_ruta(v_ruta);
    perform public.pe_decidir_ruta(v_ruta);
    v_rutas := v_rutas + 1;
  end loop;
  perform public.pe_auditar('ruta', p_fecha || ':' || p_bloque, 'rutas_armadas', jsonb_build_object('rutas', v_rutas, 'envios', v_n));
  return v_rutas;
end;
$$;

-- Cron: arma cada bloque cuando pasa su hora de corte (y suma los envíos que se pagan después, hasta que empieza el retiro).
-- También avisa al equipo si una ruta publicada sigue sin conductor una hora antes del retiro.
create or replace function public.pe_rutas_auto()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ahora timestamp := public.pe_ahora_local();
  b record;
  f date;
  v_total int := 0;
  r record;
begin
  for b in select * from public.bloques_pe where activo order by orden loop
    foreach f in array array[v_ahora::date, v_ahora::date + 1] loop
      if v_ahora >= public.pe_corte(f, b.codigo) and v_ahora < f + b.retiro_desde then
        v_total := v_total + public.pe_armar_rutas(f, b.codigo);
      end if;
    end loop;
  end loop;
  for r in select ru.id, ru.codigo from public.rutas_pe ru join public.bloques_pe bl on bl.codigo = ru.bloque
           where ru.estado = 'publicada' and not ru.aviso_sin_conductor and v_ahora >= ru.fecha + bl.retiro_desde - interval '1 hour' loop
    update public.rutas_pe set aviso_sin_conductor = true where id = r.id;
    perform public.notificar_equipo('Ruta sin conductor', r.codigo || ' sigue sin conductor y el retiro empieza en menos de una hora.',
      '/admin/pasamanos-envios/rutas', null, true);
  end loop;
  return v_total;
end;
$$;

do $$ begin
  perform cron.unschedule('pasamanos-envios-rutas');
exception when others then null;
end $$;
select cron.schedule('pasamanos-envios-rutas', '*/10 * * * *', 'select public.pe_rutas_auto()');

-- ─────────────────────────────────────────────────────────────
-- Admin: publicar, ajustar pago, desarmar, quitar envío
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_publicar_ruta(p_ruta uuid, p_pago bigint default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into r from public.rutas_pe where id = p_ruta for update;
  if not found then raise exception 'Ruta no encontrada'; end if;
  if p_pago is not null then
    if p_pago <= 0 then raise exception 'El pago tiene que ser mayor a cero'; end if;
    if r.estado not in ('en_revision', 'publicada') then raise exception 'La ruta ya tiene conductor: el pago no se cambia'; end if;
    update public.rutas_pe set pago_conductor_gs = p_pago, pago_ajustado = true, contribucion_gs = ingreso_gs - p_pago, actualizado_en = now() where id = p_ruta;
  end if;
  if r.estado = 'en_revision' then
    update public.rutas_pe set estado = 'publicada', publicada_en = now(), actualizado_en = now() where id = p_ruta;
    perform public.pe_avisar_ruta(p_ruta);
  elsif r.estado <> 'publicada' then
    raise exception 'Esta ruta no se puede publicar';
  end if;
  perform public.pe_auditar('ruta', p_ruta::text, 'publicada', jsonb_build_object('pago', p_pago));
end;
$$;

-- Desarmar: los envíos vuelven a "pagado" sin ruta, para armar de nuevo
create or replace function public.pe_desarmar_ruta(p_ruta uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe;
  e record;
  v_perfil uuid;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  select * into r from public.rutas_pe where id = p_ruta for update;
  if r.estado not in ('en_revision', 'publicada', 'asignada') then raise exception 'Esta ruta ya no se puede desarmar'; end if;
  for e in select id, estado from public.envios_pe where ruta_id = p_ruta loop
    update public.envios_pe set ruta_id = null, actualizado_en = now() where id = e.id;
    if e.estado = 'en_ruta' then
      perform public.pe_cambiar_estado(e.id, 'pagado', 'Estamos reorganizando la ruta', 'admin');
    else
      perform public.pe_log(e.id, e.estado, 'ruta', 'Ruta ' || r.codigo || ' desarmada', 'admin', false);
    end if;
  end loop;
  delete from public.ruta_pe_paradas where ruta_id = p_ruta;
  update public.rutas_pe set estado = 'cancelada', motivo_cancelacion = left(trim(p_motivo), 300), actualizado_en = now() where id = p_ruta;
  if r.conductor_id is not null then
    select perfil_id into v_perfil from public.conductores where id = r.conductor_id;
    perform public.notificar(v_perfil, 'Ruta cancelada', r.codigo || ' se canceló: ' || left(trim(p_motivo), 200), '/envios/conductor/rutas', null, true);
  end if;
  perform public.pe_auditar('ruta', p_ruta::text, 'desarmada', jsonb_build_object('motivo', p_motivo));
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Conductor: rutas disponibles, aceptar (el primero gana), soltar
-- ─────────────────────────────────────────────────────────────
-- ¿Este vehículo del conductor puede hacer esta ruta? null = sí; si no, el motivo
create or replace function public.pe_motivo_no_apto(p_ruta uuid, p_conductor uuid, p_vehiculo uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r public.rutas_pe;
  v record;
  l record;
begin
  select * into r from public.rutas_pe where id = p_ruta;
  select ve.*, t.capacidad_litros as t_cap, t.peso_max_kg as t_peso, t.factor_ocupacion as t_factor
    into v from public.vehiculos ve join public.tipos_vehiculo t on t.codigo = ve.tipo
    where ve.id = p_vehiculo and ve.conductor_id = p_conductor;
  if not found then return 'Elegí uno de tus vehículos'; end if;
  if not public.pe_vehiculo_listo(p_vehiculo) then return 'Ese vehículo no está aprobado o tiene documentos vencidos'; end if;
  if coalesce(v.capacidad_litros, v.t_cap) * v.t_factor < r.volumen_l then return 'No entra en ese vehículo (' || r.volumen_l || ' litros)'; end if;
  if coalesce(v.peso_max_kg, v.t_peso) < r.peso_kg then return 'Es mucho peso para ese vehículo (' || r.peso_kg || ' kg)'; end if;
  select * into l from public.pe_limite_valor(p_conductor, p_vehiculo);
  if r.valor_gs > l.por_ruta_gs or r.valor_max_paquete_gs > l.por_paquete_gs then
    return 'Supera el valor de mercadería que podés llevar en tu nivel';
  end if;
  if exists (select 1 from public.rutas_pe o where o.conductor_id = p_conductor and o.id <> p_ruta and o.fecha = r.fecha
             and o.bloque = r.bloque and o.estado in ('asignada', 'en_curso')) then
    return 'Ya tenés otra ruta en ese horario';
  end if;
  return null;
end;
$$;

create or replace function public.pe_rutas_disponibles()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c public.conductores;
begin
  select * into c from public.conductores where perfil_id = auth.uid();
  if not found then raise exception 'Primero registrate como conductor'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'codigo', r.codigo, 'fecha', r.fecha, 'bloque', b.nombre,
      'retiro_desde', b.retiro_desde, 'retiro_hasta', b.retiro_hasta, 'entrega_hasta', b.entrega_hasta,
      'zona', r.zona, 'paquetes', r.paquetes, 'paradas', r.paradas, 'km', r.km, 'minutos', r.minutos,
      'volumen_l', r.volumen_l, 'peso_kg', r.peso_kg, 'pago_conductor_gs', r.pago_conductor_gs,
      'tipo_minimo', t.nombre, 'prueba', r.prueba,
      'primer_retiro', (select p.direccion from public.ruta_pe_paradas p where p.ruta_id = r.id order by p.orden limit 1),
      'vehiculos', coalesce((select jsonb_agg(jsonb_build_object('id', v.id,
                      'nombre', trim(tv.nombre || ' ' || v.marca || ' ' || v.modelo || ' ' || v.matricula),
                      'motivo', public.pe_motivo_no_apto(r.id, c.id, v.id)) order by tv.orden)
                    from public.vehiculos v join public.tipos_vehiculo tv on tv.codigo = v.tipo
                    where v.conductor_id = c.id and v.activo and v.estado = 'aprobado'), '[]'::jsonb))
      order by r.fecha, b.orden, r.codigo)
    from public.rutas_pe r join public.bloques_pe b on b.codigo = r.bloque left join public.tipos_vehiculo t on t.codigo = r.tipo_minimo
    where r.estado = 'publicada' and r.fecha >= public.pe_ahora_local()::date), '[]'::jsonb);
end;
$$;

create or replace function public.pe_aceptar_ruta(p_ruta uuid, p_vehiculo uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.conductores;
  v_motivo text;
  r public.rutas_pe;
  e record;
begin
  select * into c from public.conductores where perfil_id = auth.uid();
  if not found then raise exception 'Primero registrate como conductor'; end if;
  if not public.pe_conductor_habilitado(c.id) then raise exception 'Todavía no estás habilitado para tomar rutas'; end if;
  perform pg_advisory_xact_lock(hashtext('pe_conductor:' || c.id));
  v_motivo := public.pe_motivo_no_apto(p_ruta, c.id, p_vehiculo);
  if v_motivo is not null then raise exception '%', v_motivo; end if;
  -- El primero que llega gana: si otro la tomó antes, no se actualiza nada
  update public.rutas_pe set estado = 'asignada', conductor_id = c.id, vehiculo_id = p_vehiculo, aceptada_en = now(), actualizado_en = now()
  where id = p_ruta and estado = 'publicada' and conductor_id is null
  returning * into r;
  if not found then raise exception 'Otro conductor ya tomó esta ruta'; end if;
  for e in select id from public.envios_pe where ruta_id = p_ruta and estado = 'pagado' loop
    perform public.pe_cambiar_estado(e.id, 'en_ruta', null, 'conductor');
  end loop;
  perform public.pe_auditar('ruta', p_ruta::text, 'aceptada', jsonb_build_object('conductor', c.id, 'vehiculo', p_vehiculo));
end;
$$;

-- El conductor suelta la ruta (hasta N horas antes del retiro) o el admin le quita la ruta (siempre)
create or replace function public.pe_soltar_ruta(p_ruta uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe;
  b public.bloques_pe;
  v_admin boolean := public.es_admin();
  v_perfil uuid;
  e record;
begin
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  select * into r from public.rutas_pe where id = p_ruta for update;
  if not found then raise exception 'Ruta no encontrada'; end if;
  select perfil_id into v_perfil from public.conductores where id = r.conductor_id;
  if not v_admin and v_perfil is distinct from auth.uid() then raise exception 'Ruta no encontrada'; end if;
  if r.estado <> 'asignada' then raise exception 'Esta ruta ya no se puede soltar'; end if;
  select * into b from public.bloques_pe where codigo = r.bloque;
  if not v_admin and public.pe_ahora_local() > r.fecha + b.retiro_desde - make_interval(hours => public.pe_param('pe_liberar_horas', 2)::int) then
    raise exception 'Falta poco para el retiro: avisá al equipo de Pasamanos por WhatsApp';
  end if;
  update public.rutas_pe set estado = 'publicada', conductor_id = null, vehiculo_id = null, aceptada_en = null,
    publicada_en = now(), aviso_sin_conductor = false, actualizado_en = now() where id = p_ruta;
  for e in select id from public.envios_pe where ruta_id = p_ruta and estado = 'en_ruta' loop
    perform public.pe_cambiar_estado(e.id, 'pagado', 'Estamos buscando otro conductor', 'sistema');
  end loop;
  perform public.pe_auditar('ruta', p_ruta::text, case when v_admin then 'conductor_quitado' else 'soltada' end,
    jsonb_build_object('conductor', r.conductor_id, 'motivo', p_motivo));
  if v_admin and v_perfil is distinct from auth.uid() then
    perform public.notificar(v_perfil, 'Te quitamos una ruta', r.codigo || ': ' || left(trim(p_motivo), 200), '/envios/conductor/rutas', null, true);
  else
    perform public.notificar_equipo('Un conductor soltó una ruta', r.codigo || ': ' || left(trim(p_motivo), 200), '/admin/pasamanos-envios/rutas', null, true);
  end if;
  perform public.pe_avisar_ruta(p_ruta);
end;
$$;

-- Rutas del conductor con sus paradas (el teléfono y el código de entrega llegan con la app del conductor)
create or replace function public.pe_mis_rutas()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c public.conductores;
begin
  select * into c from public.conductores where perfil_id = auth.uid();
  if not found then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'codigo', r.codigo, 'fecha', r.fecha, 'estado', r.estado, 'bloque', b.nombre,
      'retiro_desde', b.retiro_desde, 'retiro_hasta', b.retiro_hasta, 'entrega_desde', b.entrega_desde, 'entrega_hasta', b.entrega_hasta,
      'zona', r.zona, 'paquetes', r.paquetes, 'paradas', r.paradas, 'km', r.km, 'minutos', r.minutos,
      'pago_conductor_gs', r.pago_conductor_gs, 'prueba', r.prueba,
      'vehiculo', (select trim(tv.nombre || ' ' || v.marca || ' ' || v.modelo) from public.vehiculos v join public.tipos_vehiculo tv on tv.codigo = v.tipo where v.id = r.vehiculo_id),
      'lista', coalesce((select jsonb_agg(jsonb_build_object(
          'orden', p.orden, 'tipo', p.tipo, 'codigo', e.codigo, 'lat', p.lat, 'lng', p.lng, 'direccion', p.direccion, 'ciudad', p.ciudad,
          'nombre', case when p.tipo = 'retiro' then co.nombre else e.dest_nombre end,
          'referencia', case when p.tipo = 'entrega' then e.dest_referencia else '' end,
          'fragil', e.fragil, 'peso_kg', e.peso_kg) order by p.orden)
        from public.ruta_pe_paradas p join public.envios_pe e on e.id = p.envio_id join public.comercios_logisticos co on co.id = e.comercio_id
        where p.ruta_id = r.id and r.estado in ('asignada', 'en_curso')), '[]'::jsonb))
      order by r.fecha desc, b.orden)
    from public.rutas_pe r join public.bloques_pe b on b.codigo = r.bloque
    where r.conductor_id = c.id and r.estado in ('asignada', 'en_curso', 'finalizada') and r.fecha >= public.pe_ahora_local()::date - 7), '[]'::jsonb);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Cancelar un envío que ya está en una ruta (reemplaza la de 0059)
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_cancelar_envio(p_envio uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_pe;
  v_admin boolean := public.es_admin();
  g public.pagos_pe;
  r public.rutas_pe;
  v_perfil uuid;
begin
  select * into e from public.envios_pe where id = p_envio for update;
  if not found or (not v_admin and e.comercio_id is distinct from public.pe_mi_comercio()) then raise exception 'Envío no encontrado'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  if e.ruta_id is not null then select * into r from public.rutas_pe where id = e.ruta_id for update; end if;
  if e.estado in ('sin_ubicacion', 'cotizado') then
    perform public.pe_cambiar_estado(p_envio, 'cancelado', 'Envío cancelado', case when v_admin then 'admin' else 'comercio' end);
  elsif e.estado = 'pago_pendiente' then
    select * into g from public.pagos_pe where id = e.pago_id for update;
    if g.estado = 'comprobante_recibido' then raise exception 'Ya subiste el comprobante: esperá a que lo verifiquemos y después cancelás'; end if;
    update public.envios_pe set pago_id = null where id = p_envio;
    update public.pagos_pe set monto_gs = monto_gs - coalesce(e.tarifa_gs, 0), actualizado_en = now() where id = e.pago_id;
    update public.pagos_pe set estado = 'anulado', motivo = 'Todos sus envíos se cancelaron' where id = e.pago_id and monto_gs <= 0;
    perform public.pe_cambiar_estado(p_envio, 'cancelado', 'Envío cancelado', case when v_admin then 'admin' else 'comercio' end);
  elsif e.estado = 'pagado' or (e.estado = 'en_ruta' and v_admin) then
    perform public.pe_cambiar_estado(p_envio, 'reembolso_pendiente', 'Envío cancelado', case when v_admin then 'admin' else 'comercio' end);
    perform public.notificar_equipo('Reembolso de envío', e.codigo || ' se canceló después de pagado: devolver Gs ' || public.pe_gs(e.tarifa_gs) || '.', '/admin/pasamanos-envios/pagos', null, true);
  elsif e.estado = 'en_ruta' then
    raise exception 'El envío ya tiene conductor: escribinos para cancelarlo';
  else
    raise exception 'El envío ya está en camino: escribinos para resolverlo';
  end if;
  update public.envios_pe set motivo_cancelacion = left(trim(p_motivo), 300) where id = p_envio;
  -- Sacarlo de la ruta y recalcular (si la ruta tiene conductor, el pago acordado no cambia)
  if e.ruta_id is not null and r.estado in ('en_revision', 'publicada', 'asignada') then
    update public.envios_pe set ruta_id = null where id = p_envio;
    if r.estado = 'asignada' then update public.rutas_pe set pago_ajustado = true where id = r.id; end if;
    perform public.pe_construir_ruta(r.id);
    if r.conductor_id is not null then
      select perfil_id into v_perfil from public.conductores where id = r.conductor_id;
      perform public.notificar(v_perfil, 'Cambió tu ruta', r.codigo || ': se canceló el envío ' || e.codigo || '.', '/envios/conductor/rutas', null, true);
    end if;
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Parámetros (agrega los nuevos y los bloques) y resumen admin
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_guardar_parametros(p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  k text;
  r jsonb;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  for k in select jsonb_object_keys(coalesce(p -> 'ajustes', '{}'::jsonb)) loop
    if k not in ('pe_modo_prueba', 'pe_tope_paquete_gs', 'pe_tope_ruta_gs', 'pe_aviso_vencimiento_dias', 'pe_precio_combustible_gs', 'pe_radio_km',
                 'pe_contribucion_obj_gs', 'pe_peso_max_kg', 'pe_volumen_max_l', 'pe_cotizacion_horas', 'pe_pago_horas', 'pe_factor_estimado',
                 'pe_max_entregas_ruta', 'pe_velocidad_kmh', 'pe_minutos_parada', 'pe_liberar_horas') then
      raise exception 'Parámetro no válido: %', k;
    end if;
    if public.pe_num(p -> 'ajustes', k) is null or public.pe_num(p -> 'ajustes', k) < 0 then raise exception 'Valor no válido en %', k; end if;
    insert into public.ajustes (clave, valor) values (k, public.pe_num(p -> 'ajustes', k))
    on conflict (clave) do update set valor = excluded.valor;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p -> 'niveles', '[]'::jsonb)) loop
    update public.niveles_conductor set tope_paquete_gs = greatest(0, public.pe_num(r, 'tope_paquete_gs'))::bigint,
      tope_ruta_gs = greatest(0, public.pe_num(r, 'tope_ruta_gs'))::bigint
    where codigo = r ->> 'codigo';
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p -> 'tipos', '[]'::jsonb)) loop
    update public.tipos_vehiculo set
      capacidad_litros = greatest(0, public.pe_num(r, 'capacidad_litros'))::int,
      peso_max_kg = greatest(0, public.pe_num(r, 'peso_max_kg')),
      consumo_km_l = greatest(0, public.pe_num(r, 'consumo_km_l')),
      desgaste_km_gs = greatest(0, public.pe_num(r, 'desgaste_km_gs'))::bigint,
      remuneracion_hora_gs = greatest(0, public.pe_num(r, 'remuneracion_hora_gs'))::bigint,
      factor_ocupacion = least(1, greatest(0.1, public.pe_num(r, 'factor_ocupacion'))),
      activo = coalesce((r ->> 'activo')::boolean, activo)
    where codigo = r ->> 'codigo';
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p -> 'zonas', '[]'::jsonb)) loop
    insert into public.zonas_envio (departamento, activo) values (r ->> 'departamento', coalesce((r ->> 'activo')::boolean, true))
    on conflict (departamento) do update set activo = excluded.activo;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p -> 'bloques', '[]'::jsonb)) loop
    begin
      update public.bloques_pe set
        retiro_desde = (r ->> 'retiro_desde')::time, retiro_hasta = (r ->> 'retiro_hasta')::time,
        entrega_desde = (r ->> 'entrega_desde')::time, entrega_hasta = (r ->> 'entrega_hasta')::time,
        corte = (r ->> 'corte')::time, corte_dia_anterior = coalesce((r ->> 'corte_dia_anterior')::boolean, false),
        activo = coalesce((r ->> 'activo')::boolean, activo)
      where codigo = r ->> 'codigo';
    exception when invalid_datetime_format or check_violation or datetime_field_overflow then
      raise exception 'Revisá los horarios del bloque %: el inicio tiene que ser antes del fin', r ->> 'codigo';
    end;
  end loop;
  perform public.pe_auditar('parametro', 'pasamanos_envios', 'guardado', p);
end;
$$;

create or replace function public.pe_resumen_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  return jsonb_build_object(
    'comercios_pendientes', (select count(*) from public.comercios_logisticos where estado = 'pendiente'),
    'comercios_activos', (select count(*) from public.comercios_logisticos where estado = 'aprobado'),
    'conductores_pendientes', (select count(*) from public.conductores where estado = 'pendiente'),
    'conductores_habilitados', (select count(*) from public.conductores c where public.pe_conductor_habilitado(c.id)),
    'conductores_suspendidos', (select count(*) from public.conductores where estado = 'suspendido'),
    'vehiculos_pendientes', (select count(*) from public.vehiculos where estado = 'pendiente' and activo),
    'docs_pendientes', (select count(*) from public.docs_logistica where estado = 'pendiente'),
    'docs_por_vencer', (select count(*) from public.docs_logistica where estado = 'aprobado' and vence between current_date and current_date + public.pe_param('pe_aviso_vencimiento_dias', 15)::int),
    'envios_hoy', (select count(*) from public.envios_pe where creado_en >= date_trunc('day', now())),
    'envios_pagados', (select count(*) from public.envios_pe where estado = 'pagado'),
    'envios_pago_pendiente', (select count(*) from public.envios_pe where estado = 'pago_pendiente'),
    'pagos_por_verificar', (select count(*) from public.pagos_pe where estado = 'comprobante_recibido'),
    'reembolsos_pendientes', (select count(*) from public.envios_pe where estado = 'reembolso_pendiente'),
    'envios_sin_ruta', (select count(*) from public.envios_pe where estado = 'pagado' and ruta_id is null),
    'rutas_en_revision', (select count(*) from public.rutas_pe where estado = 'en_revision'),
    'rutas_sin_conductor', (select count(*) from public.rutas_pe where estado = 'publicada'),
    'rutas_asignadas', (select count(*) from public.rutas_pe where estado in ('asignada', 'en_curso')),
    'modo_prueba', public.pe_param('pe_modo_prueba', 1) = 1);
end;
$$;

-- Permisos
revoke execute on function public.pe_construir_ruta(uuid) from public, anon, authenticated;
revoke execute on function public.pe_avisar_ruta(uuid) from public, anon, authenticated;
revoke execute on function public.pe_decidir_ruta(uuid) from public, anon, authenticated;
revoke execute on function public.pe_rutas_auto() from public, anon, authenticated;
revoke execute on function public.pe_motivo_no_apto(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.pe_costo_ruta(numeric, numeric, text) from public, anon;
revoke execute on function public.pe_tipo_minimo(numeric, numeric) from public, anon;
revoke execute on function public.pe_armar_rutas(date, text) from public, anon;
grant execute on function public.pe_armar_rutas(date, text), public.pe_publicar_ruta(uuid, bigint), public.pe_desarmar_ruta(uuid, text),
  public.pe_rutas_disponibles(), public.pe_aceptar_ruta(uuid, uuid), public.pe_soltar_ruta(uuid, text), public.pe_mis_rutas(),
  public.pe_cancelar_envio(uuid, text), public.pe_guardar_parametros(jsonb), public.pe_resumen_admin(),
  public.pe_ahora_local(), public.pe_corte(date, text) to authenticated;
