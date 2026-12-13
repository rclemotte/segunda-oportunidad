-- 0062 · Pasamanos Envíos · Tanda 5: liquidación semanal de conductores, reserva por paquete, siniestros e indicadores
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0058 a 0061.
--
-- Decisiones de Riccardo (2026-12-13):
-- * A los conductores se les paga una vez por semana, a mano, por transferencia.
--   El sistema arma la liquidación (rutas terminadas hasta el domingo) y el admin la marca pagada con el número de operación.
-- * Reserva de contingencia por paquete entregado: solo registro (no mueve dinero), para cubrir siniestros sin seguro.
-- * Siniestros (extravío, daño, robo...): expediente con todo el historial del envío para el seguro o el abogado.

select set_config('app.sistema', 'si', false);

insert into public.ajustes (clave, valor) values
  ('pe_reserva_paquete_gs', 500)   -- se aparta por cada paquete entregado
on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Liquidaciones de conductores
-- ─────────────────────────────────────────────────────────────
create sequence if not exists public.liquidaciones_pe_seq;

create table if not exists public.liquidaciones_pe (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default ('LQ-' || lpad(nextval('public.liquidaciones_pe_seq')::text, 6, '0')),
  conductor_id uuid not null references public.conductores (id) on delete restrict,
  desde date not null,
  hasta date not null,
  rutas int not null default 0,
  entregas int not null default 0,
  monto_gs bigint not null default 0,      -- suma de las rutas
  ajuste_gs bigint not null default 0,     -- bono (+) o descuento (-) del admin
  ajuste_motivo text,
  total_gs bigint generated always as (monto_gs + ajuste_gs) stored,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'pagada', 'anulada')),
  banco text not null default '',
  cuenta_numero text not null default '',
  cuenta_titular text not null default '',
  cuenta_ci text not null default '',
  referencia_banco text unique,
  pagada_en timestamptz,
  motivo_anulacion text,
  prueba boolean not null default true,
  creado_en timestamptz not null default now()
);
create index if not exists liquidaciones_pe_conductor_idx on public.liquidaciones_pe (conductor_id, creado_en desc);

alter table public.rutas_pe add column if not exists liquidacion_id uuid references public.liquidaciones_pe (id) on delete set null;

alter table public.liquidaciones_pe enable row level security;
drop policy if exists liquidaciones_pe_ver on public.liquidaciones_pe;
create policy liquidaciones_pe_ver on public.liquidaciones_pe for select
  using (public.es_admin() or exists (select 1 from public.conductores c where c.id = conductor_id and c.perfil_id = auth.uid()));
grant select on public.liquidaciones_pe to authenticated;

