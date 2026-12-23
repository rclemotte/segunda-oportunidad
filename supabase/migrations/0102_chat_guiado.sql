-- ─────────────────────────────────────────────────────────────
-- 0102 · Chat del pedido guiado para Moto Bolt, Uber Envíos y entrega en mano
--   (diseño aprobado por Riccardo el 2026-12-23: "chat-guiado-bolt-uber.png")
--   Pasos, con un solo botón grande por vez:
--     0 (si falta) Vendedor marca su punto de retiro (solo Bolt/Uber)
--     1 Vendedor propone cuándo está lista la prenda, el comprador confirma
--     2 Vendedor: "Paquete listo" con foto (queda como evidencia de la entrega)
--     3 Comprador: pide el Bolt/Uber y pega el link o la chapa (en mano: punto de encuentro)
--     4 Vendedor: "Ya lo entregué al motorista" (informa la entrega con la foto y el viaje)
--     5 Comprador: "Recibí mi prenda" (responder_entrega 'recibido': cierra y libera)
--   Si nadie se mueve: a la hora se le recuerda a quien le toca y a las 2 h se avisa al equipo,
--   solo de 8 a 21 h (hora de Asunción).
-- Va después de la 0101. Correrla ANTES de publicar el cambio de la app. Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

-- 1. Tipos de tarjeta nuevos y marcas de recordatorio
alter table public.pedido_mensajes drop constraint if exists pedido_mensajes_tipo_check;
alter table public.pedido_mensajes add constraint pedido_mensajes_tipo_check
  check (tipo in ('texto', 'horario', 'viaje', 'encuentro', 'telefono', 'rapido', 'aviso', 'listo', 'motorista', 'recibido'));

alter table public.pedidos add column if not exists chat_paso_recordado int;
alter table public.pedidos add column if not exists chat_recordado_en timestamptz;
alter table public.pedidos add column if not exists chat_paso_alertado int;

insert into public.ajustes (clave, valor) values ('chat_horas_recordar', 1) on conflict (clave) do nothing;
update public.ajustes set valor = 2 where clave = 'chat_horas_sin_acuerdo' and valor = 6;

