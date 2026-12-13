-- 0064 · Pasamanos Ads · Tanda 2: pago por transferencia, activación y fin automáticos, recibos,
-- pausar, renovar, suspender y reembolsos.
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0063 (Pasamanos Ads base) y pg_cron (0037).
--
-- Decisiones de Riccardo (2026-12-13):
-- * Se paga por adelantado, por transferencia. Ninguna campaña se activa sin el pago acreditado
--   (el admin lo ve en el extracto y anota el número de operación).
-- * Recibo propio "no válido como factura" hasta que Pasamanos facture este servicio.
-- * Pausar no devuelve ni agrega días. Reembolso solo si Pasamanos suspende sin culpa del anunciante
--   (la parte no usada). Las renovaciones no son automáticas: se avisa antes del fin.

select set_config('app.sistema', 'si', false);

insert into public.ajustes (clave, valor) values
  ('ads_rechazo_extiende_horas', 24)   -- si se rechaza un comprobante, el lugar se guarda este tiempo más
on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Campañas: fechas de cada paso
-- ─────────────────────────────────────────────────────────────
alter table public.ads_campanas add column if not exists pagada_en timestamptz;
alter table public.ads_campanas add column if not exists activada_en timestamptz;
alter table public.ads_campanas add column if not exists pausada_en timestamptz;
alter table public.ads_campanas add column if not exists finalizada_en timestamptz;
alter table public.ads_campanas add column if not exists aviso_renovar_en timestamptz;
alter table public.ads_campanas add column if not exists suspension_culpa boolean;

-- Referencia para el concepto de la transferencia: AD-000001 (= número de campaña)
create or replace function public.ads_referencia(p_numero bigint)
returns text
language sql
immutable
as $$
  select 'AD-' || lpad(p_numero::text, 6, '0');
$$;

-- ─────────────────────────────────────────────────────────────
-- Pagos (uno por campaña) y recibos
-- ─────────────────────────────────────────────────────────────
create sequence if not exists public.ads_recibos_seq;

create table if not exists public.ads_pagos (
  id uuid primary key default gen_random_uuid(),
  campana_id uuid not null unique references public.ads_campanas (id) on delete restrict,
  anunciante_id uuid not null references public.ads_anunciantes (id) on delete restrict,
  referencia text not null,
  monto_gs bigint not null check (monto_gs > 0),
  estado text not null default 'comprobante_recibido' check (estado in ('comprobante_recibido', 'acreditado', 'rechazado', 'anulado')),
  comprobante_path text,
  comprobante_en timestamptz,
  referencia_banco text,           -- número de operación visto en el extracto
  acreditado_en timestamptz,
  acreditado_por uuid references public.perfiles (id) on delete set null,
  recibo_numero text unique,       -- RA-000001, se asigna al acreditar
  motivo text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists ads_pagos_anunciante_idx on public.ads_pagos (anunciante_id);
create unique index if not exists ads_pagos_ref_banco_uidx on public.ads_pagos (referencia_banco) where referencia_banco is not null;

create sequence if not exists public.ads_reembolsos_seq;

create table if not exists public.ads_reembolsos (
  id uuid primary key default gen_random_uuid(),
  referencia text not null unique default ('RAD-' || lpad(nextval('public.ads_reembolsos_seq')::text, 6, '0')),
  campana_id uuid not null references public.ads_campanas (id) on delete restrict,
  anunciante_id uuid not null references public.ads_anunciantes (id) on delete restrict,
  monto_gs bigint not null check (monto_gs > 0),
  motivo text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'pagado', 'anulado')),
  operacion text,
  resuelto_en timestamptz,
  resuelto_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now()
);
create index if not exists ads_reembolsos_campana_idx on public.ads_reembolsos (campana_id);

alter table public.ads_pagos enable row level security;
alter table public.ads_reembolsos enable row level security;
drop policy if exists ads_pagos_ver on public.ads_pagos;
create policy ads_pagos_ver on public.ads_pagos for select using (
  public.es_admin() or exists (select 1 from public.ads_anunciantes a where a.id = anunciante_id and a.perfil_id = auth.uid()));
