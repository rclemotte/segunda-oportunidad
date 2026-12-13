-- 0052: Mayoristas · tanda 5 — panel del admin, diferencias de inventario y reclamos
-- 1) Los reclamos de lotes usan las INCIDENCIAS existentes (0040): incidencias.pedido_lote_id. Las abre el comprador
--    (faltante, mercadería distinta o con fallas, dañado, otro), el proveedor (le falta mercadería) o la transportadora
--    (entrega fallida). El admin las resuelve decidiendo qué pasa con el pago al proveedor (pagar, descontar o no pagar).
-- 2) DIFERENCIAS de inventario y de peso (lote_diferencias): faltantes del proveedor, faltantes que reclama el comprador,
--    peso declarado mayor al estimado, ajustes de stock del admin. Quedan registradas para el panel.
-- 3) Panel del admin (lotes_panel_admin): lotes, unidades, montos, contribución, compradores, pedidos, retiros,
--    colectivas confirmadas y fallidas, diferencias y reclamos.
-- Correr DESPUÉS de 0051.

-- ─────────────────────────────────────────────────────────────
-- 1) Incidencias también para pedidos de lotes
-- ─────────────────────────────────────────────────────────────
alter table public.incidencias alter column pedido_id drop not null;
alter table public.incidencias add column if not exists pedido_lote_id uuid references public.pedidos_lote (id) on delete cascade;
alter table public.incidencias add column if not exists envio_lote_id uuid references public.envios_lote (id) on delete set null;
do $$ begin
  alter table public.incidencias add constraint incidencias_pedido_o_lote check (pedido_id is not null or pedido_lote_id is not null);
exception when duplicate_object then null;
end $$;
alter table public.incidencias drop constraint if exists incidencias_tipo_check;
alter table public.incidencias add constraint incidencias_tipo_check check (tipo in (
  'vendedor_ausente', 'comprador_ausente', 'direccion_incorrecta', 'paquete_no_preparado', 'entrega_fallida',
  'danado', 'extravio', 'sustraccion', 'retraso', 'diferencia_peso', 'diferencia_tarifa', 'devuelto', 'otro',
  'faltante', 'mercaderia_distinta', 'faltante_proveedor'));
create index if not exists incidencias_pedido_lote_idx on public.incidencias (pedido_lote_id) where pedido_lote_id is not null;
-- Qué se decidió con el pago al proveedor
alter table public.incidencias add column if not exists decision_pago text check (decision_pago is null or decision_pago in ('pagar', 'descontar', 'no_pagar'));

-- Lo que se le descuenta al proveedor por un reclamo y el monto final que cobra
alter table public.pedidos_lote add column if not exists descuento_proveedor_gs bigint not null default 0 check (descuento_proveedor_gs >= 0);
alter table public.pedidos_lote add column if not exists monto_proveedor_gs bigint
  generated always as (greatest(neto_gs + preparacion_gs - descuento_proveedor_gs, 0)) stored;

create or replace function public.inc_nombre(p_tipo text)
returns text
language sql
immutable
as $$
  select case p_tipo
    when 'vendedor_ausente' then 'Vendedor ausente'
    when 'comprador_ausente' then 'Comprador ausente'
    when 'direccion_incorrecta' then 'Dirección incorrecta'
    when 'paquete_no_preparado' then 'Paquete no preparado'
    when 'entrega_fallida' then 'Entrega fallida'
    when 'danado' then 'Paquete dañado'
    when 'extravio' then 'Extravío'
    when 'sustraccion' then 'Presunta sustracción'
    when 'retraso' then 'Retraso'
    when 'diferencia_peso' then 'Diferencia de peso'
    when 'diferencia_tarifa' then 'Diferencia de tarifa'
    when 'devuelto' then 'Devuelto al remitente'
    when 'faltante' then 'Faltan unidades'
    when 'mercaderia_distinta' then 'Mercadería distinta o con fallas'
    when 'faltante_proveedor' then 'Al proveedor le falta mercadería'
    else 'Otro' end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2) Diferencias de inventario y de peso
-- ─────────────────────────────────────────────────────────────
create table if not exists public.lote_diferencias (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.lotes (id) on delete cascade,
  pedido_lote_id uuid references public.pedidos_lote (id) on delete cascade,
  item_id uuid references public.lote_items (id) on delete set null,
  tipo text not null check (tipo in ('faltante', 'sobrante', 'peso', 'ajuste')),
  origen text not null check (origen in ('proveedor', 'comprador', 'transportadora', 'admin', 'sistema')),
  unidades int not null default 0,
  peso_esperado_kg numeric(10,2),
  peso_real_kg numeric(10,2),
  descripcion text not null default '',
  incidencia_id uuid references public.incidencias (id) on delete set null,
  estado text not null default 'abierta' check (estado in ('abierta', 'resuelta')),
  resolucion text,
  creado_por uuid,
  creado_en timestamptz not null default now(),
  resuelta_en timestamptz
);
create index if not exists lote_diferencias_estado_idx on public.lote_diferencias (estado, creado_en desc);
alter table public.lote_diferencias enable row level security;
drop policy if exists lote_diferencias_ver on public.lote_diferencias;
create policy lote_diferencias_ver on public.lote_diferencias for select using (public.es_admin() or public.es_logistica());
grant select on public.lote_diferencias to authenticated;

