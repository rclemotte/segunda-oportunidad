-- 0099 · "Transportadora" en lugar de "Multienvíos" — pedido de Riccardo, 2026-12-23
--
-- Se corre una vez en Supabase → SQL Editor (se puede repetir sin problema).
-- Solo cambia textos: no toca precios, opciones prendidas o apagadas, pedidos ni permisos.
-- Los códigos internos (multienvios_domicilio, multienvios_sucursal, 'multienvios') quedan igual.

-- 1. Nombre de las formas de envío (checkout, avisos y emails)
update public.tarifas_envio set nombre = 'Transportadora a domicilio' where codigo = 'multienvios_domicilio';
update public.tarifas_envio set nombre = 'Transportadora · retiro en sucursal' where codigo = 'multienvios_sucursal';
update public.tarifas_envio
set descripcion = regexp_replace(descripcion, 'multienv[ií]os', 'la transportadora', 'gi')
where descripcion ~* 'multienv[ií]os';

-- La "Transportadora" vieja (apagada desde la 0038) se distingue en Admin → Envíos
update public.tarifas_envio set nombre = 'Transportadora (anterior, sin uso)'
where codigo = 'transportadora' and not activo;

-- 2. Nombre de la empresa (panel, etiqueta del paquete, lotes)
update public.transportadoras set nombre = 'Transportadora' where id = 'multienvios';

-- 3. Avisos y movimientos ya guardados
update public.notificaciones
set titulo = regexp_replace(regexp_replace(titulo, '\mmultienv[ií]os (a domicilio|· retiro)', 'Transportadora \1', 'gi'), 'multienv[ií]os', 'la transportadora', 'gi'),
    texto = regexp_replace(regexp_replace(texto, '\mmultienv[ií]os (a domicilio|· retiro)', 'Transportadora \1', 'gi'), 'multienv[ií]os', 'la transportadora', 'gi')
where titulo ~* 'multienv[ií]os' or texto ~* 'multienv[ií]os';

update public.envio_eventos
set nota = regexp_replace(nota, 'multienv[ií]os', 'la transportadora', 'gi')
where nota ~* 'multienv[ií]os';

-- 4. Aviso al vendedor cuando vende: "pedimos el retiro a la transportadora"
--    (igual que en la 0039; solo cambia ese texto)
create or replace function public.envio_crear(p_pedido uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos;
  c public.compras;
  t public.tarifas_envio;
  v_id uuid;
begin
  select * into p from public.pedidos where id = p_pedido;
  select * into t from public.tarifas_envio where codigo = p.metodo_envio;
  if p.id is null or t.aliado is null or not exists (select 1 from public.transportadoras where id = t.aliado) then
    return null;
  end if;
  select * into c from public.compras where id = p.compra_id;
  insert into public.envios (pedido_id, transportadora_id, modalidad, sucursal_destino_id, cantidad_prendas,
                             valor_declarado_gs, importe_productos_gs, tarifa_gs)
  values (p.id, t.aliado, case when t.requiere_sucursal then 'sucursal' else 'domicilio' end,
          c.direccion ->> 'sucursal_id',
          greatest(1, (select count(*) from public.pedido_items i where i.pedido_id = p.id)::int),
          p.subtotal_gs, p.subtotal_gs - coalesce(p.descuento_gs, 0), p.envio_gs)
  on conflict (pedido_id, tipo) do nothing
  returning id into v_id;
  if v_id is not null then
    perform public.envio_log(v_id, 'preparando', 'estado', 'Pago confirmado: se pide al vendedor que prepare el paquete', '{}', 'sistema');
    perform public.notificar(p.vendedor_id, '¡Vendiste! Prepará el paquete',
      'Armá el paquete y marcá "Paquete listo": recién ahí pedimos el retiro a la transportadora.',
      '/vender/ventas/' || p.id, p.id, true);
  end if;
  return v_id;
end;
$$;