drop policy if exists ads_reembolsos_ver on public.ads_reembolsos;
create policy ads_reembolsos_ver on public.ads_reembolsos for select using (
  public.es_admin() or exists (select 1 from public.ads_anunciantes a where a.id = anunciante_id and a.perfil_id = auth.uid()));
grant select on public.ads_pagos, public.ads_reembolsos to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Inventario: un comprobante en revisión también guarda el lugar
-- ─────────────────────────────────────────────────────────────
create or replace function public.ads_ocupa(c public.ads_campanas)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select c.estado in ('en_revision', 'programada', 'activa', 'pausada')
      or (c.estado = 'pendiente_pago' and (coalesce(c.reserva_hasta, now()) > now()
          or exists (select 1 from public.ads_pagos g where g.campana_id = c.id and g.estado = 'comprobante_recibido')));
$$;
revoke execute on function public.ads_ocupa(public.ads_campanas) from public, anon;

-- Campaña del usuario actual (o cualquiera si es admin), bloqueada para actualizar
create or replace function public.ads_campana_propia(p_id uuid)
returns public.ads_campanas
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ads_campanas;
begin
  select c2.* into c from public.ads_campanas c2 join public.ads_anunciantes a on a.id = c2.anunciante_id
  where c2.id = p_id and (a.perfil_id = auth.uid() or public.es_admin()) for update of c2;
  if not found then raise exception 'Campaña no encontrada'; end if;
  return c;
end;
$$;
revoke execute on function public.ads_campana_propia(uuid) from public, anon, authenticated;

