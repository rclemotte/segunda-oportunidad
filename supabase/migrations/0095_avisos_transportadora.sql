-- 0095 · Avisos a Multienvíos (panel de transportadora) — pedido de Riccardo, 2026-12-21
-- Necesita la 0094 (avisos de cada paso del pedido).
--
-- El equipo de Multienvíos (Admin → Envíos → Transportadoras) recibe campanita + push + email:
--   · cuando se aprueba un pago de un pedido que va por Multienvíos (aviso previo: se viene un retiro),
--   · cuando hay una solicitud de retiro o devolución (ya existía, ahora también por email),
--   · cuando se cancela un pedido que tenía envío (no retirar / frenar el envío),
--   · cuando un envío no avanza (retiro vencido, paquete quieto, esperando en sucursal).
-- Todo lo que le llega a Multienvíos les llega también a los administradores.
--
-- Interruptores en ajustes:
--   aviso_email_transportadora   1 = email al equipo de la transportadora
--   aviso_envio_transito_h       horas con el paquete quieto en camino antes de avisar (48)
--   aviso_envio_sucursal_h       horas esperando en la sucursal sin que lo retiren (72)
-- Regla pg-safeupdate: todo UPDATE/DELETE lleva WHERE.

insert into public.ajustes (clave, valor) values
  ('aviso_email_transportadora', 1),
  ('aviso_envio_transito_h', 48),
  ('aviso_envio_sucursal_h', 72)