-- Expediente de un pedido de lote (suma al abierto del mismo tipo). Uso interno.
create or replace function public.lote_inc_registrar(p_pedido uuid, p_tipo text, p_descripcion text, p_evidencias text[], p_monto bigint, p_rol text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
  v_id uuid;
  v_nuevo boolean := false;
begin
  select * into p from public.pedidos_lote where id = p_pedido;
  if not found then raise exception 'Pedido no encontrado'; end if;
  select id into v_id from public.incidencias
  where pedido_lote_id = p_pedido and tipo = p_tipo and estado in ('abierta', 'en_gestion') order by creado_en desc limit 1;
  if v_id is null then
    insert into public.incidencias (pedido_lote_id, envio_lote_id, tipo, descripcion, monto_afectado_gs, suspende_liquidacion, origen, creado_por)
    values (p_pedido, (select id from public.envios_lote where pedido_lote_id = p_pedido), p_tipo, left(coalesce(trim(p_descripcion), ''), 1000),
            coalesce(p_monto, 0), p_tipo <> 'entrega_fallida', split_part(p_rol, ':', 1), auth.uid())
    returning id into v_id;
    v_nuevo := true;
  else
    update public.incidencias set actualizado_en = now(), monto_afectado_gs = greatest(monto_afectado_gs, coalesce(p_monto, 0)) where id = v_id;
  end if;
  insert into public.incidencia_eventos (incidencia_id, actor, actor_rol, texto, evidencias)
  values (v_id, auth.uid(), p_rol,
          case when v_nuevo then 'Abrió el expediente' else 'Sumó información' end || coalesce(': ' || nullif(trim(p_descripcion), ''), ''),
          coalesce(p_evidencias, '{}'));
  if v_nuevo then
    perform public.notificar_equipo('Reclamo de lote: ' || public.inc_nombre(p_tipo),
      'Pedido de lote #' || p.numero || coalesce(': ' || nullif(left(trim(p_descripcion), 120), ''), ''), '/admin/mayoristas/reclamos', null, true);
  end if;
  return v_id;
end;
$$;


-- ─────────────────────────────────────────────────────────────
-- Reclamo del comprador al recibir
-- ─────────────────────────────────────────────────────────────
create or replace function public.reclamar_lote(p_pedido uuid, p_tipo text, p_nota text, p_unidades int default 0, p_evidencias text[] default '{}')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
  e public.envios_lote;
  v_ev text[] := coalesce(p_evidencias, '{}');
  v_inc uuid;
  v_u int := greatest(coalesce(p_unidades, 0), 0);
begin
  select * into p from public.pedidos_lote where id = p_pedido;
  if not found or p.comprador_id <> auth.uid() then raise exception 'Pedido no encontrado'; end if;
  select * into e from public.envios_lote where pedido_lote_id = p_pedido;
  if e.id is null or e.estado in ('preparando', 'listo', 'cancelado') then raise exception 'Tu pedido todavía no salió del depósito'; end if;
  if p.recepcion in ('conforme', 'reclamo') then raise exception 'Ya respondiste sobre este pedido: escribinos si necesitás algo más'; end if;
  if p_tipo not in ('faltante', 'mercaderia_distinta', 'danado', 'otro') then raise exception 'Elegí qué pasó'; end if;
  if coalesce(trim(p_nota), '') = '' then raise exception 'Contanos qué pasó (qué falta o qué llegó mal)'; end if;
  if p_tipo = 'faltante' and (v_u < 1 or v_u > p.unidades) then raise exception 'Indicá cuántas unidades faltan (entre 1 y %)', p.unidades; end if;
  if exists (select 1 from unnest(v_ev) a where a not like auth.uid()::text || '/%') then raise exception 'Archivo inválido'; end if;
  perform set_config('app.lote_reclamo', 'si', true);
  perform public.lote_recepcion_aplicar(p_pedido, false, p_nota, false);
  perform set_config('app.lote_reclamo', '', true);
  v_inc := public.lote_inc_registrar(p_pedido, p_tipo, p_nota || case when v_u > 0 then ' (' || v_u || ' unidades)' else '' end, v_ev,
    case when v_u > 0 then (p.neto_gs * v_u / greatest(p.unidades, 1)) else p.neto_gs end, 'comprador');
  if p_tipo = 'faltante' then
    insert into public.lote_diferencias (lote_id, pedido_lote_id, tipo, origen, unidades, descripcion, incidencia_id, creado_por)
    values (p.lote_id, p.id, 'faltante', 'comprador', v_u, left(trim(p_nota), 500), v_inc, auth.uid());
  end if;
  return v_inc;
end;
$$;

-- "Tengo un problema" sin detalle (pantallas viejas) → reclamo de tipo "otro"
create or replace function public.confirmar_recepcion_lote(p_pedido uuid, p_conforme boolean, p_nota text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
  e public.envios_lote;
begin
  if not p_conforme then
    perform public.reclamar_lote(p_pedido, 'otro', p_nota, 0, '{}');
    return;
  end if;
  select * into p from public.pedidos_lote where id = p_pedido;
  if not found or p.comprador_id <> auth.uid() then raise exception 'Pedido no encontrado'; end if;
  select * into e from public.envios_lote where pedido_lote_id = p_pedido;
  if e.id is null or e.estado in ('preparando', 'listo', 'cancelado') then raise exception 'Tu pedido todavía no salió del depósito'; end if;
  if p.recepcion in ('conforme', 'reclamo') then raise exception 'Ya respondiste sobre este pedido'; end if;
  perform public.lote_recepcion_aplicar(p_pedido, true, p_nota, false);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Al proveedor le falta mercadería para armar un pedido
-- ─────────────────────────────────────────────────────────────
create or replace function public.proveedor_faltante(p_envio uuid, p_unidades int, p_descripcion text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_lote;
  p public.pedidos_lote;
  v_inc uuid;
begin
  select * into e from public.envios_lote where id = p_envio;
  if not found or e.proveedor_id is distinct from public.mi_proveedor_aprobado() then raise exception 'Este pedido no es tuyo'; end if;
  if e.estado <> 'preparando' then raise exception 'Solo antes de marcarlo listo'; end if;
  select * into p from public.pedidos_lote where id = e.pedido_lote_id;
  if coalesce(p_unidades, 0) < 1 or p_unidades > p.unidades then raise exception 'Indicá cuántas unidades te faltan (entre 1 y %)', p.unidades; end if;
  if coalesce(trim(p_descripcion), '') = '' then raise exception 'Contá qué te falta (marca, modelo, talle)'; end if;
  v_inc := public.lote_inc_registrar(p.id, 'faltante_proveedor', trim(p_descripcion) || ' (' || p_unidades || ' unidades)', '{}',
    p.neto_gs * p_unidades / greatest(p.unidades, 1), 'proveedor');
  insert into public.lote_diferencias (lote_id, pedido_lote_id, tipo, origen, unidades, descripcion, incidencia_id, creado_por)
  values (p.lote_id, p.id, 'faltante', 'proveedor', p_unidades, left(trim(p_descripcion), 500), v_inc, auth.uid());
  perform public.notificar(p.comprador_id, 'Revisamos tu pedido de lote #' || p.numero,
    'El proveedor nos avisó que le faltan ' || p_unidades || ' unidades. Te contactamos para ofrecerte una solución antes del envío.',
    '/mayoristas/lotes/pedidos', null, true);
  return v_inc;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- El admin resuelve un reclamo de lote
-- p_pago: pagar (el proveedor cobra todo) · descontar (se le descuenta p_descuento) · no_pagar
-- p_compensacion: lo que se le devuelve al comprador (la transferencia la hace el admin)
-- p_cancelar: el pedido no sigue (no se envía o se devuelve): el comprador recibe el reintegro total
-- ─────────────────────────────────────────────────────────────
create or replace function public.resolver_reclamo_lote(p_incidencia uuid, p_estado text, p_resolucion text, p_pago text,
                                                        p_descuento bigint default 0, p_compensacion bigint default 0, p_cancelar boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  i public.incidencias;
  p public.pedidos_lote;
  v_prov uuid;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if p_estado not in ('en_gestion', 'resuelta', 'descartada') then raise exception 'Estado no válido'; end if;
  select * into i from public.incidencias where id = p_incidencia for update;
  if i.id is null or i.pedido_lote_id is null then raise exception 'Reclamo no encontrado'; end if;
  if i.estado in ('resuelta', 'descartada') then raise exception 'Este reclamo ya está cerrado'; end if;
  select * into p from public.pedidos_lote where id = i.pedido_lote_id for update;
  select pv.perfil_id into v_prov from public.lotes l join public.proveedores pv on pv.id = l.proveedor_id where l.id = p.lote_id;

  if p_estado = 'en_gestion' then
    update public.incidencias set estado = 'en_gestion', actualizado_en = now() where id = i.id;
    insert into public.incidencia_eventos (incidencia_id, actor, actor_rol, texto)
    values (i.id, auth.uid(), 'admin', 'En gestión' || coalesce(': ' || nullif(trim(p_resolucion), ''), ''));
    return;
  end if;
  if coalesce(trim(p_resolucion), '') = '' then raise exception 'Anotá cómo se resolvió'; end if;
  if p_pago not in ('pagar', 'descontar', 'no_pagar') then raise exception 'Elegí qué pasa con el pago al proveedor'; end if;
  if p_pago = 'descontar' and (coalesce(p_descuento, 0) <= 0 or p_descuento > p.neto_gs + p.preparacion_gs) then
    raise exception 'El descuento tiene que ser mayor a 0 y no más que lo que cobra el proveedor';
  end if;

  update public.incidencias set estado = p_estado, actualizado_en = now(), resolucion = trim(p_resolucion),
    compensacion_gs = greatest(0, coalesce(p_compensacion, 0)), decision_pago = p_pago,
    resuelto_por = auth.uid(), resuelto_en = now()
  where id = i.id;
  insert into public.incidencia_eventos (incidencia_id, actor, actor_rol, texto)
  values (i.id, auth.uid(), 'admin', case p_estado when 'resuelta' then 'Resuelta' else 'Descartada' end || ': ' || trim(p_resolucion)
    || case p_pago when 'pagar' then ' · el proveedor cobra todo' when 'descontar' then ' · se descuentan Gs. ' || p_descuento || ' al proveedor'
                   else ' · el proveedor no cobra este pedido' end
    || case when coalesce(p_compensacion, 0) > 0 then ' · se devuelven Gs. ' || p_compensacion || ' al comprador' else '' end
    || case when p_cancelar then ' · pedido cancelado' else '' end);

  update public.pedidos_lote set
    descuento_proveedor_gs = case when p_pago = 'descontar' then p_descuento else 0 end,
    pago_proveedor = case
      when p_pago = 'no_pagar' or p_cancelar then 'anulado'
      when pago_proveedor = 'retenido' then 'a_pagar'
      else pago_proveedor end,
    estado = case when p_cancelar then 'a_reintegrar' else estado end,
    motivo = case when p_cancelar then 'Pedido cancelado por un reclamo: te devolvemos lo que pagaste.' else motivo end,
    estado_desde = case when p_cancelar then now() else estado_desde end
  where id = p.id;
  if p_cancelar then
    update public.envios_lote set estado = 'cancelado', estado_desde = now() where pedido_lote_id = p.id and estado in ('preparando', 'listo');
  end if;
  update public.lote_diferencias set estado = 'resuelta', resolucion = trim(p_resolucion), resuelta_en = now()
  where incidencia_id = i.id and estado = 'abierta';

  perform public.notificar(p.comprador_id, 'Resolvimos el reclamo de tu pedido de lote #' || p.numero,
    trim(p_resolucion) || case when p_cancelar then ' Te devolvemos lo que pagaste.'
                               when coalesce(p_compensacion, 0) > 0 then ' Te devolvemos Gs. ' || to_char(p_compensacion, 'FM999G999G999G999') || '.' else '' end,
    '/mayoristas/lotes/pedidos', null, true);
  perform public.notificar(v_prov, 'Reclamo resuelto: pedido ' || coalesce((select codigo from public.envios_lote where pedido_lote_id = p.id), '#' || p.numero),
    case p_pago when 'pagar' then 'Cobrás el pedido completo.' when 'descontar' then 'Se descuentan Gs. ' || to_char(p_descuento, 'FM999G999G999G999') || ' de tu pago.'
                else 'Este pedido no se paga.' end || ' ' || trim(p_resolucion),
    '/proveedor/cobros', null, true);
end;
$$;

-- El admin corrige el stock real de un ítem (o de un lote agrupado): queda registrado como diferencia
create or replace function public.lote_ajustar_stock(p_lote uuid, p_item uuid, p_cantidad int, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  l public.lotes;
  it public.lote_items;
  v_antes int;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Anotá el motivo del ajuste'; end if;
  select * into l from public.lotes where id = p_lote for update;
  if not found then raise exception 'Lote no encontrado'; end if;
  if p_item is not null then
    select * into it from public.lote_items where id = p_item and lote_id = p_lote for update;
    if not found then raise exception 'Ítem no encontrado'; end if;
    if p_cantidad < it.reservada + it.vendida then raise exception 'No puede quedar menos de lo reservado y vendido (%)', it.reservada + it.vendida; end if;
    v_antes := it.cantidad;
    update public.lote_items set cantidad = p_cantidad where id = p_item;
  else
    if l.inventario <> 'agrupado' then raise exception 'Elegí el ítem a ajustar'; end if;
    if p_cantidad < l.reservadas + l.vendidas then raise exception 'No puede quedar menos de lo reservado y vendido (%)', l.reservadas + l.vendidas; end if;
    v_antes := l.cantidad_total;
    update public.lotes set cantidad_total = p_cantidad where id = p_lote;
  end if;
  if p_cantidad = v_antes then return; end if;
  insert into public.lote_diferencias (lote_id, item_id, tipo, origen, unidades, descripcion, estado, resolucion, creado_por, resuelta_en)
  values (p_lote, p_item, 'ajuste', 'admin', p_cantidad - v_antes,
    'Stock de ' || coalesce(nullif(concat_ws(' · ', nullif(it.marca, ''), nullif(it.modelo, ''), nullif(it.talle, ''), nullif(it.color, '')), ''), 'el lote')
      || ': ' || v_antes || ' → ' || p_cantidad, 'resuelta', trim(p_motivo), auth.uid(), now());
end;
$$;

create or replace function public.resolver_diferencia_lote(p_id uuid, p_resolucion text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if coalesce(trim(p_resolucion), '') = '' then raise exception 'Anotá qué se hizo'; end if;
  update public.lote_diferencias set estado = 'resuelta', resolucion = trim(p_resolucion), resuelta_en = now()
  where id = p_id and estado = 'abierta';
  if not found then raise exception 'Esta diferencia ya está resuelta'; end if;
end;
$$;


-- ─────────────────────────────────────────────────────────────
-- 3) Panel del admin
-- ─────────────────────────────────────────────────────────────
create or replace function public.lotes_panel_admin(p_desde date default null, p_hasta date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_desde timestamptz := coalesce(p_desde, '2000-01-01'::date)::timestamptz;
  v_hasta timestamptz := (coalesce(p_hasta, (now() at time zone 'America/Asuncion')::date) + 1)::timestamptz;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  return jsonb_build_object(
    'totales', (select jsonb_build_object(
        'pedidos', count(*),
        'pedidos_pagados', count(*) filter (where p.estado = 'pagado' and p.confirmado),
        'unidades_vendidas', coalesce(sum(p.unidades) filter (where p.estado = 'pagado' and p.confirmado), 0),
        'ventas_gs', coalesce(sum(p.precio_gs) filter (where p.estado = 'pagado' and p.confirmado), 0),
        'envios_gs', coalesce(sum(p.envio_gs) filter (where p.estado = 'pagado' and p.confirmado), 0),
        'proveedores_gs', coalesce(sum(p.monto_proveedor_gs) filter (where p.estado = 'pagado' and p.confirmado and p.pago_proveedor <> 'anulado'), 0),
        'contribucion_gs', coalesce(sum((p.cotizacion->>'contribucion_gs')::bigint) filter (where p.estado = 'pagado' and p.confirmado), 0),
        'compradores', count(distinct p.comprador_id) filter (where p.estado = 'pagado' and p.confirmado),
        'por_estado', (select coalesce(jsonb_object_agg(estado, n), '{}') from (
            select estado, count(*) n from public.pedidos_lote where creado_en >= v_desde and creado_en < v_hasta group by estado) x),
        'por_modalidad', (select coalesce(jsonb_object_agg(modalidad, n), '{}') from (
            select modalidad, count(*) n from public.pedidos_lote where creado_en >= v_desde and creado_en < v_hasta
              and estado = 'pagado' and confirmado group by modalidad) x))
      from public.pedidos_lote p where p.creado_en >= v_desde and p.creado_en < v_hasta),
    'lotes', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', l.id, 'numero', l.numero, 'nombre', l.nombre, 'estado', l.estado, 'proveedor', pv.nombre, 'foto', l.fotos[1],
        'cantidad_total', l.cantidad_total, 'disponibles', public.lote_disponibles(l.id),
        'acepta_colectiva', l.acepta_colectiva, 'colectiva_estado', case when l.acepta_colectiva then l.colectiva_estado end,
        'fecha_limite', l.fecha_limite,
        'vendidas', coalesce(x.vendidas, 0), 'ventas_gs', coalesce(x.ventas_gs, 0), 'contribucion_gs', coalesce(x.contribucion_gs, 0),
        'compradores', coalesce(x.compradores, 0), 'pedidos', coalesce(x.pedidos, 0),
        'reclamos', (select count(*) from public.incidencias i join public.pedidos_lote q on q.id = i.pedido_lote_id
                     where q.lote_id = l.id and i.estado in ('abierta', 'en_gestion')),
        'diferencias', (select count(*) from public.lote_diferencias d where d.lote_id = l.id and d.estado = 'abierta'))
      order by l.creado_en desc), '[]')
      from public.lotes l join public.proveedores pv on pv.id = l.proveedor_id
      left join lateral (
        select sum(p.unidades) filter (where p.estado = 'pagado' and p.confirmado) vendidas,
               sum(p.precio_gs) filter (where p.estado = 'pagado' and p.confirmado) ventas_gs,
               sum((p.cotizacion->>'contribucion_gs')::bigint) filter (where p.estado = 'pagado' and p.confirmado) contribucion_gs,
               count(distinct p.comprador_id) filter (where p.estado = 'pagado' and p.confirmado) compradores,
               count(*) filter (where p.estado not in ('cancelado', 'vencido')) pedidos
        from public.pedidos_lote p where p.lote_id = l.id and p.creado_en >= v_desde and p.creado_en < v_hasta) x on true
      where l.estado <> 'borrador'),
    'compradores', (select coalesce(jsonb_agg(c order by (c->>'total_gs')::bigint desc), '[]') from (
        select jsonb_build_object('alias', v.alias, 'ciudad', v.ciudad, 'pedidos', count(*), 'unidades', sum(p.unidades), 'total_gs', sum(p.precio_gs)) c
        from public.pedidos_lote p join public.vendedores v on v.perfil_id = p.comprador_id
        where p.estado = 'pagado' and p.confirmado and p.creado_en >= v_desde and p.creado_en < v_hasta
        group by v.perfil_id order by sum(p.precio_gs) desc limit 10) t),
    'colectivas', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'numero', l.numero, 'nombre', l.nombre, 'estado', l.colectiva_estado,
          'cerrada_en', l.colectiva_cerrada_en, 'info', public.lote_colectiva(l.id)) order by l.colectiva_cerrada_en desc nulls first), '[]')
      from public.lotes l where l.acepta_colectiva and l.estado <> 'borrador'),
    'retiros', (select jsonb_build_object(
        'programados', count(*) filter (where r.estado = 'programado'),
        'atrasados', count(*) filter (where r.estado = 'programado' and r.fecha < (now() at time zone 'America/Asuncion')::date),
        'retirados', count(*) filter (where r.estado = 'retirado'))
      from public.retiros_lote r where r.creado_en >= v_desde and r.creado_en < v_hasta),
    'envios', (select coalesce(jsonb_object_agg(estado, n), '{}') from (
        select estado, count(*) n from public.envios_lote where creado_en >= v_desde and creado_en < v_hasta group by estado) x),
    'sin_preparar', (select count(*) from public.envios_lote where estado = 'preparando' and creado_en < now() - interval '48 hours'),
    'reclamos_abiertos', (select count(*) from public.incidencias where pedido_lote_id is not null and estado in ('abierta', 'en_gestion')),
    'diferencias_abiertas', (select count(*) from public.lote_diferencias where estado = 'abierta'),
    'devoluciones', (select jsonb_build_object('n', count(*), 'gs', coalesce(sum(coalesce(total_gs, precio_gs)), 0))
      from public.pedidos_lote where estado = 'a_reintegrar'),
    'pagos', (select jsonb_build_object('a_pagar_gs', coalesce(sum(monto_proveedor_gs) filter (where pago_proveedor = 'a_pagar'), 0),
        'retenido_gs', coalesce(sum(monto_proveedor_gs) filter (where pago_proveedor = 'retenido'), 0))
      from public.pedidos_lote where estado = 'pagado')
  );
