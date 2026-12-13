-- 0057: Alianzas financieras · tanda 5 — estados del dinero de cada operación, separación de fondos,
--       liquidaciones solo con dinero acreditado, panel financiero y pasarela enchufable (apagada).
-- 1) pagos: una fila por cobro (compra del catálogo o pedido de lote) con su estado de dinero:
--    iniciado → autorizado → confirmado → pendiente de acreditación → acreditado → conciliado,
--    y también rechazado, revertido, reembolso parcial/total, contracargo y bloqueado por revisión.
--    Una autorización de tarjeta NO es dinero disponible: solo "acreditado" o "conciliado" lo es.
-- 2) pago_eventos: historial de cada cambio. Un evento de la pasarela con el mismo id no se aplica dos veces.
-- 3) pago_asignaciones: de quién es cada guaraní cobrado (vendedor, proveedor, transportadora, comisión,
--    margen logístico o de abastecimiento, costo de cobro, impuestos estimados, reserva, ingreso propio).
--    Lo de terceros nunca se cuenta como ingreso de Pasamanos.
-- 4) Liquidaciones: la plata de una venta pasa a "disponible" solo si el cobro está acreditado. Si la entrega
--    se confirma antes, queda "Entregado — pendiente de acreditación" y se libera sola al acreditarse.
--    Lo mismo con el pago a proveedores de lotes. liquidar_vendedor() ahora no puede duplicarse.
-- 5) Transferencias de hoy: al aprobar el comprobante, el admin ya verificó la plata en la cuenta, así que
--    el cobro queda acreditado y conciliado. Nada cambia en el flujo actual.
-- 6) Pasarela: ajustes fin_pasarela_tarjeta = 0 (apagada). Bancard no tiene credenciales ni contrato todavía.
-- Correr DESPUÉS de 0056.

insert into public.ajustes (clave, valor) values
  ('fin_pasarela_tarjeta', 0),          -- 1 = cobro con tarjeta activo (requiere credenciales reales en el servidor)
  ('fin_alerta_acreditacion_dias', 5)    -- alerta si un cobro sigue sin acreditar después de N días
on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- 1) Cobros
-- ─────────────────────────────────────────────────────────────
create table if not exists public.pagos (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  origen text not null check (origen in ('compra', 'pedido_lote')),
  compra_id uuid references public.compras (id) on delete restrict,
  pedido_lote_id uuid references public.pedidos_lote (id) on delete restrict,
  pagador_id uuid references public.perfiles (id) on delete set null,
  pasarela text not null default 'transferencia' check (pasarela in ('transferencia', 'bancard', 'pagopar', 'otra')),
  medio text not null default 'transferencia' check (medio in ('transferencia', 'credito', 'debito', 'qr', 'contra_entrega')),
  entidad_id uuid references public.entidades_financieras (id) on delete set null,
  cuotas int not null default 1 check (cuotas between 1 and 48),
  monto_gs bigint not null check (monto_gs >= 0),
  acreditado_gs bigint not null default 0,
  reembolsado_gs bigint not null default 0,
  estado text not null default 'iniciado' check (estado in (
    'iniciado', 'autorizado', 'rechazado', 'confirmado', 'pendiente_acreditacion', 'acreditado', 'conciliado',
    'revertido', 'reembolso_parcial', 'reembolso_total', 'contracargo', 'bloqueado')),
  estado_previo text,                 -- para volver de "bloqueado"
  referencia_externa text,            -- id de la transacción en la procesadora (nunca datos de tarjeta)
  acreditacion_estimada date,
  acreditado_en timestamptz,
  conciliado_en timestamptz,
  bloqueo_motivo text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check ((origen = 'compra' and compra_id is not null and pedido_lote_id is null)
      or (origen = 'pedido_lote' and pedido_lote_id is not null and compra_id is null))
);
create unique index if not exists pagos_compra_idx on public.pagos (compra_id) where compra_id is not null;
create unique index if not exists pagos_pedido_lote_idx on public.pagos (pedido_lote_id) where pedido_lote_id is not null;
create unique index if not exists pagos_ref_idx on public.pagos (pasarela, referencia_externa) where referencia_externa is not null;
create index if not exists pagos_estado_idx on public.pagos (estado, creado_en desc);

alter table public.pagos enable row level security;
drop policy if exists pagos_admin on public.pagos;
create policy pagos_admin on public.pagos for select using (public.es_admin());
grant select on public.pagos to authenticated;   -- se escribe solo por funciones

