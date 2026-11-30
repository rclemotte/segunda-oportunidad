-- Pasamanos · perfil Logística y nuevas formas de envío
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
--
-- Flujo del pedido (cada paso debería resolverse en 10 minutos como máximo; estado_desde
-- guarda desde cuándo está en el paso actual y la app muestra un semáforo):
--   pago_en_revision     → bandeja del admin: valida la transferencia.
--   coordinar_vendedor   → bandeja de Logística: pregunta al vendedor su horario para el retiro.
--   coordinar_comprador  → Logística pregunta al comprador su horario para recibir.
--   generar_envio        → Logística pide el Moto Bolt / Uber o despacha por transportadora.
--   en_camino            → el paquete salió; Logística espera la entrega.
--   entregado            → Logística aprueba la entrega; se libera el saldo del vendedor. Fin.
--   cancelado            → solo admin.
--
-- Para dar el perfil Logística a alguien (desde el SQL Editor):
--   update public.perfiles set rol = 'logistica' where email = 'persona@ejemplo.com';

-- ─────────────────────────────────────────────────────────────
-- Rol "logistica"
-- ─────────────────────────────────────────────────────────────
alter table public.perfiles drop constraint if exists perfiles_rol_check;
alter table public.perfiles
  add constraint perfiles_rol_check check (rol in ('usuario', 'admin', 'logistica'));

-- Logística o admin (el admin puede hacer todo lo que hace Logística)
create or replace function public.es_logistica()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and rol in ('logistica', 'admin'));
$$;

-- ─────────────────────────────────────────────────────────────
-- Departamento del vendedor (para ofrecer Moto Bolt / Uber Envíos)
-- ─────────────────────────────────────────────────────────────
alter table public.vendedores add column if not exists departamento text;

-- ─────────────────────────────────────────────────────────────
-- Formas de envío
-- ─────────────────────────────────────────────────────────────
-- precio_variable: el costo no se suma a la transferencia; el comprador le paga al motorista.
-- mismo_departamento: solo se ofrece si comprador y vendedor están en el mismo departamento.
alter table public.tarifas_envio add column if not exists precio_variable boolean not null default false;
alter table public.tarifas_envio add column if not exists mismo_departamento boolean not null default false;

insert into public.tarifas_envio (codigo, nombre, descripcion, precio_gs, activo, orden, precio_variable, mismo_departamento) values
  ('moto_bolt', 'Moto Bolt', 'Llega en el día · el costo depende de la distancia y lo pagás al motorista', 0, true, 1, true, true),
  ('uber_envios', 'Uber Envíos', 'Llega en el día · el costo depende de la distancia y lo pagás al motorista', 0, true, 2, true, true),
  ('transportadora', 'Transportadora', 'Llega en 24 a 48 h a todo el país', 20000, true, 3, false, false)
on conflict (codigo) do update set
  nombre = excluded.nombre, descripcion = excluded.descripcion, precio_gs = excluded.precio_gs,
  activo = excluded.activo, orden = excluded.orden,
  precio_variable = excluded.precio_variable, mismo_departamento = excluded.mismo_departamento;

-- Las opciones del MVP quedan apagadas (no se borran: hay pedidos viejos que las usan)
update public.tarifas_envio set activo = false where codigo in ('delivery', 'encomienda', 'retiro');

-- ─────────────────────────────────────────────────────────────
-- Datos que maneja Logística en cada pedido
-- ─────────────────────────────────────────────────────────────
-- Costo de Moto Bolt / Uber que Logística le informa al comprador (lo paga al motorista).
alter table public.pedidos add column if not exists costo_envio_informado_gs bigint
  check (costo_envio_informado_gs is null or costo_envio_informado_gs >= 0);
alter table public.pedidos add column if not exists nota_logistica text;
alter table public.pedidos add column if not exists departamento_destino text not null default '';

-- Nuevos estados del pedido. Los pedidos pagados que estaban en "preparar_envio"
-- pasan al primer paso de Logística.
alter table public.pedidos drop constraint if exists pedidos_estado_check;
update public.pedidos set estado = 'coordinar_vendedor' where estado = 'preparar_envio';
alter table public.pedidos add constraint pedidos_estado_check check (estado in (
  'pago_en_revision', 'coordinar_vendedor', 'coordinar_comprador', 'generar_envio', 'en_camino', 'entregado', 'cancelado'
));