-- 2. En qué paso está el pedido y a quién le toca
create or replace function public.chat_paso_pedido(p_pedido uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  p record;
  v_moto boolean;
  v_pin boolean;
  v_horario boolean;
  v_listo boolean;
  v_viaje boolean;
  v_motorista boolean;
  v_prop record;
  v_desde timestamptz;
  v_paso int;
  v_quien text;
begin
  select pe.id, pe.metodo_envio, pe.estado, pe.vendedor_id, pe.estado_desde into p from public.pedidos pe where pe.id = p_pedido;
  if p.id is null or not public.envio_es_local(p.metodo_envio) or p.estado in ('pago_en_revision', 'cancelado') then return null; end if;
  if p.estado = 'entregado' then return jsonb_build_object('paso', 6, 'quien', null, 'desde', p.estado_desde, 'metodo', p.metodo_envio); end if;

  v_moto := p.metodo_envio in ('moto_bolt', 'uber_envios');
  v_pin := exists (select 1 from public.vendedores_privado where perfil_id = p.vendedor_id and lat_retiro is not null and lng_retiro is not null);
  v_horario := exists (select 1 from public.pedido_mensajes where pedido_id = p_pedido and tipo = 'horario' and datos ->> 'estado' = 'confirmado');
  v_listo := exists (select 1 from public.pedido_mensajes where pedido_id = p_pedido and tipo = 'listo');
  v_viaje := exists (select 1 from public.pedido_mensajes where pedido_id = p_pedido and tipo = case when v_moto then 'viaje' else 'encuentro' end);
  v_motorista := exists (select 1 from public.pedido_mensajes where pedido_id = p_pedido and tipo = 'motorista');

  -- Un paso hecho saltea los anteriores (pedidos que empezaron con el chat de antes)
  if v_motorista then v_paso := 5; v_quien := 'comprador';
  elsif v_viaje then v_paso := 4; v_quien := 'vendedor';
  elsif v_listo then v_paso := 3; v_quien := 'comprador';
  elsif v_horario then v_paso := 2; v_quien := 'vendedor';
  elsif v_moto and not v_pin then v_paso := 0; v_quien := 'vendedor';
  else
    v_paso := 1;
    select rol into v_prop from public.pedido_mensajes
    where pedido_id = p_pedido and tipo = 'horario' and datos ->> 'estado' = 'propuesto' order by id desc limit 1;
    v_quien := case v_prop.rol when 'vendedor' then 'comprador' when 'comprador' then 'vendedor' else 'vendedor' end;
  end if;

  select greatest(p.estado_desde, max(creado_en)) into v_desde from public.pedido_mensajes
  where pedido_id = p_pedido and (tipo in ('horario', 'listo', 'viaje', 'encuentro', 'motorista') or (tipo = 'rapido' and rol <> 'pasamanos'));
  return jsonb_build_object('paso', v_paso, 'quien', v_quien, 'desde', coalesce(v_desde, p.estado_desde),
                            'metodo', p.metodo_envio, 'falta_retiro', v_moto and not v_pin);
end;
$$;

-- Para la pantalla: solo quien participa del pedido
create or replace function public.chat_pasos(p_pedido uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.chat_rol(p_pedido) is null then return null; end if;
  return public.chat_paso_pedido(p_pedido);
end;
$$;

-- 3. Paso 2: el vendedor deja el paquete listo con una foto (bucket entregas, en su carpeta)
create or replace function public.chat_paquete_listo(p_pedido uuid, p_foto text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_pedido_rol_activo(p_pedido);
  v_paso jsonb := public.chat_paso_pedido(p_pedido);
  v_foto text := trim(coalesce(p_foto, ''));
  v_id bigint;
begin
  if v_rol <> 'vendedor' then raise exception 'Lo marca el vendedor'; end if;
  if v_paso is null then raise exception 'Solo para Moto Bolt, Uber Envíos o entrega en mano'; end if;
  if (v_paso ->> 'falta_retiro')::boolean then raise exception 'Primero marcá tu punto de retiro en el mapa'; end if;
  if (v_paso ->> 'paso')::int >= 6 then raise exception 'El pedido ya está cerrado'; end if;
  if v_foto = '' or v_foto not like auth.uid()::text || '/%' then raise exception 'Subí una foto del paquete'; end if;
  insert into public.pedido_mensajes (pedido_id, autor, rol, texto, tipo, datos)
  values (p_pedido, auth.uid(), 'vendedor', '📦 Paquete listo', 'listo', jsonb_build_object('foto', v_foto))
  returning id into v_id;
  perform public.pedido_chat_marcar_leido(p_pedido);
  perform public.chat_pedido_notificar(p_pedido, 'vendedor',
    case when (v_paso ->> 'metodo') = 'entrega_en_mano' then 'El paquete está listo. Acordá el punto de encuentro en el chat.'
         else 'El paquete está listo: ya podés pedir el ' || case when (v_paso ->> 'metodo') = 'moto_bolt' then 'Bolt' else 'Uber' end || ' desde el chat.' end);
  return v_id;
end;
$$;

-- 4. Paso 3: el link del viaje o la chapa de la moto (reemplaza la de la 0087)
create or replace function public.chat_viaje_pedido(p_pedido uuid, p_link text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_pedido_rol_activo(p_pedido);
  v_txt text := trim(coalesce(p_link, ''));
  v_link text;
  v_chapa text;
  p record;
  v_app text;
  v_id bigint;
begin
  select metodo_envio, estado into p from public.pedidos where id = p_pedido;
  if p.metodo_envio not in ('moto_bolt', 'uber_envios') then raise exception 'Solo para Moto Bolt o Uber Envíos'; end if;
  if p.estado in ('entregado', 'cancelado') then raise exception 'El pedido ya está cerrado'; end if;
  if v_txt ~* '^https?://' then
    if v_txt !~* '^https?://[^\s]*(bolt\.eu|uber\.com)[^\s]*$' then
      raise exception 'Pegá el link de seguimiento que te da la app de Bolt o Uber';
    end if;
    v_link := v_txt;
  elsif v_txt <> '' then
    -- Chapa: letras y números (al menos 2 de cada), así no pasa un teléfono
    v_chapa := upper(regexp_replace(v_txt, '\s+', ' ', 'g'));
    if v_chapa !~ '^[A-Z0-9 -]{5,10}$' or length(regexp_replace(v_chapa, '[^A-Z]', '', 'g')) < 2
       or length(regexp_replace(v_chapa, '[^0-9]', '', 'g')) < 2 then
      raise exception 'Pegá el link del viaje o escribí la chapa de la moto (ej.: ABC 123)';
    end if;
  end if;
  v_app := case when p.metodo_envio = 'moto_bolt' then 'Bolt' else 'Uber' end;
  insert into public.pedido_mensajes (pedido_id, autor, rol, texto, tipo, datos)
  values (p_pedido, auth.uid(), v_rol,
          '🛵 Ya pedí el ' || v_app || coalesce(': ' || v_link, ' · chapa ' || v_chapa, ''), 'viaje',
          jsonb_build_object('app', v_app, 'link', v_link, 'chapa', v_chapa))
  returning id into v_id;
  if p.estado in ('coordinar_vendedor', 'coordinar_comprador', 'generar_envio') then
    update public.pedidos set estado = 'en_camino', despachado_en = now(), guia = coalesce(v_link, v_chapa, guia) where id = p_pedido;
  end if;
  perform public.pedido_chat_marcar_leido(p_pedido);
  perform public.chat_pedido_notificar(p_pedido, v_rol,
    'Ya pidió el ' || v_app || coalesce(' (chapa ' || v_chapa || ')', '') || '. Cuando se lo des al motorista, tocá "Ya lo entregué".');
  return v_id;
end;
$$;

-- 5. Paso 4: el vendedor lo entregó al motorista (o en mano). Informa la entrega con la foto y el viaje.
create or replace function public.chat_entregado_motorista(p_pedido uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_pedido_rol_activo(p_pedido);
  v_paso jsonb := public.chat_paso_pedido(p_pedido);
  v_mano boolean;
  v_foto text;
  v_viaje jsonb;
  v_id bigint;
begin
  if v_rol <> 'vendedor' then raise exception 'Lo marca el vendedor'; end if;
  if v_paso is null or (v_paso ->> 'paso')::int >= 6 then raise exception 'El pedido ya está cerrado'; end if;
  v_mano := (v_paso ->> 'metodo') = 'entrega_en_mano';
  select datos ->> 'foto' into v_foto from public.pedido_mensajes where pedido_id = p_pedido and tipo = 'listo' order by id desc limit 1;
  if v_foto is null then raise exception 'Primero tocá "Paquete listo" con la foto'; end if;
  select datos into v_viaje from public.pedido_mensajes where pedido_id = p_pedido and tipo = 'viaje' order by id desc limit 1;

  -- Evidencia para la confirmación de entrega (0037): la foto del paquete y el viaje
  if not exists (select 1 from public.entregas where pedido_id = p_pedido and estado not in ('informada', 'pendiente', 'escalada')) then
    perform public.informar_entrega(p_pedido, v_viaje ->> 'chapa', v_viaje ->> 'link', now(),
      case when v_mano then 'Entregado en mano (chat del pedido)' else 'Entregado al motorista (chat del pedido)' end, array[v_foto]);
  end if;

  insert into public.pedido_mensajes (pedido_id, autor, rol, texto, tipo, datos)
  values (p_pedido, auth.uid(), 'vendedor',
          case when v_mano then '🤝 Ya lo entregué en mano' else '📦 Ya lo entregué al motorista' end, 'motorista', '{}')
  returning id into v_id;
  perform public.pedido_chat_marcar_leido(p_pedido);
  perform public.chat_pedido_notificar(p_pedido, 'vendedor',
    case when v_mano then 'El vendedor dice que ya te lo entregó. Confirmá en el chat con "Recibí mi prenda".'
         else 'Tu prenda ya salió con el motorista. Cuando la tengas, tocá "Recibí mi prenda".' end);
  return v_id;
end;
$$;

-- 6. Paso 5: el comprador la recibió (cierra y libera como "Recibí todo bien")
create or replace function public.chat_recibi(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_pedido_rol_activo(p_pedido);
begin
  if v_rol <> 'comprador' then raise exception 'Lo confirma el comprador'; end if;
  perform public.responder_entrega(p_pedido, 'recibido', null);
  insert into public.pedido_mensajes (pedido_id, autor, rol, texto, tipo, datos)
  values (p_pedido, auth.uid(), 'comprador', '🙌 Recibí mi prenda', 'recibido', '{}');
  perform public.pedido_chat_marcar_leido(p_pedido);
  perform public.chat_pedido_notificar(p_pedido, 'comprador', 'El comprador confirmó que recibió la prenda. ¡Gracias!');
end;
$$;

-- 7. La foto de "Paquete listo" la ven el comprador y Pasamanos (la sube el vendedor en su carpeta)
drop policy if exists "entregas: foto del paquete en el chat" on storage.objects;
create policy "entregas: foto del paquete en el chat" on storage.objects for select to authenticated
  using (bucket_id = 'entregas' and exists (
    select 1 from public.pedido_mensajes m
    where m.tipo = 'listo' and m.datos ->> 'foto' = storage.objects.name and public.chat_rol(m.pedido_id) is not null));

-- 8. Recordatorios: a la hora a quien le toca, a las 2 h al equipo. Solo de 8 a 21 h de Asunción.
--    Mantiene el nombre de la 0087 para que el cron 'pasamanos-chat-sin-acuerdo' siga igual.
create or replace function public.chat_alertar_sin_acuerdo()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recordar numeric := public.chat_param('chat_horas_recordar', 1);
  v_alertar numeric := public.chat_param('chat_horas_sin_acuerdo', 2);
  v_hora int := extract(hour from now() at time zone 'America/Asuncion');
  r record;
  s jsonb;
  v_paso int;
  v_quien text;
  v_desde timestamptz;
  v_que text;
  n int := 0;
begin
  if v_hora < 8 or v_hora >= 21 then return 0; end if;
  for r in
    select pe.id, pe.vendedor_id, pe.chat_paso_recordado, pe.chat_recordado_en, pe.chat_paso_alertado,
           c.numero, c.comprador_id, c.id as compra_id
    from public.pedidos pe join public.compras c on c.id = pe.compra_id
    where pe.estado in ('coordinar_vendedor', 'coordinar_comprador', 'generar_envio', 'en_camino')
      and public.envio_es_local(pe.metodo_envio)
  loop
    s := public.chat_paso_pedido(r.id);
    v_paso := (s ->> 'paso')::int;
    -- El paso 5 lo sigue la confirmación de entrega (0037), con sus propios avisos
    if s is null or v_paso >= 5 then continue; end if;
    v_quien := s ->> 'quien';
    v_desde := (s ->> 'desde')::timestamptz;
    v_que := case v_paso
      when 0 then 'marcar el punto de retiro'
      when 1 then case when v_quien = 'vendedor' then 'decir cuándo está lista la prenda' else 'confirmar el horario' end
      when 2 then 'tocar "Paquete listo" con una foto'
      when 3 then case when (s ->> 'metodo') = 'entrega_en_mano' then 'acordar el punto de encuentro' else 'pedir la moto y pegar el link o la chapa' end
      when 4 then 'avisar cuando lo entregue al motorista o en mano'
    end;

    if r.chat_paso_recordado is distinct from v_paso and v_desde < now() - make_interval(mins => (v_recordar * 60)::int) then
      update public.pedidos set chat_paso_recordado = v_paso, chat_recordado_en = now() where id = r.id;
      if v_quien = 'vendedor' then
        perform public.notificar(r.vendedor_id, 'Te toca en la venta #' || r.numero, 'Falta ' || v_que || '. Entrá al chat del pedido.',
          case when v_paso = 0 then '/vender/ubicacion?volver=/vender/ventas/' || r.id else '/vender/ventas/' || r.id end, r.id, false);
      else
        perform public.notificar(r.comprador_id, 'Te toca en tu compra #' || r.numero, 'Falta ' || v_que || '. Entrá al chat del pedido.',
          '/cuenta/compras/' || r.compra_id, r.id, false);
      end if;
      perform public.chat_pedido_aviso(r.id, 'Recordatorio: al ' || v_quien || ' le toca ' || v_que || '.');
      n := n + 1;
    elsif r.chat_paso_recordado = v_paso and r.chat_paso_alertado is distinct from v_paso
          and v_desde < now() - make_interval(mins => (v_alertar * 60)::int)
          and r.chat_recordado_en < now() - make_interval(mins => 30) then
      update public.pedidos set chat_paso_alertado = v_paso, chat_alerta_en = now() where id = r.id;
      perform public.notificar_equipo('Pedido trabado #' || r.numero,
        'Paso ' || v_paso || ' sin moverse: al ' || v_quien || ' le toca ' || v_que || '. Ya se le recordó.', '/logistica', r.id, false);
      perform public.chat_pedido_aviso(r.id, 'Pasamanos: avisamos al equipo para ayudarlos. Si tienen un problema, escriban acá.');
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;

-- 9. Bienvenida con los pasos (igual que la 0100, con el texto nuevo)
create or replace function public.chat_pedido_bienvenida()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app text := case new.metodo_envio when 'moto_bolt' then 'Bolt' else 'Uber' end;
begin
  if new.estado = 'coordinar_vendedor' and old.estado is distinct from 'coordinar_vendedor' and public.envio_es_local(new.metodo_envio) then
    perform public.chat_pedido_aviso(new.id,
      case new.metodo_envio
        when 'entrega_en_mano' then '¡Pago aprobado! Vamos paso a paso: el vendedor dice cuándo está lista la prenda, deja el paquete listo con una foto, acuerdan el punto de encuentro y el comprador confirma cuando la recibe.'
        else '¡Pago aprobado! Vamos paso a paso: el vendedor dice cuándo está lista la prenda y deja el paquete listo con una foto; el comprador pide el ' || v_app ||
             ' (lo paga al motorista) y pega el link o la chapa; el vendedor avisa cuando se lo entregó y el comprador confirma al recibirla.'
      end || ' No compartan datos por fuera: si la app pide un teléfono, usen "Compartir mi número".');
    if new.metodo_envio in ('moto_bolt', 'uber_envios') and not exists (
      select 1 from public.vendedores_privado
      where perfil_id = new.vendedor_id and lat_retiro is not null and lng_retiro is not null
    ) then
      perform public.chat_pedido_aviso(new.id,
        'Falta el punto de retiro: el vendedor todavía no lo marcó en el mapa. Ya se lo pedimos; cuando lo guarde, el comprador lo ve acá.');
      perform public.notificar(new.vendedor_id, 'Marcá tu punto de retiro',
        'Vendiste con envío por ' || v_app || ' y el comprador necesita saber dónde pasa a buscarlo el motorista. Lleva un minuto.',
        '/vender/ubicacion?volver=/vender/ventas/' || new.id, new.id, false);
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.chat_paso_pedido(uuid) from public, anon, authenticated;
revoke execute on function public.chat_alertar_sin_acuerdo() from public, anon, authenticated;
revoke execute on function public.chat_pedido_bienvenida() from public, anon, authenticated;
revoke execute on function public.chat_pasos(uuid) from public, anon;
revoke execute on function public.chat_paquete_listo(uuid, text) from public, anon;
revoke execute on function public.chat_viaje_pedido(uuid, text) from public, anon;
revoke execute on function public.chat_entregado_motorista(uuid) from public, anon;
revoke execute on function public.chat_recibi(uuid) from public, anon;
grant execute on function public.chat_pasos(uuid) to authenticated;
grant execute on function public.chat_paquete_listo(uuid, text) to authenticated;
grant execute on function public.chat_viaje_pedido(uuid, text) to authenticated;
grant execute on function public.chat_entregado_motorista(uuid) to authenticated;
grant execute on function public.chat_recibi(uuid) to authenticated;
