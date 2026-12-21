-- 0094 · Avisos de cada paso del pedido (pedido de Riccardo, 2026-12-21)
--
-- Cada cambio de un pedido avisa por campanita + push + email:
--   · al COMPRADOR y al VENDEDOR en cada paso (también cuando el paso lo hizo él mismo,
--     como confirmación),
--   · al EQUIPO (administradores + Logística) cuando hay algo que hacer,
--   · y a los ADMINISTRADORES cuando un pedido no avanza (pedido trabado), con pg_cron.
-- También avisa las ofertas de precio (nueva oferta al vendedor, respuesta al comprador).
--
-- Interruptores en la tabla ajustes (1 = sí, 0 = no):
--   aviso_email_pedidos   email al comprador/vendedor en todo aviso ligado a un pedido
--   aviso_email_equipo    email a admins y Logística en todo aviso ligado a un pedido
--   aviso_push_todo       push en el celular de todo aviso (antes: solo mensajes del chat)
--   aviso_trabado_*_h     horas sin avanzar antes de avisar que un pedido está trabado
--   aviso_trabado_repetir_h / aviso_trabado_max   cada cuánto se repite y cuántas veces
--
-- Los mensajes del chat NO mandan un email por mensaje (siguen con el resumen de 0088).
-- Regla pg-safeupdate: todo UPDATE/DELETE lleva WHERE.

insert into public.ajustes (clave, valor) values
  ('aviso_email_pedidos', 1),
  ('aviso_email_equipo', 1),
  ('aviso_push_todo', 1),
  ('aviso_trabado_pago_h', 2),          -- pago esperando validación
  ('aviso_trabado_coordinar_h', 6),     -- coordinar con vendedor / comprador
  ('aviso_trabado_envio_h', 6),         -- generar el envío
  ('aviso_trabado_camino_h', 72),       -- en camino sin entregarse
  ('aviso_trabado_repetir_h', 24),
  ('aviso_trabado_max', 3)