-- Arma una liquidación por conductor con las rutas terminadas hasta esa fecha que todavía no se liquidaron
create or replace function public.pe_generar_liquidaciones(p_hasta date default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  -- por defecto: hasta el domingo pasado (hora de Paraguay)
  v_hasta date := coalesce(p_hasta, public.pe_ahora_local()::date - extract(isodow from public.pe_ahora_local())::int);
  c record;
  v_id uuid;
  v_n int := 0;
begin
  if auth.uid() is not null and not public.es_admin() then raise exception 'Solo el admin'; end if;
  perform pg_advisory_xact_lock(hashtext('pe_liquidaciones'));
  for c in
    select co.*, min(r.fecha) as desde, count(*) as rutas, sum(r.pago_conductor_gs) as monto, bool_or(r.prueba) as prueba
    from public.rutas_pe r join public.conductores co on co.id = r.conductor_id
    where r.estado = 'finalizada' and r.liquidacion_id is null and r.fecha <= v_hasta
    group by co.id
  loop
    insert into public.liquidaciones_pe (conductor_id, desde, hasta, rutas, monto_gs, banco, cuenta_numero, cuenta_titular, cuenta_ci, prueba)
    values (c.id, c.desde, v_hasta, c.rutas, c.monto, c.banco, c.cuenta_numero, c.cuenta_titular, c.cuenta_ci, coalesce(c.prueba, true))
    returning id into v_id;
    update public.rutas_pe set liquidacion_id = v_id
      where conductor_id = c.id and estado = 'finalizada' and liquidacion_id is null and fecha <= v_hasta;
    update public.liquidaciones_pe set entregas = (
      select count(*) from public.envios_pe e join public.rutas_pe r on r.id = e.ruta_id where r.liquidacion_id = v_id and e.estado = 'entregado')
      where id = v_id;
    perform public.notificar(c.perfil_id, 'Tu liquidación de la semana', 'Gs ' || public.pe_gs(c.monto) || ' por ' || c.rutas || ' rutas. Te transferimos en los próximos días.', '/envios/conductor/cobros', null, false);
    v_n := v_n + 1;
  end loop;
  if v_n > 0 then
    perform public.notificar_equipo('Liquidaciones de conductores', v_n || ' liquidaciones para pagar.', '/admin/pasamanos-envios/liquidaciones', null, true);
  end if;
  return v_n;
end;
$$;

do $$ begin
  perform cron.unschedule('pasamanos-envios-liquidaciones');
exception when others then null;
end $$;
-- lunes 10:00 de Paraguay (13:00 UTC)
select cron.schedule('pasamanos-envios-liquidaciones', '0 13 * * 1', 'select public.pe_generar_liquidaciones()');

create or replace function public.pe_ajustar_liquidacion(p_liq uuid, p_monto bigint, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo del ajuste'; end if;
  update public.liquidaciones_pe set ajuste_gs = p_monto, ajuste_motivo = left(trim(p_motivo), 300)
  where id = p_liq and estado = 'pendiente' and monto_gs + p_monto >= 0;
  if not found then raise exception 'No se puede ajustar: ya está pagada o el total quedaría negativo'; end if;
  perform public.pe_auditar('liquidacion', p_liq::text, 'ajuste', jsonb_build_object('monto', p_monto, 'motivo', p_motivo));
end;
$$;

create or replace function public.pe_pagar_liquidacion(p_liq uuid, p_referencia text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  l public.liquidaciones_pe;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if coalesce(trim(p_referencia), '') = '' then raise exception 'Escribí el número de operación de la transferencia'; end if;
  if exists (select 1 from public.liquidaciones_pe where referencia_banco = trim(p_referencia)) then
    raise exception 'Ese número de operación ya se usó en otra liquidación';
  end if;
  update public.liquidaciones_pe set estado = 'pagada', referencia_banco = trim(p_referencia), pagada_en = now()
  where id = p_liq and estado = 'pendiente' returning * into l;
  if not found then raise exception 'Esta liquidación no está pendiente'; end if;
  perform public.notificar((select perfil_id from public.conductores where id = l.conductor_id), 'Te pagamos ' || l.codigo,
    'Transferimos Gs ' || public.pe_gs(l.total_gs) || ' (operación ' || trim(p_referencia) || ').', '/envios/conductor/cobros', null, true);
  perform public.pe_auditar('liquidacion', p_liq::text, 'pagada', jsonb_build_object('referencia', p_referencia, 'total', l.total_gs));
end;
$$;

create or replace function public.pe_anular_liquidacion(p_liq uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  update public.liquidaciones_pe set estado = 'anulada', motivo_anulacion = left(trim(p_motivo), 300) where id = p_liq and estado = 'pendiente';
  if not found then raise exception 'Solo se anulan liquidaciones pendientes'; end if;
  update public.rutas_pe set liquidacion_id = null where liquidacion_id = p_liq;   -- vuelven a la próxima liquidación
  perform public.pe_auditar('liquidacion', p_liq::text, 'anulada', jsonb_build_object('motivo', p_motivo));
end;
$$;

-- Lo que el conductor tiene ganado y todavía no se liquidó
create or replace function public.pe_mis_cobros()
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
  if not found then return null; end if;
  return jsonb_build_object(
    'por_liquidar_gs', coalesce((select sum(pago_conductor_gs) from public.rutas_pe where conductor_id = c.id and estado = 'finalizada' and liquidacion_id is null), 0),
    'rutas_por_liquidar', (select count(*) from public.rutas_pe where conductor_id = c.id and estado = 'finalizada' and liquidacion_id is null),
    'pendiente_pago_gs', coalesce((select sum(total_gs) from public.liquidaciones_pe where conductor_id = c.id and estado = 'pendiente'), 0),
    'cobrado_gs', coalesce((select sum(total_gs) from public.liquidaciones_pe where conductor_id = c.id and estado = 'pagada'), 0),
    'cuenta', nullif(trim(c.banco || ' ' || c.cuenta_numero), ''),
    'rutas', coalesce((select jsonb_agg(jsonb_build_object('codigo', r.codigo, 'fecha', r.fecha, 'paquetes', r.paquetes, 'pago_conductor_gs', r.pago_conductor_gs,
                 'liquidacion', l.codigo, 'estado_liquidacion', l.estado) order by r.fecha desc)
               from public.rutas_pe r left join public.liquidaciones_pe l on l.id = r.liquidacion_id
               where r.conductor_id = c.id and r.estado = 'finalizada' and r.fecha >= public.pe_ahora_local()::date - 60), '[]'::jsonb));
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Reserva de contingencia (solo registro)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.reserva_pe (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('aporte', 'uso', 'ajuste')),
  monto_gs bigint not null,               -- aporte y ajuste positivo suman; uso resta (se guarda negativo)
  envio_id uuid references public.envios_pe (id) on delete set null,
  siniestro_id uuid,
  nota text not null default '',
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now()
);
create unique index if not exists reserva_pe_aporte_uidx on public.reserva_pe (envio_id) where tipo = 'aporte';
alter table public.reserva_pe enable row level security;
drop policy if exists reserva_pe_ver on public.reserva_pe;
create policy reserva_pe_ver on public.reserva_pe for select using (public.es_admin());
grant select on public.reserva_pe to authenticated;

create or replace function public.pe_reserva_al_entregar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado = 'entregado' and old.estado is distinct from 'entregado' and public.pe_param('pe_reserva_paquete_gs', 500) > 0 then
    insert into public.reserva_pe (tipo, monto_gs, envio_id, nota)
    values ('aporte', public.pe_param('pe_reserva_paquete_gs', 500)::bigint, new.id, 'Paquete entregado ' || new.codigo)
    on conflict (envio_id) where tipo = 'aporte' do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists envios_pe_reserva on public.envios_pe;
create trigger envios_pe_reserva after update of estado on public.envios_pe
  for each row execute function public.pe_reserva_al_entregar();

-- Envíos ya entregados antes de esta migración
insert into public.reserva_pe (tipo, monto_gs, envio_id, nota)
select 'aporte', public.pe_param('pe_reserva_paquete_gs', 500)::bigint, e.id, 'Paquete entregado ' || e.codigo
from public.envios_pe e where e.estado = 'entregado'
on conflict (envio_id) where tipo = 'aporte' do nothing;

create or replace function public.pe_ajustar_reserva(p_monto bigint, p_nota text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if coalesce(p_monto, 0) = 0 or coalesce(trim(p_nota), '') = '' then raise exception 'Escribí el monto y el motivo'; end if;
  insert into public.reserva_pe (tipo, monto_gs, nota, creado_por) values ('ajuste', p_monto, left(trim(p_nota), 300), auth.uid());
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Siniestros
-- ─────────────────────────────────────────────────────────────
create sequence if not exists public.siniestros_pe_seq;

create table if not exists public.siniestros_pe (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default ('SN-' || lpad(nextval('public.siniestros_pe_seq')::text, 6, '0')),
  envio_id uuid not null references public.envios_pe (id) on delete restrict,
  ruta_id uuid references public.rutas_pe (id) on delete set null,
  conductor_id uuid references public.conductores (id) on delete set null,
  tipo text not null check (tipo in ('extravio', 'dano', 'robo', 'accidente', 'faltante', 'otro')),
  descripcion text not null,
  monto_reclamado_gs bigint not null default 0 check (monto_reclamado_gs >= 0),
  fotos text[] not null default '{}',
  reportado_por text not null check (reportado_por in ('comercio', 'admin', 'conductor')),
  estado text not null default 'abierto' check (estado in ('abierto', 'en_revision', 'pagado', 'rechazado')),
  resolucion text,
  monto_pagado_gs bigint not null default 0,
  pagado_desde text check (pagado_desde in ('reserva', 'conductor', 'seguro', 'pasamanos')),
  referencia_pago text,
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  cerrado_en timestamptz
);
create index if not exists siniestros_pe_envio_idx on public.siniestros_pe (envio_id);
alter table public.siniestros_pe enable row level security;
drop policy if exists siniestros_pe_ver on public.siniestros_pe;
create policy siniestros_pe_ver on public.siniestros_pe for select
  using (public.es_admin() or exists (select 1 from public.envios_pe e where e.id = envio_id and e.comercio_id = public.pe_mi_comercio()));
grant select on public.siniestros_pe to authenticated;

create or replace function public.pe_reportar_siniestro(p_envio uuid, p_tipo text, p_descripcion text, p_monto bigint, p_fotos text[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_pe;
  v_admin boolean := public.es_admin();
  v_id uuid;
  v_cond uuid;
begin
  select * into e from public.envios_pe where id = p_envio;
  if not found or (not v_admin and e.comercio_id is distinct from public.pe_mi_comercio()) then raise exception 'Envío no encontrado'; end if;
  if e.estado in ('sin_ubicacion', 'cotizado', 'pago_pendiente', 'cancelado', 'reembolsado') then
    raise exception 'Este envío todavía no salió: si hay un problema, cancelalo';
  end if;
  if coalesce(trim(p_descripcion), '') = '' then raise exception 'Contanos qué pasó'; end if;
  if p_tipo not in ('extravio', 'dano', 'robo', 'accidente', 'faltante', 'otro') then raise exception 'Tipo no válido'; end if;
  if exists (select 1 from public.siniestros_pe where envio_id = p_envio and estado in ('abierto', 'en_revision')) then
    raise exception 'Ya hay un reclamo abierto para este envío';
  end if;
  select conductor_id into v_cond from public.rutas_pe where id = e.ruta_id;
  insert into public.siniestros_pe (envio_id, ruta_id, conductor_id, tipo, descripcion, monto_reclamado_gs, fotos, reportado_por, creado_por)
  values (p_envio, e.ruta_id, v_cond, p_tipo, left(trim(p_descripcion), 2000), least(greatest(coalesce(p_monto, 0), 0), e.valor_declarado_gs),
          coalesce(p_fotos, '{}'), case when v_admin then 'admin' else 'comercio' end, auth.uid())
  returning id into v_id;
  perform public.pe_log(p_envio, e.estado, 'siniestro', 'Se abrió un reclamo (' || p_tipo || ')', case when v_admin then 'admin' else 'comercio' end, false, null, null, p_fotos);
  perform public.notificar_equipo('Reclamo de envío', e.codigo || ': ' || p_tipo || '. ' || left(trim(p_descripcion), 150), '/admin/pasamanos-envios/siniestros', null, true);
  return v_id;
end;
$$;

-- Admin resuelve: en revisión, pagado (desde la reserva, el conductor, el seguro o Pasamanos) o rechazado
create or replace function public.pe_resolver_siniestro(p_id uuid, p_estado text, p_resolucion text, p_monto bigint default 0,
                                                        p_desde text default null, p_referencia text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.siniestros_pe;
  v_cod text;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into s from public.siniestros_pe where id = p_id for update;
  if not found then raise exception 'Reclamo no encontrado'; end if;
  if s.estado in ('pagado', 'rechazado') then raise exception 'Este reclamo ya está cerrado'; end if;
  if p_estado not in ('en_revision', 'pagado', 'rechazado') then raise exception 'Estado no válido'; end if;
  if p_estado <> 'en_revision' and coalesce(trim(p_resolucion), '') = '' then raise exception 'Escribí la resolución'; end if;
  if p_estado = 'pagado' then
    if coalesce(p_monto, 0) <= 0 then raise exception 'Escribí el monto pagado'; end if;
    if p_desde not in ('reserva', 'conductor', 'seguro', 'pasamanos') then raise exception 'Elegí de dónde sale el pago'; end if;
    if coalesce(trim(p_referencia), '') = '' then raise exception 'Escribí el número de operación'; end if;
  end if;
  update public.siniestros_pe set estado = p_estado, resolucion = nullif(left(trim(coalesce(p_resolucion, '')), 2000), ''),
    monto_pagado_gs = case when p_estado = 'pagado' then p_monto else 0 end,
    pagado_desde = case when p_estado = 'pagado' then p_desde end, referencia_pago = case when p_estado = 'pagado' then trim(p_referencia) end,
    cerrado_en = case when p_estado in ('pagado', 'rechazado') then now() end
  where id = p_id;
  select codigo into v_cod from public.envios_pe where id = s.envio_id;
  if p_estado = 'pagado' and p_desde = 'reserva' then
    insert into public.reserva_pe (tipo, monto_gs, envio_id, siniestro_id, nota, creado_por)
    values ('uso', -p_monto, s.envio_id, p_id, s.codigo || ' · ' || v_cod, auth.uid());
  end if;
  if p_estado in ('pagado', 'rechazado') then
    perform public.notificar(public.pe_perfil_comercio(s.envio_id), 'Reclamo ' || s.codigo || ': ' || case when p_estado = 'pagado' then 'pagado' else 'rechazado' end,
      left(trim(p_resolucion), 200), '/envios/comercio/envios/' || s.envio_id, null, true);
  end if;
  perform public.pe_auditar('siniestro', p_id::text, p_estado, jsonb_build_object('monto', p_monto, 'desde', p_desde, 'ref', p_referencia));
end;
$$;

-- Expediente completo de un envío (para el seguro, el abogado o un reclamo). Solo admin.
create or replace function public.pe_expediente(p_envio uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  e public.envios_pe;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into e from public.envios_pe where id = p_envio;
  if not found then raise exception 'Envío no encontrado'; end if;
  return jsonb_build_object(
    'envio', to_jsonb(e) - 'token',
    'comercio', (select jsonb_build_object('nombre', c.nombre, 'razon_social', c.razon_social, 'ruc', c.ruc, 'telefono', c.telefono, 'email', c.email)
                 from public.comercios_logisticos c where c.id = e.comercio_id),
    'pago', (select jsonb_build_object('referencia', g.referencia, 'monto_gs', g.monto_gs, 'estado', g.estado, 'referencia_banco', g.referencia_banco, 'acreditado_en', g.acreditado_en)
             from public.pagos_pe g where g.id = e.pago_id),
    'ruta', (select jsonb_build_object('codigo', r.codigo, 'fecha', r.fecha, 'bloque', r.bloque, 'estado', r.estado, 'aceptada_en', r.aceptada_en,
                     'iniciada_en', r.iniciada_en, 'finalizada_en', r.finalizada_en, 'km', r.km)
             from public.rutas_pe r where r.id = e.ruta_id),
    'conductor', (select jsonb_build_object('nombre', co.nombre || ' ' || co.apellido, 'cedula', co.cedula, 'telefono', co.telefono, 'nivel', co.nivel,
                     'vehiculo', trim(tv.nombre || ' ' || v.marca || ' ' || v.modelo), 'matricula', v.matricula)
                  from public.rutas_pe r join public.conductores co on co.id = r.conductor_id
                  left join public.vehiculos v on v.id = r.vehiculo_id left join public.tipos_vehiculo tv on tv.codigo = v.tipo
                  where r.id = e.ruta_id),
    'eventos', coalesce((select jsonb_agg(jsonb_build_object('cuando', ev.creado_en, 'estado', ev.estado, 'tipo', ev.tipo, 'nota', ev.nota,
                     'actor', ev.actor, 'lat', ev.lat, 'lng', ev.lng, 'evidencia', ev.evidencia, 'publico', ev.publico) order by ev.id)
                 from public.envio_pe_eventos ev where ev.envio_id = e.id), '[]'::jsonb),
    'siniestros', coalesce((select jsonb_agg(to_jsonb(s) order by s.creado_en) from public.siniestros_pe s where s.envio_id = e.id), '[]'::jsonb),
    'aceptaciones', coalesce((select jsonb_agg(jsonb_build_object('documento', a.documento, 'version', a.version, 'hash', a.hash_texto, 'ip', a.ip, 'cuando', a.aceptado_en))
                 from public.aceptaciones_logistica a
                 where a.perfil_id in ((select perfil_id from public.comercios_logisticos where id = e.comercio_id),
                                       (select co.perfil_id from public.rutas_pe r join public.conductores co on co.id = r.conductor_id where r.id = e.ruta_id))), '[]'::jsonb),
    'generado_en', now());
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Indicadores (panel admin)
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_indicadores(p_dias int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_desde timestamptz := now() - make_interval(days => greatest(1, least(p_dias, 365)));
  v_ent int; v_fal int; v_dev int;
  v_ingreso bigint; v_pago bigint; v_rutas int; v_km numeric; v_acept numeric;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select count(*) filter (where estado = 'entregado'), count(*) filter (where estado = 'entrega_fallida'), count(*) filter (where estado = 'devuelto')
    into v_ent, v_fal, v_dev
  from public.envios_pe where estado_desde >= v_desde;
  select count(*), coalesce(sum(ingreso_gs), 0), coalesce(sum(pago_conductor_gs), 0), coalesce(avg(km), 0),
         coalesce(avg(extract(epoch from (aceptada_en - publicada_en)) / 60) filter (where aceptada_en is not null and publicada_en is not null), 0)
    into v_rutas, v_ingreso, v_pago, v_km, v_acept
  from public.rutas_pe where estado = 'finalizada' and finalizada_en >= v_desde;
  return jsonb_build_object(
    'dias', p_dias,
    'entregados', v_ent, 'fallidos', v_fal + v_dev,
    'tasa_entrega', case when v_ent + v_fal + v_dev > 0 then round(100.0 * v_ent / (v_ent + v_fal + v_dev), 1) end,
    'rutas', v_rutas, 'km_promedio', round(v_km, 1), 'minutos_aceptacion', round(v_acept),
    'ingreso_gs', v_ingreso, 'pago_conductores_gs', v_pago, 'contribucion_gs', v_ingreso - v_pago,
    'contribucion_paquete_gs', case when v_ent > 0 then round((v_ingreso - v_pago)::numeric / v_ent) end,
    'reserva_gs', coalesce((select sum(monto_gs) from public.reserva_pe), 0),
    'siniestros_abiertos', (select count(*) from public.siniestros_pe where estado in ('abierto', 'en_revision')),
    'siniestros_pagados_gs', coalesce((select sum(monto_pagado_gs) from public.siniestros_pe where estado = 'pagado' and cerrado_en >= v_desde), 0),
    'liquidaciones_pendientes_gs', coalesce((select sum(total_gs) from public.liquidaciones_pe where estado = 'pendiente'), 0),
    'por_liquidar_gs', coalesce((select sum(pago_conductor_gs) from public.rutas_pe where estado = 'finalizada' and liquidacion_id is null), 0));
end;
$$;

-- Parámetros: suma la reserva por paquete y los intentos del código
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
                 'pe_max_entregas_ruta', 'pe_velocidad_kmh', 'pe_minutos_parada', 'pe_liberar_horas',
                 'pe_intentos_codigo', 'pe_reserva_paquete_gs') then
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

-- Permisos
revoke execute on function public.pe_reserva_al_entregar() from public, anon, authenticated;
revoke execute on function public.pe_generar_liquidaciones(date) from public, anon;
grant execute on function public.pe_generar_liquidaciones(date), public.pe_ajustar_liquidacion(uuid, bigint, text),
  public.pe_pagar_liquidacion(uuid, text), public.pe_anular_liquidacion(uuid, text), public.pe_mis_cobros(),
  public.pe_ajustar_reserva(bigint, text), public.pe_reportar_siniestro(uuid, text, text, bigint, text[]),
  public.pe_resolver_siniestro(uuid, text, text, bigint, text, text), public.pe_expediente(uuid), public.pe_indicadores(int),
  public.pe_guardar_parametros(jsonb) to authenticated;
