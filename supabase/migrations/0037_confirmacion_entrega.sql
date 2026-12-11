-- 0037: Confirmación alternativa de entrega y compradores que no responden (Riccardo, 2026-12-11)
--   1) Código de 6 dígitos por pedido: lo ve solo el comprador; el vendedor (o Logística) lo carga al entregar.
--   2) El vendedor informa la entrega con evidencias (comprobante, ID del viaje, enlace, fecha y hora, fotos).
--   3) Recordatorios al comprador: aviso en la app (campanita) + email si hay clave de Resend en Supabase Vault
--      (secreto RESEND_API_KEY). WhatsApp: botón manual de Logística, queda registrado.
--   4) El comprador responde: Recibí todo / Recibí pero reviso / No recibí (y, en revisión, Tengo un problema).
--   5) Sin respuesta en 3 h: si Logística o el admin verificó la evidencia, no hay reclamos ni alertas y el
--      vendedor es elegible, se acredita la recepción y arranca la revisión de 60 min. Si no, queda pendiente.
--      A las 24 h se escala al admin.
--   6) "Liberar" = el saldo del vendedor pasa de retenido a disponible. El pago sigue siendo manual
--      (Admin → Liquidaciones). Nunca se libera solo porque el comprador no contestó.
--   7) Plazos y condiciones editables en Admin → Entregas (tabla ajustes, claves ent_*).
--   8) Todo queda registrado en entrega_eventos.
-- Usa pg_cron (cada 5 min) y pg_net (emails). Va después de 0036. Se puede correr más de una vez.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- ── Parámetros (Admin → Entregas) ─────────────────────────────
insert into public.ajustes (clave, valor) values
  ('ent_aviso_1_min', 0),          -- recordatorios al comprador, en minutos desde que se informa la entrega
  ('ent_aviso_2_min', 30),
  ('ent_aviso_3_min', 60),
  ('ent_aviso_4_min', 180),
  ('ent_espera_min', 180),         -- plazo de espera por respuesta del comprador
  ('ent_revision_min', 60),        -- plazo de revisión una vez acreditada la recepción
  ('ent_escalar_horas', 24),       -- sin resolver → se escala al admin
  ('ent_admin_max_horas', 24),     -- tiempo máximo para que el admin resuelva un caso escalado (semáforo)
  ('ent_evidencia_min', 1),        -- cuántas evidencias mínimo para informar (archivo, ID de viaje o enlace)
  ('ent_auto_validar', 1),         -- 1 = validar sola la entrega con evidencia verificada; 0 = siempre el admin
  ('ent_eleg_kyc', 1),             -- vendedor elegible: identidad aprobada
  ('ent_eleg_min_ventas', 3),      -- vendedor elegible: ventas entregadas antes
  ('ent_codigo_max_intentos', 5)   -- intentos fallidos del código antes de bloquearlo 1 hora
on conflict (clave) do nothing;

create or replace function public.ent_param(p_clave text, p_defecto numeric)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select valor from public.ajustes where clave = p_clave), p_defecto);
$$;

-- ── Código de entrega (solo lo ve el comprador) ───────────────
create table if not exists public.pedido_codigos (
  pedido_id uuid primary key references public.pedidos (id) on delete cascade,
  codigo text not null,
  intentos_fallidos int not null default 0,
  bloqueado_hasta timestamptz,
  creado_en timestamptz not null default now()
);
alter table public.pedido_codigos enable row level security;
drop policy if exists pedido_codigos_comprador on public.pedido_codigos;
create policy pedido_codigos_comprador on public.pedido_codigos for select using (
  exists (select 1 from public.pedidos p join public.compras c on c.id = p.compra_id
          where p.id = pedido_id and c.comprador_id = auth.uid())
);
grant select on public.pedido_codigos to authenticated;

create or replace function public.nuevo_codigo_entrega()
returns text
language sql
volatile
as $$
  select lpad((floor(random() * 1000000))::int::text, 6, '0');
$$;

create or replace function public.pedidos_crear_codigo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.pedido_codigos (pedido_id, codigo) values (new.id, public.nuevo_codigo_entrega())
  on conflict (pedido_id) do nothing;
  return new;
end;
$$;
drop trigger if exists pedidos_codigo_entrega on public.pedidos;
create trigger pedidos_codigo_entrega after insert on public.pedidos
  for each row execute function public.pedidos_crear_codigo();

-- Pedidos que ya existen y siguen abiertos
insert into public.pedido_codigos (pedido_id, codigo)
select p.id, public.nuevo_codigo_entrega() from public.pedidos p
where p.estado not in ('entregado', 'cancelado')
on conflict (pedido_id) do nothing;