on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- 1. Email con botón según a dónde lleva el aviso
-- ─────────────────────────────────────────────────────────────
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
  v_ruta text := coalesce(nullif(p_ruta, ''), '/cuenta/avisos');
  v_boton text;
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
  v_boton := case
    when v_ruta like '/cuenta/compras%' then 'Ver mi compra'
    when v_ruta like '/vender/ventas%' then 'Ver mi venta'
    when v_ruta like '/vender/ofertas%' or v_ruta like '/cuenta/ofertas%' then 'Ver la oferta'
    when v_ruta like '/vender%' then 'Ir a mi tienda'
    when v_ruta like '/logistica%' then 'Abrir Logística'
    when v_ruta like '/admin%' then 'Abrir el panel'
    else 'Abrir Pasamanos' end;
  v_sitio := rtrim(coalesce(nullif(v_sitio, ''), 'https://www.pasamanos.com.py'), '/');
  v_esc := replace(replace(replace(coalesce(p_texto, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
  v_html := '<!doctype html><html lang="es"><body style="margin:0;background:#F7F5F8;font-family:Manrope,Arial,sans-serif">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F5F8;padding:24px 12px"><tr><td align="center">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:24px;padding:28px">'
    || '<tr><td><img src="' || v_sitio || '/marca/logo.png" alt="Pasamanos" height="32" style="display:block;height:32px"></td></tr>'
    || '<tr><td style="padding-top:18px;color:#470A7F;font-size:22px;font-weight:800;line-height:1.25">'
    || replace(replace(replace(p_titulo, '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</td></tr>'
    || '<tr><td style="padding-top:12px;color:#292333;font-size:15px;line-height:1.5">' || v_esc || '</td></tr>'
    || '<tr><td><a href="' || v_sitio || v_ruta || '" style="display:inline-block;margin-top:20px;background:#7543B5;color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;padding:14px 22px;border-radius:14px">'
    || v_boton || '</a></td></tr>'
    || '<tr><td style="padding-top:24px;color:#9a9a9a;font-size:11px">Te llega por tu actividad en Pasamanos. Todos tus avisos están en la app, en Mi cuenta → Avisos.</td></tr>'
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

-- Los avisos de mensajes del chat van sin email (tienen su resumen aparte)
create or replace function public.aviso_es_chat(p_titulo text)
returns boolean
language sql
immutable
as $$
  select p_titulo like 'Mensaje sobre %' or p_titulo like 'Respuesta sobre %' or p_titulo like 'Nueva consulta sobre %';
$$;

-- ─────────────────────────────────────────────────────────────
-- 2. notificar / notificar_equipo: email en todo lo que toca un pedido
-- ─────────────────────────────────────────────────────────────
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
  if p_email or (p_pedido is not null and not public.aviso_es_chat(p_titulo)
                 and public.ent_param('aviso_email_pedidos', 1) = 1) then
    v_email := public.ent_email(p_usuario, '[Pasamanos] ' || p_titulo, p_titulo, p_texto, p_ruta);
  end if;
  insert into public.notificaciones (usuario_id, titulo, texto, ruta, pedido_id, email)
  values (p_usuario, p_titulo, coalesce(p_texto, ''), p_ruta, p_pedido, v_email);
end;
$$;

-- Admins (y Logística si no es solo_admin). Lo ligado a un pedido sale también por email.
create or replace function public.notificar_equipo(p_titulo text, p_texto text, p_ruta text, p_pedido uuid, p_solo_admin boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_email text;
  v_con_email boolean := p_pedido is not null and not public.aviso_es_chat(p_titulo)
                         and public.ent_param('aviso_email_equipo', 1) = 1;
begin
  for r in select id from public.perfiles where rol = 'admin' or (not p_solo_admin and rol = 'logistica') loop
    v_email := 'no';
    if v_con_email then
      v_email := public.ent_email(r.id, '[Pasamanos · Equipo] ' || p_titulo, p_titulo, p_texto, p_ruta);
    end if;
    insert into public.notificaciones (usuario_id, titulo, texto, ruta, pedido_id, email)
    values (r.id, p_titulo, coalesce(p_texto, ''), p_ruta, p_pedido, v_email);
  end loop;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 3. Push en el celular para todos los avisos (no solo el chat)
-- ─────────────────────────────────────────────────────────────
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
  if not public.aviso_es_chat(new.titulo) and public.ent_param('aviso_push_todo', 1) <> 1 then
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
    body := jsonb_build_object('suscripciones', v_subs, 'titulo', new.titulo, 'texto', new.texto,
                               'ruta', coalesce(new.ruta, case when public.aviso_es_chat(new.titulo) then '/mensajes' else '/cuenta/avisos' end)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secreto', v_secreto)
  );
  return new;
exception when others then
  return new; -- un push que falla nunca frena la acción
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 4. Avisos de cada paso del pedido
-- ─────────────────────────────────────────────────────────────

-- Títulos de las prendas del pedido, cortos
create or replace function public.aviso_items(p_pedido uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(left(string_agg(titulo, ', ' order by titulo), 120), 'tu prenda')
  from public.pedido_items where pedido_id = p_pedido;
$$;

-- Avisa a una persona si en esta misma operación no recibió ya un aviso de ese pedido
-- (evita duplicar los avisos que ya mandan las funciones de entregas, devoluciones, etc.)
create or replace function public.aviso_persona(p_usuario uuid, p_titulo text, p_texto text, p_ruta text, p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_usuario is null then return; end if;
  if exists (
    select 1 from public.notificaciones n
    where n.usuario_id = p_usuario and n.creado_en >= now()
      and not public.aviso_es_chat(n.titulo)
      and (n.pedido_id = p_pedido or (n.titulo = p_titulo and n.ruta is not distinct from p_ruta))
  ) then
    return;
  end if;
  perform public.notificar(p_usuario, p_titulo, p_texto, p_ruta, p_pedido, false);
end;
$$;

create or replace function public.aviso_equipo(p_titulo text, p_texto text, p_ruta text, p_pedido uuid, p_solo_admin boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.notificaciones n join public.perfiles pf on pf.id = n.usuario_id and pf.rol = 'admin'
    where n.pedido_id = p_pedido and n.creado_en >= now() and not public.aviso_es_chat(n.titulo)
  ) then
    return;
  end if;
  perform public.notificar_equipo(p_titulo, p_texto, p_ruta, p_pedido, p_solo_admin);
end;
$$;

create or replace function public.avisos_pedido()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos%rowtype;
  c record;
  v_items text;
  v_rc text;   -- ruta del comprador
  v_rv text;   -- ruta del vendedor
  v_n text;    -- "#123"
  v_envio text;
  v_guia text;
  v_viejo text;        -- estado anterior (null si es pedido nuevo)
  v_guia_cambio boolean := false;
begin
  -- Se corre al confirmar la operación; si el pedido cambió dos veces, solo avisa el estado final
  select * into p from public.pedidos where id = new.id;
  if not found then return null; end if;
  if tg_op = 'UPDATE' then
    if p.estado is distinct from new.estado or p.guia_estado is distinct from new.guia_estado then return null; end if;
    if old.estado is not distinct from new.estado and old.guia_estado is not distinct from new.guia_estado then return null; end if;
    v_viejo := old.estado;
    v_guia_cambio := old.estado is not distinct from new.estado;
  end if;

  select co.id, co.numero, co.comprador_id, co.motivo_rechazo into c from public.compras co where co.id = p.compra_id;
  v_items := public.aviso_items(p.id);
  v_rc := '/cuenta/compras/' || c.id;
  v_rv := '/vender/ventas/' || p.id;
  v_n := '#' || c.numero;
  select nombre into v_envio from public.tarifas_envio where codigo = p.metodo_envio;
  v_envio := coalesce(v_envio, p.metodo_envio);
  v_guia := case when coalesce(p.guia, '') <> '' then ' Guía: ' || p.guia || '.' else '' end;

  -- Cambio de etapa de la guía (Multienvíos) sin cambio de estado
  if v_guia_cambio then
    if p.guia_estado = 'admitida' then
      perform public.aviso_persona(c.comprador_id, 'Tu paquete ya está en la transportadora', 'Pedido ' || v_n || ': ' || v_items || '.' || v_guia, v_rc, p.id);
      perform public.aviso_persona(p.vendedor_id, 'La transportadora recibió tu paquete', 'Venta ' || v_n || ': ' || v_items || '.' || v_guia, v_rv, p.id);
    elsif p.guia_estado = 'en_transito' then
      perform public.aviso_persona(c.comprador_id, 'Tu paquete está viajando', 'Pedido ' || v_n || ': ' || v_items || '.' || v_guia, v_rc, p.id);
    elsif p.guia_estado = 'en_sucursal_destino' then
      perform public.aviso_persona(c.comprador_id,
        case when p.metodo_envio like '%sucursal%' then 'Tu paquete llegó a la sucursal: ya podés retirarlo' else 'Tu paquete llegó a tu ciudad' end,
        'Pedido ' || v_n || ': ' || v_items || '.' || v_guia, v_rc, p.id);
    elsif p.guia_estado = 'entregada' then
      perform public.aviso_persona(c.comprador_id, 'La transportadora marcó tu paquete como entregado', 'Pedido ' || v_n || '. Si ya lo tenés, confirmá la entrega en tu compra.', v_rc, p.id);
      perform public.aviso_persona(p.vendedor_id, 'Tu paquete fue entregado', 'Venta ' || v_n || ': ' || v_items || '.', v_rv, p.id);
    end if;
    return null;
  end if;

  case p.estado
    when 'pago_en_revision' then
      perform public.aviso_persona(c.comprador_id, 'Recibimos tu pedido ' || v_n,
        'Estamos revisando tu comprobante de pago. Te avisamos apenas esté aprobado.', v_rc, p.id);
      perform public.aviso_persona(p.vendedor_id, '¡Te compraron! Venta ' || v_n,
        v_items || '. Estamos validando el pago: todavía no la entregues. Te avisamos cuando esté aprobado.', v_rv, p.id);
      -- El email de "pago para validar" ya lo manda el checkout: acá solo campanita para admins
      insert into public.notificaciones (usuario_id, titulo, texto, ruta, pedido_id)
      select pf.id, 'Pago para validar ' || v_n, v_items, '/admin', p.id from public.perfiles pf
      where pf.rol = 'admin'
        and not exists (select 1 from public.notificaciones n where n.usuario_id = pf.id and n.creado_en >= now()
                        and n.titulo = 'Pago para validar ' || v_n);

    when 'coordinar_vendedor' then
      perform public.aviso_persona(c.comprador_id, 'Pago aprobado: pedido ' || v_n,
        'Ya estamos coordinando con la tienda el retiro de ' || v_items || '. Envío: ' || v_envio || '.', v_rc, p.id);
      perform public.aviso_persona(p.vendedor_id, '¡Vendiste! Pago aprobado ' || v_n,
        v_items || '. Prepará la prenda y confirmá en el chat del pedido cuándo se puede retirar.', v_rv, p.id);
      perform public.aviso_equipo('Pedido ' || v_n || ' para coordinar',
        v_items || '. Pago aprobado: coordinar el retiro con el vendedor (' || v_envio || ').', '/logistica', p.id);

    when 'coordinar_comprador' then
      perform public.aviso_persona(p.vendedor_id, 'Retiro confirmado: venta ' || v_n,
        'Horario: ' || coalesce(p.horario_vendedor, 'a confirmar') || '. Tené el paquete listo.', v_rv, p.id);
      perform public.aviso_persona(c.comprador_id, 'Estamos coordinando tu entrega ' || v_n,
        'Contanos en el chat del pedido en qué horario podés recibir.', v_rc, p.id);
      perform public.aviso_equipo('Pedido ' || v_n || ': coordinar con el comprador',
        v_items || '. El vendedor ya confirmó el retiro.', '/logistica', p.id);

    when 'generar_envio' then
      perform public.aviso_persona(c.comprador_id, 'Entrega coordinada: pedido ' || v_n,
        'Horario: ' || coalesce(p.horario_comprador, 'a confirmar') || '. Estamos generando tu envío.', v_rc, p.id);
      perform public.aviso_persona(p.vendedor_id, 'Estamos generando el envío ' || v_n,
        'Ya coordinamos con el comprador. Tené el paquete listo para el retiro.', v_rv, p.id);
      perform public.aviso_equipo('Generar el envío ' || v_n,
        v_items || '. Vendedor y comprador confirmados: falta generar el envío (' || v_envio || ').', '/logistica', p.id);

    when 'en_camino' then
      perform public.aviso_persona(c.comprador_id, 'Tu pedido ' || v_n || ' está en camino',
        v_items || '.' || v_guia || ' Cuando lo recibas, confirmalo en tu compra.', v_rc, p.id);
      perform public.aviso_persona(p.vendedor_id, 'Tu venta ' || v_n || ' está en camino',
        v_items || '.' || v_guia, v_rv, p.id);
      perform public.aviso_equipo('Pedido ' || v_n || ' en camino', v_items || '. ' || v_envio || '.' || v_guia, '/logistica', p.id);

    when 'entregado' then
      perform public.aviso_persona(c.comprador_id, 'Pedido ' || v_n || ' entregado',
        '¡Que lo disfrutes! Contanos cómo te fue calificando a la tienda.', v_rc, p.id);
      perform public.aviso_persona(p.vendedor_id, 'Venta ' || v_n || ' entregada',
        v_items || '. Tu cobro se libera según los plazos de entrega; lo ves en Mis cobros.', v_rv, p.id);
      -- Solo campanita (sin email) para el equipo
      if not exists (select 1 from public.notificaciones n where n.pedido_id = p.id and n.creado_en >= now()
                     and n.usuario_id in (select id from public.perfiles where rol = 'admin')) then
        insert into public.notificaciones (usuario_id, titulo, texto, ruta, pedido_id)
        select id, 'Pedido ' || v_n || ' entregado', v_items, '/admin/pedidos?ver=todos', p.id
        from public.perfiles where rol in ('admin', 'logistica');
      end if;

    when 'cancelado' then
      if v_viejo = 'pago_en_revision' and coalesce(c.motivo_rechazo, '') <> '' then
        perform public.aviso_persona(c.comprador_id, 'No pudimos aprobar tu pago ' || v_n,
          'Motivo: ' || c.motivo_rechazo || '. Si fue un error, escribinos por WhatsApp.', v_rc, p.id);
        perform public.aviso_persona(p.vendedor_id, 'Venta ' || v_n || ' cancelada',
          'El pago no se pudo validar. Tu prenda vuelve a estar publicada.', v_rv, p.id);
      else
        perform public.aviso_persona(c.comprador_id, 'Pedido ' || v_n || ' cancelado',
          v_items || '. Si pagaste, te contactamos para la devolución.', v_rc, p.id);
        perform public.aviso_persona(p.vendedor_id, 'Venta ' || v_n || ' cancelada', v_items || '.', v_rv, p.id);
      end if;
      perform public.aviso_equipo('Pedido ' || v_n || ' cancelado', v_items, '/admin/pedidos?ver=todos', p.id, true);
    else
      null;
  end case;
  return null;
exception when others then
  return null; -- un aviso que falla nunca frena el pedido
end;
$$;

-- Trigger diferido: corre al final de la operación, cuando las funciones ya mandaron sus propios avisos
drop trigger if exists pedidos_avisos on public.pedidos;
create constraint trigger pedidos_avisos
  after insert or update on public.pedidos
  deferrable initially deferred
  for each row execute function public.avisos_pedido();

-- ─────────────────────────────────────────────────────────────
-- 5. Ofertas de precio
-- ─────────────────────────────────────────────────────────────
create or replace function public.avisos_oferta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t text;
begin
  select titulo into v_t from public.prendas where id = new.prenda_id;
  v_t := coalesce(v_t, 'tu prenda');
  if tg_op = 'INSERT' then
    perform public.notificar(new.vendedor_id, 'Te ofrecieron Gs. ' || replace(to_char(new.monto_gs, 'FM999,999,999,999'), ',', '.') || ' por ' || v_t,
      'Tenés 48 horas para aceptar o rechazar la oferta.', '/vender/ofertas', null, public.ent_param('aviso_email_pedidos', 1) = 1);
  elsif new.estado is distinct from old.estado then
    if new.estado = 'aceptada' then
      perform public.notificar(new.comprador_id, '¡Aceptaron tu oferta por ' || v_t || '!',
        'Tenés 24 horas para comprarla al precio de tu oferta.', '/cuenta/ofertas', null, public.ent_param('aviso_email_pedidos', 1) = 1);
    elsif new.estado = 'rechazada' then
      perform public.notificar(new.comprador_id, 'Rechazaron tu oferta por ' || v_t,
        coalesce(nullif(new.motivo_rechazo, ''), 'Podés hacer otra oferta o comprarla al precio publicado.'), '/cuenta/ofertas', null,
        public.ent_param('aviso_email_pedidos', 1) = 1);
    end if;
  end if;
  return null;
exception when others then
  return null;
end;
$$;
drop trigger if exists ofertas_avisos on public.ofertas;
create trigger ofertas_avisos after insert or update of estado on public.ofertas
  for each row execute function public.avisos_oferta();

-- Confirmación al vendedor cuando informa la entrega (la función ya avisa al comprador y al equipo)
create or replace function public.avisos_entrega_evento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_num bigint;
  v_vend uuid;
begin
  if new.tipo not in ('entrega_informada', 'evidencia_agregada') then return null; end if;
  select co.numero, p.vendedor_id into v_num, v_vend
  from public.pedidos p join public.compras co on co.id = p.compra_id where p.id = new.pedido_id;
  if v_vend is null then return null; end if;
  if new.tipo = 'entrega_informada' then
    perform public.notificar(v_vend, 'Registramos tu aviso de entrega #' || v_num,
      'Le pedimos al comprador que confirme que la recibió. Te avisamos cuando se confirme.', '/vender/ventas/' || new.pedido_id, new.pedido_id, false);
  else
    perform public.notificar(v_vend, 'Agregaste evidencia a la entrega #' || v_num,
      'Logística la va a revisar.', '/vender/ventas/' || new.pedido_id, new.pedido_id, false);
  end if;
  return null;
exception when others then
  return null;
end;
$$;
drop trigger if exists entrega_eventos_avisos on public.entrega_eventos;
create trigger entrega_eventos_avisos after insert on public.entrega_eventos
  for each row execute function public.avisos_entrega_evento();

-- ─────────────────────────────────────────────────────────────
-- 6. Pedidos trabados (pg_cron cada 30 min)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.pedido_alertas_trabado (
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  estado text not null,
  veces int not null default 0,
  ultima_en timestamptz not null default now(),
  primary key (pedido_id, estado)
);
alter table public.pedido_alertas_trabado enable row level security;

create or replace function public.avisar_pedidos_trabados()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rep numeric := public.ent_param('aviso_trabado_repetir_h', 24);
  v_max numeric := public.ent_param('aviso_trabado_max', 3);
  r record;
  v_h numeric;
  v_horas int;
  v_que text;
  n int := 0;
begin
  for r in
    select p.id, p.estado, p.estado_desde, p.vendedor_id, co.id as compra_id, co.numero, co.comprador_id,
           a.veces, a.ultima_en,
           case p.estado
             when 'pago_en_revision' then public.ent_param('aviso_trabado_pago_h', 2)
             when 'coordinar_vendedor' then public.ent_param('aviso_trabado_coordinar_h', 6)
             when 'coordinar_comprador' then public.ent_param('aviso_trabado_coordinar_h', 6)
             when 'generar_envio' then public.ent_param('aviso_trabado_envio_h', 6)
             when 'en_camino' then public.ent_param('aviso_trabado_camino_h', 72)
           end as umbral
    from public.pedidos p
    join public.compras co on co.id = p.compra_id
    left join public.pedido_alertas_trabado a on a.pedido_id = p.id and a.estado = p.estado
    where p.estado in ('pago_en_revision', 'coordinar_vendedor', 'coordinar_comprador', 'generar_envio', 'en_camino')
      and p.estado_desde > now() - interval '30 days'
    order by p.estado_desde
    limit 300
  loop
    v_h := r.umbral;
    if v_h is null or v_h <= 0 then continue; end if;
    if r.estado_desde > now() - make_interval(secs => (v_h * 3600)::int) then continue; end if;
    if coalesce(r.veces, 0) >= v_max then continue; end if;
    if r.ultima_en is not null and r.ultima_en > now() - make_interval(secs => (v_rep * 3600)::int) then continue; end if;

    v_horas := floor(extract(epoch from now() - r.estado_desde) / 3600)::int;
    v_que := case r.estado
      when 'pago_en_revision' then 'El pago espera validación'
      when 'coordinar_vendedor' then 'Falta coordinar el retiro con el vendedor'
      when 'coordinar_comprador' then 'Falta coordinar la entrega con el comprador'
      when 'generar_envio' then 'Falta generar el envío'
      else 'Sigue en camino sin confirmarse la entrega' end;

    perform public.notificar_equipo('Pedido trabado #' || r.numero || ' (' || v_horas || ' h)',
      v_que || '. ' || public.aviso_items(r.id) || '.',
      case when r.estado = 'pago_en_revision' then '/admin' else '/logistica' end, r.id, true);

    -- A quien tiene que responder, un recordatorio
    if r.estado = 'coordinar_vendedor' then
      perform public.notificar(r.vendedor_id, 'Recordatorio: venta #' || r.numero || ' esperando tu respuesta',
        'Confirmá en el chat del pedido cuándo se puede retirar ' || public.aviso_items(r.id) || '.', '/vender/ventas/' || r.id, r.id, false);
    elsif r.estado = 'coordinar_comprador' then
      perform public.notificar(r.comprador_id, 'Recordatorio: contanos cuándo podés recibir tu pedido #' || r.numero,
        'Respondé en el chat del pedido para que podamos enviártelo.', '/cuenta/compras/' || r.compra_id, r.id, false);
    end if;

    insert into public.pedido_alertas_trabado (pedido_id, estado, veces, ultima_en)
    values (r.id, r.estado, 1, now())
    on conflict (pedido_id, estado) do update set veces = public.pedido_alertas_trabado.veces + 1, ultima_en = now();
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Lista para Admin → Hoy (pedidos que no avanzan, con horas en el estado)
create or replace function public.admin_pedidos_trabados()
returns table (pedido_id uuid, compra_id uuid, numero bigint, estado text, horas int, items text, avisos int)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
  return query
  select p.id, co.id, co.numero, p.estado,
         floor(extract(epoch from now() - p.estado_desde) / 3600)::int,
         public.aviso_items(p.id), coalesce(a.veces, 0)
  from public.pedidos p
  join public.compras co on co.id = p.compra_id
  left join public.pedido_alertas_trabado a on a.pedido_id = p.id and a.estado = p.estado
  where p.estado in ('pago_en_revision', 'coordinar_vendedor', 'coordinar_comprador', 'generar_envio', 'en_camino')
    and p.estado_desde < now() - make_interval(secs => (3600 * case p.estado
          when 'pago_en_revision' then public.ent_param('aviso_trabado_pago_h', 2)
          when 'generar_envio' then public.ent_param('aviso_trabado_envio_h', 6)
          when 'en_camino' then public.ent_param('aviso_trabado_camino_h', 72)
          else public.ent_param('aviso_trabado_coordinar_h', 6) end)::int)
  order by p.estado_desde;
end;
$$;

revoke execute on function public.avisar_pedidos_trabados() from public, anon, authenticated;
revoke execute on function public.aviso_persona(uuid, text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.aviso_equipo(text, text, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_pedidos_trabados() to authenticated;

do $$ begin
  perform cron.unschedule('pasamanos-pedidos-trabados');
exception when others then null;
end $$;
do $$ begin
  perform cron.schedule('pasamanos-pedidos-trabados', '*/30 * * * *', 'select public.avisar_pedidos_trabados()');
exception when others then raise notice 'pg_cron no disponible: el aviso de pedidos trabados no corre solo';
end $$;
