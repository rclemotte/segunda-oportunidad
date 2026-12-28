-- ─────────────────────────────────────────────────────────────
-- 0110 · El chat del pedido ya no tapa números de celular (pedido de Riccardo, 2026-12-28)
--   Con el pago aprobado, comprador y vendedor necesitan pasarse el número para coordinar
--   el Bolt, el Uber o la entrega en mano. El filtro sigue en las consultas antes de comprar.
--   · chat_pedido_enviar guarda el texto tal cual y no suma intentos.
--   · La bienvenida ya no dice que no compartan datos.
-- Va después de la 0109. Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

create or replace function public.chat_pedido_enviar(p_pedido uuid, p_texto text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_rol(p_pedido);
  v_texto text := left(trim(coalesce(p_texto, '')), 1000);
  v_id bigint;
  p record;
  v_corto text;
begin
  if v_rol is null then raise exception 'No participás de este pedido'; end if;
  if not coalesce(public.chat_abierto(p_pedido), false) then
    raise exception 'El chat se abre cuando se aprueba el pago y se cierra 15 días después de la entrega';
  end if;
  if v_texto = '' then raise exception 'Escribí un mensaje'; end if;

  insert into public.pedido_mensajes (pedido_id, autor, rol, texto) values (p_pedido, auth.uid(), v_rol, v_texto)
  returning id into v_id;
  perform public.pedido_chat_marcar_leido(p_pedido);

  v_corto := left(v_texto, 140);
  select pe.id, pe.vendedor_id, c.comprador_id, c.numero, c.id as compra_id into p
  from public.pedidos pe join public.compras c on c.id = pe.compra_id where pe.id = p_pedido;
  if v_rol <> 'comprador' then
    perform public.notificar(p.comprador_id, 'Mensaje sobre tu compra #' || p.numero, v_corto, '/cuenta/compras/' || p.compra_id, p_pedido, false);
  end if;
  if v_rol <> 'vendedor' then
    perform public.notificar(p.vendedor_id, 'Mensaje sobre tu venta #' || p.numero, v_corto, '/vender/ventas/' || p_pedido, p_pedido, false);
  end if;

  return jsonb_build_object('id', v_id, 'tapado', false, 'intentos', 0,
    'aviso', public.chat_param('chat_intentos_aviso', 3), 'tope', public.chat_param('chat_intentos_bloqueo', 5),
    'bloqueado', false);
end;
$$;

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
      end || ' Pueden pasarse el número por acá para coordinar.');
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

revoke execute on function public.chat_pedido_bienvenida() from public, anon, authenticated;
revoke execute on function public.chat_pedido_enviar(uuid, text) from public, anon;
grant execute on function public.chat_pedido_enviar(uuid, text) to authenticated;
