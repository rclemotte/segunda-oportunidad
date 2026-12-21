-- 0088 · Chat entre comprador y vendedor, tanda 3 (decisión de Riccardo del 2026-12-20: email resumen + push):
--   * Notificaciones push en el celular (Web Push). La base avisa a /api/push con un secreto compartido y la app
--     las manda con las claves VAPID. Android: siempre; iPhone: solo con la app instalada en la pantalla de inicio.
--   * Email resumen: si alguien tiene mensajes sin leer hace más de 1 hora, le llega UN email ("Tenés N mensajes
--     sin leer"). No vuelve a llegar hasta que haya mensajes nuevos después de ese email.
-- Necesita (una sola vez):
--   Supabase Vault: PUSH_SECRETO (el mismo valor que la variable PUSH_SECRETO de Vercel). SITIO_URL es opcional.
--   Vercel: NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_SECRETO.
--   El email usa el RESEND_API_KEY del Vault que ya está.
-- Va después de la 0087. Se puede correr más de una vez.

insert into public.ajustes (clave, valor) values ('chat_email_min', 60) on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- 1. Suscripciones push (una por navegador o celular)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.push_suscripciones (
  id bigserial primary key,
  perfil_id uuid not null references public.perfiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  agente text,
  creado_en timestamptz not null default now()
);
create index if not exists push_suscripciones_perfil_idx on public.push_suscripciones (perfil_id);
alter table public.push_suscripciones enable row level security;
drop policy if exists push_suscripciones_ver on public.push_suscripciones;
create policy push_suscripciones_ver on public.push_suscripciones for select using (perfil_id = auth.uid());
grant select on public.push_suscripciones to authenticated;

create or replace function public.push_guardar(p_endpoint text, p_p256dh text, p_auth text, p_agente text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Ingresá para activar las notificaciones'; end if;
  if coalesce(p_endpoint, '') !~ '^https://' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'Suscripción inválida';
  end if;
  insert into public.push_suscripciones (perfil_id, endpoint, p256dh, auth, agente)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_agente, 300))
  on conflict (endpoint) do update set perfil_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth, agente = excluded.agente, creado_en = now();
end;
$$;

create or replace function public.push_quitar(p_endpoint text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_suscripciones where endpoint = p_endpoint and perfil_id = auth.uid();
$$;

create or replace function public.push_secreto()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v text;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = 'PUSH_SECRETO' limit 1;
  return nullif(v, '');
exception when others then
  return null;
end;
$$;

-- La app la llama cuando el servicio de push dice que la suscripción ya no existe (410)
create or replace function public.push_borrar_vencida(p_endpoint text, p_secreto text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.push_secreto() is null or p_secreto is distinct from public.push_secreto() then raise exception 'No autorizado'; end if;
  delete from public.push_suscripciones where endpoint = p_endpoint;
end;
$$;

-- Cada aviso de mensaje del chat (campanita) sale también como push
create or replace function public.notificaciones_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secreto text;
  v_sitio text;
  v_subs jsonb;
begin
  if not (new.titulo like 'Mensaje sobre %' or new.titulo like 'Respuesta sobre %' or new.titulo like 'Nueva consulta sobre %') then
    return new;
  end if;
  select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'keys', jsonb_build_object('p256dh', p256dh, 'auth', auth)))
    into v_subs from public.push_suscripciones where perfil_id = new.usuario_id;
  if v_subs is null then return new; end if;
  v_secreto := public.push_secreto();
  if v_secreto is null then return new; end if;
  begin
    select decrypted_secret into v_sitio from vault.decrypted_secrets where name = 'SITIO_URL' limit 1;
  exception when others then v_sitio := null;
  end;
  v_sitio := rtrim(coalesce(nullif(v_sitio, ''), 'https://www.pasamanos.com.py'), '/');
  perform net.http_post(
    url := v_sitio || '/api/push',
    body := jsonb_build_object('suscripciones', v_subs, 'titulo', new.titulo, 'texto', new.texto, 'ruta', coalesce(new.ruta, '/mensajes')),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secreto', v_secreto)
  );
  return new;
exception when others then
  return new; -- un push que falla nunca frena el mensaje
end;
$$;
drop trigger if exists notificaciones_push on public.notificaciones;
create trigger notificaciones_push after insert on public.notificaciones
  for each row execute function public.notificaciones_push();

-- ─────────────────────────────────────────────────────────────
-- 2. Email resumen de mensajes sin leer
-- ─────────────────────────────────────────────────────────────
create table if not exists public.chat_emails (
  perfil_id uuid primary key references public.perfiles (id) on delete cascade,
  enviado_en timestamptz not null default now(),
  mensajes int not null default 0
);
alter table public.chat_emails enable row level security;

