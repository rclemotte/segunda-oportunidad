-- 0051: Mayoristas · tanda 4 — logística de lotes y pago al proveedor
-- 1) Cada pedido de lote confirmado (pagado y, si es colectiva, financiado) genera una ORDEN DE PREPARACIÓN
--    para el proveedor (envío LT00xxxx). El proveedor ve qué armar, pero nunca los datos del comprador.
-- 2) El proveedor embala por separado cada pedido, declara paquetes y peso y marca "Listo". Los pedidos listos
--    del mismo depósito se agrupan en un RETIRO (RL00xxxx) para el próximo día hábil de retiro (corte 12:00,
--    sábados y feriados como el resto de los envíos). El costo de preparar y embalar lo pone el proveedor.
-- 3) Multienvíos ve los retiros y los destinatarios en su panel (/transportadora/lotes), marca el retiro y
--    después cada envío (en tránsito, en sucursal, en reparto, entregado). Los envíos por flete los coordina Logística.
-- 4) Al entregarse, el comprador confirma la recepción (o reclama). Si no responde en lot_recepcion_dias (5),
--    se da por recibido. Con la recepción conforme el pago al proveedor queda "a pagar"; con reclamo queda retenido.
-- 5) El admin paga a cada proveedor lo acumulado (neto + preparación) y lo marca pagado con la referencia.
-- Correr DESPUÉS de 0050.

insert into public.ajustes (clave, valor) values
  ('lot_recepcion_dias', 5)
on conflict (clave) do nothing;

-- Cuenta del proveedor para recibir los pagos (solo la ven el proveedor y el admin)
alter table public.proveedores add column if not exists cuenta_banco text not null default '';
alter table public.proveedores add column if not exists cuenta_titular text not null default '';
alter table public.proveedores add column if not exists cuenta_numero text not null default '';
alter table public.proveedores add column if not exists cuenta_documento text not null default '';
alter table public.proveedores add column if not exists cuenta_alias text not null default '';

-- Recepción y pago al proveedor, por pedido
alter table public.pedidos_lote add column if not exists recepcion text
  check (recepcion is null or recepcion in ('pendiente', 'conforme', 'reclamo'));
alter table public.pedidos_lote add column if not exists recepcion_en timestamptz;
alter table public.pedidos_lote add column if not exists recepcion_nota text;
alter table public.pedidos_lote add column if not exists recepcion_auto boolean not null default false;
alter table public.pedidos_lote add column if not exists pago_proveedor text not null default 'pendiente'
  check (pago_proveedor in ('pendiente', 'retenido', 'a_pagar', 'pagado', 'anulado'));
alter table public.pedidos_lote add column if not exists pago_proveedor_en timestamptz;
alter table public.pedidos_lote add column if not exists pago_proveedor_ref text;

-- ─────────────────────────────────────────────────────────────
-- Retiros (uno por depósito y día) y envíos (uno por pedido)
-- ─────────────────────────────────────────────────────────────
create sequence if not exists public.retiros_lote_numero_seq start 1001;
create sequence if not exists public.envios_lote_numero_seq start 1001;

create table if not exists public.retiros_lote (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default ('RL' || lpad(nextval('public.retiros_lote_numero_seq')::text, 6, '0')),
  proveedor_id uuid not null references public.proveedores (id),
  transportadora_id text references public.transportadoras (id),   -- null = flete coordinado por Logística
  fecha date not null,
  estado text not null default 'programado' check (estado in ('programado', 'retirado', 'cancelado')),
  deposito jsonb not null default '{}',     -- copia de la dirección del depósito al programar
  retirado_en timestamptz,
  retirado_por uuid,
  nota text,
  creado_en timestamptz not null default now()
);
create index if not exists retiros_lote_fecha_idx on public.retiros_lote (fecha, estado);