end;
$$;

-- Reclamos (incidencias de lotes) y diferencias, para el admin
create or replace function public.reclamos_lotes_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  return jsonb_build_object(
    'reclamos', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'numero', i.numero, 'tipo', i.tipo, 'estado', i.estado, 'descripcion', i.descripcion, 'origen', i.origen,
        'monto_afectado_gs', i.monto_afectado_gs, 'creado_en', i.creado_en, 'resolucion', i.resolucion, 'compensacion_gs', i.compensacion_gs,
        'decision_pago', i.decision_pago, 'resuelto_en', i.resuelto_en,
        'pedido', jsonb_build_object('id', p.id, 'numero', p.numero, 'unidades', p.unidades, 'estado', p.estado, 'total_gs', p.total_gs,
          'precio_gs', p.precio_gs, 'monto_proveedor_gs', p.monto_proveedor_gs, 'neto_gs', p.neto_gs + p.preparacion_gs,
          'pago_proveedor', p.pago_proveedor, 'recepcion', p.recepcion, 'comprador', v.alias, 'telefono', p.entrega->>'telefono', 'ciudad', p.entrega->>'ciudad'),
        'lote', jsonb_build_object('id', l.id, 'numero', l.numero, 'nombre', l.nombre, 'proveedor', pv.nombre, 'proveedor_tel', pv.telefono),
        'envio', (select jsonb_build_object('codigo', e.codigo, 'estado', e.estado) from public.envios_lote e where e.pedido_lote_id = p.id),
        'lineas', (select coalesce(jsonb_agg(jsonb_build_object('cantidad', li.cantidad, 'descripcion', li.descripcion)), '[]')
                   from public.pedido_lote_items li where li.pedido_id = p.id),
        'eventos', (select coalesce(jsonb_agg(jsonb_build_object('actor_rol', ev.actor_rol, 'texto', ev.texto, 'evidencias', ev.evidencias,
                      'creado_en', ev.creado_en) order by ev.creado_en), '[]') from public.incidencia_eventos ev where ev.incidencia_id = i.id))
      order by (i.estado in ('abierta', 'en_gestion')) desc, i.creado_en desc), '[]')
      from public.incidencias i
      join public.pedidos_lote p on p.id = i.pedido_lote_id
      join public.lotes l on l.id = p.lote_id
      join public.proveedores pv on pv.id = l.proveedor_id
      left join public.vendedores v on v.perfil_id = p.comprador_id
      where i.pedido_lote_id is not null and (i.estado in ('abierta', 'en_gestion') or i.resuelto_en > now() - interval '60 days')),
    'diferencias', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id, 'tipo', d.tipo, 'origen', d.origen, 'unidades', d.unidades, 'peso_esperado_kg', d.peso_esperado_kg, 'peso_real_kg', d.peso_real_kg,
        'descripcion', d.descripcion, 'estado', d.estado, 'resolucion', d.resolucion, 'creado_en', d.creado_en, 'incidencia_id', d.incidencia_id,
        'lote', jsonb_build_object('id', l.id, 'numero', l.numero, 'nombre', l.nombre),
        'pedido_numero', (select numero from public.pedidos_lote where id = d.pedido_lote_id),
        'envio', (select codigo from public.envios_lote where pedido_lote_id = d.pedido_lote_id))
      order by (d.estado = 'abierta') desc, d.creado_en desc), '[]')
      from public.lote_diferencias d join public.lotes l on l.id = d.lote_id
      where d.estado = 'abierta' or d.creado_en > now() - interval '60 days')
  );