alter table public.pedidos add column if not exists horario_vendedor text;
alter table public.pedidos add column if not exists horario_comprador text;
alter table public.pedidos add column if not exists estado_desde timestamptz;
update public.pedidos set estado_desde = coalesce(entregado_en, despachado_en, creado_en) where estado_desde is null;
alter table public.pedidos alter column estado_desde set default now();
alter table public.pedidos alter column estado_desde set not null;

-- Cada vez que cambia el estado, arranca de cero el reloj del semáforo
create or replace function public.pedidos_marcar_estado_desde()
returns trigger
language plpgsql
as $$
begin
  if new.estado is distinct from old.estado then
    new.estado_desde := now();
  end if;
  return new;
end;
$$;

drop trigger if exists pedidos_estado_desde on public.pedidos;
create trigger pedidos_estado_desde
  before update on public.pedidos
  for each row execute function public.pedidos_marcar_estado_desde();

create index if not exists pedidos_estado_idx on public.pedidos (estado, estado_desde);

-- ─────────────────────────────────────────────────────────────
-- Compra: igual que antes, pero valida el departamento para Moto Bolt / Uber
-- ─────────────────────────────────────────────────────────────
create or replace function public.crear_compra(
  p_prendas uuid[],
  p_metodo_envio text,
  p_nombre text,
  p_telefono text,
  p_direccion jsonb,
  p_comprobante_path text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tarifa public.tarifas_envio%rowtype;
  v_compra uuid;
  v_pedido uuid;
  v_subtotal bigint := 0;
  v_envio_total bigint := 0;
  v_pct numeric := public.comision_pct();
  v_no_disponibles int;
  v_depto text := coalesce(p_direccion ->> 'departamento', '');
  r record;
begin
  if v_uid is null then
    raise exception 'Tenés que iniciar sesión para comprar';
  end if;
  if p_prendas is null or array_length(p_prendas, 1) is null then
    raise exception 'El carrito está vacío';
  end if;
  if p_comprobante_path is null or p_comprobante_path not like v_uid::text || '/%' then
    raise exception 'Falta el comprobante de la transferencia';
  end if;
  if coalesce(trim(p_telefono), '') = '' then
    raise exception 'Falta el número de celular';
  end if;

  select * into v_tarifa from public.tarifas_envio where codigo = p_metodo_envio and activo;
  if v_tarifa.codigo is null then
    raise exception 'Forma de entrega no válida';
  end if;

  -- Bloquea las prendas para que nadie más las compre a la vez
  perform 1 from public.prendas where id = any (p_prendas) for update;

  select count(*) into v_no_disponibles
  from unnest(p_prendas) as x(id)
  left join public.prendas p on p.id = x.id
  where p.id is null or p.estado <> 'activa' or p.vendedor_id = v_uid;

  if v_no_disponibles > 0 then
    raise exception 'Alguna prenda del carrito ya no está disponible. Actualizá el carrito.';
  end if;

  if v_tarifa.mismo_departamento and exists (
    select 1 from public.prendas p join public.vendedores v on v.perfil_id = p.vendedor_id
    where p.id = any (p_prendas) and coalesce(v.departamento, '') <> v_depto
  ) then
    raise exception '% solo está disponible si el vendedor está en tu mismo departamento', v_tarifa.nombre;
  end if;

  insert into public.compras (comprador_id, subtotal_gs, envio_gs, total_gs, metodo_envio,
                              nombre_contacto, telefono, direccion, comprobante_path)
  values (v_uid, 0, 0, 0, p_metodo_envio, coalesce(p_nombre, ''), trim(p_telefono),
          coalesce(p_direccion, '{}'::jsonb), p_comprobante_path)
  returning id into v_compra;

  for r in
    select vendedor_id, sum(precio_gs)::bigint as subtotal
    from public.prendas where id = any (p_prendas)
    group by vendedor_id
  loop
    insert into public.pedidos (compra_id, vendedor_id, subtotal_gs, envio_gs, comision_gs, metodo_envio,
                                ciudad_destino, departamento_destino)
    values (v_compra, r.vendedor_id, r.subtotal, v_tarifa.precio_gs, round(r.subtotal * v_pct / 100),
            p_metodo_envio, coalesce(p_direccion ->> 'ciudad', ''), v_depto)
    returning id into v_pedido;

    insert into public.pedido_items (pedido_id, prenda_id, titulo, talle, foto, precio_gs)
    select v_pedido, p.id, p.titulo, p.talle, p.fotos[1], p.precio_gs
    from public.prendas p
    where p.id = any (p_prendas) and p.vendedor_id = r.vendedor_id;

    v_subtotal := v_subtotal + r.subtotal;
    v_envio_total := v_envio_total + v_tarifa.precio_gs;
  end loop;

  update public.compras
  set subtotal_gs = v_subtotal, envio_gs = v_envio_total, total_gs = v_subtotal + v_envio_total
  where id = v_compra;

  perform set_config('app.sistema', 'si', true);
  update public.prendas set estado = 'reservada' where id = any (p_prendas);

  return v_compra;
end;
$$;


-- ─────────────────────────────────────────────────────────────
-- Admin aprueba el pago → el pedido cae en la bandeja de Logística
-- ─────────────────────────────────────────────────────────────
create or replace function public.aprobar_pago(p_compra uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;

  update public.compras
  set estado_pago = 'aprobado', validado_por = auth.uid(), validado_en = now(), motivo_rechazo = null
  where id = p_compra and estado_pago = 'en_revision';
  if not found then raise exception 'La compra no está pendiente de validación'; end if;

  update public.pedidos set estado = 'coordinar_vendedor' where compra_id = p_compra;

  perform set_config('app.sistema', 'si', true);
  update public.prendas set estado = 'vendida'
  where id in (select i.prenda_id from public.pedido_items i join public.pedidos p on p.id = i.pedido_id where p.compra_id = p_compra);

  -- Lo que le corresponde al vendedor queda retenido hasta la entrega
  insert into public.movimientos (vendedor_id, pedido_id, tipo, monto_gs, estado)
  select p.vendedor_id, p.id, 'venta', p.subtotal_gs - p.comision_gs, 'retenido'
  from public.pedidos p where p.compra_id = p_compra;

  perform public.registrar_auditoria('aprobar_pago', 'compras', p_compra::text);
end;
$$;

create or replace function public.cancelar_pedido(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;

  update public.pedidos set estado = 'cancelado'
  where id = p_pedido and estado not in ('entregado', 'cancelado');
  if not found then raise exception 'El pedido no se puede cancelar'; end if;

  update public.movimientos set estado = 'anulado'
  where pedido_id = p_pedido and estado in ('retenido', 'disponible');

  -- Las prendas vuelven al vendedor como pausadas: decide si las republica
  perform set_config('app.sistema', 'si', true);
  update public.prendas set estado = 'pausada'
  where id in (select prenda_id from public.pedido_items where pedido_id = p_pedido)
    and estado in ('reservada', 'vendida');

  perform public.registrar_auditoria('cancelar_pedido', 'pedidos', p_pedido::text);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Bandeja de Logística: pedidos con los contactos de las dos partes.
-- Logística no tiene acceso a las tablas privadas: solo ve lo que devuelve esta función
-- (nombre y WhatsApp del vendedor; nombre, celular y dirección del comprador).
-- ─────────────────────────────────────────────────────────────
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
        'compra_numero', c.numero,
        'comprador_nombre', c.nombre_contacto,
        'comprador_telefono', c.telefono,
        'direccion', c.direccion,
        'vendedor_alias', v.alias,
        'vendedor_ciudad', v.ciudad,
        'vendedor_departamento', v.departamento,
        'vendedor_nombre', vp.nombre_completo,
        'vendedor_whatsapp', vp.whatsapp,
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

-- Paso 1 de Logística: el vendedor dijo a qué hora se puede retirar
create or replace function public.confirmar_horario_vendedor(p_pedido uuid, p_horario text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_logistica() then raise exception 'Solo el equipo de logística'; end if;
  if coalesce(trim(p_horario), '') = '' then raise exception 'Anotá el horario del vendedor'; end if;
  update public.pedidos set estado = 'coordinar_comprador', horario_vendedor = trim(p_horario)
  where id = p_pedido and estado = 'coordinar_vendedor';
  if not found then raise exception 'El pedido no está esperando el horario del vendedor'; end if;
end;
$$;

-- Paso 2: el comprador dijo a qué hora puede recibir
create or replace function public.confirmar_horario_comprador(p_pedido uuid, p_horario text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_logistica() then raise exception 'Solo el equipo de logística'; end if;
  if coalesce(trim(p_horario), '') = '' then raise exception 'Anotá el horario del comprador'; end if;
  update public.pedidos set estado = 'generar_envio', horario_comprador = trim(p_horario)
  where id = p_pedido and estado = 'coordinar_comprador';
  if not found then raise exception 'El pedido no está esperando el horario del comprador'; end if;
end;
$$;

-- Paso 3: se generó el pedido de delivery (link o código de Bolt/Uber, o guía de la transportadora)
drop function if exists public.marcar_despachado(uuid, text);
create or replace function public.generar_envio(p_pedido uuid, p_guia text, p_costo_gs bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_logistica() then raise exception 'Solo el equipo de logística'; end if;
  update public.pedidos
  set estado = 'en_camino', guia = nullif(trim(coalesce(p_guia, '')), ''), despachado_en = now(),
      costo_envio_informado_gs = coalesce(p_costo_gs, costo_envio_informado_gs)
  where id = p_pedido and estado = 'generar_envio';
  if not found then raise exception 'El pedido no está listo para generar el envío'; end if;
end;
$$;

-- Paso 4: Logística aprueba la entrega y se cierra el pedido (solo Logística o admin)
create or replace function public.confirmar_entrega(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_logistica() then raise exception 'Solo el equipo de logística aprueba la entrega'; end if;
  update public.pedidos set estado = 'entregado', entregado_en = now()
  where id = p_pedido and estado = 'en_camino';
  if not found then raise exception 'El pedido no está en camino'; end if;

  -- Se libera el saldo del vendedor
  update public.movimientos set estado = 'disponible'
  where pedido_id = p_pedido and estado = 'retenido';
end;
$$;

-- Nota interna de Logística (en cualquier paso en curso)
create or replace function public.anotar_pedido(p_pedido uuid, p_nota text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_logistica() then raise exception 'Solo el equipo de logística'; end if;
  update public.pedidos set nota_logistica = nullif(trim(coalesce(p_nota, '')), '')
  where id = p_pedido and estado in ('coordinar_vendedor', 'coordinar_comprador', 'generar_envio', 'en_camino');
  if not found then raise exception 'El pedido no está en curso'; end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
revoke execute on function public.crear_compra(uuid[], text, text, text, jsonb, text) from public, anon;
revoke execute on function public.aprobar_pago(uuid) from public, anon;
revoke execute on function public.cancelar_pedido(uuid) from public, anon;
revoke execute on function public.pedidos_logistica(text[]) from public, anon;
revoke execute on function public.confirmar_horario_vendedor(uuid, text) from public, anon;
revoke execute on function public.confirmar_horario_comprador(uuid, text) from public, anon;
revoke execute on function public.generar_envio(uuid, text, bigint) from public, anon;
revoke execute on function public.confirmar_entrega(uuid) from public, anon;
revoke execute on function public.anotar_pedido(uuid, text) from public, anon;

grant execute on function public.es_logistica() to anon, authenticated;
grant execute on function public.crear_compra(uuid[], text, text, text, jsonb, text) to authenticated;
grant execute on function public.aprobar_pago(uuid) to authenticated;
grant execute on function public.cancelar_pedido(uuid) to authenticated;
grant execute on function public.pedidos_logistica(text[]) to authenticated;
grant execute on function public.confirmar_horario_vendedor(uuid, text) to authenticated;
grant execute on function public.confirmar_horario_comprador(uuid, text) to authenticated;
grant execute on function public.generar_envio(uuid, text, bigint) to authenticated;
grant execute on function public.confirmar_entrega(uuid) to authenticated;
grant execute on function public.anotar_pedido(uuid, text) to authenticated;