create table if not exists public.envios_lote (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default ('LT' || lpad(nextval('public.envios_lote_numero_seq')::text, 6, '0')),
  pedido_lote_id uuid not null unique references public.pedidos_lote (id) on delete cascade,
  proveedor_id uuid not null references public.proveedores (id),
  transportadora_id text references public.transportadoras (id),
  modalidad text not null check (modalidad in ('domicilio', 'sucursal', 'flete')),
  estado text not null default 'preparando' check (estado in (
    'preparando', 'listo', 'retirado', 'en_transito', 'disponible_retiro', 'en_reparto', 'entregado', 'entrega_fallida', 'cancelado')),
  estado_desde timestamptz not null default now(),
  retiro_id uuid references public.retiros_lote (id),
  paquetes int check (paquetes is null or paquetes between 1 and 500),
  peso_kg numeric(10,2),
  dimensiones text,
  fotos text[] not null default '{}',
  nota_proveedor text,
  guia text,
  preparado_en timestamptz,
  retirado_en timestamptz,
  entregado_en timestamptz,
  historial jsonb not null default '[]',
  creado_en timestamptz not null default now()
);
create index if not exists envios_lote_estado_idx on public.envios_lote (estado, estado_desde);
create index if not exists envios_lote_proveedor_idx on public.envios_lote (proveedor_id, creado_en desc);
create index if not exists envios_lote_retiro_idx on public.envios_lote (retiro_id);

alter table public.retiros_lote enable row level security;
drop policy if exists retiros_lote_ver on public.retiros_lote;
create policy retiros_lote_ver on public.retiros_lote for select using (
  public.es_admin() or public.es_logistica() or (transportadora_id is not null and transportadora_id = public.tr_mia())
  or proveedor_id = public.mi_proveedor_aprobado());
alter table public.envios_lote enable row level security;
drop policy if exists envios_lote_ver on public.envios_lote;
create policy envios_lote_ver on public.envios_lote for select using (
  public.es_admin() or public.es_logistica() or (transportadora_id is not null and transportadora_id = public.tr_mia() and estado <> 'preparando')
  or proveedor_id = public.mi_proveedor_aprobado());
grant select on public.retiros_lote, public.envios_lote to authenticated;

-- Fotos del embalaje: el bucket 'envios' (0039) ya permite subir en la carpeta propia; las ven Logística y la transportadora del envío
drop policy if exists "envios: ver lotes" on storage.objects;
create policy "envios: ver lotes" on storage.objects for select to authenticated
  using (bucket_id = 'envios' and exists (select 1 from public.envios_lote e
    where name = any (e.fotos) and (e.transportadora_id = public.tr_mia() or e.proveedor_id = public.mi_proveedor_aprobado())));

-- Nombre de cada estado
create or replace function public.envio_lote_estado_nombre(p_estado text)
returns text
language sql
immutable
as $$
  select case p_estado
    when 'preparando' then 'Preparando' when 'listo' then 'Listo para retirar' when 'retirado' then 'Retirado'
    when 'en_transito' then 'En tránsito' when 'disponible_retiro' then 'Disponible en sucursal' when 'en_reparto' then 'En reparto'
    when 'entregado' then 'Entregado' when 'entrega_fallida' then 'Entrega fallida' when 'cancelado' then 'Cancelado'
    else p_estado end;
$$;