create table if not exists public.pago_eventos (
  id bigint generated always as identity primary key,
  pago_id uuid not null references public.pagos (id) on delete cascade,
  estado_anterior text,
  estado text not null,
  monto_gs bigint,
  fuente text not null default 'sistema' check (fuente in ('sistema', 'admin', 'pasarela')),
  evento_externo text,                -- id del aviso de la pasarela (idempotencia)
  nota text not null default '',
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now()
);
create unique index if not exists pago_eventos_externo_idx on public.pago_eventos (fuente, evento_externo) where evento_externo is not null;
create index if not exists pago_eventos_pago_idx on public.pago_eventos (pago_id, creado_en);
alter table public.pago_eventos enable row level security;
drop policy if exists pago_eventos_admin on public.pago_eventos;
create policy pago_eventos_admin on public.pago_eventos for select using (public.es_admin());
grant select on public.pago_eventos to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 2) Separación de fondos
-- ─────────────────────────────────────────────────────────────
create table if not exists public.pago_asignaciones (
  id bigint generated always as identity primary key,
  pago_id uuid not null references public.pagos (id) on delete cascade,
  concepto text not null check (concepto in (
    'vendedor', 'proveedor', 'transportadora', 'comision', 'margen_logistico', 'margen_abastecimiento',
    'costo_cobro', 'impuestos', 'reserva', 'ingreso_propio')),
  tercero boolean not null,           -- true: plata de otro (vendedor, proveedor, transportadora, procesadora, fisco)
  vendedor_id uuid references public.vendedores (perfil_id) on delete set null,
  pedido_id uuid references public.pedidos (id) on delete set null,
  monto_gs bigint not null,
  creado_en timestamptz not null default now()
);
create index if not exists pago_asignaciones_pago_idx on public.pago_asignaciones (pago_id);
alter table public.pago_asignaciones enable row level security;
drop policy if exists pago_asignaciones_admin on public.pago_asignaciones;
create policy pago_asignaciones_admin on public.pago_asignaciones for select using (public.es_admin());
grant select on public.pago_asignaciones to authenticated;