end;
$$;


-- ─────────────────────────────────────────────────────────────
-- Funciones de 0051 que cambian
-- ─────────────────────────────────────────────────────────────

-- Recepción: el monto que cobra el proveedor descuenta lo resuelto en reclamos
create or replace function public.lote_recepcion_aplicar(p_pedido uuid, p_conforme boolean, p_nota text, p_auto boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
  e public.envios_lote;
  v_prov uuid;
  v_monto bigint;
begin
  select * into p from public.pedidos_lote where id = p_pedido for update;
  select * into e from public.envios_lote where pedido_lote_id = p_pedido for update;
  if e.estado <> 'entregado' then
    update public.envios_lote set estado = 'entregado', estado_desde = now(), entregado_en = coalesce(entregado_en, now()) where id = e.id;
    perform public.envio_lote_log(e.id, 'entregado', 'El comprador confirmó que lo recibió');
  end if;
  v_monto := p.monto_proveedor_gs;
  update public.pedidos_lote set recepcion = case when p_conforme then 'conforme' else 'reclamo' end, recepcion_en = now(),
    recepcion_nota = nullif(left(trim(coalesce(p_nota, '')), 500), ''), recepcion_auto = p_auto,
    pago_proveedor = case when p_conforme then 'a_pagar' else 'retenido' end
  where id = p.id;
  select pv.perfil_id into v_prov from public.lotes l join public.proveedores pv on pv.id = l.proveedor_id where l.id = p.lote_id;
  if p_conforme then
    perform public.notificar(v_prov, 'Pedido ' || e.codigo || ' recibido: tenés un pago en camino',
      'Gs. ' || to_char(v_monto, 'FM999G999G999G999') || ' se suman a tu próximo pago.', '/proveedor/cobros', null, true);
  else
    -- El aviso al equipo lo manda el expediente (lote_inc_registrar)
    perform public.notificar(v_prov, 'Reclamo en el pedido ' || e.codigo,
      'El comprador avisó un problema. Pasamanos lo revisa y te contacta; el pago de ese pedido queda en espera.', '/proveedor/cobros', null, true);
    if coalesce(current_setting('app.lote_reclamo', true), '') <> 'si' then
      perform public.lote_inc_registrar(p.id, 'otro', coalesce(p_nota, 'El comprador reclamó.'), '{}', p.neto_gs, 'comprador');
    end if;
  end if;
end;
$$;


create or replace function public.lote_preparado(p_envio uuid, p_paquetes int, p_peso_kg numeric, p_dimensiones text,
                                                 p_fotos text[] default '{}', p_nota text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_lote;
  p public.pedidos_lote;
  pr public.proveedores;
  r public.retiros_lote;
  v_fecha date;
  v_nuevo boolean := false;
  v_fotos text[] := coalesce(p_fotos, '{}');
  v_max numeric := public.pm_param('log_peso_max_kg', 5);
begin
  select * into e from public.envios_lote where id = p_envio for update;
  if not found or e.proveedor_id is distinct from public.mi_proveedor_aprobado() then raise exception 'Este pedido no es tuyo'; end if;
  if e.estado <> 'preparando' then raise exception 'Este pedido ya está listo'; end if;
  select * into pr from public.proveedores where id = e.proveedor_id;
  if coalesce(trim(pr.deposito_direccion), '') = '' or coalesce(trim(pr.deposito_ciudad), '') = '' then
    raise exception 'Completá la dirección de tu depósito en Mis datos';
  end if;
  if coalesce(p_paquetes, 0) < 1 then raise exception 'Indicá cuántos paquetes son'; end if;
  if p_peso_kg is null or p_peso_kg <= 0 or p_peso_kg > 5000 then raise exception 'Indicá el peso total aproximado'; end if;
  if exists (select 1 from unnest(v_fotos) a where a not like auth.uid()::text || '/%') then raise exception 'Archivo inválido'; end if;
  select * into p from public.pedidos_lote where id = e.pedido_lote_id;

  v_fecha := public.log_proximo_retiro(now());
  select * into r from public.retiros_lote
  where proveedor_id = e.proveedor_id and transportadora_id is not distinct from e.transportadora_id and fecha = v_fecha and estado = 'programado'
  for update;
  if not found then
    insert into public.retiros_lote (proveedor_id, transportadora_id, fecha, deposito)
    values (e.proveedor_id, e.transportadora_id, v_fecha, jsonb_build_object(
      'nombre', pr.nombre, 'telefono', pr.telefono, 'direccion', pr.deposito_direccion, 'ciudad', pr.deposito_ciudad,
      'departamento', pr.deposito_departamento, 'referencia', pr.deposito_referencia))
    returning * into r;
    v_nuevo := true;
  end if;

  update public.envios_lote set estado = 'listo', estado_desde = now(), preparado_en = now(), retiro_id = r.id,
    paquetes = p_paquetes, peso_kg = round(p_peso_kg, 2), dimensiones = nullif(left(trim(coalesce(p_dimensiones, '')), 120), ''),
    fotos = v_fotos, nota_proveedor = nullif(left(trim(coalesce(p_nota, '')), 300), '')
  where id = e.id;
  perform public.envio_lote_log(e.id, 'listo', p_paquetes || ' paquetes, ' || round(p_peso_kg, 2) || ' kg. Retiro ' || r.codigo || ' del ' || to_char(v_fecha, 'DD/MM/YYYY'));

  if v_nuevo then
    if e.transportadora_id is not null then
      perform public.notificar_transportadora(e.transportadora_id, 'Nuevo retiro de lotes ' || r.codigo,
        'Depósito de ' || pr.nombre || ' (' || pr.deposito_ciudad || ') para el ' || to_char(v_fecha, 'DD/MM/YYYY') || '.', '/transportadora/lotes', null);
    else
      perform public.notificar_equipo('Coordinar flete de lote ' || r.codigo,
        'Depósito de ' || pr.nombre || ' (' || pr.deposito_ciudad || ') para el ' || to_char(v_fecha, 'DD/MM/YYYY') || '.', '/transportadora/lotes', null, false);
    end if;
  end if;
  -- Peso declarado bastante mayor al estimado del lote (+25%), o por encima de la tarifa fija: queda como diferencia
  if p.peso_kg is not null and round(p_peso_kg, 2) > p.peso_kg * 1.25 or (round(p_peso_kg, 2) > v_max and not p.envio_a_cotizar) then
    insert into public.lote_diferencias (lote_id, pedido_lote_id, tipo, origen, peso_esperado_kg, peso_real_kg, descripcion, creado_por)
    values (p.lote_id, p.id, 'peso', 'proveedor', p.peso_kg, round(p_peso_kg, 2),
      'Envío ' || e.codigo || ': se estimaron ' || coalesce(p.peso_kg::text, '—') || ' kg y el proveedor declaró ' || round(p_peso_kg, 2) || ' kg'
      || case when not p.envio_a_cotizar then ' (se cobró tarifa fija)' else '' end, auth.uid());
  end if;
  if round(p_peso_kg, 2) > v_max and not p.envio_a_cotizar then
    perform public.notificar_equipo('Peso mayor al cotizado ' || e.codigo,
      'El proveedor declaró ' || round(p_peso_kg, 2) || ' kg y el envío se cobró como tarifa fija (hasta ' || v_max || ' kg).',
      '/admin/mayoristas/lotes/pedidos', null, false);
  end if;
  perform public.notificar(p.comprador_id, 'Tu pedido de lote #' || p.numero || ' ya está preparado',
    'Lo retiran del depósito el ' || to_char(v_fecha, 'DD/MM/YYYY') || '. Código de envío ' || e.codigo || '.', '/mayoristas/lotes/pedidos', null, false);
  return jsonb_build_object('codigo', e.codigo, 'retiro', r.codigo, 'fecha', v_fecha);
end;
$$;


create or replace function public.envio_lote_estado(p_envio uuid, p_estado text, p_nota text default null, p_guia text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_lote;
  p public.pedidos_lote;
  v_nombre text := public.envio_lote_estado_nombre(p_estado);
begin
  select * into e from public.envios_lote where id = p_envio for update;
  if not found then raise exception 'Envío no encontrado'; end if;
  if p_estado not in ('en_transito', 'disponible_retiro', 'en_reparto', 'entregado', 'entrega_fallida') then raise exception 'Estado no válido'; end if;
  if not public.lote_puede_transportar(e.transportadora_id, p_estado) then raise exception 'No tenés permiso para marcar "%"', v_nombre; end if;
  if e.estado in ('preparando', 'listo') then raise exception 'Primero hay que marcar el retiro en el depósito'; end if;
  if e.estado in ('entregado', 'cancelado') then raise exception 'El envío ya está cerrado'; end if;
  if p_estado = 'disponible_retiro' and e.modalidad <> 'sucursal' then raise exception 'Este envío es a domicilio'; end if;
  update public.envios_lote set estado = p_estado, estado_desde = now(),
    guia = coalesce(nullif(left(trim(coalesce(p_guia, '')), 60), ''), guia),
    entregado_en = case when p_estado = 'entregado' then now() else entregado_en end
  where id = e.id;
  perform public.envio_lote_log(e.id, p_estado, p_nota);
  select * into p from public.pedidos_lote where id = e.pedido_lote_id for update;
  if p_estado = 'entregado' and p.recepcion is null then
    update public.pedidos_lote set recepcion = 'pendiente' where id = p.id;
    perform public.notificar(p.comprador_id, 'Entregamos tu pedido de lote #' || p.numero,
      'Revisalo y confirmá que llegó bien (o avisanos si falta algo). Si no nos respondés en ' || public.pm_param('lot_recepcion_dias', 5)
      || ' días, lo damos por recibido.', '/mayoristas/lotes/pedidos', null, true);
  elsif p_estado in ('disponible_retiro', 'en_reparto', 'entrega_fallida') then
    perform public.notificar(p.comprador_id, 'Tu pedido de lote #' || p.numero || ': ' || v_nombre,
      case p_estado when 'disponible_retiro' then 'Ya podés retirarlo en la sucursal. Llevá tu cédula.'
                    when 'en_reparto' then 'Sale hoy a reparto.'
                    else 'No pudimos entregarlo. Te vamos a contactar para reprogramar.' end || coalesce(' ' || nullif(trim(p_nota), ''), ''),
      '/mayoristas/lotes/pedidos', null, p_estado <> 'en_reparto');
  end if;
  if p_estado = 'entrega_fallida' then
    perform public.lote_inc_registrar(p.id, 'entrega_fallida', coalesce(nullif(trim(p_nota), ''), 'Entrega fallida ' || e.codigo), '{}', 0,
      case when public.es_logistica() then 'logistica' else 'transportadora' end);
    perform public.notificar_equipo('Entrega fallida ' || e.codigo, coalesce(nullif(trim(p_nota), ''), 'Pedido de lote #' || p.numero),
      '/transportadora/lotes', null, false);
  end if;
end;
$$;


create or replace function public.mis_envios_lote()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'codigo', e.codigo, 'estado', e.estado, 'estado_desde', e.estado_desde,
      'modalidad', e.modalidad, 'paquetes', e.paquetes, 'peso_kg', e.peso_kg, 'dimensiones', e.dimensiones, 'guia', e.guia,
      'preparado_en', e.preparado_en, 'retirado_en', e.retirado_en, 'entregado_en', e.entregado_en, 'creado_en', e.creado_en,
      'retiro', case when r.id is null then null else jsonb_build_object('codigo', r.codigo, 'fecha', r.fecha, 'estado', r.estado) end,
      'transportadora', (select nombre from public.transportadoras where id = e.transportadora_id),
      'pedido_numero', p.numero, 'unidades', p.unidades, 'ciudad', p.entrega->>'ciudad', 'peso_estimado_kg', p.peso_kg,
      'monto_gs', p.monto_proveedor_gs, 'pago_proveedor', p.pago_proveedor, 'pago_proveedor_en', p.pago_proveedor_en,
      'pago_proveedor_ref', p.pago_proveedor_ref, 'descuento_gs', p.descuento_proveedor_gs,
      'faltante_informado', exists (select 1 from public.lote_diferencias d where d.pedido_lote_id = p.id and d.origen = 'proveedor' and d.tipo = 'faltante'), 'recepcion', p.recepcion, 'recepcion_en', p.recepcion_en,
      'lote', jsonb_build_object('id', l.id, 'numero', l.numero, 'nombre', l.nombre),
      'lineas', (select coalesce(jsonb_agg(jsonb_build_object('cantidad', i.cantidad, 'descripcion', i.descripcion)), '[]')
                 from public.pedido_lote_items i where i.pedido_id = p.id))
    order by e.creado_en desc), '[]')
  from public.envios_lote e
  join public.pedidos_lote p on p.id = e.pedido_lote_id
  join public.lotes l on l.id = p.lote_id
  left join public.retiros_lote r on r.id = e.retiro_id
  where e.proveedor_id = public.mi_proveedor_aprobado();