-- Historial del envío (quién hizo qué)
create or replace function public.envio_lote_log(p_envio uuid, p_estado text, p_nota text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := case
    when auth.uid() is null then 'sistema'
    when public.es_admin() then 'admin'
    when public.tr_mia() is not null then 'transportadora'
    when public.es_logistica() then 'logistica'
    when public.mi_proveedor_aprobado() is not null then 'proveedor'
    else 'comprador' end;
begin
  update public.envios_lote set historial = historial || jsonb_build_object('estado', p_estado, 'rol', v_rol,
    'nota', nullif(trim(coalesce(p_nota, '')), ''), 'en', now())
  where id = p_envio;
end;
$$;

-- Orden de preparación: al confirmarse un pedido de lote
create or replace function public.envio_lote_crear(p_pedido uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
  l public.lotes;
  t public.tarifas_envio;
  v_id uuid;
  v_prov uuid;
begin
  select * into p from public.pedidos_lote where id = p_pedido;
  if not found or p.estado <> 'pagado' or not p.confirmado then return null; end if;
  select * into l from public.lotes where id = p.lote_id;
  select * into t from public.tarifas_envio where codigo = p.envio_modalidad;
  insert into public.envios_lote (pedido_lote_id, proveedor_id, transportadora_id, modalidad)
  values (p.id, l.proveedor_id,
    case when p.envio_modalidad <> 'flete' and exists (select 1 from public.transportadoras where id = t.aliado) then t.aliado end,
    case when p.envio_modalidad = 'flete' then 'flete' when coalesce(t.requiere_sucursal, false) then 'sucursal' else 'domicilio' end)
  on conflict (pedido_lote_id) do nothing
  returning id into v_id;
  if v_id is not null then
    perform public.envio_lote_log(v_id, 'preparando', 'Pedido confirmado: el proveedor tiene que prepararlo');
    select perfil_id into v_prov from public.proveedores where id = l.proveedor_id;
    perform public.notificar(v_prov, 'Prepará el pedido ' || (select codigo from public.envios_lote where id = v_id),
      p.unidades || ' unidades del lote #' || l.numero || '. Embalalo por separado y marcalo como listo: ahí programamos el retiro.',
      '/proveedor/pedidos', null, true);
  end if;
  return v_id;
end;
$$;

create or replace function public.pedidos_lote_crear_envio()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- En una venta normal se confirman las unidades y después el estado pasa a pagado; en la colectiva, al revés
  if new.confirmado and new.estado = 'pagado' and not (old.confirmado and old.estado = 'pagado') then
    perform public.envio_lote_crear(new.id);
  end if;
  return new;
end;
$$;
drop trigger if exists pedidos_lote_crear_envio on public.pedidos_lote;
create trigger pedidos_lote_crear_envio after update of estado, confirmado on public.pedidos_lote
  for each row execute function public.pedidos_lote_crear_envio();

-- Pedidos ya pagados y confirmados antes de esta migración
do $$
declare r record;
begin
  for r in select id from public.pedidos_lote p where estado = 'pagado' and confirmado
           and not exists (select 1 from public.envios_lote e where e.pedido_lote_id = p.id) loop
    perform public.envio_lote_crear(r.id);
  end loop;
end $$;


-- ─────────────────────────────────────────────────────────────
-- El proveedor marca el pedido como listo → entra al retiro del día
-- ─────────────────────────────────────────────────────────────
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
  -- El peso real supera lo que se cobró como envío fijo: avisar a Logística (las diferencias se gestionan en la tanda 5)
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

-- El proveedor se arrepiente antes del retiro (por ejemplo, se equivocó de peso)
create or replace function public.lote_preparado_deshacer(p_envio uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_lote;
begin
  select * into e from public.envios_lote where id = p_envio for update;
  if not found or e.proveedor_id is distinct from public.mi_proveedor_aprobado() then raise exception 'Este pedido no es tuyo'; end if;
  if e.estado <> 'listo' then raise exception 'Ya no se puede modificar: el pedido fue retirado'; end if;
  update public.envios_lote set estado = 'preparando', estado_desde = now(), retiro_id = null, preparado_en = null where id = e.id;
  perform public.envio_lote_log(e.id, 'preparando', 'El proveedor volvió a abrir el pedido');
  -- Retiro sin pedidos: se cancela
  update public.retiros_lote r set estado = 'cancelado', nota = 'Sin pedidos listos'
  where r.id = e.retiro_id and r.estado = 'programado' and not exists (select 1 from public.envios_lote x where x.retiro_id = r.id);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Transportadora / Logística
-- ─────────────────────────────────────────────────────────────
create or replace function public.lote_puede_transportar(p_tr text, p_estado text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.es_logistica() or (p_tr is not null and p_tr = public.tr_mia() and public.tr_puede('estado:' || p_estado));
$$;

-- Se retiró todo lo que estaba listo en el depósito
create or replace function public.retiro_lote_retirado(p_retiro uuid, p_nota text default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.retiros_lote;
  e record;
  n int := 0;
  v_prov uuid;
begin
  select * into r from public.retiros_lote where id = p_retiro for update;
  if not found then raise exception 'Retiro no encontrado'; end if;
  if not public.lote_puede_transportar(r.transportadora_id, 'retirado') then raise exception 'No tenés permiso para marcar retiros'; end if;
  if r.estado <> 'programado' then raise exception 'Este retiro ya está cerrado'; end if;
  for e in select el.*, pl.comprador_id, pl.numero from public.envios_lote el join public.pedidos_lote pl on pl.id = el.pedido_lote_id
           where el.retiro_id = r.id and el.estado = 'listo' loop
    update public.envios_lote set estado = 'retirado', estado_desde = now(), retirado_en = now() where id = e.id;
    perform public.envio_lote_log(e.id, 'retirado', p_nota);
    perform public.notificar(e.comprador_id, 'Tu pedido de lote #' || e.numero || ' ya salió',
      'La transportadora lo retiró del depósito. Código ' || e.codigo || '.', '/mayoristas/lotes/pedidos', null, true);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'No hay pedidos listos en este retiro'; end if;
  update public.retiros_lote set estado = 'retirado', retirado_en = now(), retirado_por = auth.uid(),
    nota = nullif(left(trim(coalesce(p_nota, '')), 300), '') where id = r.id;
  select perfil_id into v_prov from public.proveedores where id = r.proveedor_id;
  perform public.notificar(v_prov, 'Retiro ' || r.codigo || ' hecho', n || ' pedidos retirados de tu depósito.', '/proveedor/pedidos', null, false);
  return n;
end;
$$;

-- Cambiar el estado de un envío después del retiro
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
    perform public.notificar_equipo('Entrega fallida ' || e.codigo, coalesce(nullif(trim(p_nota), ''), 'Pedido de lote #' || p.numero),
      '/transportadora/lotes', null, false);
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Recepción por el comprador y pago al proveedor
-- ─────────────────────────────────────────────────────────────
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
  v_monto := p.neto_gs + p.preparacion_gs;
  update public.pedidos_lote set recepcion = case when p_conforme then 'conforme' else 'reclamo' end, recepcion_en = now(),
    recepcion_nota = nullif(left(trim(coalesce(p_nota, '')), 500), ''), recepcion_auto = p_auto,
    pago_proveedor = case when p_conforme then 'a_pagar' else 'retenido' end
  where id = p.id;
  select pv.perfil_id into v_prov from public.lotes l join public.proveedores pv on pv.id = l.proveedor_id where l.id = p.lote_id;
  if p_conforme then
    perform public.notificar(v_prov, 'Pedido ' || e.codigo || ' recibido: tenés un pago en camino',
      'Gs. ' || to_char(v_monto, 'FM999G999G999G999') || ' se suman a tu próximo pago.', '/proveedor/cobros', null, true);
  else
    perform public.notificar_equipo('Reclamo en pedido de lote #' || p.numero, coalesce(nullif(trim(p_nota), ''), 'El comprador reclamó.'),
      '/admin/mayoristas/pagos', null, true);
    perform public.notificar(v_prov, 'Reclamo en el pedido ' || e.codigo,
      'El comprador avisó un problema. Pasamanos lo revisa y te contacta; el pago de ese pedido queda en espera.', '/proveedor/cobros', null, true);
  end if;
end;
$$;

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
  select * into p from public.pedidos_lote where id = p_pedido;
  if not found or p.comprador_id <> auth.uid() then raise exception 'Pedido no encontrado'; end if;
  select * into e from public.envios_lote where pedido_lote_id = p_pedido;
  if e.id is null or e.estado in ('preparando', 'listo', 'cancelado') then raise exception 'Tu pedido todavía no salió del depósito'; end if;
  if p.recepcion in ('conforme', 'reclamo') then raise exception 'Ya respondiste sobre este pedido'; end if;
  if not p_conforme and coalesce(trim(p_nota), '') = '' then raise exception 'Contanos qué pasó (qué falta o qué llegó mal)'; end if;
  perform public.lote_recepcion_aplicar(p_pedido, p_conforme, p_nota, false);
end;
$$;

-- Sin respuesta del comprador: se da por recibido (corre cada hora)
create or replace function public.lote_recepcion_auto()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v uuid;
  n int := 0;
begin
  for v in select p.id from public.pedidos_lote p join public.envios_lote e on e.pedido_lote_id = p.id
           where p.recepcion = 'pendiente' and e.estado = 'entregado'
             and e.entregado_en < now() - make_interval(days => public.pm_param('lot_recepcion_dias', 5)::int)
           for update of p skip locked loop
    perform public.lote_recepcion_aplicar(v, true, 'Sin respuesta del comprador: se dio por recibido', true);
    n := n + 1;
  end loop;
  return n;
end;
$$;

do $$ begin
  perform cron.unschedule('pasamanos-lotes-recepcion');
exception when others then null;
end $$;
select cron.schedule('pasamanos-lotes-recepcion', '17 * * * *', 'select public.lote_recepcion_auto()');

-- Admin: resolver un reclamo (pagar igual al proveedor o anular el pago)
create or replace function public.resolver_pago_proveedor(p_pedido uuid, p_pagar boolean, p_nota text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  update public.pedidos_lote set pago_proveedor = case when p_pagar then 'a_pagar' else 'anulado' end,
    recepcion_nota = concat_ws(' · ', recepcion_nota, 'Resolución: ' || coalesce(nullif(trim(p_nota), ''), case when p_pagar then 'se paga' else 'no se paga' end))
  where id = p_pedido and pago_proveedor = 'retenido' returning * into p;
  if not found then raise exception 'Este pago no está retenido'; end if;
end;
$$;

-- Admin: pagar todo lo pendiente de un proveedor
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
    returning p.neto_gs + p.preparacion_gs as monto)
  select coalesce(sum(monto), 0), count(*) into v_total, v_n from u;
  if v_n = 0 then raise exception 'Este proveedor no tiene pagos pendientes'; end if;
  select perfil_id into v_prov from public.proveedores where id = p_proveedor;
  perform public.notificar(v_prov, 'Te pagamos Gs. ' || to_char(v_total, 'FM999G999G999G999'),
    v_n || ' pedidos de lotes. Referencia: ' || trim(p_referencia) || '.', '/proveedor/cobros', null, true);
  return v_total;
end;
$$;

-- Resumen de pagos para el admin (por proveedor, con su cuenta)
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
      'a_pagar_gs', coalesce(sum(p.neto_gs + p.preparacion_gs) filter (where p.pago_proveedor = 'a_pagar'), 0),
      'a_pagar_n', count(*) filter (where p.pago_proveedor = 'a_pagar'),
      'en_camino_gs', coalesce(sum(p.neto_gs + p.preparacion_gs) filter (where p.pago_proveedor = 'pendiente' and p.estado = 'pagado' and p.confirmado), 0),
      'retenido_gs', coalesce(sum(p.neto_gs + p.preparacion_gs) filter (where p.pago_proveedor = 'retenido'), 0),
      'pagado_gs', coalesce(sum(p.neto_gs + p.preparacion_gs) filter (where p.pago_proveedor = 'pagado'), 0),
      'reclamos', coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'monto_gs', p.neto_gs + p.preparacion_gs,
          'nota', p.recepcion_nota, 'en', p.recepcion_en, 'codigo', (select codigo from public.envios_lote where pedido_lote_id = p.id)))
        filter (where p.pago_proveedor = 'retenido'), '[]')) as x
    from public.proveedores pv
    join public.lotes l on l.proveedor_id = pv.id
    join public.pedidos_lote p on p.lote_id = l.id and p.estado = 'pagado'
    where public.es_admin()
    group by pv.id
  ) t;