-- Mensajes sin leer por persona (de los últimos 3 días), sin contar los propios ni los de Pasamanos a sí mismo
create or replace function public.chat_pendientes()
returns table (perfil_id uuid, mensajes int, desde timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  with p as (
    select c.comprador_id as uid, m.creado_en from public.consultas c join public.consulta_mensajes m on m.consulta_id = c.id
    where m.autor is distinct from c.comprador_id and m.creado_en > c.leido_comprador_en and m.creado_en > now() - interval '3 days'
    union all
    select c.vendedor_id, m.creado_en from public.consultas c join public.consulta_mensajes m on m.consulta_id = c.id
    where m.autor is distinct from c.vendedor_id and m.creado_en > c.leido_vendedor_en and m.creado_en > now() - interval '3 days'
    union all
    select co.comprador_id, m.creado_en from public.pedidos pe join public.compras co on co.id = pe.compra_id
    join public.pedido_mensajes m on m.pedido_id = pe.id
    where m.rol <> 'comprador' and m.creado_en > now() - interval '3 days'
      and m.creado_en > coalesce((select l.leido_en from public.pedido_chat_leidos l where l.pedido_id = pe.id and l.perfil_id = co.comprador_id), '-infinity'::timestamptz)
    union all
    select pe.vendedor_id, m.creado_en from public.pedidos pe join public.pedido_mensajes m on m.pedido_id = pe.id
    where m.rol <> 'vendedor' and m.creado_en > now() - interval '3 days'
      and m.creado_en > coalesce((select l.leido_en from public.pedido_chat_leidos l where l.pedido_id = pe.id and l.perfil_id = pe.vendedor_id), '-infinity'::timestamptz)
  )
  select uid, count(*)::int, min(creado_en) from p group by uid;
$$;

create or replace function public.chat_email_resumen()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_min numeric := public.chat_param('chat_email_min', 60);
  r record;
  v_res text;
  n int := 0;
begin
  for r in
    select pp.* from public.chat_pendientes() pp
    where pp.desde < now() - make_interval(mins => v_min::int)
      -- Un solo email por tanda: si ya se mandó uno después del primer mensaje sin leer, no se repite
      and not exists (select 1 from public.chat_emails e where e.perfil_id = pp.perfil_id and e.enviado_en > pp.desde)
    limit 200
  loop
    v_res := public.chat_email_enviar(r.perfil_id, r.mensajes);
    insert into public.chat_emails (perfil_id, enviado_en, mensajes) values (r.perfil_id, now(), r.mensajes)
    on conflict (perfil_id) do update set enviado_en = now(), mensajes = excluded.mensajes;
    if v_res = 'enviado' then n := n + 1; end if;
  end loop;
  return n;
end;
$$;

create or replace function public.chat_email_enviar(p_usuario uuid, p_mensajes int)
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
  v_nombre text;
  v_titulo text;
  v_html text;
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
  select nullif(split_part(trim(nombre), ' ', 1), '') into v_nombre from public.perfiles where id = p_usuario;
  v_nombre := replace(replace(coalesce(v_nombre, ''), '<', ''), '>', '');
  v_sitio := rtrim(coalesce(nullif(v_sitio, ''), 'https://www.pasamanos.com.py'), '/');
  v_titulo := case when p_mensajes = 1 then 'Tenés 1 mensaje sin leer' else 'Tenés ' || p_mensajes || ' mensajes sin leer' end;
  v_html := '<!doctype html><html lang="es"><body style="margin:0;background:#F8F6FB;font-family:Manrope,Arial,sans-serif">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8F6FB;padding:24px 12px"><tr><td align="center">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:24px;padding:28px">'
    || '<tr><td><img src="' || v_sitio || '/marca/logo.png" alt="Pasamanos" height="32" style="display:block;height:32px"></td></tr>'
    || '<tr><td style="padding-top:18px;color:#470A7F;font-size:22px;font-weight:800;line-height:1.25">'
    || case when v_nombre <> '' then v_nombre || ', t' else 'T' end || substr(v_titulo, 2) || '</td></tr>'
    || '<tr><td style="padding-top:12px;color:#2B2B2B;font-size:15px;line-height:1.5">'
    || 'Te escribieron por una prenda o por un pedido. Respondé rápido: las tiendas que contestan antes venden más.</td></tr>'
    || '<tr><td><a href="' || v_sitio || '/mensajes" style="display:inline-block;margin-top:20px;background:#470A7F;color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;padding:14px 22px;border-radius:14px">Ver mis mensajes</a></td></tr>'
    || '<tr><td style="padding-top:24px;color:#9a9a9a;font-size:11px">Te llega porque tenés mensajes sin leer en Pasamanos. Por tu seguridad, respondé siempre desde la app.</td></tr>'
    || '</table></td></tr></table></body></html>';
  perform net.http_post(
    url := 'https://api.resend.com/emails',
    body := jsonb_build_object(
      'from', coalesce(nullif(v_de, ''), 'Pasamanos <avisos@pasamanos.com.py>'),
      'to', jsonb_build_array(v_para),
      'subject', '[Pasamanos] ' || v_titulo,
      'html', v_html),
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_clave, 'Content-Type', 'application/json')
  );
  return 'enviado';
exception when others then
  return 'error';
end;
$$;

do $$ begin
  perform cron.unschedule('pasamanos-chat-email');
exception when others then null;
end $$;
do $$ begin
  perform cron.schedule('pasamanos-chat-email', '*/15 * * * *', 'select public.chat_email_resumen()');
exception when others then raise notice 'pg_cron no disponible: el email resumen no corre solo';
end $$;

-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
revoke execute on function public.push_guardar(text, text, text, text) from public, anon;
revoke execute on function public.push_quitar(text) from public, anon;
revoke execute on function public.push_secreto() from public, anon, authenticated;
revoke execute on function public.notificaciones_push() from public, anon, authenticated;
revoke execute on function public.chat_pendientes() from public, anon, authenticated;
revoke execute on function public.chat_email_resumen() from public, anon, authenticated;
revoke execute on function public.chat_email_enviar(uuid, int) from public, anon, authenticated;
grant execute on function public.push_guardar(text, text, text, text) to authenticated;
grant execute on function public.push_quitar(text) to authenticated;
-- La llama /api/push con el secreto (sin sesión)
grant execute on function public.push_borrar_vencida(text, text) to anon, authenticated;