$$;


create or replace function public.pagos_proveedores_lotes()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(x order by (x->>'a_pagar_gs')::bigint desc), '[]') from (
    select jsonb_build_object('id', pv.id, 'nombre', pv.nombre, 'razon_social', pv.razon_social, 'ruc', pv.ruc, 'telefono', pv.telefono,
      'cuenta', jsonb_build_object('banco', pv.cuenta_banco, 'titular', pv.cuenta_titular, 'numero', pv.cuenta_numero,
                                   'documento', pv.cuenta_documento, 'alias', pv.cuenta_alias),
      'a_pagar_gs', coalesce(sum(p.monto_proveedor_gs) filter (where p.pago_proveedor = 'a_pagar'), 0),
      'a_pagar_n', count(*) filter (where p.pago_proveedor = 'a_pagar'),
      'en_camino_gs', coalesce(sum(p.monto_proveedor_gs) filter (where p.pago_proveedor = 'pendiente' and p.estado = 'pagado' and p.confirmado), 0),
      'retenido_gs', coalesce(sum(p.monto_proveedor_gs) filter (where p.pago_proveedor = 'retenido'), 0),
      'pagado_gs', coalesce(sum(p.monto_proveedor_gs) filter (where p.pago_proveedor = 'pagado'), 0),
      'reclamos', coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'monto_gs', p.monto_proveedor_gs,
          'nota', p.recepcion_nota, 'en', p.recepcion_en, 'codigo', (select codigo from public.envios_lote where pedido_lote_id = p.id)))
        filter (where p.pago_proveedor = 'retenido'), '[]')) as x
    from public.proveedores pv
    join public.lotes l on l.proveedor_id = pv.id
    join public.pedidos_lote p on p.lote_id = l.id and p.estado = 'pagado'
    where public.es_admin()
    group by pv.id
  ) t;