on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- 1. notificar_transportadora: campanita + email (+ push por la 0094) y copia a los admins
-- ─────────────────────────────────────────────────────────────
create or replace function public.notificar_transportadora(p_tr text, p_titulo text, p_texto text, p_ruta text, p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_email text;
  v_con_email boolean := public.ent_param('aviso_email_transportadora', 1) = 1;
begin
  for r in
    select perfil_id from public.transportadora_usuarios
    where transportadora_id = p_tr and activo and subrol in ('admin', 'operador', 'supervisor', 'retiros')
  loop
    v_email := 'no';
    if v_con_email then
      v_email := public.ent_email(r.perfil_id, '[Pasamanos · Envíos] ' || p_titulo, p_titulo, p_texto, p_ruta);
    end if;
    insert into public.notificaciones (usuario_id, titulo, texto, ruta, pedido_id, email)
    values (r.perfil_id, p_titulo, coalesce(p_texto, ''), p_ruta, p_pedido, v_email);
  end loop;
  -- Copia a los administradores (si no son también usuarios de la transportadora)
  for r in
    select pf.id from public.perfiles pf
    where pf.rol = 'admin'
      and not exists (select 1 from public.transportadora_usuarios u where u.perfil_id = pf.id and u.transportadora_id = p_tr and u.activo)
      and not exists (select 1 from public.notificaciones n where n.usuario_id = pf.id and n.creado_en >= now() and n.titulo = p_titulo)
  loop
    v_email := 'no';
    if public.ent_param('aviso_email_equipo', 1) = 1 then
      v_email := public.ent_email(r.id, '[Pasamanos · Envíos] ' || p_titulo, p_titulo, p_texto, '/admin/envios');
    end if;
    insert into public.notificaciones (usuario_id, titulo, texto, ruta, pedido_id, email)
    values (r.id, p_titulo, coalesce(p_texto, ''), '/admin/envios', p_pedido, v_email);
  end loop;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2. Pasos del pedido que le importan a la transportadora
-- ─────────────────────────────────────────────────────────────
create or replace function public.avisos_pedido_transportadora()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos%rowtype;
  e record;
  v_num bigint;
begin
  select * into p from public.pedidos where id = new.id;
  if not found or p.estado is distinct from new.estado then return null; end if;   -- solo el estado final
  if tg_op = 'UPDATE' and old.estado is not distinct from new.estado then return null; end if;
  if p.estado not in ('coordinar_vendedor', 'cancelado') then return null; end if;

  select en.id, en.codigo, en.transportadora_id, en.estado, en.modalidad into e
  from public.envios en where en.pedido_id = p.id and en.tipo = 'ida';
  if e.id is null then return null; end if;
  select co.numero into v_num from public.compras co where co.id = p.compra_id;

  if p.estado = 'coordinar_vendedor' then
    perform public.notificar_transportadora(e.transportadora_id, 'Se viene un retiro: envío ' || e.codigo,
      'Venta #' || v_num || ' pagada (' || public.aviso_items(p.id) || ', ' || e.modalidad
        || '). El vendedor está preparando el paquete; cuando lo marque listo te llega la solicitud de retiro.',
      '/transportadora?q=' || e.codigo, p.id);
  else
    perform public.notificar_transportadora(e.transportadora_id, 'Cancelado: envío ' || e.codigo,
      'La venta #' || v_num || ' se canceló. ' ||
        case when e.estado in ('preparando', 'solicitud_recibida', 'retiro_programado', 'retiro_iniciado')
             then 'No pasen a retirar el paquete.'
             else 'Si el paquete ya está en camino, coordinen la devolución con Pasamanos.' end,
      '/transportadora?q=' || e.codigo, p.id);
  end if;
  return null;
exception when others then
  return null; -- un aviso que falla nunca frena el pedido
end;
$$;

drop trigger if exists pedidos_avisos_transportadora on public.pedidos;
create constraint trigger pedidos_avisos_transportadora
  after insert or update on public.pedidos
  deferrable initially deferred
  for each row execute function public.avisos_pedido_transportadora();

-- ─────────────────────────────────────────────────────────────
-- 3. Envíos que no avanzan (pg_cron cada 30 min)
-- ─────────────────────────────────────────────────────────────
create or replace function public.avisar_envios_trabados()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rep numeric := public.ent_param('aviso_trabado_repetir_h', 24);
  v_max numeric := public.ent_param('aviso_trabado_max', 3);
  v_tr_h numeric := public.ent_param('aviso_envio_transito_h', 48);
  v_su_h numeric := public.ent_param('aviso_envio_sucursal_h', 72);
  v_hoy date := (now() at time zone 'America/Asuncion')::date;
  r record;
  v_clave text;
  v_que text;
  v_horas int;
  n int := 0;
begin
  for r in
    select en.id, en.codigo, en.pedido_id, en.transportadora_id, en.estado, en.estado_desde, en.retiro_programado_para,
           co.numero, co.comprador_id, co.id as compra_id, a.veces, a.ultima_en
    from public.envios en
    join public.pedidos p on p.id = en.pedido_id
    join public.compras co on co.id = p.compra_id
    left join public.pedido_alertas_trabado a on a.pedido_id = en.pedido_id and a.estado = 'envio:' || en.estado
    where en.tipo = 'ida'
      and en.estado in ('solicitud_recibida', 'retiro_programado', 'retiro_iniciado', 'retirado', 'en_agencia',
                        'en_transito', 'en_agencia_destino', 'en_reparto', 'entrega_fallida', 'retrasado', 'disponible_retiro')
      and p.estado not in ('entregado', 'cancelado')
      and en.estado_desde > now() - interval '30 days'
    order by en.estado_desde
    limit 300
  loop
    if coalesce(r.veces, 0) >= v_max then continue; end if;
    if r.ultima_en is not null and r.ultima_en > now() - make_interval(secs => (v_rep * 3600)::int) then continue; end if;

    v_que := null;
    if r.estado in ('solicitud_recibida', 'retiro_programado', 'retiro_iniciado') then
      if (r.retiro_programado_para is not null and r.retiro_programado_para < v_hoy)
         or (r.retiro_programado_para is null and r.estado_desde < now() - interval '24 hours') then
        v_que := 'El retiro estaba para el ' || coalesce(to_char(r.retiro_programado_para, 'DD/MM/YYYY'), 'día hábil siguiente') || ' y todavía no figura retirado.';
      end if;
    elsif r.estado = 'disponible_retiro' then
      if r.estado_desde < now() - make_interval(secs => (v_su_h * 3600)::int) then
        v_que := 'El paquete está en la sucursal y el comprador todavía no lo retiró.';
      end if;
    elsif r.estado_desde < now() - make_interval(secs => (v_tr_h * 3600)::int) then
      v_que := 'El envío no cambia de estado (' || public.envio_estado_nombre(r.estado) || ').';
    end if;
    if v_que is null then continue; end if;

    v_horas := floor(extract(epoch from now() - r.estado_desde) / 3600)::int;
    perform public.notificar_transportadora(r.transportadora_id, 'Envío demorado ' || r.codigo,
      v_que || ' Lleva ' || v_horas || ' h en ese estado. Venta #' || r.numero || '. Actualizá el estado en el panel.', '/transportadora?q=' || r.codigo, r.pedido_id);
    if r.estado = 'disponible_retiro' then
      perform public.notificar(r.comprador_id, 'Tu paquete te espera en la sucursal',
        'Pedido #' || r.numero || '. Pasá a retirarlo con tu cédula. Código de envío: ' || r.codigo || '.',
        '/cuenta/compras/' || r.compra_id, r.pedido_id, false);
    end if;

    v_clave := 'envio:' || r.estado;
    insert into public.pedido_alertas_trabado (pedido_id, estado, veces, ultima_en)
    values (r.pedido_id, v_clave, 1, now())
    on conflict (pedido_id, estado) do update set veces = public.pedido_alertas_trabado.veces + 1, ultima_en = now();
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.avisar_envios_trabados() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule('pasamanos-envios-trabados');
exception when others then null;
end $$;
do $$ begin
  perform cron.schedule('pasamanos-envios-trabados', '15,45 * * * *', 'select public.avisar_envios_trabados()');
exception when others then raise notice 'pg_cron no disponible: el aviso de envíos demorados no corre solo';
end $$;