create or replace function public.ads_perfil_de(p_anunciante uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select perfil_id from public.ads_anunciantes where id = p_anunciante;
$$;
revoke execute on function public.ads_perfil_de(uuid) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- Pago: el anunciante sube el comprobante
-- ─────────────────────────────────────────────────────────────
create or replace function public.ads_subir_comprobante(p_campana uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ads_campanas;
  a public.ads_anunciantes;
  g public.ads_pagos;
begin
  select c2.* into c from public.ads_campanas c2 join public.ads_anunciantes x on x.id = c2.anunciante_id
  where c2.id = p_campana and x.perfil_id = auth.uid() for update of c2;
  if not found then raise exception 'Campaña no encontrada'; end if;
  if c.estado <> 'pendiente_pago' then raise exception 'Esta campaña no está esperando un pago'; end if;
  if split_part(coalesce(p_path, ''), '/', 1) <> auth.uid()::text then raise exception 'Archivo no válido'; end if;
  select * into g from public.ads_pagos where campana_id = c.id for update;
  if found and g.estado = 'acreditado' then raise exception 'Este pago ya está acreditado'; end if;
  if coalesce(c.reserva_hasta, now()) <= now() and not (found and g.estado = 'comprobante_recibido') then
    raise exception 'Venció la reserva del lugar: cancelá esta campaña y creá una nueva';
  end if;
  select * into a from public.ads_anunciantes where id = c.anunciante_id;
  insert into public.ads_pagos (campana_id, anunciante_id, referencia, monto_gs, estado, comprobante_path, comprobante_en)
  values (c.id, c.anunciante_id, public.ads_referencia(c.numero), c.total_gs, 'comprobante_recibido', p_path, now())
  on conflict (campana_id) do update set comprobante_path = excluded.comprobante_path, comprobante_en = now(),
    estado = 'comprobante_recibido', monto_gs = excluded.monto_gs, motivo = null, actualizado_en = now();
  perform public.ads_auditar('pago', c.id::text, 'comprobante', jsonb_build_object('path', p_path));
  perform public.notificar_equipo('Pago de publicidad para verificar',
    a.nombre || ' · ' || public.ads_referencia(c.numero) || ' por Gs ' || to_char(c.total_gs, 'FM999G999G999') || '. Verificalo en el banco.',
    '/admin/ads/pagos', null, true);
end;
$$;

-- Admin: acredita (lo vio en el extracto) o rechaza el comprobante.
-- Si al acreditar la fecha de inicio ya pasó, la campaña se corre a hoy manteniendo sus días (si hay lugar).
create or replace function public.ads_revisar_pago(p_campana uuid, p_acreditar boolean, p_referencia_banco text default null,
  p_motivo text default null, p_mover_fechas boolean default true)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ads_campanas;
  g public.ads_pagos;
  v_desde date;
  v_hasta date;
  v_estado text;
  v_recibo text;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into c from public.ads_campanas where id = p_campana for update;
  if not found then raise exception 'Campaña no encontrada'; end if;
  select * into g from public.ads_pagos where campana_id = p_campana for update;
  if not found or g.estado <> 'comprobante_recibido' then raise exception 'No hay un comprobante para revisar'; end if;

  if not p_acreditar then
    if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
    update public.ads_pagos set estado = 'rechazado', motivo = trim(p_motivo), actualizado_en = now() where id = g.id;
    update public.ads_campanas set reserva_hasta = greatest(coalesce(reserva_hasta, now()),
      now() + make_interval(hours => public.ads_param('ads_rechazo_extiende_horas', 24)::int)), actualizado_en = now()
    where id = c.id;
    perform public.ads_auditar('pago', c.id::text, 'rechazado', jsonb_build_object('motivo', p_motivo));
    perform public.notificar(public.ads_perfil_de(c.anunciante_id), 'Revisá el pago de tu campaña',
      'Campaña #' || c.numero || ': ' || trim(p_motivo), '/anunciar/campanas/' || c.id, null, true);
    return 'rechazado';
  end if;

  if c.estado <> 'pendiente_pago' then raise exception 'La campaña no está esperando el pago (está %)', c.estado; end if;
  if coalesce(trim(p_referencia_banco), '') = '' then raise exception 'Escribí el número de operación que viste en el extracto del banco'; end if;
  if exists (select 1 from public.ads_pagos where referencia_banco = trim(p_referencia_banco) and id <> g.id)
     or exists (select 1 from public.pagos_pe where referencia_banco = trim(p_referencia_banco)) then
    raise exception 'Esa operación bancaria ya se usó para otro pago';
  end if;

  v_desde := c.desde;
  v_hasta := c.hasta;
  if c.desde < public.ads_hoy() and p_mover_fechas then
    v_desde := public.ads_hoy();
    v_hasta := v_desde + c.dias - 1;
    perform pg_advisory_xact_lock(hashtext('ads:' || c.espacio));
    if exists (select 1 from public.ads_disponibilidad(c.espacio, c.categoria, v_desde, v_hasta, c.id) d
               where d.exclusivo or d.usados + (case when c.exclusivo then d.cupo else c.items end) > d.cupo) then
      raise exception 'No hay lugar para correr la campaña a hoy. Acreditala sin mover las fechas o rechazá el pago y devolvé el dinero.';
    end if;
  end if;

  v_recibo := 'RA-' || lpad(nextval('public.ads_recibos_seq')::text, 6, '0');
  update public.ads_pagos set estado = 'acreditado', referencia_banco = trim(p_referencia_banco), acreditado_en = now(),
    acreditado_por = auth.uid(), recibo_numero = v_recibo, motivo = null, actualizado_en = now()
  where id = g.id;
  v_estado := case when public.ads_dia_inicio(v_desde) <= now() then 'activa' else 'programada' end;
  update public.ads_campanas set estado = v_estado, desde = v_desde, hasta = v_hasta,
    inicio = public.ads_dia_inicio(v_desde), fin = public.ads_dia_inicio(v_hasta + 1),
    pagada_en = now(), activada_en = case when v_estado = 'activa' then now() end, reserva_hasta = null, actualizado_en = now()
  where id = c.id;
  perform public.ads_auditar('pago', c.id::text, 'acreditado', jsonb_build_object('operacion', p_referencia_banco, 'recibo', v_recibo,
    'desde', v_desde, 'movida', v_desde <> c.desde));
  perform public.notificar(public.ads_perfil_de(c.anunciante_id),
    case when v_estado = 'activa' then 'Tu campaña ya está activa' else 'Recibimos el pago de tu campaña' end,
    'Campaña #' || c.numero || case when v_estado = 'activa' then ' se está mostrando hasta el ' || to_char(v_hasta, 'DD/MM')
      else ' empieza el ' || to_char(v_desde, 'DD/MM') end || '. Ya podés descargar el recibo.',
    '/anunciar/campanas/' || c.id, null, true);
  return v_estado;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Pausar y reanudar (no devuelve ni agrega días)
-- ─────────────────────────────────────────────────────────────
create or replace function public.ads_pausar(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ads_campanas := public.ads_campana_propia(p_id);
begin
  if c.estado not in ('activa', 'programada') then raise exception 'Solo se pausa una campaña activa o programada'; end if;
  update public.ads_campanas set estado = 'pausada', pausada_en = now(), actualizado_en = now() where id = p_id;
  perform public.ads_auditar('campana', p_id::text, 'pausada');
end;
$$;

create or replace function public.ads_reanudar(p_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ads_campanas := public.ads_campana_propia(p_id);
  v_estado text;
begin
  if c.estado <> 'pausada' then raise exception 'La campaña no está pausada'; end if;
  if c.fin <= now() then raise exception 'La campaña ya terminó: podés renovarla'; end if;
  v_estado := case when c.inicio > now() then 'programada' else 'activa' end;
  update public.ads_campanas set estado = v_estado, pausada_en = null,
    activada_en = coalesce(activada_en, case when v_estado = 'activa' then now() end), actualizado_en = now()
  where id = p_id;
  perform public.ads_auditar('campana', p_id::text, 'reanudada');
  return v_estado;
end;
$$;

-- No se cancela una campaña con un comprobante en revisión (salvo el admin, que deja el reembolso pendiente)
create or replace function public.ads_cancelar_campana(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ads_campanas := public.ads_campana_propia(p_id);
  g public.ads_pagos;
begin
  if c.estado not in ('borrador', 'en_revision', 'pendiente_pago', 'rechazada') then
    raise exception 'Una campaña pagada no se cancela: podés pausarla';
  end if;
  select * into g from public.ads_pagos where campana_id = p_id for update;
  if found and g.estado = 'comprobante_recibido' then
    if not public.es_admin() then raise exception 'Ya enviaste el comprobante: escribinos para cancelarla'; end if;
    update public.ads_pagos set estado = 'anulado', motivo = 'Campaña cancelada', actualizado_en = now() where id = g.id;
    insert into public.ads_reembolsos (campana_id, anunciante_id, monto_gs, motivo)
    values (p_id, c.anunciante_id, g.monto_gs, 'Campaña cancelada con el comprobante en revisión (anular si el dinero no llegó)');
  end if;
  update public.ads_campanas set estado = 'cancelada', reserva_hasta = null, actualizado_en = now() where id = p_id;
  perform public.ads_auditar('campana', p_id::text, 'cancelada');
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Suspender (admin) y reembolsos
-- ─────────────────────────────────────────────────────────────
-- Sin culpa del anunciante: se devuelve la parte no usada (días que faltan / días contratados).
create or replace function public.ads_suspender(p_id uuid, p_motivo text, p_culpa_anunciante boolean)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ads_campanas;
  g public.ads_pagos;
  v_restantes int;
  v_monto bigint := 0;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  select * into c from public.ads_campanas where id = p_id for update;
  if not found then raise exception 'Campaña no encontrada'; end if;
  if c.estado not in ('programada', 'activa', 'pausada') then raise exception 'Solo se suspende una campaña pagada que no terminó'; end if;
  select * into g from public.ads_pagos where campana_id = p_id and estado = 'acreditado';
  if found and not coalesce(p_culpa_anunciante, false) then
    v_restantes := least(c.dias, greatest(0, ceil(extract(epoch from (c.fin - greatest(now(), c.inicio))) / 86400.0)::int));
    v_monto := round(g.monto_gs * v_restantes::numeric / c.dias);
    if v_monto > 0 then
      insert into public.ads_reembolsos (campana_id, anunciante_id, monto_gs, motivo)
      values (p_id, c.anunciante_id, v_monto, format('Suspendida por Pasamanos: %s días sin usar de %s', v_restantes, c.dias));
    end if;
  end if;
  update public.ads_campanas set estado = 'suspendida', motivo = trim(p_motivo), suspension_culpa = coalesce(p_culpa_anunciante, false),
    actualizado_en = now()
  where id = p_id;
  perform public.ads_auditar('campana', p_id::text, 'suspendida', jsonb_build_object('motivo', p_motivo, 'culpa', p_culpa_anunciante, 'reembolso_gs', v_monto));
  perform public.notificar(public.ads_perfil_de(c.anunciante_id), 'Suspendimos tu campaña',
    'Campaña #' || c.numero || ': ' || trim(p_motivo) || case when v_monto > 0 then '. Te devolvemos Gs ' || to_char(v_monto, 'FM999G999G999') || ' por los días sin usar.' else '' end,
    '/anunciar/campanas/' || c.id, null, true);
  return v_monto;
end;
$$;

create or replace function public.ads_resolver_reembolso(p_id uuid, p_pagado boolean, p_operacion text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.ads_reembolsos;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into r from public.ads_reembolsos where id = p_id for update;
  if not found or r.estado <> 'pendiente' then raise exception 'Este reembolso ya se resolvió'; end if;
  if p_pagado and coalesce(trim(p_operacion), '') = '' then raise exception 'Escribí el número de operación de la transferencia'; end if;
  update public.ads_reembolsos set estado = case when p_pagado then 'pagado' else 'anulado' end,
    operacion = nullif(trim(coalesce(p_operacion, '')), ''), resuelto_en = now(), resuelto_por = auth.uid()
  where id = p_id;
  perform public.ads_auditar('reembolso', p_id::text, case when p_pagado then 'pagado' else 'anulado' end, jsonb_build_object('operacion', p_operacion));
  if p_pagado then
    perform public.notificar(public.ads_perfil_de(r.anunciante_id), 'Te devolvimos el dinero',
      'Reembolso ' || r.referencia || ' por Gs ' || to_char(r.monto_gs, 'FM999G999G999') || ' (operación ' || trim(p_operacion) || ').',
      '/anunciar/campanas/' || r.campana_id, null, true);
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Renovar: copia la campaña con fechas nuevas. Un banner ya aprobado sin cambios no vuelve a revisión.
-- ─────────────────────────────────────────────────────────────
create or replace function public.ads_renovar(p_id uuid, p_desde date default null, p_version text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ads_campanas;
  a public.ads_anunciantes;
  e public.ads_espacios;
  q jsonb;
  v_id uuid;
  v_desde date;
  v_aprobado boolean;
begin
  select c2.* into c from public.ads_campanas c2 join public.ads_anunciantes x on x.id = c2.anunciante_id
  where c2.id = p_id and x.perfil_id = auth.uid();
  if not found then raise exception 'Campaña no encontrada'; end if;
  select * into a from public.ads_anunciantes where id = c.anunciante_id;
  if a.estado <> 'aprobado' then raise exception 'Tu cuenta de anunciante no está aprobada'; end if;
  if public.ads_param('ads_activo', 1) = 0 then raise exception 'Pasamanos Ads está pausado: probá más tarde'; end if;
  if c.estado not in ('programada', 'activa', 'pausada', 'finalizada') then raise exception 'Solo se renueva una campaña que ya se pagó'; end if;
  if exists (select 1 from public.ads_campanas r where r.renovada_de = c.id and r.estado not in ('cancelada', 'rechazada')) then
    raise exception 'Esta campaña ya tiene una renovación';
  end if;
  if p_version is null or not exists (select 1 from public.ads_aceptaciones where perfil_id = auth.uid() and version = p_version) then
    raise exception 'Tenés que aceptar las condiciones de Pasamanos Ads';
  end if;
  select * into e from public.ads_espacios where codigo = c.espacio;
  v_desde := coalesce(p_desde, greatest(c.hasta + 1, public.ads_hoy()));
  if e.objetivo = 'prenda' and exists (select 1 from public.ads_piezas x join public.prendas pr on pr.id = x.prenda_id
      where x.campana_id = c.id and (pr.estado <> 'activa' or pr.moderacion <> 'ok')) then
    raise exception 'Alguno de los productos ya no está publicado: creá una campaña nueva';
  end if;

  perform pg_advisory_xact_lock(hashtext('ads:' || c.espacio));
  q := public.ads_cotizar(jsonb_build_object('espacio', c.espacio, 'duracion', 'personalizada', 'desde', v_desde, 'hasta', v_desde + c.dias - 1,
    'items', c.items, 'exclusivo', c.exclusivo, 'categoria', c.categoria,
    'seg_busquedas', to_jsonb(c.seg_busquedas), 'seg_horas', to_jsonb(c.seg_horas), 'seg_perfil', c.seg_perfil, 'seg_canal', c.seg_canal));
  if jsonb_array_length(q -> 'problemas') > 0 then raise exception '%', q -> 'problemas' ->> 0; end if;

  v_aprobado := e.aprobacion_auto or c.aprobacion = 'aprobada';
  insert into public.ads_campanas (anunciante_id, nombre, espacio, objetivo, modalidad, duracion, categoria, desde, hasta, inicio, fin, dias,
    exclusivo, seg_categorias, seg_departamentos, seg_busquedas, seg_horas, seg_perfil, seg_canal,
    items, precio_dia_gs, subtotal_gs, plan_codigo, descuento_pct, descuento_gs, total_gs,
    estado, aprobacion, reserva_hasta, condiciones_version, renovada_de, enviada_en)
  values (c.anunciante_id, c.nombre, c.espacio, c.objetivo, 'duracion', case when c.duracion = 'personalizada' then 'personalizada' else c.duracion end,
    c.categoria, (q ->> 'desde')::date, (q ->> 'hasta')::date, public.ads_dia_inicio((q ->> 'desde')::date), public.ads_dia_inicio((q ->> 'hasta')::date + 1),
    (q ->> 'dias')::int, c.exclusivo, c.seg_categorias, c.seg_departamentos, c.seg_busquedas, c.seg_horas, c.seg_perfil, c.seg_canal,
    (q ->> 'items')::int, (q ->> 'precio_dia_gs')::bigint, (q ->> 'subtotal_gs')::bigint, nullif(q ->> 'plan', ''),
    (q ->> 'descuento_pct')::numeric, (q ->> 'descuento_gs')::bigint, (q ->> 'total_gs')::bigint,
    case when v_aprobado then 'pendiente_pago' else 'en_revision' end,
    case when e.aprobacion_auto then 'no_requiere' when v_aprobado then 'aprobada' else 'pendiente' end,
    case when v_aprobado then now() + make_interval(hours => public.ads_param('ads_reserva_pago_horas', 48)::int) end,
    p_version, c.id, now())
  returning id into v_id;
  insert into public.ads_piezas (campana_id, prenda_id, vendedor_id, proveedor_id, lote_id, imagen_path, imagen_movil_path, titulo, texto, enlace, orden)
  select v_id, prenda_id, vendedor_id, proveedor_id, lote_id, imagen_path, imagen_movil_path, titulo, texto, enlace, orden
  from public.ads_piezas where campana_id = c.id;
  perform public.ads_auditar('campana', v_id::text, 'renovacion', jsonb_build_object('de', c.id));
  if not v_aprobado then
    perform public.notificar_equipo('Anuncio para revisar', a.nombre || ' renovó la campaña #' || c.numero || '.', '/admin/ads', null, true);
  end if;
  return v_id;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Automatización (pg_cron cada 10 minutos)
-- ─────────────────────────────────────────────────────────────
create or replace function public.ads_procesar()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_act int := 0;
  v_fin int := 0;
  v_venc int := 0;
  v_aviso int := 0;
  v_dias int := public.ads_param('ads_aviso_renovar_dias', 2)::int;
begin
  -- Programadas que empiezan
  for r in update public.ads_campanas set estado = 'activa', activada_en = now(), actualizado_en = now()
           where estado = 'programada' and inicio <= now() and fin > now()
           returning id, numero, anunciante_id, hasta loop
    v_act := v_act + 1;
    perform public.ads_auditar('campana', r.id::text, 'activada_auto');
    perform public.notificar(public.ads_perfil_de(r.anunciante_id), 'Tu campaña ya está activa',
      'Campaña #' || r.numero || ' se muestra hasta el ' || to_char(r.hasta, 'DD/MM') || '.', '/anunciar/campanas/' || r.id, null, false);
  end loop;
  -- Las que terminan (también las pausadas)
  for r in update public.ads_campanas set estado = 'finalizada', finalizada_en = now(), actualizado_en = now()
           where estado in ('programada', 'activa', 'pausada') and fin <= now()
           returning id, numero, anunciante_id loop
    v_fin := v_fin + 1;
    perform public.ads_auditar('campana', r.id::text, 'finalizada_auto');
    perform public.notificar(public.ads_perfil_de(r.anunciante_id), 'Terminó tu campaña',
      'Campaña #' || r.numero || ' terminó. Mirá los resultados o renovála.', '/anunciar/campanas/' || r.id, null, true);
  end loop;
  -- Reservas vencidas sin comprobante
  for r in update public.ads_campanas c set estado = 'cancelada', motivo = 'Venció la reserva sin el pago', reserva_hasta = null, actualizado_en = now()
           where c.estado = 'pendiente_pago' and c.reserva_hasta is not null and c.reserva_hasta <= now()
             and not exists (select 1 from public.ads_pagos g where g.campana_id = c.id and g.estado = 'comprobante_recibido')
           returning c.id, c.numero, c.anunciante_id loop
    v_venc := v_venc + 1;
    perform public.ads_auditar('campana', r.id::text, 'reserva_vencida');
    perform public.notificar(public.ads_perfil_de(r.anunciante_id), 'Se liberó el lugar de tu campaña',
      'Campaña #' || r.numero || ': venció la reserva sin el pago. Podés crearla de nuevo.', '/anunciar', null, false);
  end loop;
  -- Aviso de renovación (no se renueva sola)
  for r in update public.ads_campanas c set aviso_renovar_en = now()
           where c.estado = 'activa' and c.aviso_renovar_en is null and c.fin - now() <= make_interval(days => v_dias)
             and not exists (select 1 from public.ads_campanas x where x.renovada_de = c.id and x.estado not in ('cancelada', 'rechazada'))
           returning c.id, c.numero, c.anunciante_id, c.hasta loop
    v_aviso := v_aviso + 1;
    perform public.notificar(public.ads_perfil_de(r.anunciante_id), 'Tu campaña termina pronto',
      'Campaña #' || r.numero || ' termina el ' || to_char(r.hasta, 'DD/MM') || '. Si querés seguir, renovála: no se renueva sola.',
      '/anunciar/campanas/' || r.id, null, true);
  end loop;
  return jsonb_build_object('activadas', v_act, 'finalizadas', v_fin, 'reservas_vencidas', v_venc, 'avisos_renovar', v_aviso);
end;
$$;
revoke execute on function public.ads_procesar() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('pasamanos-ads');
exception when others then null;
end $$;
select cron.schedule('pasamanos-ads', '*/10 * * * *', 'select public.ads_procesar()');

-- ─────────────────────────────────────────────────────────────
-- Admin: resumen con plata
-- ─────────────────────────────────────────────────────────────
create or replace function public.ads_resumen_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_mes timestamptz := date_trunc('month', now() at time zone 'America/Asuncion') at time zone 'America/Asuncion';
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  return jsonb_build_object(
    'anunciantes_pendientes', (select count(*) from public.ads_anunciantes where estado = 'pendiente'),
    'anunciantes_aprobados', (select count(*) from public.ads_anunciantes where estado = 'aprobado'),
    'campanas_revision', (select count(*) from public.ads_campanas where estado = 'en_revision'),
    'campanas_pago', (select count(*) from public.ads_campanas c where c.estado = 'pendiente_pago' and public.ads_ocupa(c)),
    'campanas_programadas', (select count(*) from public.ads_campanas where estado = 'programada'),
    'campanas_activas', (select count(*) from public.ads_campanas where estado = 'activa'),
    'campanas_pausadas', (select count(*) from public.ads_campanas where estado = 'pausada'),
    'reservado_gs', (select coalesce(sum(total_gs), 0) from public.ads_campanas c where c.estado = 'pendiente_pago' and public.ads_ocupa(c)),
    'pagos_por_verificar', (select count(*) from public.ads_pagos where estado = 'comprobante_recibido'),
    'ingresos_mes_gs', (select coalesce(sum(monto_gs), 0) from public.ads_pagos where estado = 'acreditado' and acreditado_en >= v_mes),
    'ingresos_total_gs', (select coalesce(sum(monto_gs), 0) from public.ads_pagos where estado = 'acreditado'),
    'reembolsos_pendientes', (select count(*) from public.ads_reembolsos where estado = 'pendiente'),
    'reembolsos_pendientes_gs', (select coalesce(sum(monto_gs), 0) from public.ads_reembolsos where estado = 'pendiente'),
    'reembolsado_mes_gs', (select coalesce(sum(monto_gs), 0) from public.ads_reembolsos where estado = 'pagado' and resuelto_en >= v_mes),
    'activo', public.ads_param('ads_activo', 1) <> 0);
end;
$$;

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
    if k not in ('ads_activo', 'ads_desc_emprende_pct', 'ads_desc_pro_pct', 'ads_reserva_pago_horas', 'ads_max_dias',
                 'ads_anticipacion_max_dias', 'ads_patrocinados_cada', 'ads_frecuencia_dia', 'ads_aviso_renovar_dias',
                 'ads_rechazo_extiende_horas') then
      raise exception 'Parámetro no válido: %', k;
    end if;
    if public.pe_num(p, k) is null or public.pe_num(p, k) < 0 then raise exception 'Valor no válido en %', k; end if;
    if k like 'ads_desc_%' and public.pe_num(p, k) > 90 then raise exception 'El descuento no puede pasar de 90%%'; end if;
    insert into public.ajustes (clave, valor) values (k, public.pe_num(p, k))
    on conflict (clave) do update set valor = excluded.valor;
  end loop;
  perform public.ads_auditar('parametro', 'ads', 'guardado', p);
end;
$$;

grant execute on function public.ads_referencia(bigint) to authenticated;
grant execute on function public.ads_subir_comprobante(uuid, text), public.ads_revisar_pago(uuid, boolean, text, text, boolean),
  public.ads_pausar(uuid), public.ads_reanudar(uuid), public.ads_cancelar_campana(uuid), public.ads_suspender(uuid, text, boolean),
  public.ads_resolver_reembolso(uuid, boolean, text), public.ads_renovar(uuid, date, text), public.ads_resumen_admin(),
  public.ads_guardar_parametros(jsonb)
  to authenticated;