$$;


create or replace function public.pagar_proveedor_lotes(p_proveedor uuid, p_referencia text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total bigint;
  v_n int;
  v_prov uuid;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if coalesce(trim(p_referencia), '') = '' then raise exception 'Poné la referencia de la transferencia'; end if;
  with u as (
    update public.pedidos_lote p set pago_proveedor = 'pagado', pago_proveedor_en = now(), pago_proveedor_ref = left(trim(p_referencia), 120)
    from public.lotes l where l.id = p.lote_id and l.proveedor_id = p_proveedor and p.pago_proveedor = 'a_pagar'
    returning p.monto_proveedor_gs as monto)
  select coalesce(sum(monto), 0), count(*) into v_total, v_n from u;
  if v_n = 0 then raise exception 'Este proveedor no tiene pagos pendientes'; end if;
  select perfil_id into v_prov from public.proveedores where id = p_proveedor;
  perform public.notificar(v_prov, 'Te pagamos Gs. ' || to_char(v_total, 'FM999G999G999G999'),
    v_n || ' pedidos de lotes. Referencia: ' || trim(p_referencia) || '.', '/proveedor/cobros', null, true);
  return v_total;
end;
$$;


-- Comprador: suma el estado del reclamo
create or replace function public.mis_pedidos_lote()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'lote_id', p.lote_id, 'modalidad', p.modalidad,
      'unidades', p.unidades, 'precio_gs', p.precio_gs, 'envio_modalidad', p.envio_modalidad, 'peso_kg', p.peso_kg,
      'envio_a_cotizar', p.envio_a_cotizar, 'envio_gs', p.envio_gs, 'total_gs', p.total_gs, 'entrega', p.entrega, 'estado', p.estado,
      'reservado_hasta', p.reservado_hasta, 'comprobante_path', p.comprobante_path, 'motivo', p.motivo, 'estado_desde', p.estado_desde,
      'pagado_en', p.pagado_en, 'creado_en', p.creado_en, 'confirmado', p.confirmado,
      'colectiva', case when p.modalidad = 'colectiva' then public.lote_colectiva(p.lote_id) end,
      'recepcion', p.recepcion, 'recepcion_en', p.recepcion_en, 'recepcion_nota', p.recepcion_nota,
      'reclamo', (select jsonb_build_object('numero', i.numero, 'tipo', i.tipo, 'estado', i.estado, 'resolucion', i.resolucion,
          'compensacion_gs', i.compensacion_gs, 'resuelto_en', i.resuelto_en)
        from public.incidencias i where i.pedido_lote_id = p.id and i.tipo <> 'entrega_fallida' order by i.creado_en desc limit 1),
      'envio', (select jsonb_build_object('codigo', e.codigo, 'estado', e.estado, 'estado_desde', e.estado_desde, 'modalidad', e.modalidad,
          'guia', e.guia, 'paquetes', e.paquetes, 'entregado_en', e.entregado_en,
          'retiro_fecha', (select fecha from public.retiros_lote where id = e.retiro_id),
          'transportadora', (select nombre from public.transportadoras where id = e.transportadora_id))
        from public.envios_lote e where e.pedido_lote_id = p.id),
      'lotes', jsonb_build_object('numero', l.numero, 'nombre', l.nombre, 'fotos', to_jsonb(l.fotos), 'garantia', l.garantia),
      'pedido_lote_items', (select coalesce(jsonb_agg(jsonb_build_object('cantidad', i.cantidad, 'descripcion', i.descripcion)), '[]')
                            from public.pedido_lote_items i where i.pedido_id = p.id))
    order by p.creado_en desc), '[]')
  from public.pedidos_lote p join public.lotes l on l.id = p.lote_id
  where p.comprador_id = auth.uid();
