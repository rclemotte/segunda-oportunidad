-- 0061 · Pasamanos Envíos · Tanda 4: la app del conductor
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0059 (envíos, código de recepción) y 0060 (rutas y paradas).
--
-- Cadena de custodia:
--   asignada → el conductor inicia la ruta → retira cada paquete escaneando el QR de la etiqueta (o tipeando el código)
--   → entrega pidiendo el código de 6 dígitos que tiene el destinatario (el conductor nunca lo ve)
--   → si no puede entregar: entrega fallida con motivo y foto, y lo devuelve al comercio.
-- Cada paso queda en el historial del envío (no se puede borrar), con la ubicación y las fotos.
-- GPS: la app manda la ubicación solo mientras está abierta y la ruta en curso (una PWA no puede seguir en segundo plano).

select set_config('app.sistema', 'si', false);

insert into public.ajustes (clave, valor) values
  ('pe_intentos_codigo', 5)   -- intentos para tipear el código de recepción antes de bloquear la entrega
on conflict (clave) do nothing;

alter table public.ruta_pe_paradas add column if not exists estado text not null default 'pendiente';
alter table public.ruta_pe_paradas drop constraint if exists ruta_pe_paradas_estado_check;
alter table public.ruta_pe_paradas add constraint ruta_pe_paradas_estado_check
  check (estado in ('pendiente', 'hecha', 'fallida', 'devuelta', 'no_retirado'));
alter table public.ruta_pe_paradas add column if not exists hecha_en timestamptz;

alter table public.rutas_pe add column if not exists iniciada_en timestamptz;
alter table public.rutas_pe add column if not exists finalizada_en timestamptz;
alter table public.rutas_pe add column if not exists ultima_lat numeric;
alter table public.rutas_pe add column if not exists ultima_lng numeric;
alter table public.rutas_pe add column if not exists ultima_pos_en timestamptz;

alter table public.envios_pe add column if not exists intentos_codigo int not null default 0;
alter table public.envios_pe add column if not exists motivo_fallida text;
alter table public.envios_pe add column if not exists entregado_en timestamptz;

-- Recorrido del conductor (puntos GPS mientras la app está abierta)
create table if not exists public.ruta_pe_posiciones (
  id bigint generated always as identity primary key,
  ruta_id uuid not null references public.rutas_pe (id) on delete cascade,
  lat numeric not null,
  lng numeric not null,
  precision_m numeric,
  creado_en timestamptz not null default now()
);
create index if not exists ruta_pe_posiciones_ruta_idx on public.ruta_pe_posiciones (ruta_id, creado_en desc);
alter table public.ruta_pe_posiciones enable row level security;
drop policy if exists ruta_pe_posiciones_ver on public.ruta_pe_posiciones;
create policy ruta_pe_posiciones_ver on public.ruta_pe_posiciones for select using (public.es_admin() or public.es_logistica());
grant select on public.ruta_pe_posiciones to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Utilidades
-- ─────────────────────────────────────────────────────────────
-- La ruta del conductor que llama (bloqueada para actualizar). Si no es suya, error.
create or replace function public.pe_mi_ruta(p_ruta uuid)
returns public.rutas_pe
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe;
begin
  select ru.* into r from public.rutas_pe ru join public.conductores c on c.id = ru.conductor_id
  where ru.id = p_ruta and c.perfil_id = auth.uid() for update of ru;
  if not found then raise exception 'Ruta no encontrada'; end if;
  return r;
end;
$$;

-- Envío de esta ruta (bloqueado)
create or replace function public.pe_envio_de_ruta(p_ruta uuid, p_envio uuid)
returns public.envios_pe
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_pe;
begin
  select * into e from public.envios_pe where id = p_envio and ruta_id = p_ruta for update;
  if not found then raise exception 'Ese paquete no es de esta ruta'; end if;
  return e;
end;
$$;