$$;

-- El proveedor guarda su cuenta para cobrar
create or replace function public.guardar_cuenta_proveedor(p_banco text, p_titular text, p_numero text, p_documento text, p_alias text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(trim(p_banco), '') = '' or coalesce(trim(p_titular), '') = '' or coalesce(trim(p_numero), '') = '' then
    raise exception 'Completá banco, titular y número de cuenta';
  end if;
  update public.proveedores set cuenta_banco = left(trim(p_banco), 60), cuenta_titular = left(trim(p_titular), 120),
    cuenta_numero = left(trim(p_numero), 40), cuenta_documento = left(trim(coalesce(p_documento, '')), 20), cuenta_alias = left(trim(coalesce(p_alias, '')), 60)
  where perfil_id = auth.uid();
  if not found then raise exception 'Primero registrate como proveedor'; end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Lo que ve cada uno
-- ─────────────────────────────────────────────────────────────
-- Proveedor: sus órdenes de preparación y cobros (sin datos del comprador; solo la ciudad)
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
      'monto_gs', p.neto_gs + p.preparacion_gs, 'pago_proveedor', p.pago_proveedor, 'pago_proveedor_en', p.pago_proveedor_en,
      'pago_proveedor_ref', p.pago_proveedor_ref, 'recepcion', p.recepcion, 'recepcion_en', p.recepcion_en,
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

-- Transportadora y Logística: retiros con el depósito y los destinatarios
create or replace function public.tr_retiros_lote(p_desde date default null, p_hasta date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tr text := public.tr_mia();
begin
  if not (public.es_logistica() or (v_tr is not null and public.tr_puede('ver'))) then raise exception 'Solo transportadoras'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'codigo', r.codigo, 'fecha', r.fecha, 'estado', r.estado, 'deposito', r.deposito,
        'retirado_en', r.retirado_en, 'nota', r.nota, 'transportadora_id', r.transportadora_id,
        'envios', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'codigo', e.codigo, 'estado', e.estado, 'estado_desde', e.estado_desde,
              'modalidad', e.modalidad, 'paquetes', e.paquetes, 'peso_kg', e.peso_kg, 'dimensiones', e.dimensiones, 'guia', e.guia,
              'nota_proveedor', e.nota_proveedor, 'fotos', to_jsonb(e.fotos), 'pedido_numero', p.numero, 'unidades', p.unidades,
              'destinatario', p.entrega, 'historial', e.historial) order by e.codigo), '[]')
            from public.envios_lote e join public.pedidos_lote p on p.id = e.pedido_lote_id where e.retiro_id = r.id))
      order by r.fecha desc, r.codigo)
    from public.retiros_lote r
    where r.estado <> 'cancelado'
      and (public.es_logistica() or r.transportadora_id = v_tr)
      and (p_desde is null or r.fecha >= p_desde) and (p_hasta is null or r.fecha <= p_hasta)
  ), '[]');