-- Reparte un cobro. Lo de terceros sale de los datos de la operación; lo que queda es de Pasamanos y se separa
-- en impuestos estimados (IVA incluido, pm_iva_pct), reserva (fin_reserva_pct) e ingreso propio.
create or replace function public.pago_asignar(p_pago uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.pagos;
  v_iva numeric := public.fin_param('pm_iva_pct', 10);
  v_cobro bigint;
  v_terceros bigint := 0;
  v_envio_tarifa bigint := 0;
  v_envio_costo bigint := 0;
  v_propio bigint;
  v_imp bigint;
  v_res bigint;
  pl record;
begin
  select * into g from public.pagos where id = p_pago;
  if g.id is null then return; end if;
  delete from public.pago_asignaciones where pago_id = p_pago;
  v_cobro := round(g.monto_gs * public.costo_cobro_pct(g.medio) / 100);

  if g.origen = 'compra' then
    -- Vendedores: exactamente lo que se les acredita en su saldo
    insert into public.pago_asignaciones (pago_id, concepto, tercero, vendedor_id, pedido_id, monto_gs)
    select p_pago, 'vendedor', true, p.vendedor_id, p.id,
           p.subtotal_gs - p.comision_gs - coalesce(p.envio_tienda_gs, 0) - coalesce(p.cashback_pts, 0) - coalesce(p.referido_pts, 0)
    from public.pedidos p where p.compra_id = g.compra_id;
    select coalesce(sum(monto_gs), 0) into v_terceros from public.pago_asignaciones where pago_id = p_pago;
    -- Envío: la tarifa completa (lo pague el comprador o la tienda) y su costo real
    select coalesce(sum(p.envio_gs), 0),
           coalesce(sum(case when t.costo_gs is not null and t.precio_gs > 0 then round(p.envio_gs * t.costo_gs::numeric / t.precio_gs) else p.envio_gs end), 0)
      into v_envio_tarifa, v_envio_costo
    from public.pedidos p join public.compras c on c.id = p.compra_id
    left join public.tarifas_envio t on t.codigo = c.metodo_envio
    where p.compra_id = g.compra_id;
  else
    select pl2.*, coalesce(pl2.monto_proveedor_gs, pl2.neto_gs + pl2.preparacion_gs - coalesce(pl2.descuento_proveedor_gs, 0)) as al_proveedor
      into pl from public.pedidos_lote pl2 where pl2.id = g.pedido_lote_id;
    insert into public.pago_asignaciones (pago_id, concepto, tercero, monto_gs) values (p_pago, 'proveedor', true, pl.al_proveedor);
    v_terceros := pl.al_proveedor;
    v_envio_tarifa := coalesce(pl.envio_gs, 0);
    v_envio_costo := v_envio_tarifa;   -- los envíos de lotes se cotizan a costo (supuesto hasta tener tarifa corporativa)
  end if;

  if v_envio_costo > 0 then
    insert into public.pago_asignaciones (pago_id, concepto, tercero, monto_gs) values (p_pago, 'transportadora', true, v_envio_costo);
  end if;
  if v_cobro > 0 then
    insert into public.pago_asignaciones (pago_id, concepto, tercero, monto_gs) values (p_pago, 'costo_cobro', true, v_cobro);
  end if;

  -- Lo que queda es de Pasamanos (comisión + margen logístico + margen de abastecimiento − descuentos que haya puesto)
  v_propio := g.monto_gs - v_terceros - v_envio_costo - v_cobro;
  v_imp := case when v_propio > 0 then round(v_propio * v_iva / (100 + v_iva)) else 0 end;
  v_res := case when v_propio > 0 then least(v_propio - v_imp, round(g.monto_gs * public.fin_param('fin_reserva_pct', 1) / 100)) else 0 end;
  if v_imp > 0 then insert into public.pago_asignaciones (pago_id, concepto, tercero, monto_gs) values (p_pago, 'impuestos', true, v_imp); end if;
  if v_res > 0 then insert into public.pago_asignaciones (pago_id, concepto, tercero, monto_gs) values (p_pago, 'reserva', false, v_res); end if;
  insert into public.pago_asignaciones (pago_id, concepto, tercero, monto_gs) values (p_pago, 'ingreso_propio', false, v_propio - v_imp - v_res);
end;
$$;

-- Desglose bruto del ingreso de Pasamanos para reportes (comisión, margen logístico, margen de abastecimiento)
create or replace function public.pago_desglose(p_pago uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case g.origen
    when 'compra' then (
      select jsonb_build_object(
        'comision_gs', coalesce(sum(p.comision_gs), 0),
        'envio_tarifa_gs', coalesce(sum(p.envio_gs), 0),
        'margen_logistico_gs', coalesce(sum(p.envio_gs), 0) - coalesce((select sum(monto_gs) from public.pago_asignaciones a where a.pago_id = g.id and a.concepto = 'transportadora'), 0),
        'margen_abastecimiento_gs', 0)
      from public.pedidos p where p.compra_id = g.compra_id)
    else (
      select jsonb_build_object('comision_gs', 0, 'envio_tarifa_gs', coalesce(pl.envio_gs, 0), 'margen_logistico_gs', 0,
        'margen_abastecimiento_gs', coalesce(pl.precio_gs, 0) - coalesce(pl.monto_proveedor_gs, pl.neto_gs + pl.preparacion_gs - coalesce(pl.descuento_proveedor_gs, 0)))
      from public.pedidos_lote pl where pl.id = g.pedido_lote_id)
  end
  from public.pagos g where g.id = p_pago and public.es_admin();
$$;
grant execute on function public.pago_desglose(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3) Cambios de estado (admin, sistema o aviso de la pasarela)
-- ─────────────────────────────────────────────────────────────
create or replace function public.pago_transicion_valida(p_de text, p_a text)
returns boolean
language sql
immutable
as $$
  select p_a = any (case p_de
    when 'iniciado' then array['autorizado', 'rechazado', 'confirmado', 'pendiente_acreditacion', 'acreditado']
    when 'autorizado' then array['confirmado', 'rechazado', 'revertido', 'pendiente_acreditacion']
    when 'confirmado' then array['pendiente_acreditacion', 'acreditado', 'revertido', 'reembolso_parcial', 'reembolso_total', 'bloqueado']
    when 'pendiente_acreditacion' then array['acreditado', 'bloqueado', 'revertido', 'reembolso_parcial', 'reembolso_total', 'contracargo']
    when 'acreditado' then array['conciliado', 'bloqueado', 'reembolso_parcial', 'reembolso_total', 'contracargo']
    when 'conciliado' then array['bloqueado', 'reembolso_parcial', 'reembolso_total', 'contracargo']
    when 'bloqueado' then array['acreditado', 'conciliado', 'reembolso_parcial', 'reembolso_total', 'contracargo', 'revertido']
    when 'reembolso_parcial' then array['reembolso_parcial', 'reembolso_total', 'contracargo', 'bloqueado']
    else array[]::text[] end);
$$;

create or replace function public.pago_fondos_ok(p_estado text)
returns boolean
language sql
immutable
as $$ select p_estado in ('acreditado', 'conciliado', 'reembolso_parcial'); $$;

-- Aplica un cambio de estado. Idempotente con p_evento (id del aviso de la pasarela).
create or replace function public.pago_transicion(p_pago uuid, p_estado text, p_monto bigint default null,
                                                  p_nota text default '', p_evento text default null, p_fuente text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.pagos;
  v_fuente text := coalesce(p_fuente, case when public.es_admin() then 'admin' else 'sistema' end);
  v_nuevo text := p_estado;
begin
  if not (public.es_admin() or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '') = 'service_role' or current_setting('app.sistema', true) = 'si') then
    raise exception 'Solo administradores';
  end if;
  if p_evento is not null and exists (select 1 from public.pago_eventos where fuente = v_fuente and evento_externo = p_evento) then
    return jsonb_build_object('ok', true, 'repetido', true);
  end if;
  select * into g from public.pagos where id = p_pago for update;
  if g.id is null then raise exception 'Cobro inexistente'; end if;
  if p_estado = 'desbloquear' then
    if g.estado <> 'bloqueado' then raise exception 'El cobro no está bloqueado'; end if;
    v_nuevo := coalesce(g.estado_previo, 'acreditado');
  elsif not public.pago_transicion_valida(g.estado, p_estado) then
    raise exception 'No se puede pasar de % a %', g.estado, p_estado;
  end if;
  if v_nuevo = 'bloqueado' and coalesce(trim(p_nota), '') = '' then raise exception 'Escribí el motivo del bloqueo'; end if;
  if v_nuevo in ('reembolso_parcial') and (p_monto is null or p_monto <= 0 or g.reembolsado_gs + p_monto >= g.monto_gs) then
    raise exception 'El reembolso parcial tiene que ser mayor a 0 y menor a lo que queda del cobro';
  end if;

  update public.pagos set
    estado = v_nuevo,
    estado_previo = case when v_nuevo = 'bloqueado' then g.estado else null end,
    bloqueo_motivo = case when v_nuevo = 'bloqueado' then p_nota else null end,
    acreditado_gs = case when v_nuevo in ('acreditado', 'conciliado') and g.acreditado_gs = 0 then g.monto_gs else g.acreditado_gs end,
    acreditado_en = case when v_nuevo in ('acreditado', 'conciliado') then coalesce(g.acreditado_en, now()) else g.acreditado_en end,
    conciliado_en = case when v_nuevo = 'conciliado' then now() else g.conciliado_en end,
    reembolsado_gs = case v_nuevo when 'reembolso_parcial' then g.reembolsado_gs + p_monto
                                  when 'reembolso_total' then g.monto_gs
                                  when 'contracargo' then g.monto_gs else g.reembolsado_gs end,
    actualizado_en = now()
  where id = p_pago;

  insert into public.pago_eventos (pago_id, estado_anterior, estado, monto_gs, fuente, evento_externo, nota, creado_por)
  values (p_pago, g.estado, v_nuevo, coalesce(p_monto, case when v_nuevo in ('reembolso_total', 'contracargo') then g.monto_gs - g.reembolsado_gs end),
          v_fuente, p_evento, coalesce(p_nota, ''), auth.uid());

  perform public.pago_aplicar_fondos(p_pago);
  return jsonb_build_object('ok', true, 'estado', v_nuevo);
end;
$$;
grant execute on function public.pago_transicion(uuid, text, bigint, text, text, text) to authenticated;

-- Efecto del estado sobre los saldos: libera lo que esperaba acreditación, o retiene si se bloqueó/revirtió
create or replace function public.pago_aplicar_fondos(p_pago uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.pagos;
begin
  select * into g from public.pagos where id = p_pago;
  perform set_config('app.fondos', 'si', true);
  if public.pago_fondos_ok(g.estado) then
    if g.origen = 'compra' then
      update public.movimientos m set estado = 'disponible', liberar_al_acreditar = false
      where m.liberar_al_acreditar and m.estado = 'retenido'
        and m.pedido_id in (select id from public.pedidos where compra_id = g.compra_id);
    else
      update public.pedidos_lote set pago_proveedor = 'a_pagar', liberar_al_acreditar = false
      where id = g.pedido_lote_id and liberar_al_acreditar and pago_proveedor = 'pendiente';
    end if;
  elsif g.estado in ('bloqueado', 'revertido', 'contracargo', 'reembolso_total') then
    -- Solo lo que todavía no se pagó vuelve a quedar retenido
    if g.origen = 'compra' then
      update public.movimientos m set estado = 'retenido', liberar_al_acreditar = (g.estado = 'bloqueado')
      where m.estado = 'disponible' and m.pedido_id in (select id from public.pedidos where compra_id = g.compra_id);
    else
      update public.pedidos_lote set pago_proveedor = 'pendiente', liberar_al_acreditar = (g.estado = 'bloqueado')
      where id = g.pedido_lote_id and pago_proveedor = 'a_pagar';
    end if;
  end if;
  perform set_config('app.fondos', '', true);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 4) Liquidar solo con fondos acreditados
-- ─────────────────────────────────────────────────────────────
alter table public.movimientos add column if not exists liberar_al_acreditar boolean not null default false;
alter table public.pedidos_lote add column if not exists liberar_al_acreditar boolean not null default false;

create or replace function public.pago_de_pedido(p_pedido uuid)
returns public.pagos
language sql
stable
security definer
set search_path = public
as $$
  select g.* from public.pagos g join public.pedidos p on p.compra_id = g.compra_id where p.id = p_pedido;
$$;

create or replace function public.movimiento_guardia_fondos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.pagos;
begin
  if current_setting('app.fondos', true) = 'si' then return new; end if;
  if new.tipo = 'venta' and old.estado = 'retenido' and new.estado = 'disponible' and new.pedido_id is not null then
    g := public.pago_de_pedido(new.pedido_id);
    -- Ventas anteriores a 0057 no tienen cobro registrado: siguen como antes
    if g.id is not null and not public.pago_fondos_ok(g.estado) then
      new.estado := 'retenido';
      new.liberar_al_acreditar := true;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists movimiento_guardia_fondos on public.movimientos;
create trigger movimiento_guardia_fondos before update of estado on public.movimientos
  for each row execute function public.movimiento_guardia_fondos();

create or replace function public.lote_guardia_fondos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.pagos;
begin
  if current_setting('app.fondos', true) = 'si' or new.pago_proveedor is not distinct from old.pago_proveedor then return new; end if;
  select * into g from public.pagos where pedido_lote_id = new.id;
  if g.id is null or public.pago_fondos_ok(g.estado) then return new; end if;
  if new.pago_proveedor = 'a_pagar' then
    new.pago_proveedor := 'pendiente';
    new.liberar_al_acreditar := true;
  elsif new.pago_proveedor = 'pagado' then
    raise exception 'El cobro de este pedido todavía no está acreditado: no se puede pagar al proveedor';
  end if;
  return new;
end;
$$;
drop trigger if exists lote_guardia_fondos on public.pedidos_lote;
create trigger lote_guardia_fondos before update of pago_proveedor on public.pedidos_lote
  for each row execute function public.lote_guardia_fondos();

-- Liquidación al vendedor sin duplicados: un candado por vendedor y referencia única
create or replace function public.liquidar_vendedor(p_vendedor uuid, p_referencia text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_monto bigint;
  v_liq uuid;
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
  perform pg_advisory_xact_lock(hashtext('liquidar:' || p_vendedor::text));
  if coalesce(trim(p_referencia), '') <> '' and exists (
       select 1 from public.liquidaciones where vendedor_id = p_vendedor and lower(trim(referencia)) = lower(trim(p_referencia))) then
    raise exception 'Ya hay una liquidación con esa referencia para esta tienda';
  end if;

  select coalesce(sum(monto_gs), 0) into v_monto
  from public.movimientos where vendedor_id = p_vendedor and estado = 'disponible';
  if v_monto <= 0 then raise exception 'No hay saldo disponible para liquidar'; end if;

  insert into public.liquidaciones (vendedor_id, monto_gs, referencia, ejecutado_por)
  values (p_vendedor, v_monto, p_referencia, auth.uid())
  returning id into v_liq;

  update public.movimientos set estado = 'pagado', liquidacion_id = v_liq
  where vendedor_id = p_vendedor and estado = 'disponible';

  perform public.registrar_auditoria('liquidar', 'vendedores', p_vendedor::text);
  return v_liq;
end;
$$;

-- Estado de liquidación: suma "Entregado — pendiente de acreditación"
create or replace function public.liq_estado(p_pedido uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  m record;
  p record;
  en record;
  v_inc record;
begin
  select * into p from public.pedidos where id = p_pedido;
  if p.id is null then return null; end if;
  select coalesce(sum(monto_gs) filter (where estado <> 'anulado'), 0) as monto,
         bool_or(estado = 'pagado') as pagado, bool_or(estado = 'disponible') as disponible,
         bool_or(estado = 'retenido') as retenido, bool_and(estado = 'anulado') as anulado,
         bool_or(estado = 'retenido' and liberar_al_acreditar) as espera_fondos,
         max(liquidacion_id::text) as liq
    into m from public.movimientos where pedido_id = p_pedido and tipo = 'venta';
  select * into en from public.entregas where pedido_id = p_pedido;
  select numero, tipo into v_inc from public.incidencias
   where pedido_id = p_pedido and suspende_liquidacion and estado in ('abierta', 'en_gestion') order by creado_en limit 1;

  if p.estado = 'cancelado' or coalesce(m.anulado, false) then
    return jsonb_build_object('estado', 'anulada', 'monto', 0, 'detalle', 'Venta cancelada o devuelta');
  elsif m.pagado then
    return jsonb_build_object('estado', 'acreditada', 'monto', m.monto, 'detalle', 'Transferida a tu cuenta', 'liquidacion_id', m.liq);
  elsif m.disponible then
    return jsonb_build_object('estado', 'autorizada', 'monto', m.monto, 'detalle', 'Lista para transferir en la próxima liquidación');
  elsif v_inc.numero is not null then
    return jsonb_build_object('estado', 'suspendida', 'monto', m.monto, 'detalle', format('Incidencia #%s abierta', v_inc.numero));
  elsif m.espera_fondos then
    return jsonb_build_object('estado', 'pendiente_acreditacion', 'monto', m.monto,
      'detalle', 'Entregado: se libera apenas el banco acredite el cobro');
  elsif en.estado in ('reclamo', 'escalada') then
    return jsonb_build_object('estado', 'reclamo', 'monto', m.monto, 'detalle', 'Pasamanos está revisando la entrega');
  elsif en.estado in ('informada', 'pendiente', 'revision') then
    return jsonb_build_object('estado', 'en_revision', 'monto', m.monto,
      'detalle', case when en.revision_hasta is not null then 'El comprador tiene tiempo para revisar hasta ' || to_char(en.revision_hasta at time zone 'America/Asuncion', 'DD/MM HH24:MI')
                      else 'Esperando que el comprador confirme' end);
  else
    return jsonb_build_object('estado', 'retenida', 'monto', m.monto, 'detalle', 'Se libera cuando se confirme la entrega');
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 5) Registro automático de los cobros por transferencia (flujo actual)
-- ─────────────────────────────────────────────────────────────
create or replace function public.pago_registrar_transferencia(p_origen text, p_id uuid, p_monto bigint, p_pagador uuid, p_cuando timestamptz)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_origen = 'compra' then
    select id into v_id from public.pagos where compra_id = p_id;
  else
    select id into v_id from public.pagos where pedido_lote_id = p_id;
  end if;
  if v_id is not null then return v_id; end if;
  insert into public.pagos (origen, compra_id, pedido_lote_id, pagador_id, pasarela, medio, monto_gs, acreditado_gs, estado, acreditado_en, conciliado_en, creado_en)
  values (p_origen, case when p_origen = 'compra' then p_id end, case when p_origen = 'pedido_lote' then p_id end, p_pagador,
          'transferencia', 'transferencia', coalesce(p_monto, 0), coalesce(p_monto, 0), 'conciliado', coalesce(p_cuando, now()), coalesce(p_cuando, now()), coalesce(p_cuando, now()))
  returning id into v_id;
  insert into public.pago_eventos (pago_id, estado_anterior, estado, monto_gs, fuente, nota, creado_por, creado_en)
  values (v_id, null, 'conciliado', p_monto, 'sistema', 'Transferencia verificada por el admin al aprobar el comprobante', auth.uid(), coalesce(p_cuando, now()));
  perform public.pago_asignar(v_id);
  return v_id;
end;
$$;

create or replace function public.compra_pago_registrar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado_pago = 'aprobado' and old.estado_pago is distinct from 'aprobado' and coalesce(new.medio_pago, 'transferencia') = 'transferencia' then
    perform public.pago_registrar_transferencia('compra', new.id, new.total_gs, new.comprador_id, coalesce(new.validado_en, now()));
  end if;
  return new;
end;
$$;
drop trigger if exists compra_pago_registrar on public.compras;
create trigger compra_pago_registrar after update of estado_pago on public.compras
  for each row execute function public.compra_pago_registrar();

create or replace function public.lote_pago_registrar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado = 'pagado' and old.estado is distinct from 'pagado' then
    perform public.pago_registrar_transferencia('pedido_lote', new.id, coalesce(new.total_gs, new.precio_gs), new.comprador_id, coalesce(new.pagado_en, now()));
  end if;
  return new;
end;
$$;
drop trigger if exists lote_pago_registrar on public.pedidos_lote;
create trigger lote_pago_registrar after update of estado on public.pedidos_lote
  for each row execute function public.lote_pago_registrar();

-- Historial: los cobros ya aprobados quedan registrados como conciliados (una sola vez)
do $$
declare r record;
begin
  for r in select c.id, c.total_gs, c.comprador_id, c.validado_en from public.compras c
           where c.estado_pago = 'aprobado' and not exists (select 1 from public.pagos g where g.compra_id = c.id) loop
    perform public.pago_registrar_transferencia('compra', r.id, r.total_gs, r.comprador_id, coalesce(r.validado_en, now()));
  end loop;
  for r in select pl.id, coalesce(pl.total_gs, pl.precio_gs) as monto, pl.comprador_id, pl.pagado_en from public.pedidos_lote pl
           where pl.estado = 'pagado' and not exists (select 1 from public.pagos g where g.pedido_lote_id = pl.id) loop
    perform public.pago_registrar_transferencia('pedido_lote', r.id, r.monto, r.comprador_id, coalesce(r.pagado_en, now()));
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────
-- 6) Panel financiero
-- ─────────────────────────────────────────────────────────────
create or replace function public.panel_financiero(p_desde timestamptz, p_hasta timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_dias int := public.fin_param('fin_alerta_acreditacion_dias', 5)::int;
begin
  if not (public.es_admin() or public.es_socio()) then raise exception 'Solo administradores'; end if;
  return (
    with g as (select * from public.pagos where creado_en >= p_desde and creado_en < p_hasta),
         a as (select x.* from public.pago_asignaciones x join g on g.id = x.pago_id where g.estado not in ('rechazado', 'revertido'))
    select jsonb_build_object(
      'procesado_gs', coalesce((select sum(monto_gs) from g where estado not in ('rechazado', 'iniciado', 'revertido')), 0),
      'operaciones', (select count(*) from g where estado not in ('rechazado', 'iniciado', 'revertido')),
      'por_medio', coalesce((select jsonb_object_agg(medio, t) from (select medio, sum(monto_gs) t from g where estado not in ('rechazado', 'iniciado', 'revertido') group by medio) s), '{}'::jsonb),
      'por_origen', coalesce((select jsonb_object_agg(origen, t) from (select origen, sum(monto_gs) t from g where estado not in ('rechazado', 'iniciado', 'revertido') group by origen) s), '{}'::jsonb),
      'por_entidad', coalesce((select jsonb_agg(jsonb_build_object('entidad', coalesce(e.nombre, 'Transferencia / sin entidad'), 'monto_gs', s.t, 'operaciones', s.n) order by s.t desc)
                       from (select entidad_id, sum(monto_gs) t, count(*) n from g where estado not in ('rechazado', 'iniciado', 'revertido') group by entidad_id) s
                       left join public.entidades_financieras e on e.id = s.entidad_id), '[]'::jsonb),
      'contado_gs', coalesce((select sum(monto_gs) from g where cuotas = 1 and estado not in ('rechazado', 'iniciado', 'revertido')), 0),
      'cuotas_gs', coalesce((select sum(monto_gs) from g where cuotas > 1 and estado not in ('rechazado', 'iniciado', 'revertido')), 0),
      'por_estado', coalesce((select jsonb_object_agg(estado, jsonb_build_object('n', n, 'monto_gs', t)) from (select estado, count(*) n, sum(monto_gs) t from g group by estado) s), '{}'::jsonb),
      'reembolsos_gs', coalesce((select sum(reembolsado_gs) from g where estado <> 'contracargo'), 0),
      'contracargos_gs', coalesce((select sum(monto_gs) from g where estado = 'contracargo'), 0),
      'asignado', coalesce((select jsonb_object_agg(concepto, t) from (select concepto, sum(monto_gs) t from a group by concepto) s), '{}'::jsonb),
      'terceros_gs', coalesce((select sum(monto_gs) from a where tercero), 0),
      'propios_gs', coalesce((select sum(monto_gs) from a where not tercero), 0),
      'comision_gs', coalesce((select sum(p.comision_gs) from public.pedidos p join g on g.compra_id = p.compra_id where g.estado not in ('rechazado', 'revertido')), 0),
      -- Saldos de hoy (no dependen del período)
      'hoy', jsonb_build_object(
        'pendiente_acreditacion_gs', coalesce((select sum(monto_gs) from public.pagos where estado in ('autorizado', 'confirmado', 'pendiente_acreditacion')), 0),
        'acreditado_sin_conciliar_gs', coalesce((select sum(monto_gs) from public.pagos where estado = 'acreditado'), 0),
        'bloqueado_gs', coalesce((select sum(monto_gs) from public.pagos where estado = 'bloqueado'), 0),
        'vendedores_retenido_gs', coalesce((select sum(monto_gs) from public.movimientos where estado = 'retenido'), 0),
        'vendedores_espera_fondos_gs', coalesce((select sum(monto_gs) from public.movimientos where estado = 'retenido' and liberar_al_acreditar), 0),
        'vendedores_disponible_gs', coalesce((select sum(monto_gs) from public.movimientos where estado = 'disponible'), 0),
        'proveedores_pendiente_gs', coalesce((select sum(coalesce(monto_proveedor_gs, neto_gs + preparacion_gs)) from public.pedidos_lote where estado = 'pagado' and pago_proveedor in ('pendiente', 'retenido')), 0),
        'proveedores_a_pagar_gs', coalesce((select sum(coalesce(monto_proveedor_gs, neto_gs + preparacion_gs)) from public.pedidos_lote where pago_proveedor = 'a_pagar'), 0),
        'transportadoras_pendiente_gs', coalesce((select sum(monto_gs) from public.transportadora_facturas where estado <> 'pagada'), 0),
        'reserva_gs', coalesce((select sum(monto_gs) from public.reserva_movimientos), 0)
      ),
      'alertas', (
        select coalesce(jsonb_agg(x), '[]'::jsonb) from (
          select jsonb_build_object('tipo', 'bloqueado', 'pago_id', id, 'numero', numero, 'monto_gs', monto_gs, 'texto', 'Cobro bloqueado: ' || coalesce(bloqueo_motivo, '')) x
            from public.pagos where estado = 'bloqueado'
          union all
          select jsonb_build_object('tipo', 'contracargo', 'pago_id', id, 'numero', numero, 'monto_gs', monto_gs, 'texto', 'Contracargo') from public.pagos
            where estado = 'contracargo' and actualizado_en > now() - interval '30 days'
          union all
          select jsonb_build_object('tipo', 'sin_acreditar', 'pago_id', id, 'numero', numero, 'monto_gs', monto_gs,
                   'texto', format('Sin acreditar hace más de %s días', v_dias)) from public.pagos
            where estado in ('autorizado', 'confirmado', 'pendiente_acreditacion') and creado_en < now() - make_interval(days => v_dias)
          union all
          select jsonb_build_object('tipo', 'negativo', 'pago_id', g2.id, 'numero', g2.numero, 'monto_gs', x2.monto_gs, 'texto', 'Rentabilidad negativa en esta operación')
            from public.pago_asignaciones x2 join public.pagos g2 on g2.id = x2.pago_id
            where x2.concepto = 'ingreso_propio' and x2.monto_gs < 0 and g2.creado_en >= p_desde and g2.creado_en < p_hasta
          union all
          select jsonb_build_object('tipo', 'diferencia', 'pago_id', g3.id, 'numero', g3.numero, 'monto_gs', g3.monto_gs - s.t,
                   'texto', 'El reparto no coincide con lo cobrado')
            from public.pagos g3 join (select pago_id, sum(monto_gs) filter (where concepto in ('vendedor', 'proveedor', 'transportadora', 'costo_cobro', 'impuestos', 'reserva', 'ingreso_propio')) t
                                       from public.pago_asignaciones group by pago_id) s on s.pago_id = g3.id
            where s.t <> g3.monto_gs
          limit 50
        ) z
      )
    )
  );
end;
$$;
grant execute on function public.panel_financiero(timestamptz, timestamptz) to authenticated;