create or replace function public.pe_perfil_comercio(p_envio uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select c.perfil_id from public.envios_pe e join public.comercios_logisticos c on c.id = e.comercio_id where e.id = p_envio;
$$;

-- ─────────────────────────────────────────────────────────────
-- Pasos del conductor
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_iniciar_ruta(p_ruta uuid, p_lat numeric default null, p_lng numeric default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe := public.pe_mi_ruta(p_ruta);
begin
  if r.estado = 'en_curso' then return; end if;
  if r.estado <> 'asignada' then raise exception 'Esta ruta no se puede iniciar'; end if;
  if r.fecha > public.pe_ahora_local()::date then raise exception 'La ruta es del %: la podés iniciar ese día', to_char(r.fecha, 'DD/MM'); end if;
  if not public.pe_conductor_habilitado(r.conductor_id) then raise exception 'No estás habilitado: revisá tus documentos'; end if;
  update public.rutas_pe set estado = 'en_curso', iniciada_en = now(), actualizado_en = now(),
    ultima_lat = coalesce(p_lat, ultima_lat), ultima_lng = coalesce(p_lng, ultima_lng), ultima_pos_en = case when p_lat is null then ultima_pos_en else now() end
  where id = p_ruta;
  if public.pe_coord_ok(p_lat, p_lng) then
    insert into public.ruta_pe_posiciones (ruta_id, lat, lng) values (p_ruta, p_lat, p_lng);
  end if;
  perform public.pe_auditar('ruta', p_ruta::text, 'iniciada', jsonb_build_object('lat', p_lat, 'lng', p_lng));
end;
$$;

-- Retiro: el conductor escanea el QR de la etiqueta (o tipea el código). Solo paquetes de esta ruta.
create or replace function public.pe_retirar(p_ruta uuid, p_codigo text, p_fotos text[], p_lat numeric, p_lng numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe := public.pe_mi_ruta(p_ruta);
  e public.envios_pe;
  v_cod text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if r.estado <> 'en_curso' then raise exception 'Primero iniciá la ruta'; end if;
  -- el QR puede traer una URL: nos quedamos con el código PE000000
  v_cod := coalesce(substring(v_cod from 'PE[0-9]{6}'), v_cod);
  select * into e from public.envios_pe where codigo = v_cod and ruta_id = p_ruta for update;
  if not found then raise exception 'El paquete % no es de esta ruta: no lo lleves', v_cod; end if;
  if e.estado = 'retirado' then raise exception 'Ya retiraste %', e.codigo; end if;
  if e.estado <> 'en_ruta' then raise exception 'El envío % está %: no lo retires', e.codigo, lower(public.pe_estado_nombre(e.estado)); end if;
  update public.ruta_pe_paradas set estado = 'hecha', hecha_en = now() where ruta_id = p_ruta and envio_id = e.id and tipo = 'retiro';
  update public.envios_pe set estado = 'retirado', estado_desde = now(), actualizado_en = now() where id = e.id;
  perform public.pe_log(e.id, 'retirado', 'custodia', 'Retirado del comercio. El conductor lo lleva.', 'conductor', true, p_lat, p_lng, p_fotos);
  return jsonb_build_object('codigo', e.codigo, 'destinatario', split_part(e.dest_nombre, ' ', 1),
    'pendientes', (select count(*) from public.ruta_pe_paradas where ruta_id = p_ruta and tipo = 'retiro' and estado = 'pendiente'));
end;
$$;

-- El comercio no entregó el paquete: sale de la ruta y vuelve a quedar pagado para la próxima
create or replace function public.pe_no_retirado(p_ruta uuid, p_envio uuid, p_motivo text, p_lat numeric, p_lng numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe := public.pe_mi_ruta(p_ruta);
  e public.envios_pe := public.pe_envio_de_ruta(p_ruta, p_envio);
begin
  if r.estado <> 'en_curso' then raise exception 'Primero iniciá la ruta'; end if;
  if e.estado <> 'en_ruta' then raise exception 'Este paquete ya se retiró'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Contanos qué pasó'; end if;
  update public.ruta_pe_paradas set estado = 'no_retirado', hecha_en = now() where ruta_id = p_ruta and envio_id = p_envio;
  update public.envios_pe set ruta_id = null, estado = 'pagado', estado_desde = now(), actualizado_en = now() where id = p_envio;
  perform public.pe_log(p_envio, 'pagado', 'custodia', 'No se pudo retirar: ' || left(trim(p_motivo), 200) || '. Va en la próxima ruta.', 'conductor', true, p_lat, p_lng);
  update public.rutas_pe set paquetes = paquetes - 1, actualizado_en = now() where id = p_ruta;
  perform public.notificar(public.pe_perfil_comercio(p_envio), 'No pudimos retirar ' || e.codigo, left(trim(p_motivo), 200) || '. Lo sumamos a la próxima ruta.', '/envios/comercio/envios/' || p_envio, null, true);
  perform public.notificar_equipo('Paquete sin retirar', e.codigo || ' (' || r.codigo || '): ' || left(trim(p_motivo), 200), '/admin/pasamanos-envios/rutas/' || p_ruta, null, true);
end;
$$;

-- Entrega: el destinatario le dice al conductor su código de 6 dígitos.
-- Un código incorrecto no da error (así el intento queda contado): devuelve ok=false y cuántos intentos quedan.
drop function if exists public.pe_entregar(uuid, uuid, text, text[], numeric, numeric);
create or replace function public.pe_entregar(p_ruta uuid, p_envio uuid, p_codigo text, p_fotos text[], p_lat numeric, p_lng numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe := public.pe_mi_ruta(p_ruta);
  e public.envios_pe := public.pe_envio_de_ruta(p_ruta, p_envio);
  v_ok text;
  v_max int := public.pe_param('pe_intentos_codigo', 5)::int;
begin
  if r.estado <> 'en_curso' then raise exception 'Primero iniciá la ruta'; end if;
  if e.estado <> 'retirado' then raise exception 'Este paquete no está en tus manos (%)', lower(public.pe_estado_nombre(e.estado)); end if;
  if e.intentos_codigo >= v_max then raise exception 'Se bloqueó por muchos intentos: llamá al equipo de Pasamanos'; end if;
  select codigo into v_ok from public.envio_pe_codigos where envio_id = p_envio;
  if v_ok is null or regexp_replace(coalesce(p_codigo, ''), '\D', '', 'g') <> v_ok then
    update public.envios_pe set intentos_codigo = intentos_codigo + 1 where id = p_envio;
    perform public.pe_log(p_envio, e.estado, 'codigo_incorrecto', 'Código de recepción incorrecto', 'conductor', false, p_lat, p_lng);
    if e.intentos_codigo + 1 >= v_max then
      perform public.notificar_equipo('Entrega bloqueada', e.codigo || ': ' || v_max || ' códigos incorrectos (' || r.codigo || ').', '/admin/pasamanos-envios/rutas/' || p_ruta, null, true);
      return jsonb_build_object('ok', false, 'quedan', 0, 'mensaje', 'Código incorrecto. Se bloqueó la entrega: llamá al equipo de Pasamanos');
    end if;
    return jsonb_build_object('ok', false, 'quedan', v_max - e.intentos_codigo - 1,
      'mensaje', 'Código incorrecto. ' || case when v_max - e.intentos_codigo - 1 = 1 then 'Te queda 1 intento' else 'Te quedan ' || (v_max - e.intentos_codigo - 1) || ' intentos' end);
  end if;
  update public.ruta_pe_paradas set estado = 'hecha', hecha_en = now() where ruta_id = p_ruta and envio_id = p_envio and tipo = 'entrega';
  update public.envios_pe set entregado_en = now() where id = p_envio;
  perform public.pe_cambiar_estado(p_envio, 'entregado', 'Entregado. El destinatario confirmó con su código.', 'conductor');
  perform public.pe_log(p_envio, 'entregado', 'custodia', 'Entrega confirmada con código', 'conductor', false, p_lat, p_lng, p_fotos);
  perform public.notificar(public.pe_perfil_comercio(p_envio), 'Entregado: ' || e.codigo, e.dest_nombre || ' recibió el paquete.', '/envios/comercio/envios/' || p_envio, null, false);
  return jsonb_build_object('ok', true);
end;
$$;

-- Admin: después de hablar con el destinatario, vuelve a habilitar los intentos del código
create or replace function public.pe_desbloquear_codigo(p_envio uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  update public.envios_pe set intentos_codigo = 0 where id = p_envio;
  perform public.pe_log(p_envio, (select estado from public.envios_pe where id = p_envio), 'codigo_desbloqueado', 'El equipo habilitó de nuevo el código', 'admin', false);
end;
$$;

-- No se pudo entregar: motivo y foto obligatorios. Después se devuelve al comercio.
create or replace function public.pe_entrega_fallida(p_ruta uuid, p_envio uuid, p_motivo text, p_fotos text[], p_lat numeric, p_lng numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe := public.pe_mi_ruta(p_ruta);
  e public.envios_pe := public.pe_envio_de_ruta(p_ruta, p_envio);
begin
  if r.estado <> 'en_curso' then raise exception 'Primero iniciá la ruta'; end if;
  if e.estado <> 'retirado' then raise exception 'Este paquete no está en tus manos'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Elegí qué pasó'; end if;
  if coalesce(array_length(p_fotos, 1), 0) = 0 then raise exception 'Sacá una foto del lugar como respaldo'; end if;
  update public.ruta_pe_paradas set estado = 'fallida', hecha_en = now() where ruta_id = p_ruta and envio_id = p_envio and tipo = 'entrega';
  update public.envios_pe set motivo_fallida = left(trim(p_motivo), 300) where id = p_envio;
  perform public.pe_cambiar_estado(p_envio, 'entrega_fallida', 'No se pudo entregar: ' || left(trim(p_motivo), 200), 'conductor');
  perform public.pe_log(p_envio, 'entrega_fallida', 'custodia', 'Intento de entrega con foto', 'conductor', false, p_lat, p_lng, p_fotos);
  perform public.notificar(public.pe_perfil_comercio(p_envio), 'No se pudo entregar ' || e.codigo, left(trim(p_motivo), 200) || '. El conductor te lo devuelve hoy.', '/envios/comercio/envios/' || p_envio, null, true);
  perform public.notificar_equipo('Entrega fallida', e.codigo || ' (' || r.codigo || '): ' || left(trim(p_motivo), 200), '/admin/pasamanos-envios/rutas/' || p_ruta, null, false);
end;
$$;

-- Devolución al comercio de un envío que no se pudo entregar
create or replace function public.pe_devolver(p_ruta uuid, p_envio uuid, p_fotos text[], p_lat numeric, p_lng numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe := public.pe_mi_ruta(p_ruta);
  e public.envios_pe := public.pe_envio_de_ruta(p_ruta, p_envio);
begin
  if r.estado <> 'en_curso' then raise exception 'La ruta no está en curso'; end if;
  if e.estado <> 'entrega_fallida' then raise exception 'Este paquete no está para devolver'; end if;
  update public.ruta_pe_paradas set estado = 'devuelta', hecha_en = now() where ruta_id = p_ruta and envio_id = p_envio and tipo = 'entrega';
  perform public.pe_cambiar_estado(p_envio, 'devuelto', 'Devuelto al comercio', 'conductor');
  perform public.pe_log(p_envio, 'devuelto', 'custodia', 'Paquete devuelto en el comercio', 'conductor', false, p_lat, p_lng, p_fotos);
  perform public.notificar(public.pe_perfil_comercio(p_envio), 'Te devolvimos ' || e.codigo, 'Si querés reenviarlo, creá un envío nuevo.', '/envios/comercio/envios/' || p_envio, null, false);
end;
$$;

-- Ubicación del conductor mientras la app está abierta (como mucho un punto cada 20 segundos)
create or replace function public.pe_posicion(p_ruta uuid, p_lat numeric, p_lng numeric, p_precision numeric default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe := public.pe_mi_ruta(p_ruta);
begin
  if r.estado <> 'en_curso' or not public.pe_coord_ok(p_lat, p_lng) then return; end if;
  if r.ultima_pos_en is not null and r.ultima_pos_en > now() - interval '20 seconds' then return; end if;
  insert into public.ruta_pe_posiciones (ruta_id, lat, lng, precision_m) values (p_ruta, p_lat, p_lng, p_precision);
  update public.rutas_pe set ultima_lat = p_lat, ultima_lng = p_lng, ultima_pos_en = now() where id = p_ruta;
end;
$$;

-- Cerrar la ruta: todo entregado, devuelto o sin retirar
create or replace function public.pe_finalizar_ruta(p_ruta uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rutas_pe := public.pe_mi_ruta(p_ruta);
  v_pend int;
begin
  if r.estado <> 'en_curso' then raise exception 'La ruta no está en curso'; end if;
  select count(*) into v_pend from public.envios_pe where ruta_id = p_ruta and estado in ('en_ruta', 'retirado', 'entrega_fallida');
  if v_pend > 0 then raise exception 'Te faltan % paquetes por entregar o devolver', v_pend; end if;
  update public.rutas_pe set estado = 'finalizada', finalizada_en = now(), actualizado_en = now() where id = p_ruta;
  perform public.pe_auditar('ruta', p_ruta::text, 'finalizada');
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Rutas del conductor (reemplaza la de 0060): con estado de cada parada y teléfono durante la ruta
-- ─────────────────────────────────────────────────────────────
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
      'pago_conductor_gs', r.pago_conductor_gs, 'prueba', r.prueba, 'iniciada_en', r.iniciada_en,
      'vehiculo', (select trim(tv.nombre || ' ' || v.marca || ' ' || v.modelo) from public.vehiculos v join public.tipos_vehiculo tv on tv.codigo = v.tipo where v.id = r.vehiculo_id),
      'lista', coalesce((select jsonb_agg(jsonb_build_object(
          'orden', p.orden, 'tipo', p.tipo, 'envio_id', e.id, 'codigo', e.codigo, 'lat', p.lat, 'lng', p.lng,
          'direccion', p.direccion, 'ciudad', p.ciudad, 'estado', p.estado, 'envio_estado', e.estado,
          'nombre', case when p.tipo = 'retiro' then co.nombre else e.dest_nombre end,
          'telefono', case when r.estado = 'en_curso' then case when p.tipo = 'retiro' then co.telefono else e.dest_telefono end else null end,
          'referencia', case when p.tipo = 'entrega' then e.dest_referencia else '' end,
          'disponibilidad', case when p.tipo = 'entrega' then e.dest_disponibilidad else '' end,
          'contenido', e.contenido, 'fragil', e.fragil, 'peso_kg', e.peso_kg) order by p.orden)
        from public.ruta_pe_paradas p join public.envios_pe e on e.id = p.envio_id join public.comercios_logisticos co on co.id = e.comercio_id
        where p.ruta_id = r.id and r.estado in ('asignada', 'en_curso')), '[]'::jsonb))
      order by r.fecha desc, b.orden)
    from public.rutas_pe r join public.bloques_pe b on b.codigo = r.bloque
    where r.conductor_id = c.id and r.estado in ('asignada', 'en_curso', 'finalizada') and r.fecha >= public.pe_ahora_local()::date - 7), '[]'::jsonb);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Seguimiento público (reemplaza la de 0059): suma "en camino" con la última ubicación del conductor
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_seguimiento(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  e public.envios_pe;
  c public.comercios_logisticos;
  r public.rutas_pe;
  v_codigo text;
  v_camino jsonb;
begin
  select * into e from public.envios_pe where token = p_token;
  if not found or (e.token_vence is not null and e.token_vence < now()) then return null; end if;
  select * into c from public.comercios_logisticos where id = e.comercio_id;
  if e.estado in ('pagado', 'en_ruta', 'retirado') then
    select codigo into v_codigo from public.envio_pe_codigos where envio_id = e.id;
  end if;
  if e.estado = 'retirado' and e.ruta_id is not null then
    select * into r from public.rutas_pe where id = e.ruta_id;
    if r.estado = 'en_curso' then
      v_camino := jsonb_build_object(
        'conductor', (select split_part(nombre, ' ', 1) from public.conductores where id = r.conductor_id),
        'vehiculo', (select tv.nombre from public.vehiculos v join public.tipos_vehiculo tv on tv.codigo = v.tipo where v.id = r.vehiculo_id),
        'antes', (select count(*) from public.ruta_pe_paradas p where p.ruta_id = r.id and p.tipo = 'entrega' and p.estado = 'pendiente'
                    and p.orden < (select orden from public.ruta_pe_paradas where ruta_id = r.id and envio_id = e.id and tipo = 'entrega')),
        'lat', case when r.ultima_pos_en > now() - interval '15 minutes' then r.ultima_lat end,
        'lng', case when r.ultima_pos_en > now() - interval '15 minutes' then r.ultima_lng end,
        'cuando', r.ultima_pos_en);
    end if;
  end if;
  return jsonb_build_object(
    'codigo', e.codigo, 'comercio', c.nombre, 'comercio_telefono', c.telefono, 'pedido', e.pedido_externo,
    'estado', e.estado, 'estado_nombre', public.pe_estado_nombre(e.estado), 'prueba', e.prueba,
    'nombre', split_part(e.dest_nombre, ' ', 1), 'direccion', e.dest_direccion, 'ciudad', e.dest_ciudad,
    'referencia', e.dest_referencia, 'lat', e.dest_lat, 'lng', e.dest_lng,
    'ubicacion_confirmada', e.dest_ubicacion_confirmada, 'disponibilidad', e.dest_disponibilidad,
    'retiro_fecha', e.retiro_fecha, 'entrega_desde', e.entrega_desde, 'entrega_hasta', e.entrega_hasta,
    'puede_ubicar', e.estado in ('sin_ubicacion', 'cotizado', 'pago_pendiente', 'pagado'),
    'puede_mover_pin', e.estado in ('sin_ubicacion', 'cotizado'),
    'codigo_recepcion', v_codigo,
    'en_camino', v_camino,
    'eventos', coalesce((select jsonb_agg(jsonb_build_object('nota', ev.nota, 'estado', ev.estado, 'cuando', ev.creado_en) order by ev.id)
                         from public.envio_pe_eventos ev where ev.envio_id = e.id and ev.publico), '[]'::jsonb));
end;
$$;

-- Etiqueta del paquete (comercio dueño o admin)
create or replace function public.pe_etiqueta(p_envio uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  e public.envios_pe;
  c public.comercios_logisticos;
begin
  select * into e from public.envios_pe where id = p_envio;
  if not found or (e.comercio_id is distinct from public.pe_mi_comercio() and not public.es_admin()) then raise exception 'Envío no encontrado'; end if;
  select * into c from public.comercios_logisticos where id = e.comercio_id;
  return jsonb_build_object('codigo', e.codigo, 'pedido', e.pedido_externo, 'comercio', c.nombre, 'comercio_telefono', c.telefono,
    'retiro_direccion', e.retiro_direccion, 'retiro_fecha', e.retiro_fecha,
    'dest_nombre', e.dest_nombre, 'dest_direccion', e.dest_direccion, 'dest_ciudad', e.dest_ciudad, 'dest_referencia', e.dest_referencia,
    'contenido', e.contenido, 'cantidad', e.cantidad, 'peso_kg', e.peso_kg, 'fragil', e.fragil, 'prueba', e.prueba, 'estado', e.estado);
end;
$$;

-- Resumen admin: suma rutas en curso y entregas fallidas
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
    'rutas_en_curso', (select count(*) from public.rutas_pe where estado = 'en_curso'),
    'entregas_fallidas', (select count(*) from public.envios_pe where estado = 'entrega_fallida'),
    'entregados_hoy', (select count(*) from public.envios_pe where entregado_en >= date_trunc('day', now())),
    'modo_prueba', public.pe_param('pe_modo_prueba', 1) = 1);
end;
$$;

-- Permisos
revoke execute on function public.pe_mi_ruta(uuid) from public, anon, authenticated;
revoke execute on function public.pe_envio_de_ruta(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.pe_perfil_comercio(uuid) from public, anon, authenticated;
grant execute on function public.pe_iniciar_ruta(uuid, numeric, numeric), public.pe_retirar(uuid, text, text[], numeric, numeric),
  public.pe_no_retirado(uuid, uuid, text, numeric, numeric), public.pe_entregar(uuid, uuid, text, text[], numeric, numeric),
  public.pe_entrega_fallida(uuid, uuid, text, text[], numeric, numeric), public.pe_devolver(uuid, uuid, text[], numeric, numeric),
  public.pe_posicion(uuid, numeric, numeric, numeric), public.pe_finalizar_ruta(uuid), public.pe_mis_rutas(),
  public.pe_etiqueta(uuid), public.pe_resumen_admin(), public.pe_desbloquear_codigo(uuid) to authenticated;
grant execute on function public.pe_seguimiento(text) to anon, authenticated;
