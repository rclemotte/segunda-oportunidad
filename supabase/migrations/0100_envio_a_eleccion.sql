-- ─────────────────────────────────────────────────────────────
-- 0100 · El comprador elige cualquier envío (pedido de Riccardo, 2026-12-23)
--   · Moto Bolt, Uber Envíos y entrega en mano ya no se bloquean por pasar los 40 km ni porque
--     al vendedor le falte el punto de retiro. El ajuste local_km_max queda solo para el aviso
--     "estás lejos" del checkout (entrega_local_posible).
--   · Se sigue exigiendo el punto del comprador en el mapa: es a donde va el motorista.
--   · Si al vendedor le falta el punto de retiro, al aprobar el pago de un Bolt/Uber se le pide
--     (campanita + email + push) y el chat del pedido lo avisa.
-- Va después de la 0099. Correrla ANTES de publicar el cambio de la app. Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

create or replace function public.pedidos_validar_local()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_local boolean;
  v_dir jsonb;
begin
  select max_km into v_local from public.tarifas_envio where codigo = new.metodo_envio;
  if not coalesce(v_local, false) then return new; end if;
  select direccion into v_dir from public.compras where id = new.compra_id;
  if nullif(v_dir ->> 'lat', '') is null or nullif(v_dir ->> 'lng', '') is null then
    raise exception 'Para esta forma de entrega marcá tu ubicación en el mapa';
  end if;
  return new;
end;
$$;

-- Igual que en la 0087, más el pedido del punto de retiro cuando falta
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
        when 'entrega_en_mano' then '¡Pago aprobado! Coordinen acá el día, la hora y el punto de encuentro. Cuando el vendedor salga, que toque "Estoy saliendo".'
        else '¡Pago aprobado! Coordinen acá el horario. El comprador ve el punto de retiro del vendedor para pedir el ' || v_app ||
             ' y después toca "Ya pedí el ' || v_app || '" con el link de seguimiento.'
      end || ' No compartan datos por fuera: si la app pide un teléfono, usen "Compartir mi número".');
    if new.metodo_envio in ('moto_bolt', 'uber_envios') and not exists (
      select 1 from public.vendedores_privado
      where perfil_id = new.vendedor_id and lat_retiro is not null and lng_retiro is not null
    ) then
      perform public.chat_pedido_aviso(new.id,
        'Falta el punto de retiro: el vendedor todavía no lo marcó en el mapa. Ya se lo pedimos; cuando lo guarde, el comprador lo ve acá arriba.');
      perform public.notificar(new.vendedor_id, 'Marcá tu punto de retiro',
        'Vendiste con envío por ' || v_app || ' y el comprador necesita saber dónde pasa a buscarlo el motorista. Lleva un minuto.',
        '/vender/ubicacion', new.id, false);
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.pedidos_validar_local() from public, anon, authenticated;