end;
$$;


-- Comprador: suma el envío y la recepción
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


create or replace function public.ventas_de_lote(p_lote uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('numero', p.numero, 'modalidad', p.modalidad, 'unidades', p.unidades, 'neto_gs', p.neto_gs,
      'preparacion_gs', p.preparacion_gs, 'estado', p.estado, 'creado_en', p.creado_en, 'pagado_en', p.pagado_en, 'confirmado', p.confirmado, 'pago_proveedor', p.pago_proveedor,
      'envio_estado', (select e.estado from public.envios_lote e where e.pedido_lote_id = p.id), 'ciudad', p.entrega->>'ciudad',
      'lineas', (select coalesce(jsonb_agg(jsonb_build_object('cantidad', i.cantidad, 'descripcion', i.descripcion)), '[]') from public.pedido_lote_items i where i.pedido_id = p.id))
    order by p.creado_en desc), '[]')
  from public.pedidos_lote p
  where p.lote_id = p_lote and p.estado in ('anotado', 'esperando_pago', 'cotizando_envio', 'pago_en_revision', 'pagado', 'a_reintegrar')
    and (public.es_admin() or public.lote_propio(p_lote));
$$;


-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
revoke execute on function public.envio_lote_log(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.envio_lote_crear(uuid) from public, anon, authenticated;
revoke execute on function public.pedidos_lote_crear_envio() from public, anon, authenticated;
revoke execute on function public.lote_recepcion_aplicar(uuid, boolean, text, boolean) from public, anon, authenticated;
revoke execute on function public.lote_recepcion_auto() from public, anon, authenticated;
revoke execute on function public.lote_puede_transportar(text, text) from public, anon, authenticated;
revoke execute on function public.lote_preparado(uuid, int, numeric, text, text[], text) from public, anon;
revoke execute on function public.lote_preparado_deshacer(uuid) from public, anon;
revoke execute on function public.retiro_lote_retirado(uuid, text) from public, anon;
revoke execute on function public.envio_lote_estado(uuid, text, text, text) from public, anon;
revoke execute on function public.confirmar_recepcion_lote(uuid, boolean, text) from public, anon;
revoke execute on function public.resolver_pago_proveedor(uuid, boolean, text) from public, anon;
revoke execute on function public.pagar_proveedor_lotes(uuid, text) from public, anon;
revoke execute on function public.pagos_proveedores_lotes() from public, anon;
revoke execute on function public.guardar_cuenta_proveedor(text, text, text, text, text) from public, anon;
revoke execute on function public.mis_envios_lote() from public, anon;
revoke execute on function public.tr_retiros_lote(date, date) from public, anon;
grant execute on function public.lote_preparado(uuid, int, numeric, text, text[], text) to authenticated;
grant execute on function public.lote_preparado_deshacer(uuid) to authenticated;
grant execute on function public.retiro_lote_retirado(uuid, text) to authenticated;
grant execute on function public.envio_lote_estado(uuid, text, text, text) to authenticated;
grant execute on function public.confirmar_recepcion_lote(uuid, boolean, text) to authenticated;
grant execute on function public.resolver_pago_proveedor(uuid, boolean, text) to authenticated;
grant execute on function public.pagar_proveedor_lotes(uuid, text) to authenticated;
grant execute on function public.pagos_proveedores_lotes() to authenticated;
grant execute on function public.guardar_cuenta_proveedor(text, text, text, text, text) to authenticated;
grant execute on function public.mis_envios_lote() to authenticated;
grant execute on function public.tr_retiros_lote(date, date) to authenticated;