-- ── Entregas informadas ───────────────────────────────────────
create table if not exists public.entregas (
  pedido_id uuid primary key references public.pedidos (id) on delete cascade,
  -- informada: esperando al comprador · pendiente: pasó el plazo sin evidencia suficiente
  -- escalada: al admin · revision: recepción acreditada, corre el plazo de revisión
  -- reclamo: el comprador avisó un problema · liberada: saldo disponible · cancelada
  estado text not null default 'informada'
    check (estado in ('informada', 'pendiente', 'escalada', 'revision', 'reclamo', 'liberada', 'cancelada')),
  informada_en timestamptz,
  informada_por uuid references public.perfiles (id),
  viaje_id text,
  enlace text,
  entregado_declarado_en timestamptz,
  nota text,
  archivos text[] not null default '{}',
  evidencia_verificada boolean not null default false,
  verificada_por uuid references public.perfiles (id),
  verificada_en timestamptz,
  verificada_nota text,
  respuesta text check (respuesta in ('recibido', 'revisar', 'no_recibido', 'problema')),
  respuesta_en timestamptz,
  respuesta_nota text,
  acreditada_en timestamptz,
  acreditada_por text check (acreditada_por in ('codigo', 'comprador', 'evidencia', 'logistica', 'admin')),
  revision_hasta timestamptz,
  recordatorios int not null default 0,
  ultimo_recordatorio_en timestamptz,
  escalada_en timestamptz,
  liberada_en timestamptz,
  motivo text,
  actualizada_en timestamptz not null default now()
);
create index if not exists entregas_estado_idx on public.entregas (estado);
alter table public.entregas enable row level security;
drop policy if exists entregas_ver on public.entregas;
create policy entregas_ver on public.entregas for select using (
  public.es_logistica()
  or exists (select 1 from public.pedidos p where p.id = pedido_id and p.vendedor_id = auth.uid())
  or exists (select 1 from public.pedidos p join public.compras c on c.id = p.compra_id
             where p.id = pedido_id and c.comprador_id = auth.uid())
);
grant select on public.entregas to authenticated;

-- ── Historial (evidencias, avisos, respuestas, decisiones) ────
create table if not exists public.entrega_eventos (
  id bigserial primary key,
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  creado_en timestamptz not null default now(),
  actor uuid,
  actor_rol text not null,   -- vendedor · comprador · logistica · admin · sistema
  tipo text not null,
  detalle jsonb not null default '{}'::jsonb
);
create index if not exists entrega_eventos_pedido_idx on public.entrega_eventos (pedido_id, creado_en);
alter table public.entrega_eventos enable row level security;
drop policy if exists entrega_eventos_ver on public.entrega_eventos;
create policy entrega_eventos_ver on public.entrega_eventos for select using (public.es_logistica());
grant select on public.entrega_eventos to authenticated;

-- ── Avisos dentro de la app (campanita) ───────────────────────
create table if not exists public.notificaciones (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.perfiles (id) on delete cascade,
  titulo text not null,
  texto text not null default '',
  ruta text,
  pedido_id uuid references public.pedidos (id) on delete set null,
  email text not null default 'no' check (email in ('no', 'enviado', 'sin_clave', 'error')),
  leida_en timestamptz,
  creado_en timestamptz not null default now()
);
create index if not exists notificaciones_usuario_idx on public.notificaciones (usuario_id, creado_en desc);
alter table public.notificaciones enable row level security;
drop policy if exists notificaciones_ver on public.notificaciones;
create policy notificaciones_ver on public.notificaciones for select using (usuario_id = auth.uid());
grant select on public.notificaciones to authenticated;

create or replace function public.marcar_avisos_leidos()
returns void
language sql
security definer
set search_path = public
as $$
  update public.notificaciones set leida_en = now() where usuario_id = auth.uid() and leida_en is null;
$$;

