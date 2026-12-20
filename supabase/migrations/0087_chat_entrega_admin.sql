-- 0087 · Chat entre comprador y vendedor, tanda 2 (decisiones de Riccardo del 2026-12-20):
--   * Moto Bolt, Uber Envíos y entrega en mano: comprador y vendedor coordinan solos por el chat del pedido.
--     Logística mira y entra si hay un problema o si pasan 6 horas sin acordar (ajuste chat_horas_sin_acuerdo).
--   * Tarjetas en el chat del pedido: ubicaciones (pin de retiro para el comprador, pin de entrega para el vendedor),
--     proponer/confirmar horario, "ya pedí el Bolt/Uber" con link de seguimiento, punto de encuentro,
--     "compartir mi número para este envío" (solo ese pedido) y avisos rápidos.
--   * Reportar una conversación; Admin → Mensajes: leer todo, escribir como Pasamanos, bloquear y desbloquear.
-- Va después de la 0086. Se puede correr más de una vez.

insert into public.ajustes (clave, valor) values ('chat_horas_sin_acuerdo', 6) on conflict (clave) do nothing;

-- Envíos que se coordinan entre ellos (los que exigen los dos pines a ≤ 40 km)
create or replace function public.envio_es_local(p_metodo text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select max_km from public.tarifas_envio where codigo = p_metodo), p_metodo in ('moto_bolt', 'uber_envios', 'entrega_en_mano'));
$$;

-- ─────────────────────────────────────────────────────────────
-- 1. Mensajes con tarjetas
-- ─────────────────────────────────────────────────────────────
alter table public.pedido_mensajes add column if not exists tipo text not null default 'texto';
alter table public.pedido_mensajes add column if not exists datos jsonb not null default '{}';
do $$ begin
  alter table public.pedido_mensajes add constraint pedido_mensajes_tipo_check
    check (tipo in ('texto', 'horario', 'viaje', 'encuentro', 'telefono', 'rapido', 'aviso'));
exception when duplicate_object then null;
end $$;

alter table public.pedidos add column if not exists chat_alerta_en timestamptz;