$$;


-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
revoke execute on function public.lote_inc_registrar(uuid, text, text, text[], bigint, text) from public, anon, authenticated;
revoke execute on function public.reclamar_lote(uuid, text, text, int, text[]) from public, anon;
revoke execute on function public.proveedor_faltante(uuid, int, text) from public, anon;
revoke execute on function public.resolver_reclamo_lote(uuid, text, text, text, bigint, bigint, boolean) from public, anon;
revoke execute on function public.lote_ajustar_stock(uuid, uuid, int, text) from public, anon;
revoke execute on function public.resolver_diferencia_lote(uuid, text) from public, anon;
revoke execute on function public.lotes_panel_admin(date, date) from public, anon;
revoke execute on function public.reclamos_lotes_admin() from public, anon;
grant execute on function public.reclamar_lote(uuid, text, text, int, text[]) to authenticated;
grant execute on function public.proveedor_faltante(uuid, int, text) to authenticated;
grant execute on function public.resolver_reclamo_lote(uuid, text, text, text, bigint, bigint, boolean) to authenticated;
grant execute on function public.lote_ajustar_stock(uuid, uuid, int, text) to authenticated;
grant execute on function public.resolver_diferencia_lote(uuid, text) to authenticated;
grant execute on function public.lotes_panel_admin(date, date) to authenticated;
grant execute on function public.reclamos_lotes_admin() to authenticated;