-- ── Bucket de evidencias (privado) ────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('entregas', 'entregas', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
drop policy if exists "entregas: subir en su carpeta" on storage.objects;
create policy "entregas: subir en su carpeta" on storage.objects for insert to authenticated
  with check (bucket_id = 'entregas' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "entregas: ver propio o logistica" on storage.objects;
create policy "entregas: ver propio o logistica" on storage.objects for select to authenticated
  using (bucket_id = 'entregas' and ((storage.foldername(name))[1] = auth.uid()::text or public.es_logistica()));

-- ── Ayudantes ─────────────────────────────────────────────────
create or replace function public.ent_log(p_pedido uuid, p_rol text, p_tipo text, p_detalle jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.entrega_eventos (pedido_id, actor, actor_rol, tipo, detalle)
  values (p_pedido, auth.uid(), p_rol, p_tipo, coalesce(p_detalle, '{}'::jsonb));
$$;

create or replace function public.ent_comprador(p_pedido uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select c.comprador_id from public.pedidos p join public.compras c on c.id = p.compra_id where p.id = p_pedido;
$$;

-- Manda un email con Resend si existe el secreto RESEND_API_KEY en Supabase Vault. Devuelve el estado.
create or replace function public.ent_email(p_usuario uuid, p_asunto text, p_titulo text, p_texto text, p_ruta text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clave text;
  v_de text;
  v_sitio text;
  v_para text;
  v_html text;
  v_esc text;
begin
  begin
    select decrypted_secret into v_clave from vault.decrypted_secrets where name = 'RESEND_API_KEY' limit 1;
    select decrypted_secret into v_de from vault.decrypted_secrets where name = 'EMAIL_REMITENTE' limit 1;
    select decrypted_secret into v_sitio from vault.decrypted_secrets where name = 'SITIO_URL' limit 1;
  exception when others then
    v_clave := null;
  end;
  if coalesce(v_clave, '') = '' then return 'sin_clave'; end if;
  select email into v_para from auth.users where id = p_usuario;
  if coalesce(v_para, '') = '' then return 'error'; end if;
  v_sitio := rtrim(coalesce(nullif(v_sitio, ''), 'https://www.pasamanos.com.py'), '/');
  v_esc := replace(replace(replace(p_texto, '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
  v_html := '<!doctype html><html lang="es"><body style="margin:0;background:#F8F6FB;font-family:Manrope,Arial,sans-serif">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8F6FB;padding:24px 12px"><tr><td align="center">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:24px;padding:28px">'
    || '<tr><td><img src="' || v_sitio || '/marca/logo.png" alt="Pasamanos" height="32" style="display:block;height:32px"></td></tr>'
    || '<tr><td style="padding-top:18px;color:#470A7F;font-size:22px;font-weight:800;line-height:1.25">'
    || replace(replace(p_titulo, '<', '&lt;'), '>', '&gt;') || '</td></tr>'
    || '<tr><td style="padding-top:12px;color:#2B2B2B;font-size:15px;line-height:1.5">' || v_esc || '</td></tr>'
    || '<tr><td><a href="' || v_sitio || coalesce(p_ruta, '/cuenta') || '" style="display:inline-block;margin-top:20px;background:#470A7F;color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;padding:14px 22px;border-radius:14px">Ver mi compra</a></td></tr>'
    || '<tr><td style="padding-top:24px;color:#9a9a9a;font-size:11px">Te llega porque compraste en Pasamanos.</td></tr>'
    || '</table></td></tr></table></body></html>';
  perform net.http_post(
    url := 'https://api.resend.com/emails',
    body := jsonb_build_object(
      'from', coalesce(nullif(v_de, ''), 'Pasamanos <avisos@pasamanos.com.py>'),
      'to', jsonb_build_array(v_para),
      'subject', p_asunto,
      'html', v_html),
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_clave, 'Content-Type', 'application/json')
  );
  return 'enviado';
exception when others then
  return 'error';
end;
$$;

create or replace function public.notificar(p_usuario uuid, p_titulo text, p_texto text, p_ruta text,
                                            p_pedido uuid default null, p_email boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := 'no';
begin
  if p_usuario is null then return; end if;
  if p_email then
    v_email := public.ent_email(p_usuario, '[Pasamanos] ' || p_titulo, p_titulo, p_texto, p_ruta);
  end if;
  insert into public.notificaciones (usuario_id, titulo, texto, ruta, pedido_id, email)
  values (p_usuario, p_titulo, p_texto, p_ruta, p_pedido, v_email);
end;
$$;

create or replace function public.notificar_equipo(p_titulo text, p_texto text, p_ruta text, p_pedido uuid, p_solo_admin boolean default false)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.notificaciones (usuario_id, titulo, texto, ruta, pedido_id)
  select id, p_titulo, p_texto, p_ruta, p_pedido from public.perfiles
  where rol = 'admin' or (not p_solo_admin and rol = 'logistica');
$$;

-- Vendedor elegible para la validación por evidencia (sin respuesta del comprador)
create or replace function public.ent_vendedor_elegible(p_vendedor uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    (public.ent_param('ent_eleg_kyc', 1) = 0 or v.estado_kyc = 'aprobado')
    and (select count(*) from public.pedidos p where p.vendedor_id = v.perfil_id and p.estado = 'entregado')
        >= public.ent_param('ent_eleg_min_ventas', 3)
    and not exists (select 1 from public.entregas e join public.pedidos p on p.id = e.pedido_id
                    where p.vendedor_id = v.perfil_id and e.estado = 'reclamo')
    and not v.suspension_definitiva
    and (v.suspendido_hasta is null or v.suspendido_hasta < now())
  from public.vendedores v where v.perfil_id = p_vendedor;
$$;

-- Requisitos de seguridad para liberar el saldo (cualquier camino automático)
create or replace function public.ent_vendedor_seguro(p_vendedor uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not v.suspension_definitiva and (v.suspendido_hasta is null or v.suspendido_hasta < now())
  from public.vendedores v where v.perfil_id = p_vendedor;
$$;

-- Libera el saldo: el pedido queda entregado y el movimiento pasa a disponible.
create or replace function public.ent_liberar(p_pedido uuid, p_rol text, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendedor uuid;
begin
  update public.pedidos set estado = 'entregado', entregado_en = coalesce(entregado_en, now())
  where id = p_pedido and estado not in ('entregado', 'cancelado')
  returning vendedor_id into v_vendedor;
  if v_vendedor is null then return; end if;

  update public.movimientos set estado = 'disponible' where pedido_id = p_pedido and estado = 'retenido';

  insert into public.entregas (pedido_id, estado, liberada_en, motivo)
  values (p_pedido, 'liberada', now(), p_motivo)
  on conflict (pedido_id) do update set estado = 'liberada', liberada_en = now(), motivo = p_motivo, actualizada_en = now();

  perform public.ent_log(p_pedido, p_rol, 'liberada', jsonb_build_object('motivo', p_motivo));
  perform public.notificar(v_vendedor, 'Entrega confirmada',
    'Se confirmó la entrega de tu venta y el saldo ya está disponible para la próxima liquidación.', '/vender#ventas', p_pedido);
end;
$$;

-- Intenta liberar si se cumplen las condiciones de liquidación. Devuelve true si liberó.
create or replace function public.ent_intentar_liberar(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.entregas;
  v_vendedor uuid;
begin
  select * into e from public.entregas where pedido_id = p_pedido for update;
  if e.pedido_id is null or e.estado <> 'revision' or e.acreditada_en is null then return false; end if;
  if not (e.respuesta = 'recibido' or e.revision_hasta <= now()) then return false; end if;
  select vendedor_id into v_vendedor from public.pedidos where id = p_pedido;
  if not coalesce(public.ent_vendedor_seguro(v_vendedor), false) then
    update public.entregas set motivo = 'Vendedor suspendido: lo resuelve el admin', actualizada_en = now()
    where pedido_id = p_pedido and coalesce(motivo, '') <> 'Vendedor suspendido: lo resuelve el admin';
    return false;
  end if;
  perform public.ent_liberar(p_pedido, 'sistema',
    case when e.respuesta = 'recibido' then 'Conformidad del comprador' else 'Venció el plazo de revisión sin reclamos' end);
  return true;
end;
$$;

-- Recepción acreditada → arranca el plazo de revisión
create or replace function public.ent_acreditar(p_pedido uuid, p_por text, p_rol text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_min numeric := public.ent_param('ent_revision_min', 60);
begin
  insert into public.entregas (pedido_id, estado, acreditada_en, acreditada_por, revision_hasta)
  values (p_pedido, 'revision', now(), p_por, now() + make_interval(mins => v_min::int))
  on conflict (pedido_id) do update
    set estado = 'revision', acreditada_en = coalesce(entregas.acreditada_en, now()),
        acreditada_por = coalesce(entregas.acreditada_por, p_por),
        revision_hasta = coalesce(entregas.revision_hasta, now() + make_interval(mins => v_min::int)),
        motivo = null, actualizada_en = now();
  perform public.ent_log(p_pedido, p_rol, 'recepcion_acreditada', jsonb_build_object('por', p_por, 'revision_min', v_min));
end;
$$;

-- Recordatorio n al comprador
create or replace function public.ent_recordar(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_comprador uuid := public.ent_comprador(p_pedido);
  v_compra uuid;
  v_numero bigint;
  v_n int;
begin
  select c.id, c.numero into v_compra, v_numero from public.pedidos p join public.compras c on c.id = p.compra_id where p.id = p_pedido;
  update public.entregas set recordatorios = recordatorios + 1, ultimo_recordatorio_en = now(), actualizada_en = now()
  where pedido_id = p_pedido returning recordatorios into v_n;
  perform public.notificar(v_comprador,
    case when v_n = 1 then '¿Recibiste tu compra #' || v_numero || '?' else 'Recordatorio: confirmá tu compra #' || v_numero end,
    'El vendedor informó que entregó tu pedido. Entrá y contanos: recibiste todo, lo estás revisando o todavía no te llegó.',
    '/cuenta/compras/' || v_compra, p_pedido, true);
  perform public.ent_log(p_pedido, 'sistema', 'recordatorio', jsonb_build_object('n', v_n, 'canales', 'app+email'));
end;
$$;

-- ── 1) El vendedor informa la entrega ─────────────────────────
create or replace function public.informar_entrega(p_pedido uuid, p_viaje_id text, p_enlace text,
                                                   p_entregado_en timestamptz, p_nota text, p_archivos text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos;
  e public.entregas;
  v_archivos text[] := coalesce(p_archivos, '{}');
  v_cant int;
begin
  select * into p from public.pedidos where id = p_pedido for update;
  if p.id is null or p.vendedor_id <> auth.uid() then raise exception 'Esta venta no es tuya'; end if;
  if p.estado in ('pago_en_revision', 'entregado', 'cancelado') then raise exception 'Esta venta no está esperando entrega'; end if;
  if exists (select 1 from unnest(v_archivos) a where a not like auth.uid()::text || '/%') then
    raise exception 'Archivo inválido';
  end if;

  select * into e from public.entregas where pedido_id = p_pedido;
  if e.pedido_id is not null and e.estado not in ('informada', 'pendiente', 'escalada') then
    raise exception 'La entrega ya está en otra etapa';
  end if;

  v_cant := cardinality(v_archivos) + coalesce(cardinality(e.archivos), 0)
            + (case when coalesce(trim(coalesce(p_viaje_id, e.viaje_id)), '') <> '' then 1 else 0 end)
            + (case when coalesce(trim(coalesce(p_enlace, e.enlace)), '') <> '' then 1 else 0 end);
  if v_cant < public.ent_param('ent_evidencia_min', 1) then
    raise exception 'Adjuntá al menos % evidencia(s): comprobante, ID del viaje o enlace de seguimiento', public.ent_param('ent_evidencia_min', 1);
  end if;

  insert into public.entregas (pedido_id, estado, informada_en, informada_por, viaje_id, enlace, entregado_declarado_en, nota, archivos)
  values (p_pedido, 'informada', now(), auth.uid(), nullif(trim(p_viaje_id), ''), nullif(trim(p_enlace), ''),
          p_entregado_en, nullif(trim(p_nota), ''), v_archivos)
  on conflict (pedido_id) do update set
    viaje_id = coalesce(excluded.viaje_id, entregas.viaje_id),
    enlace = coalesce(excluded.enlace, entregas.enlace),
    entregado_declarado_en = coalesce(excluded.entregado_declarado_en, entregas.entregado_declarado_en),
    nota = coalesce(excluded.nota, entregas.nota),
    archivos = entregas.archivos || excluded.archivos,
    actualizada_en = now();

  perform public.ent_log(p_pedido, 'vendedor', case when e.pedido_id is null then 'entrega_informada' else 'evidencia_agregada' end,
    jsonb_build_object('viaje_id', p_viaje_id, 'enlace', p_enlace, 'entregado_en', p_entregado_en,
                       'archivos', cardinality(v_archivos), 'nota', p_nota));

  if e.pedido_id is null then
    -- Si Logística todavía no lo había marcado, el pedido pasa a "en camino"
    if p.estado <> 'en_camino' then
      update public.pedidos set estado = 'en_camino', despachado_en = coalesce(despachado_en, now()) where id = p_pedido;
    end if;
    if public.ent_param('ent_aviso_1_min', 0) <= 0 then
      perform public.ent_recordar(p_pedido);
    end if;
    perform public.notificar_equipo('Entrega informada · revisar evidencia',
      'Un vendedor informó una entrega. Verificá la evidencia en Logística.', '/logistica?paso=entrega', p_pedido);
  end if;
end;
$$;

-- ── 2) Código de 6 dígitos (vendedor o Logística) ─────────────
create or replace function public.validar_codigo_entrega(p_pedido uuid, p_codigo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos;
  k public.pedido_codigos;
  v_rol text;
  v_max int := public.ent_param('ent_codigo_max_intentos', 5)::int;
  v_compra uuid;
begin
  select * into p from public.pedidos where id = p_pedido for update;
  if p.id is null then raise exception 'Pedido no encontrado'; end if;
  if p.vendedor_id = auth.uid() then v_rol := 'vendedor';
  elsif public.es_logistica() then v_rol := 'logistica';
  else raise exception 'Esta venta no es tuya'; end if;
  if p.estado in ('pago_en_revision', 'entregado', 'cancelado') then raise exception 'Esta venta no está esperando entrega'; end if;
  if exists (select 1 from public.entregas where pedido_id = p_pedido and estado in ('revision', 'reclamo', 'liberada', 'cancelada')) then
    raise exception 'La entrega ya está acreditada o en reclamo';
  end if;

  select * into k from public.pedido_codigos where pedido_id = p_pedido for update;
  if k.pedido_id is null then raise exception 'Este pedido no tiene código'; end if;
  if k.bloqueado_hasta is not null and k.bloqueado_hasta > now() then
    raise exception 'Demasiados intentos. Probá de nuevo más tarde o pedí ayuda a Logística';
  end if;

  if regexp_replace(coalesce(p_codigo, ''), '\D', '', 'g') <> k.codigo then
    update public.pedido_codigos
    set intentos_fallidos = intentos_fallidos + 1,
        bloqueado_hasta = case when intentos_fallidos + 1 >= v_max then now() + interval '1 hour' else null end
    where pedido_id = p_pedido;
    perform public.ent_log(p_pedido, v_rol, 'codigo_incorrecto', jsonb_build_object('intento', k.intentos_fallidos + 1));
    if k.intentos_fallidos + 1 >= v_max then
      perform public.notificar_equipo('Código de entrega bloqueado',
        'Hubo varios intentos fallidos con el código de un pedido.', '/admin/entregas', p_pedido);
    end if;
    raise exception 'El código no coincide';
  end if;

  if p.estado <> 'en_camino' then
    update public.pedidos set estado = 'en_camino', despachado_en = coalesce(despachado_en, now()) where id = p_pedido;
  end if;
  perform public.ent_log(p_pedido, v_rol, 'codigo_validado');
  perform public.ent_acreditar(p_pedido, 'codigo', v_rol);
  select compra_id into v_compra from public.pedidos where id = p_pedido;
  perform public.notificar(public.ent_comprador(p_pedido), 'Confirmamos tu entrega con el código',
    'Si algo no está bien, avisanos desde tu compra en los próximos ' || public.ent_param('ent_revision_min', 60) || ' minutos.',
    '/cuenta/compras/' || v_compra, p_pedido, true);
end;
$$;

-- ── 3) Respuesta del comprador ────────────────────────────────
create or replace function public.responder_entrega(p_pedido uuid, p_respuesta text, p_nota text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos;
  e public.entregas;
begin
  select * into p from public.pedidos where id = p_pedido for update;
  if p.id is null or public.ent_comprador(p_pedido) is distinct from auth.uid() then raise exception 'Esta compra no es tuya'; end if;
  if p.estado in ('pago_en_revision', 'entregado', 'cancelado') then raise exception 'Esta compra no está esperando entrega'; end if;
  if p_respuesta not in ('recibido', 'revisar', 'no_recibido', 'problema') then raise exception 'Respuesta inválida'; end if;
  select * into e from public.entregas where pedido_id = p_pedido for update;
  if e.estado = 'reclamo' then raise exception 'Ya tenés un reclamo abierto: te contactamos'; end if;
  if p_respuesta = 'problema' and coalesce(trim(p_nota), '') = '' then
    raise exception 'Contanos qué problema tiene el pedido';
  end if;

  insert into public.entregas (pedido_id, estado) values (p_pedido, 'informada') on conflict (pedido_id) do nothing;
  update public.entregas set respuesta = p_respuesta, respuesta_en = now(), respuesta_nota = nullif(trim(p_nota), ''), actualizada_en = now()
  where pedido_id = p_pedido;
  perform public.ent_log(p_pedido, 'comprador', 'respuesta_' || p_respuesta, jsonb_build_object('nota', p_nota));

  if p_respuesta in ('recibido', 'revisar') then
    perform public.ent_acreditar(p_pedido, 'comprador', 'comprador');
    if p_respuesta = 'recibido' then
      perform public.ent_intentar_liberar(p_pedido);
    end if;
  else
    update public.entregas set estado = 'reclamo', motivo = case when p_respuesta = 'no_recibido' then 'El comprador dice que no recibió' else 'El comprador reporta un problema' end
    where pedido_id = p_pedido;
    perform public.notificar_equipo(
      case when p_respuesta = 'no_recibido' then 'Comprador: todavía no recibí' else 'Comprador: problema con el pedido' end,
      coalesce(nullif(trim(p_nota), ''), 'Revisá el caso en Admin → Entregas.'), '/admin/entregas', p_pedido);
    perform public.notificar(p.vendedor_id, 'El comprador reportó un problema con la entrega',
      'El saldo queda retenido hasta que el equipo revise el caso. Te vamos a contactar.', '/vender#ventas', p_pedido);
  end if;
end;
$$;

-- ── 4) Logística / admin verifica la evidencia ────────────────
create or replace function public.verificar_evidencia_entrega(p_pedido uuid, p_ok boolean, p_nota text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := case when public.es_admin() then 'admin' else 'logistica' end;
begin
  if not public.es_logistica() then raise exception 'Solo Logística o el admin'; end if;
  update public.entregas
  set evidencia_verificada = p_ok, verificada_por = auth.uid(), verificada_en = now(), verificada_nota = nullif(trim(p_nota), ''), actualizada_en = now()
  where pedido_id = p_pedido and estado in ('informada', 'pendiente', 'escalada');
  if not found then raise exception 'La entrega no está esperando verificación'; end if;
  perform public.ent_log(p_pedido, v_rol, case when p_ok then 'evidencia_verificada' else 'evidencia_rechazada' end, jsonb_build_object('nota', p_nota));
  -- Si el plazo de espera ya pasó, se evalúa ahora mismo
  perform public.ent_evaluar(p_pedido);
end;
$$;

-- WhatsApp manual de Logística: queda registrado
create or replace function public.registrar_whatsapp_entrega(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_logistica() then raise exception 'Solo Logística o el admin'; end if;
  perform public.ent_log(p_pedido, case when public.es_admin() then 'admin' else 'logistica' end, 'whatsapp_comprador');
end;
$$;

-- ── 5) Decisión del admin ─────────────────────────────────────
create or replace function public.resolver_entrega(p_pedido uuid, p_decision text, p_nota text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
  if coalesce(trim(p_nota), '') = '' then raise exception 'Anotá el motivo de la decisión'; end if;
  if p_decision = 'liberar' then
    perform public.ent_log(p_pedido, 'admin', 'decision_liberar', jsonb_build_object('nota', p_nota));
    perform public.ent_liberar(p_pedido, 'admin', 'Decisión del admin: ' || trim(p_nota));
  elsif p_decision = 'revision' then
    -- Acredita la recepción y deja correr el plazo de revisión
    perform public.ent_log(p_pedido, 'admin', 'decision_acreditar', jsonb_build_object('nota', p_nota));
    update public.entregas set estado = 'informada' where pedido_id = p_pedido and estado in ('reclamo', 'escalada', 'pendiente');
    perform public.ent_acreditar(p_pedido, 'admin', 'admin');
  elsif p_decision = 'cancelar' then
    perform public.cancelar_pedido(p_pedido);
    insert into public.entregas (pedido_id, estado, motivo) values (p_pedido, 'cancelada', trim(p_nota))
    on conflict (pedido_id) do update set estado = 'cancelada', motivo = trim(p_nota), actualizada_en = now();
    perform public.ent_log(p_pedido, 'admin', 'decision_cancelar', jsonb_build_object('nota', p_nota));
  elsif p_decision = 'nota' then
    perform public.ent_log(p_pedido, 'admin', 'nota', jsonb_build_object('nota', p_nota));
  else
    raise exception 'Decisión inválida';
  end if;
end;
$$;

-- ── Evaluación de un caso (la usa el reloj y la verificación) ─
create or replace function public.ent_evaluar(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.entregas;
  p public.pedidos;
  k public.pedido_codigos;
  v_n int;
  v_aviso numeric;
  v_alerta boolean;
begin
  select * into e from public.entregas where pedido_id = p_pedido for update;
  if e.pedido_id is null then return; end if;
  select * into p from public.pedidos where id = p_pedido;
  if p.estado in ('entregado', 'cancelado') then return; end if;

  if e.estado = 'revision' then
    perform public.ent_intentar_liberar(p_pedido);
    return;
  end if;
  if e.estado not in ('informada', 'pendiente') or e.informada_en is null or e.respuesta is not null then return; end if;

  -- Recordatorios pendientes
  v_n := e.recordatorios + 1;
  if v_n <= 4 then
    v_aviso := public.ent_param('ent_aviso_' || v_n || '_min', case v_n when 1 then 0 when 2 then 30 when 3 then 60 else 180 end);
    if now() >= e.informada_en + make_interval(mins => v_aviso::int) then
      perform public.ent_recordar(p_pedido);
    end if;
  end if;

  -- Escalar al admin
  if now() >= e.informada_en + make_interval(hours => public.ent_param('ent_escalar_horas', 24)::int) then
    update public.entregas set estado = 'escalada', escalada_en = now(), actualizada_en = now(),
      motivo = coalesce(motivo, 'Sin respuesta del comprador ni evidencia verificada')
    where pedido_id = p_pedido;
    perform public.ent_log(p_pedido, 'sistema', 'escalada');
    perform public.notificar_equipo('Entrega sin resolver hace ' || public.ent_param('ent_escalar_horas', 24) || ' h',
      'Resolución prioritaria en Admin → Entregas.', '/admin/entregas', p_pedido, true);
    return;
  end if;

  -- Pasó el plazo de espera sin respuesta
  if now() >= e.informada_en + make_interval(mins => public.ent_param('ent_espera_min', 180)::int) then
    select * into k from public.pedido_codigos where pedido_id = p_pedido;
    v_alerta := coalesce(k.intentos_fallidos, 0) >= 3;
    if e.evidencia_verificada
       and not v_alerta
       and public.ent_param('ent_auto_validar', 1) <> 0
       and coalesce(public.ent_vendedor_elegible(p.vendedor_id), false) then
      perform public.ent_acreditar(p_pedido, 'evidencia', 'sistema');
      perform public.notificar(public.ent_comprador(p_pedido), 'Dimos por recibida tu compra',
        'Verificamos la evidencia de entrega. Si algo no está bien, avisanos desde tu compra en los próximos '
          || public.ent_param('ent_revision_min', 60) || ' minutos.',
        '/cuenta/compras/' || p.compra_id, p_pedido, true);
    elsif e.estado = 'informada' then
      update public.entregas set estado = 'pendiente', actualizada_en = now(),
        motivo = case
          when not e.evidencia_verificada then 'Falta que Logística verifique la evidencia'
          when v_alerta then 'Intentos fallidos con el código'
          when public.ent_param('ent_auto_validar', 1) = 0 then 'Validación automática apagada'
          else 'El vendedor todavía no cumple los requisitos para la validación automática' end
      where pedido_id = p_pedido;
      perform public.ent_log(p_pedido, 'sistema', 'pendiente_sin_evidencia');
      perform public.notificar(p.vendedor_id, 'Tu entrega sigue en revisión',
        'El comprador no respondió y todavía no pudimos validar la evidencia. El saldo queda retenido mientras lo revisamos.',
        '/vender#ventas', p_pedido);
    end if;
  end if;
end;
$$;

-- El reloj: corre cada 5 minutos con pg_cron
create or replace function public.procesar_entregas()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  for r in select pedido_id from public.entregas where estado in ('informada', 'pendiente', 'revision') loop
    begin
      perform public.ent_evaluar(r.pedido_id);
      n := n + 1;
    exception when others then
      raise warning 'procesar_entregas %: %', r.pedido_id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;

select cron.schedule('pasamanos-entregas', '*/5 * * * *', 'select public.procesar_entregas()');

-- ── Logística sigue pudiendo aprobar la entrega a mano ────────
create or replace function public.confirmar_entrega(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_logistica() then raise exception 'Solo el equipo de logística aprueba la entrega'; end if;
  if not exists (select 1 from public.pedidos where id = p_pedido and estado = 'en_camino') then
    raise exception 'El pedido no está en camino';
  end if;
  if exists (select 1 from public.entregas where pedido_id = p_pedido and estado = 'reclamo') then
    raise exception 'El comprador tiene un reclamo abierto: lo resuelve el admin';
  end if;
  update public.entregas set acreditada_en = coalesce(acreditada_en, now()), acreditada_por = coalesce(acreditada_por, 'logistica')
  where pedido_id = p_pedido;
  perform public.ent_liberar(p_pedido, case when public.es_admin() then 'admin' else 'logistica' end, 'Logística aprobó la entrega');
end;
$$;

-- ── Bandeja de Logística con los datos de la entrega ──────────
create or replace function public.pedidos_logistica(p_estados text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_logistica() then raise exception 'Solo el equipo de logística'; end if;

  return coalesce((
    select jsonb_agg(fila order by (fila ->> 'estado_desde'))
    from (
      select jsonb_build_object(
        'id', p.id,
        'estado', p.estado,
        'estado_desde', p.estado_desde,
        'metodo_envio', p.metodo_envio,
        'envio_gs', p.envio_gs,
        'subtotal_gs', p.subtotal_gs,
        'guia', p.guia,
        'horario_vendedor', p.horario_vendedor,
        'horario_comprador', p.horario_comprador,
        'costo_envio_informado_gs', p.costo_envio_informado_gs,
        'nota_logistica', p.nota_logistica,
        'creado_en', p.creado_en,
        'entregado_en', p.entregado_en,
        'compra_id', c.id,
        'compra_numero', c.numero,
        'comprador_nombre', c.nombre_contacto,
        'comprador_telefono', c.telefono,
        'direccion', c.direccion,
        'vendedor_id', p.vendedor_id,
        'vendedor_alias', v.alias,
        'vendedor_ciudad', v.ciudad,
        'vendedor_departamento', v.departamento,
        'vendedor_nombre', vp.nombre_completo,
        'vendedor_whatsapp', vp.whatsapp,
        'vendedor_elegible', public.ent_vendedor_elegible(p.vendedor_id),
        'entrega', (select to_jsonb(e) from public.entregas e where e.pedido_id = p.id),
        'codigo_intentos', (select k.intentos_fallidos from public.pedido_codigos k where k.pedido_id = p.id),
        'eventos', (
          select coalesce(jsonb_agg(jsonb_build_object('creado_en', ev.creado_en, 'actor_rol', ev.actor_rol, 'tipo', ev.tipo, 'detalle', ev.detalle) order by ev.creado_en), '[]'::jsonb)
          from public.entrega_eventos ev where ev.pedido_id = p.id
        ),
        'items', (
          select coalesce(jsonb_agg(jsonb_build_object('titulo', i.titulo, 'talle', i.talle, 'foto', i.foto, 'precio_gs', i.precio_gs)), '[]'::jsonb)
          from public.pedido_items i where i.pedido_id = p.id
        )
      ) as fila
      from public.pedidos p
      join public.compras c on c.id = p.compra_id
      join public.vendedores v on v.perfil_id = p.vendedor_id
      left join public.vendedores_privado vp on vp.perfil_id = p.vendedor_id
      where p.estado = any (p_estados)
      order by p.estado_desde desc
      limit 200
    ) t
  ), '[]'::jsonb);
end;
$$;

-- ── Permisos ──────────────────────────────────────────────────
revoke execute on function public.ent_param(text, numeric) from public, anon;
revoke execute on function public.ent_log(uuid, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.ent_comprador(uuid) from public, anon, authenticated;
revoke execute on function public.ent_email(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.notificar(uuid, text, text, text, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.notificar_equipo(text, text, text, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.ent_vendedor_elegible(uuid) from public, anon, authenticated;
revoke execute on function public.ent_vendedor_seguro(uuid) from public, anon, authenticated;
revoke execute on function public.ent_liberar(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.ent_intentar_liberar(uuid) from public, anon, authenticated;
revoke execute on function public.ent_acreditar(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.ent_recordar(uuid) from public, anon, authenticated;
revoke execute on function public.ent_evaluar(uuid) from public, anon, authenticated;
revoke execute on function public.procesar_entregas() from public, anon, authenticated;
revoke execute on function public.pedidos_crear_codigo() from public, anon, authenticated;

grant execute on function public.ent_param(text, numeric) to authenticated;
grant execute on function public.marcar_avisos_leidos() to authenticated;
grant execute on function public.informar_entrega(uuid, text, text, timestamptz, text, text[]) to authenticated;
grant execute on function public.validar_codigo_entrega(uuid, text) to authenticated;
grant execute on function public.responder_entrega(uuid, text, text) to authenticated;
grant execute on function public.verificar_evidencia_entrega(uuid, boolean, text) to authenticated;
grant execute on function public.registrar_whatsapp_entrega(uuid) to authenticated;
grant execute on function public.resolver_entrega(uuid, text, text) to authenticated;
grant execute on function public.confirmar_entrega(uuid) to authenticated;
grant execute on function public.pedidos_logistica(text[]) to authenticated;
revoke execute on function public.informar_entrega(uuid, text, text, timestamptz, text, text[]) from public, anon;
revoke execute on function public.validar_codigo_entrega(uuid, text) from public, anon;
revoke execute on function public.responder_entrega(uuid, text, text) from public, anon;
revoke execute on function public.verificar_evidencia_entrega(uuid, boolean, text) from public, anon;
revoke execute on function public.registrar_whatsapp_entrega(uuid) from public, anon;
revoke execute on function public.resolver_entrega(uuid, text, text) from public, anon;
revoke execute on function public.marcar_avisos_leidos() from public, anon;