-- Inserta un mensaje del sistema (Pasamanos) en el chat del pedido
create or replace function public.chat_pedido_aviso(p_pedido uuid, p_texto text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.pedido_mensajes (pedido_id, autor, rol, texto, tipo) values (p_pedido, null, 'pasamanos', left(p_texto, 1000), 'aviso');
$$;

-- Aviso a la otra parte (campanita), como el chat_pedido_enviar de la 0086
create or replace function public.chat_pedido_notificar(p_pedido uuid, p_rol text, p_texto text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p record;
begin
  select pe.vendedor_id, c.comprador_id, c.numero, c.id as compra_id into p
  from public.pedidos pe join public.compras c on c.id = pe.compra_id where pe.id = p_pedido;
  if p_rol <> 'comprador' then
    perform public.notificar(p.comprador_id, 'Mensaje sobre tu compra #' || p.numero, left(p_texto, 140), '/cuenta/compras/' || p.compra_id, p_pedido, false);
  end if;
  if p_rol <> 'vendedor' then
    perform public.notificar(p.vendedor_id, 'Mensaje sobre tu venta #' || p.numero, left(p_texto, 140), '/vender/ventas/' || p_pedido, p_pedido, false);
  end if;
end;
$$;

-- Comprueba que se puede usar una tarjeta en este pedido y devuelve el rol
create or replace function public.chat_pedido_rol_activo(p_pedido uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_rol(p_pedido);
begin
  if v_rol is null then raise exception 'No participás de este pedido'; end if;
  if not coalesce(public.chat_abierto(p_pedido), false) then raise exception 'El chat de este pedido está cerrado'; end if;
  return v_rol;
end;
$$;

-- Ubicaciones para coordinar (solo envíos locales, con el pago aprobado y el chat abierto).
-- El comprador ve el pin de retiro del vendedor; el vendedor ve el pin de entrega del comprador. Pasamanos ve los dos.
create or replace function public.pedido_ubicaciones(p_pedido uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_rol(p_pedido);
  p record;
  vp record;
  v_ret jsonb := '{}';
begin
  if v_rol is null or not coalesce(public.chat_abierto(p_pedido), false) then return null; end if;
  select pe.metodo_envio, pe.estado, pe.vendedor_id, c.direccion into p
  from public.pedidos pe join public.compras c on c.id = pe.compra_id where pe.id = p_pedido;
  if not public.envio_es_local(p.metodo_envio) or p.estado in ('entregado', 'cancelado') then return null; end if;
  if v_rol in ('comprador', 'pasamanos') then
    select lat_retiro, lng_retiro, direccion_retiro, numero_retiro, barrio_retiro, referencia_retiro into vp
    from public.vendedores_privado where perfil_id = p.vendedor_id;
    v_ret := v_ret || jsonb_build_object('retiro', jsonb_build_object(
      'lat', vp.lat_retiro, 'lng', vp.lng_retiro,
      'direccion', nullif(trim(concat_ws(' ', vp.direccion_retiro, nullif(vp.numero_retiro, ''))), ''),
      'barrio', nullif(vp.barrio_retiro, ''), 'referencia', nullif(vp.referencia_retiro, '')));
  end if;
  if v_rol in ('vendedor', 'pasamanos') then
    v_ret := v_ret || jsonb_build_object('entrega', jsonb_build_object(
      'lat', nullif(p.direccion ->> 'lat', '')::numeric, 'lng', nullif(p.direccion ->> 'lng', '')::numeric,
      'direccion', nullif(p.direccion ->> 'calle', ''), 'barrio', nullif(p.direccion ->> 'barrio', ''),
      'ciudad', nullif(p.direccion ->> 'ciudad', ''), 'referencia', nullif(p.direccion ->> 'referencia', '')));
  end if;
  return v_ret || jsonb_build_object('metodo', p.metodo_envio, 'estado', p.estado, 'rol', v_rol);
end;
$$;

-- Proponer horario (cualquiera de los dos)
create or replace function public.chat_proponer_horario(p_pedido uuid, p_texto text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_pedido_rol_activo(p_pedido);
  v_txt text := left(trim(coalesce(p_texto, '')), 120);
  v_tap record;
  v_id bigint;
begin
  if v_txt = '' then raise exception 'Escribí el día y la hora'; end if;
  select * into v_tap from public.chat_tapar(v_txt, true);
  v_txt := v_tap.texto;
  -- Una propuesta nueva reemplaza a las pendientes
  update public.pedido_mensajes set datos = datos || '{"estado":"reemplazado"}'
  where pedido_id = p_pedido and tipo = 'horario' and datos ->> 'estado' = 'propuesto';
  insert into public.pedido_mensajes (pedido_id, autor, rol, texto, tipo, datos)
  values (p_pedido, auth.uid(), v_rol, '🕑 Propuesta de horario: ' || v_txt, 'horario', jsonb_build_object('horario', v_txt, 'estado', 'propuesto'))
  returning id into v_id;
  perform public.pedido_chat_marcar_leido(p_pedido);
  perform public.chat_pedido_notificar(p_pedido, v_rol, 'Propuesta de horario: ' || v_txt);
  return v_id;
end;
$$;

-- Confirmar o rechazar el horario que propuso la otra persona.
-- Confirmado en un envío local: queda anotado en el pedido y Logística pasa a "Generar el delivery" sin llamar a nadie.
create or replace function public.chat_responder_horario(p_mensaje bigint, p_acepta boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  m record;
  v_rol text;
  p record;
begin
  select * into m from public.pedido_mensajes where id = p_mensaje and tipo = 'horario';
  if m.id is null then raise exception 'Propuesta no encontrada'; end if;
  v_rol := public.chat_pedido_rol_activo(m.pedido_id);
  if m.datos ->> 'estado' <> 'propuesto' then raise exception 'Esta propuesta ya no está vigente'; end if;
  if v_rol = m.rol then raise exception 'La tiene que confirmar la otra persona'; end if;
  update public.pedido_mensajes set datos = datos || jsonb_build_object('estado', case when p_acepta then 'confirmado' else 'rechazado' end, 'respondido_en', now())
  where id = p_mensaje;
  insert into public.pedido_mensajes (pedido_id, autor, rol, texto, tipo, datos)
  values (m.pedido_id, auth.uid(), v_rol,
          case when p_acepta then '✅ Horario confirmado: ' || (m.datos ->> 'horario') else '❌ Ese horario no me queda. Proponé otro.' end,
          'rapido', '{}');
  if p_acepta then
    select metodo_envio, estado into p from public.pedidos where id = m.pedido_id;
    if public.envio_es_local(p.metodo_envio) then
      update public.pedidos set horario_vendedor = m.datos ->> 'horario', horario_comprador = m.datos ->> 'horario',
        estado = case when estado in ('coordinar_vendedor', 'coordinar_comprador') then 'generar_envio' else estado end
      where id = m.pedido_id;
    end if;
  end if;
  perform public.pedido_chat_marcar_leido(m.pedido_id);
  perform public.chat_pedido_notificar(m.pedido_id, v_rol, case when p_acepta then 'Horario confirmado: ' || (m.datos ->> 'horario') else 'No le queda el horario propuesto' end);
end;
$$;

-- "Ya pedí el Bolt/Uber": link de seguimiento. El pedido pasa a "en camino".
create or replace function public.chat_viaje_pedido(p_pedido uuid, p_link text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_pedido_rol_activo(p_pedido);
  v_link text := trim(coalesce(p_link, ''));
  p record;
  v_app text;
  v_id bigint;
begin
  select metodo_envio, estado into p from public.pedidos where id = p_pedido;
  if p.metodo_envio not in ('moto_bolt', 'uber_envios') then raise exception 'Solo para Moto Bolt o Uber Envíos'; end if;
  if v_link <> '' and v_link !~* '^https?://[^\s]*(bolt\.eu|uber\.com)[^\s]*$' then
    raise exception 'Pegá el link de seguimiento que te da la app de Bolt o Uber';
  end if;
  v_app := case when p.metodo_envio = 'moto_bolt' then 'Bolt' else 'Uber' end;
  insert into public.pedido_mensajes (pedido_id, autor, rol, texto, tipo, datos)
  values (p_pedido, auth.uid(), v_rol, '🛵 Ya pedí el ' || v_app || coalesce(': ' || nullif(v_link, ''), ''), 'viaje',
          jsonb_build_object('app', v_app, 'link', nullif(v_link, '')))
  returning id into v_id;
  if p.estado in ('coordinar_vendedor', 'coordinar_comprador', 'generar_envio') then
    update public.pedidos set estado = 'en_camino', despachado_en = now(), guia = coalesce(nullif(v_link, ''), guia) where id = p_pedido;
  end if;
  perform public.pedido_chat_marcar_leido(p_pedido);
  perform public.chat_pedido_notificar(p_pedido, v_rol, 'Ya pidió el ' || v_app || '. Seguilo desde el chat.');
  return v_id;
end;
$$;

-- Punto de encuentro (entrega en mano)
create or replace function public.chat_punto_encuentro(p_pedido uuid, p_lat numeric, p_lng numeric, p_texto text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_pedido_rol_activo(p_pedido);
  v_txt text := left(trim(coalesce(p_texto, '')), 120);
  v_tap record;
  v_id bigint;
begin
  if p_lat is null or p_lng is null or p_lat not between -28 and -19 or p_lng not between -63 and -54 then
    raise exception 'Marcá el punto en el mapa';
  end if;
  select * into v_tap from public.chat_tapar(v_txt, true);
  v_txt := v_tap.texto;
  insert into public.pedido_mensajes (pedido_id, autor, rol, texto, tipo, datos)
  values (p_pedido, auth.uid(), v_rol, '📍 Punto de encuentro' || coalesce(': ' || nullif(v_txt, ''), ''), 'encuentro',
          jsonb_build_object('lat', round(p_lat, 6), 'lng', round(p_lng, 6), 'texto', nullif(v_txt, '')))
  returning id into v_id;
  perform public.pedido_chat_marcar_leido(p_pedido);
  perform public.chat_pedido_notificar(p_pedido, v_rol, 'Propuso un punto de encuentro');
  return v_id;
end;
$$;

-- "Compartir mi número para este envío": solo envíos locales, solo en este pedido, y lo decide cada uno.
-- Es la única forma de pasar un teléfono por el chat (no pasa por el filtro).
create or replace function public.chat_compartir_telefono(p_pedido uuid, p_numero text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_pedido_rol_activo(p_pedido);
  v_num text := regexp_replace(coalesce(p_numero, ''), '[^\d+]', '', 'g');
  p record;
  v_id bigint;
begin
  if v_rol = 'pasamanos' then raise exception 'Solo comprador o vendedor'; end if;
  select metodo_envio, estado into p from public.pedidos where id = p_pedido;
  if not public.envio_es_local(p.metodo_envio) then raise exception 'Solo para Moto Bolt, Uber Envíos o entrega en mano'; end if;
  if p.estado in ('entregado', 'cancelado') then raise exception 'El pedido ya está cerrado'; end if;
  if length(regexp_replace(v_num, '\D', '', 'g')) not between 8 and 13 then raise exception 'Revisá el número'; end if;
  insert into public.pedido_mensajes (pedido_id, autor, rol, texto, tipo, datos)
  values (p_pedido, auth.uid(), v_rol, '📞 Mi número para este envío: ' || v_num, 'telefono', jsonb_build_object('numero', v_num))
  returning id into v_id;
  perform public.pedido_chat_marcar_leido(p_pedido);
  perform public.chat_pedido_notificar(p_pedido, v_rol, 'Compartió su número para este envío');
  return v_id;
end;
$$;

-- El número que la persona ya tiene cargado (para sugerirlo; lo puede cambiar)
create or replace function public.chat_mi_telefono(p_pedido uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case public.chat_rol(p_pedido)
    when 'vendedor' then (select whatsapp from public.vendedores_privado where perfil_id = auth.uid())
    when 'comprador' then coalesce(
      (select nullif(c.direccion ->> 'recibe_telefono', '') from public.pedidos pe join public.compras c on c.id = pe.compra_id where pe.id = p_pedido),
      (select nullif(telefono, '') from public.perfiles where id = auth.uid()))
  end;
$$;

-- Avisos rápidos. "Estoy saliendo" en una entrega en mano pasa el pedido a "en camino".
create or replace function public.chat_aviso_rapido(p_pedido uuid, p_codigo text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_pedido_rol_activo(p_pedido);
  v_txt text;
  p record;
  v_id bigint;
begin
  v_txt := case p_codigo when 'saliendo' then '🚶 Estoy saliendo' when 'llegue' then '📍 Llegué' when 'demora' then '⏳ Me demoro unos minutos'
                         when 'entregado' then '📦 Ya lo entregué' when 'recibido' then '🙌 Ya lo recibí' end;
  if v_txt is null then raise exception 'Aviso desconocido'; end if;
  insert into public.pedido_mensajes (pedido_id, autor, rol, texto, tipo, datos)
  values (p_pedido, auth.uid(), v_rol, v_txt, 'rapido', jsonb_build_object('codigo', p_codigo))
  returning id into v_id;
  select metodo_envio, estado into p from public.pedidos where id = p_pedido;
  if p_codigo = 'saliendo' and p.metodo_envio = 'entrega_en_mano' and p.estado in ('coordinar_vendedor', 'coordinar_comprador', 'generar_envio') then
    update public.pedidos set estado = 'en_camino', despachado_en = now() where id = p_pedido;
  end if;
  perform public.pedido_chat_marcar_leido(p_pedido);
  perform public.chat_pedido_notificar(p_pedido, v_rol, v_txt);
  return v_id;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2. Pago aprobado en un envío local: mensaje de bienvenida al chat
-- ─────────────────────────────────────────────────────────────
create or replace function public.chat_pedido_bienvenida()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado = 'coordinar_vendedor' and old.estado is distinct from 'coordinar_vendedor' and public.envio_es_local(new.metodo_envio) then
    perform public.chat_pedido_aviso(new.id,
      case new.metodo_envio
        when 'entrega_en_mano' then '¡Pago aprobado! Coordinen acá el día, la hora y el punto de encuentro. Cuando el vendedor salga, que toque "Estoy saliendo".'
        else '¡Pago aprobado! Coordinen acá el horario. El comprador ve el punto de retiro del vendedor para pedir el ' ||
             case new.metodo_envio when 'moto_bolt' then 'Bolt' else 'Uber' end ||
             ' y después toca "Ya pedí el ' || case new.metodo_envio when 'moto_bolt' then 'Bolt' else 'Uber' end || '" con el link de seguimiento.'
      end || ' No compartan datos por fuera: si la app pide un teléfono, usen "Compartir mi número".');
  end if;
  return new;
end;
$$;
drop trigger if exists pedidos_chat_bienvenida on public.pedidos;
create trigger pedidos_chat_bienvenida after update of estado on public.pedidos
  for each row execute function public.chat_pedido_bienvenida();

-- ─────────────────────────────────────────────────────────────
-- 3. Logística mira: aviso si pasan X horas sin acordar
-- ─────────────────────────────────────────────────────────────
create or replace function public.chat_alertar_sin_acuerdo()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_horas numeric := public.chat_param('chat_horas_sin_acuerdo', 6);
  r record;
  n int := 0;
begin
  for r in
    select pe.id, c.numero from public.pedidos pe join public.compras c on c.id = pe.compra_id
    where pe.estado in ('coordinar_vendedor', 'coordinar_comprador') and pe.chat_alerta_en is null
      and public.envio_es_local(pe.metodo_envio) and pe.estado_desde < now() - make_interval(hours => v_horas::int)
  loop
    update public.pedidos set chat_alerta_en = now() where id = r.id;
    perform public.notificar_equipo('Sin acuerdo de entrega #' || r.numero,
      'Pasaron ' || v_horas || ' h y todavía no confirmaron horario por el chat.', '/logistica', r.id, false);
    perform public.chat_pedido_aviso(r.id, 'Pasamanos: todavía no confirmaron un horario. Si necesitan ayuda, escriban acá y Logística los ayuda a coordinar.');
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.chat_alertar_sin_acuerdo() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule('pasamanos-chat-sin-acuerdo');
exception when others then null;
end $$;
do $$ begin
  perform cron.schedule('pasamanos-chat-sin-acuerdo', '*/30 * * * *', 'select public.chat_alertar_sin_acuerdo()');
exception when others then raise notice 'pg_cron no disponible: el aviso de 6 h no corre solo';
end $$;

-- ─────────────────────────────────────────────────────────────
-- 4. Reportar una conversación
-- ─────────────────────────────────────────────────────────────
create table if not exists public.chat_reportes (
  id bigserial primary key,
  origen text not null check (origen in ('consulta', 'pedido')),
  ref_id uuid not null,
  perfil_id uuid not null references public.perfiles (id) on delete cascade,
  motivo text not null check (char_length(trim(motivo)) between 3 and 500),
  creado_en timestamptz not null default now(),
  resuelto_en timestamptz,
  resuelto_por uuid references public.perfiles (id) on delete set null
);
create index if not exists chat_reportes_abiertos_idx on public.chat_reportes (creado_en desc) where resuelto_en is null;
alter table public.chat_reportes enable row level security;
drop policy if exists chat_reportes_ver on public.chat_reportes;
create policy chat_reportes_ver on public.chat_reportes for select using (perfil_id = auth.uid() or public.es_admin());
grant select on public.chat_reportes to authenticated;

create or replace function public.chat_reportar(p_origen text, p_ref uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_origen = 'consulta' then
    if public.consulta_rol(p_ref) not in ('comprador', 'vendedor') then raise exception 'No participás de esta conversación'; end if;
  elsif p_origen = 'pedido' then
    if public.chat_rol(p_ref) not in ('comprador', 'vendedor') then raise exception 'No participás de este pedido'; end if;
  else
    raise exception 'Origen inválido';
  end if;
  if char_length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Contanos qué pasó'; end if;
  insert into public.chat_reportes (origen, ref_id, perfil_id, motivo) values (p_origen, p_ref, auth.uid(), left(trim(p_motivo), 500));
  perform public.notificar_equipo('Reporte en el chat', left(trim(p_motivo), 140), '/admin/mensajes?tab=reportes', null, true);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 5. Admin → Mensajes
-- ─────────────────────────────────────────────────────────────
create or replace function public.admin_chat_bloquear(p_perfil uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  insert into public.chat_bloqueos (perfil_id, bloqueado_en, desbloqueado_en, motivo)
  values (p_perfil, now(), null, coalesce(nullif(trim(p_motivo), ''), 'Bloqueado por el admin'))
  on conflict (perfil_id) do update set bloqueado_en = now(), desbloqueado_en = null, motivo = excluded.motivo;
end;
$$;

create or replace function public.admin_chat_resolver_reporte(p_reporte bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  update public.chat_reportes set resuelto_en = now(), resuelto_por = auth.uid() where id = p_reporte and resuelto_en is null;
end;
$$;

-- Todas las conversaciones (consultas y pedidos con mensajes), con sus alertas
create or replace function public.admin_conversaciones(p_filtro text default 'todas', p_buscar text default null)
returns table (tipo text, id uuid, titulo text, foto text, comprador text, comprador_id uuid, vendedor text, vendedor_id uuid,
               ultimo_texto text, ultimo_en timestamptz, mensajes int, tapados int, reportes int, ruta text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  return query
  select * from (
    select 'consulta'::text, c.id, p.titulo, p.fotos[1],
      coalesce(nullif(trim(pc.nombre), ''), 'Comprador'), c.comprador_id,
      coalesce(nullif(v.alias, ''), 'Vendedor'), c.vendedor_id,
      (select m.texto from public.consulta_mensajes m where m.consulta_id = c.id order by m.creado_en desc limit 1),
      c.ultimo_en,
      (select count(*)::int from public.consulta_mensajes m where m.consulta_id = c.id),
      (select count(*)::int from public.chat_infracciones i where i.origen = 'consulta' and i.ref_id = c.id),
      (select count(*)::int from public.chat_reportes r where r.origen = 'consulta' and r.ref_id = c.id and r.resuelto_en is null),
      '/admin/mensajes/consulta/' || c.id
    from public.consultas c
    join public.prendas p on p.id = c.prenda_id
    left join public.perfiles pc on pc.id = c.comprador_id
    left join public.vendedores v on v.perfil_id = c.vendedor_id
    where exists (select 1 from public.consulta_mensajes m where m.consulta_id = c.id)
    union all
    select 'pedido'::text, pe.id, 'Compra #' || co.numero || coalesce(' · ' || it.titulo, ''), it.foto,
      coalesce(nullif(trim(pc.nombre), ''), 'Comprador'), co.comprador_id,
      coalesce(nullif(v.alias, ''), 'Vendedor'), pe.vendedor_id,
      um.texto, um.creado_en,
      (select count(*)::int from public.pedido_mensajes m where m.pedido_id = pe.id),
      (select count(*)::int from public.chat_infracciones i where i.origen = 'pedido' and i.ref_id = pe.id),
      (select count(*)::int from public.chat_reportes r where r.origen = 'pedido' and r.ref_id = pe.id and r.resuelto_en is null),
      '/admin/mensajes/pedido/' || pe.id
    from public.pedidos pe
    join public.compras co on co.id = pe.compra_id
    left join public.perfiles pc on pc.id = co.comprador_id
    left join public.vendedores v on v.perfil_id = pe.vendedor_id
    left join lateral (select i.titulo, i.foto from public.pedido_items i where i.pedido_id = pe.id limit 1) it on true
    cross join lateral (select m.texto, m.creado_en from public.pedido_mensajes m where m.pedido_id = pe.id order by m.creado_en desc limit 1) um
  ) x (tipo, id, titulo, foto, comprador, comprador_id, vendedor, vendedor_id, ultimo_texto, ultimo_en, mensajes, tapados, reportes, ruta)
  where (p_filtro = 'todas'
      or (p_filtro = 'consultas' and x.tipo = 'consulta')
      or (p_filtro = 'pedidos' and x.tipo = 'pedido')
      or (p_filtro = 'tapados' and x.tapados > 0)
      or (p_filtro = 'reportes' and x.reportes > 0))
    and (p_buscar is null or trim(p_buscar) = ''
      or x.titulo ilike '%' || trim(p_buscar) || '%' or x.comprador ilike '%' || trim(p_buscar) || '%' or x.vendedor ilike '%' || trim(p_buscar) || '%')
  order by x.ultimo_en desc
  limit 300;
end;
$$;

-- Personas con intentos o bloqueadas
create or replace function public.admin_chat_personas()
returns table (perfil_id uuid, nombre text, email text, intentos int, total int, bloqueado boolean, bloqueado_en timestamptz, motivo text, ultimo_intento timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  return query
  select pf.id, coalesce(nullif(trim(pf.nombre), ''), 'Sin nombre'), pf.email,
    public.chat_intentos(pf.id), (select count(*)::int from public.chat_infracciones i where i.perfil_id = pf.id),
    public.chat_bloqueado(pf.id), b.bloqueado_en, b.motivo,
    (select max(i.creado_en) from public.chat_infracciones i where i.perfil_id = pf.id)
  from public.perfiles pf
  left join public.chat_bloqueos b on b.perfil_id = pf.id
  where exists (select 1 from public.chat_infracciones i where i.perfil_id = pf.id) or b.perfil_id is not null
  order by public.chat_bloqueado(pf.id) desc, 9 desc nulls last
  limit 300;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
revoke execute on function public.chat_pedido_aviso(uuid, text) from public, anon, authenticated;
revoke execute on function public.chat_pedido_notificar(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.chat_pedido_bienvenida() from public, anon, authenticated;
revoke execute on function public.pedido_ubicaciones(uuid) from public, anon;
revoke execute on function public.chat_proponer_horario(uuid, text) from public, anon;
revoke execute on function public.chat_responder_horario(bigint, boolean) from public, anon;
revoke execute on function public.chat_viaje_pedido(uuid, text) from public, anon;
revoke execute on function public.chat_punto_encuentro(uuid, numeric, numeric, text) from public, anon;
revoke execute on function public.chat_compartir_telefono(uuid, text) from public, anon;
revoke execute on function public.chat_mi_telefono(uuid) from public, anon;
revoke execute on function public.chat_aviso_rapido(uuid, text) from public, anon;
revoke execute on function public.chat_reportar(text, uuid, text) from public, anon;
revoke execute on function public.admin_chat_bloquear(uuid, text) from public, anon;
revoke execute on function public.admin_chat_resolver_reporte(bigint) from public, anon;
revoke execute on function public.admin_conversaciones(text, text) from public, anon;
revoke execute on function public.admin_chat_personas() from public, anon;
grant execute on function public.envio_es_local(text) to anon, authenticated;
grant execute on function public.chat_pedido_rol_activo(uuid) to authenticated;
grant execute on function public.pedido_ubicaciones(uuid) to authenticated;
grant execute on function public.chat_proponer_horario(uuid, text) to authenticated;
grant execute on function public.chat_responder_horario(bigint, boolean) to authenticated;
grant execute on function public.chat_viaje_pedido(uuid, text) to authenticated;
grant execute on function public.chat_punto_encuentro(uuid, numeric, numeric, text) to authenticated;
grant execute on function public.chat_compartir_telefono(uuid, text) to authenticated;
grant execute on function public.chat_mi_telefono(uuid) to authenticated;
grant execute on function public.chat_aviso_rapido(uuid, text) to authenticated;
grant execute on function public.chat_reportar(text, uuid, text) to authenticated;
grant execute on function public.admin_chat_bloquear(uuid, text) to authenticated;
grant execute on function public.admin_chat_resolver_reporte(bigint) to authenticated;
grant execute on function public.admin_conversaciones(text, text) to authenticated;
grant execute on function public.admin_chat_personas() to authenticated;
