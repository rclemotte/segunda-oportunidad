-- Pasamanos · Incidencias, devoluciones y bandeja de tareas del admin · tanda 2 del panel logístico
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Necesita la 0039 (panel de transportadora).
--
-- Qué hace:
--   1. Expedientes de incidencias (tabla incidencias + incidencia_eventos): vendedor ausente,
--      comprador ausente, dirección incorrecta, paquete no preparado, entrega fallida, dañado,
--      extravío, presunta sustracción, retraso, diferencia de peso, diferencia de tarifa, otro.
--      Se crean solas cuando la transportadora marca un estado de incidencia o confirma un peso
--      mayor al permitido, y a mano desde el panel de la transportadora, la venta del vendedor
--      o Logística. Si ya hay una abierta del mismo tipo para el pedido, se suma al mismo expediente.
--   2. Extravío, daño y presunta sustracción SUSPENDEN la liquidación de ese pedido: el saldo no se
--      libera (ni solo ni a mano) hasta que el admin resuelva el expediente.
--   3. Reprogramación sin duplicar: la transportadora cambia la fecha de retiro del mismo envío.
--   4. Devoluciones: el admin autoriza una devolución y se crea un envío inverso (mismo código de
--      pedido, tipo "devolucion") con el comprador como remitente y el vendedor como destinatario.
--      El comprador carga dónde retirarlo y marca "listo"; aparece en el panel de Multienvíos; el
--      vendedor confirma que lo recibió; queda el reembolso pendiente para el admin.
--   5. Envíos de más de 5 kg: el admin carga la tarifa cotizada (Admin → Tareas).
--   6. Bandeja de tareas del admin (función tareas_admin): solo lo excepcional.

-- ─────────────────────────────────────────────────────────────
-- 1) Incidencias
-- ─────────────────────────────────────────────────────────────
create table if not exists public.incidencias (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  envio_id uuid references public.envios (id) on delete set null,
  tipo text not null check (tipo in (
    'vendedor_ausente', 'comprador_ausente', 'direccion_incorrecta', 'paquete_no_preparado', 'entrega_fallida',
    'danado', 'extravio', 'sustraccion', 'retraso', 'diferencia_peso', 'diferencia_tarifa', 'devuelto', 'otro')),
  estado text not null default 'abierta' check (estado in ('abierta', 'en_gestion', 'resuelta', 'descartada')),
  descripcion text not null default '',
  monto_afectado_gs bigint not null default 0,
  suspende_liquidacion boolean not null default false,
  origen text not null default 'sistema',
  creado_por uuid references public.perfiles (id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  resolucion text,
  compensacion_gs bigint not null default 0,
  resuelto_por uuid references public.perfiles (id),
  resuelto_en timestamptz
);
create index if not exists incidencias_pedido_idx on public.incidencias (pedido_id);
create index if not exists incidencias_estado_idx on public.incidencias (estado, creado_en);

create table if not exists public.incidencia_eventos (
  id bigserial primary key,
  incidencia_id uuid not null references public.incidencias (id) on delete cascade,
  actor uuid,
  actor_rol text not null,
  texto text not null default '',
  evidencias text[] not null default '{}',
  creado_en timestamptz not null default now()
);
create index if not exists incidencia_eventos_idx on public.incidencia_eventos (incidencia_id, creado_en);

-- ¿El usuario actual participa del pedido? (vendedor, comprador, transportadora asignada o Logística)
create or replace function public.inc_participa(p_pedido uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.es_admin() then 'admin'
    when public.es_logistica() then 'logistica'
    when exists (select 1 from public.envios e where e.pedido_id = p_pedido and e.transportadora_id = public.tr_mia() and e.estado <> 'preparando')
      then 'transportadora:' || coalesce(public.tr_subrol(), '')
    when exists (select 1 from public.pedidos p where p.id = p_pedido and p.vendedor_id = auth.uid()) then 'vendedor'
    when exists (select 1 from public.pedidos p join public.compras c on c.id = p.compra_id where p.id = p_pedido and c.comprador_id = auth.uid()) then 'comprador'
    else null end;
$$;

alter table public.incidencias enable row level security;
drop policy if exists incidencias_ver on public.incidencias;
create policy incidencias_ver on public.incidencias for select using (public.inc_participa(pedido_id) is not null);
grant select on public.incidencias to authenticated;

alter table public.incidencia_eventos enable row level security;
drop policy if exists incidencia_eventos_ver on public.incidencia_eventos;
create policy incidencia_eventos_ver on public.incidencia_eventos for select
  using (exists (select 1 from public.incidencias i where i.id = incidencia_id and public.inc_participa(i.pedido_id) is not null));
grant select on public.incidencia_eventos to authenticated;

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
    else 'Otro' end;
$$;

-- Crea el expediente (o suma al abierto del mismo tipo). Uso interno: no valida permisos.
create or replace function public.inc_registrar(p_pedido uuid, p_tipo text, p_descripcion text, p_evidencias text[],
                                               p_monto bigint, p_rol text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_nuevo boolean := false;
  v_suspende boolean := p_tipo in ('extravio', 'danado', 'sustraccion');
  v_envio uuid := (select id from public.envios where pedido_id = p_pedido order by (tipo = 'ida') desc limit 1);
  p public.pedidos;
  v_titulo text;
begin
  select * into p from public.pedidos where id = p_pedido;
  if p.id is null then raise exception 'Pedido no encontrado'; end if;
  select id into v_id from public.incidencias
  where pedido_id = p_pedido and tipo = p_tipo and estado in ('abierta', 'en_gestion')
  order by creado_en desc limit 1;
  if v_id is null then
    insert into public.incidencias (pedido_id, envio_id, tipo, descripcion, monto_afectado_gs, suspende_liquidacion, origen, creado_por)
    values (p_pedido, v_envio, p_tipo, left(coalesce(trim(p_descripcion), ''), 1000),
            coalesce(p_monto, case when v_suspende then p.subtotal_gs else 0 end), v_suspende, split_part(p_rol, ':', 1), auth.uid())
    returning id into v_id;
    v_nuevo := true;
  else
    update public.incidencias set actualizado_en = now(),
      monto_afectado_gs = greatest(monto_afectado_gs, coalesce(p_monto, 0))
    where id = v_id;
  end if;
  insert into public.incidencia_eventos (incidencia_id, actor, actor_rol, texto, evidencias)
  values (v_id, auth.uid(), p_rol,
          case when v_nuevo then 'Abrió el expediente' else 'Sumó información' end || coalesce(': ' || nullif(trim(p_descripcion), ''), ''),
          coalesce(p_evidencias, '{}'));

  if v_nuevo then
    v_titulo := 'Incidencia: ' || public.inc_nombre(p_tipo);
    perform public.notificar_equipo(v_titulo, coalesce(nullif(trim(p_descripcion), ''), 'Revisá el expediente.'), '/admin/tareas', p_pedido, false);
    if coalesce(current_setting('app.inc_silencio', true), '') = 'si' or p_tipo in ('diferencia_peso', 'diferencia_tarifa') then
      return v_id;
    end if;
    perform public.notificar(p.vendedor_id, v_titulo,
      case when v_suspende then 'Mientras lo revisamos, el saldo de esta venta queda retenido.' else 'Te avisamos cómo sigue.' end,
      '/vender/ventas/' || p.id, p.id, v_suspende);
    if p_tipo not in ('vendedor_ausente', 'paquete_no_preparado', 'diferencia_peso', 'diferencia_tarifa') then
      perform public.notificar(public.ent_comprador(p_pedido), v_titulo,
        'Estamos ocupándonos. Te avisamos cualquier novedad.', '/cuenta/compras/' || p.compra_id, p.id, v_suspende);
    end if;
  end if;
  return v_id;
end;
$$;

-- Reportar una incidencia (transportadora, vendedor, comprador, Logística o admin)
create or replace function public.reportar_incidencia(p_pedido uuid, p_tipo text, p_descripcion text,
                                                     p_evidencias text[] default '{}', p_monto bigint default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.inc_participa(p_pedido);
  v_ev text[] := coalesce(p_evidencias, '{}');
begin
  if v_rol is null then raise exception 'No participás de este pedido'; end if;
  if public.inc_nombre(p_tipo) = 'Otro' and p_tipo <> 'otro' then raise exception 'Tipo de incidencia no válido'; end if;
  if v_rol in ('vendedor', 'comprador') and p_tipo not in ('retraso', 'danado', 'direccion_incorrecta', 'otro') then
    raise exception 'Ese tipo de incidencia lo registra la transportadora o Logística';
  end if;
  if coalesce(trim(p_descripcion), '') = '' then raise exception 'Contá qué pasó'; end if;
  if exists (select 1 from unnest(v_ev) a where a not like auth.uid()::text || '/%') then raise exception 'Archivo inválido'; end if;
  return public.inc_registrar(p_pedido, p_tipo, p_descripcion, v_ev, p_monto, v_rol);
end;
$$;

create or replace function public.comentar_incidencia(p_incidencia uuid, p_texto text, p_evidencias text[] default '{}')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  i public.incidencias;
  v_rol text;
  v_ev text[] := coalesce(p_evidencias, '{}');
begin
  select * into i from public.incidencias where id = p_incidencia;
  if i.id is null then raise exception 'Expediente no encontrado'; end if;
  v_rol := public.inc_participa(i.pedido_id);
  if v_rol is null then raise exception 'No participás de este pedido'; end if;
  if coalesce(trim(p_texto), '') = '' and cardinality(v_ev) = 0 then raise exception 'Escribí algo o adjuntá un archivo'; end if;
  if exists (select 1 from unnest(v_ev) a where a not like auth.uid()::text || '/%') then raise exception 'Archivo inválido'; end if;
  insert into public.incidencia_eventos (incidencia_id, actor, actor_rol, texto, evidencias)
  values (i.id, auth.uid(), v_rol, left(coalesce(trim(p_texto), ''), 1000), v_ev);
  update public.incidencias set actualizado_en = now(),
    estado = case when estado = 'abierta' and v_rol in ('admin', 'logistica') then 'en_gestion' else estado end
  where id = i.id;
  if v_rol not in ('admin', 'logistica') then
    perform public.notificar_equipo('Novedad en incidencia #' || i.numero, left(coalesce(p_texto, ''), 140), '/admin/tareas', i.pedido_id, false);
  end if;
end;
$$;

-- Resolver (admin / Logística). Al cerrarse, si no queda otra que suspenda, se reevalúa la liberación.
create or replace function public.resolver_incidencia(p_incidencia uuid, p_estado text, p_resolucion text, p_compensacion bigint default 0)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  i public.incidencias;
  p public.pedidos;
begin
  if not public.es_logistica() then raise exception 'Solo Logística o el admin'; end if;
  if p_estado not in ('en_gestion', 'resuelta', 'descartada') then raise exception 'Estado no válido'; end if;
  if p_estado <> 'en_gestion' and coalesce(trim(p_resolucion), '') = '' then raise exception 'Anotá cómo se resolvió'; end if;
  select * into i from public.incidencias where id = p_incidencia for update;
  if i.id is null then raise exception 'Expediente no encontrado'; end if;
  update public.incidencias set estado = p_estado, actualizado_en = now(),
    resolucion = coalesce(nullif(trim(p_resolucion), ''), resolucion),
    compensacion_gs = greatest(0, coalesce(p_compensacion, 0)),
    resuelto_por = case when p_estado = 'en_gestion' then null else auth.uid() end,
    resuelto_en = case when p_estado = 'en_gestion' then null else now() end
  where id = i.id;
  insert into public.incidencia_eventos (incidencia_id, actor, actor_rol, texto)
  values (i.id, auth.uid(), case when public.es_admin() then 'admin' else 'logistica' end,
          case p_estado when 'en_gestion' then 'En gestión' when 'resuelta' then 'Resuelta' else 'Descartada' end
            || coalesce(': ' || nullif(trim(p_resolucion), ''), '')
            || case when coalesce(p_compensacion, 0) > 0 then ' · compensación Gs. ' || p_compensacion else '' end);
  if p_estado <> 'en_gestion' then
    select * into p from public.pedidos where id = i.pedido_id;
    perform public.notificar(p.vendedor_id, 'Incidencia #' || i.numero || ' cerrada', coalesce(p_resolucion, ''), '/vender/ventas/' || p.id, p.id);
    perform public.notificar(public.ent_comprador(p.id), 'Incidencia #' || i.numero || ' cerrada', coalesce(p_resolucion, ''), '/cuenta/compras/' || p.compra_id, p.id);
    -- Si ya no queda nada que suspenda, se reintenta liberar (si correspondía)
    if not exists (select 1 from public.incidencias where pedido_id = p.id and suspende_liquidacion and estado in ('abierta', 'en_gestion')) then
      perform public.ent_evaluar(p.id);
    end if;
  end if;
end;
$$;

-- ¿Hay una incidencia abierta que suspende la liquidación?
create or replace function public.inc_suspende(p_pedido uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.incidencias where pedido_id = p_pedido and suspende_liquidacion and estado in ('abierta', 'en_gestion'));
$$;

-- Liberar el saldo (0037) ahora respeta las incidencias que suspenden la liquidación
create or replace function public.ent_liberar(p_pedido uuid, p_rol text, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendedor uuid;
begin
  if public.inc_suspende(p_pedido) then
    if auth.uid() is not null then
      raise exception 'Hay una incidencia abierta (extravío, daño o sustracción) que suspende la liquidación: resolvela primero';
    end if;
    update public.entregas set motivo = 'Liquidación suspendida por una incidencia abierta', actualizada_en = now()
    where pedido_id = p_pedido and coalesce(motivo, '') <> 'Liquidación suspendida por una incidencia abierta';
    return;
  end if;

  update public.pedidos set estado = 'entregado', entregado_en = coalesce(entregado_en, now())
  where id = p_pedido and estado not in ('entregado', 'cancelado')
  returning vendedor_id into v_vendedor;
  if v_vendedor is null then return; end if;

  update public.movimientos set estado = 'disponible' where pedido_id = p_pedido and estado = 'retenido';

  insert into public.entregas (pedido_id, estado, liberada_en, motivo)
  values (p_pedido, 'liberada', now(), p_motivo)
  on conflict (pedido_id) do update set estado = 'liberada', liberada_en = now(), motivo = p_motivo, actualizada_en = now();

  perform public.ent_log(p_pedido, p_rol, 'liberada', jsonb_build_object('motivo', p_motivo));
  perform public.notificar(v_vendedor, 'Entrega confirmada',
    'Se confirmó la entrega de tu venta y el saldo ya está disponible para la próxima liquidación.', '/vender#ventas', p_pedido);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2) Reprogramar un retiro o una entrega sin crear otra solicitud
-- ─────────────────────────────────────────────────────────────
create or replace function public.tr_reprogramar(p_envio uuid, p_fecha date, p_nota text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios;
  v_hoy date := (now() at time zone 'America/Asuncion')::date;
begin
  select * into e from public.envios where id = p_envio for update;
  if e.id is null then raise exception 'Envío no encontrado'; end if;
  if not (public.es_logistica() or (e.transportadora_id = public.tr_mia() and public.tr_puede('estado:retiro_programado'))) then
    raise exception 'No tenés permiso para reprogramar';
  end if;
  if e.estado in ('preparando', 'entregado', 'devuelto', 'cancelado') then raise exception 'Este envío no se puede reprogramar'; end if;
  if p_fecha is null or p_fecha < v_hoy or p_fecha > v_hoy + 30 then raise exception 'Elegí una fecha entre hoy y los próximos 30 días'; end if;
  if not public.log_dia_operativo(p_fecha) then raise exception 'Ese día no hay retiros (feriado, cierre o fin de semana)'; end if;
  update public.envios set retiro_programado_para = p_fecha, actualizado_en = now(),
    estado = case when estado in ('entrega_fallida', 'retrasado') and retirado_en is null then 'retiro_programado' else estado end,
    estado_desde = case when estado in ('entrega_fallida', 'retrasado') and retirado_en is null then now() else estado_desde end
  where id = e.id;
  perform public.envio_log(e.id, e.estado, 'reprogramado', 'Nueva fecha ' || to_char(p_fecha, 'DD/MM/YYYY') || coalesce(' · ' || nullif(trim(p_nota), ''), ''));
  perform public.notificar((select vendedor_id from public.pedidos where id = e.pedido_id), 'Envío ' || e.codigo || ' reprogramado',
    'Nueva fecha: ' || to_char(p_fecha, 'DD/MM/YYYY') || '.', '/vender/ventas/' || e.pedido_id, e.pedido_id);
  perform public.notificar(public.ent_comprador(e.pedido_id), 'Tu envío fue reprogramado',
    'Nueva fecha: ' || to_char(p_fecha, 'DD/MM/YYYY') || '.', '/cuenta/compras/' || (select compra_id from public.pedidos where id = e.pedido_id), e.pedido_id);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 3) Devoluciones (envío inverso)
-- ─────────────────────────────────────────────────────────────
alter table public.envios add column if not exists motivo_devolucion text;
alter table public.envios add column if not exists costo_a_cargo text
  check (costo_a_cargo is null or costo_a_cargo in ('comprador', 'vendedor', 'pasamanos', 'transportadora'));
alter table public.envios add column if not exists datos_retorno jsonb not null default '{}'::jsonb;
alter table public.envios add column if not exists recibido_vendedor_en timestamptz;
alter table public.envios add column if not exists reembolso_gs bigint not null default 0;
alter table public.envios add column if not exists reembolso_estado text not null default 'no_aplica'
  check (reembolso_estado in ('no_aplica', 'pendiente', 'hecho'));
alter table public.envios add column if not exists reembolso_ref text;
alter table public.envios add column if not exists reembolsado_en timestamptz;
alter table public.envios add column if not exists cotizado_en timestamptz;

create or replace function public.crear_devolucion(p_pedido uuid, p_motivo text, p_costo_a_cargo text, p_reembolso_gs bigint)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos;
  c public.compras;
  v_tr text;
  v_id uuid;
  v_codigo text;
begin
  if not public.es_admin() then raise exception 'Solo el admin autoriza devoluciones'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Anotá el motivo de la devolución'; end if;
  if p_costo_a_cargo not in ('comprador', 'vendedor', 'pasamanos', 'transportadora') then raise exception 'Elegí quién paga el envío de vuelta'; end if;
  select * into p from public.pedidos where id = p_pedido for update;
  if p.id is null or p.estado in ('pago_en_revision', 'cancelado') then raise exception 'Este pedido no admite devolución'; end if;
  select * into c from public.compras where id = p.compra_id;
  v_tr := coalesce((select transportadora_id from public.envios where pedido_id = p.id and tipo = 'ida'), 'multienvios');
  insert into public.envios (pedido_id, tipo, transportadora_id, modalidad, cantidad_prendas, valor_declarado_gs, importe_productos_gs,
                             tarifa_gs, motivo_devolucion, costo_a_cargo, reembolso_gs, reembolso_estado, datos_retorno)
  values (p.id, 'devolucion', v_tr, 'domicilio',
          greatest(1, (select count(*) from public.pedido_items i where i.pedido_id = p.id)::int),
          p.subtotal_gs, p.subtotal_gs - coalesce(p.descuento_gs, 0),
          coalesce((select precio_gs from public.tarifas_envio where codigo = 'multienvios_domicilio'), 0),
          trim(p_motivo), p_costo_a_cargo, greatest(0, coalesce(p_reembolso_gs, 0)),
          case when coalesce(p_reembolso_gs, 0) > 0 then 'pendiente' else 'no_aplica' end,
          jsonb_strip_nulls(jsonb_build_object(
            'nombre', coalesce(nullif(c.direccion ->> 'recibe_nombre', ''), c.nombre_contacto),
            'telefono', coalesce(nullif(c.direccion ->> 'recibe_telefono', ''), c.telefono),
            'direccion', nullif(c.direccion ->> 'calle', ''), 'barrio', nullif(c.direccion ->> 'barrio', ''),
            'referencia', nullif(c.direccion ->> 'referencia', ''), 'mapa', nullif(c.direccion ->> 'ubicacion', ''),
            'ciudad', c.direccion ->> 'ciudad', 'departamento', c.direccion ->> 'departamento')))
  on conflict (pedido_id, tipo) do nothing
  returning id, codigo into v_id, v_codigo;
  if v_id is null then raise exception 'Este pedido ya tiene una devolución'; end if;
  perform public.envio_log(v_id, 'preparando', 'estado', 'Devolución autorizada: ' || trim(p_motivo) || ' · envío a cargo de ' || p_costo_a_cargo);
  perform public.notificar(c.comprador_id, 'Devolución autorizada',
    'Prepará el paquete con las prendas y marcalo como listo desde tu compra: pasamos a retirarlo.', '/cuenta/compras/' || c.id, p.id, true);
  perform public.notificar(p.vendedor_id, 'Se autorizó una devolución',
    'Las prendas vuelven a vos. Cuando te lleguen, confirmalo desde la venta.', '/vender/ventas/' || p.id, p.id, true);
  return v_codigo;
end;
$$;

-- El comprador confirma dirección y que el paquete de vuelta está listo
create or replace function public.devolucion_lista(p_envio uuid, p_datos jsonb, p_paquetes int, p_peso_kg numeric, p_fotos text[] default '{}')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios;
  v_fecha date;
  v_fotos text[] := coalesce(p_fotos, '{}');
  v_d jsonb;
begin
  select * into e from public.envios where id = p_envio and tipo = 'devolucion' for update;
  if e.id is null or public.ent_comprador(e.pedido_id) is distinct from auth.uid() then raise exception 'Devolución no encontrada'; end if;
  if e.estado <> 'preparando' then raise exception 'El retiro ya fue solicitado'; end if;
  v_d := e.datos_retorno || jsonb_strip_nulls(jsonb_build_object(
    'direccion', nullif(trim(p_datos ->> 'direccion'), ''), 'barrio', nullif(trim(p_datos ->> 'barrio'), ''),
    'referencia', nullif(trim(p_datos ->> 'referencia'), ''), 'ciudad', nullif(trim(p_datos ->> 'ciudad'), ''),
    'departamento', nullif(trim(p_datos ->> 'departamento'), ''), 'horarios', nullif(trim(p_datos ->> 'horarios'), ''),
    'telefono', nullif(trim(p_datos ->> 'telefono'), ''),
    'mapa', case when coalesce(p_datos ->> 'mapa', '') ~* '^https?://' then left(p_datos ->> 'mapa', 500) end));
  if coalesce(v_d ->> 'direccion', '') = '' or coalesce(v_d ->> 'ciudad', '') = '' or coalesce(v_d ->> 'horarios', '') = '' then
    raise exception 'Completá dirección, ciudad y horarios para el retiro';
  end if;
  if p_peso_kg is null or p_peso_kg <= 0 or p_peso_kg > 100 then raise exception 'Indicá el peso aproximado'; end if;
  if exists (select 1 from unnest(v_fotos) a where a not like auth.uid()::text || '/%') then raise exception 'Archivo inválido'; end if;
  v_fecha := public.log_proximo_retiro(now());
  update public.envios set estado = 'solicitud_recibida', estado_desde = now(), paquete_listo_en = now(), retiro_programado_para = v_fecha,
    datos_retorno = v_d, cantidad_paquetes = greatest(1, coalesce(p_paquetes, 1)), peso_estimado_kg = p_peso_kg,
    fotos_embalaje = v_fotos, a_cotizar = p_peso_kg > public.ent_param('log_peso_max_kg', 5), actualizado_en = now()
  where id = e.id;
  perform public.envio_log(e.id, 'solicitud_recibida', 'estado', 'Devolución lista. Retiro para el ' || to_char(v_fecha, 'DD/MM/YYYY'), v_fotos);
  perform public.notificar_transportadora(e.transportadora_id, 'Nueva devolución ' || e.codigo,
    'Retiro en casa del comprador para el ' || to_char(v_fecha, 'DD/MM/YYYY') || '.', '/transportadora?q=' || e.codigo, e.pedido_id);
  return jsonb_build_object('codigo', e.codigo, 'retiro', v_fecha);
end;
$$;

-- El vendedor confirma que recibió la devolución → pedido cancelado, saldo anulado, reembolso pendiente
create or replace function public.devolucion_recibida(p_envio uuid, p_nota text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios;
  p public.pedidos;
begin
  select * into e from public.envios where id = p_envio and tipo = 'devolucion' for update;
  if e.id is null then raise exception 'Devolución no encontrada'; end if;
  select * into p from public.pedidos where id = e.pedido_id for update;
  if not (p.vendedor_id = auth.uid() or public.es_logistica()) then raise exception 'Solo el vendedor o Logística'; end if;
  if e.recibido_vendedor_en is not null then return; end if;
  if e.estado in ('preparando', 'solicitud_recibida', 'cancelado') then raise exception 'La devolución todavía no fue retirada'; end if;
  update public.envios set recibido_vendedor_en = now(), estado = 'entregado', entregado_en = coalesce(entregado_en, now()),
    estado_desde = case when estado = 'entregado' then estado_desde else now() end, actualizado_en = now()
  where id = e.id;
  perform public.envio_log(e.id, 'entregado', 'estado', 'El vendedor confirmó que recibió la devolución' || coalesce(': ' || nullif(trim(p_nota), ''), ''));

  -- La venta se anula: el saldo del vendedor no se paga y las prendas vuelven pausadas
  update public.pedidos set estado = 'cancelado' where id = p.id and estado <> 'cancelado';
  update public.movimientos set estado = 'anulado' where pedido_id = p.id and estado in ('retenido', 'disponible');
  perform set_config('app.sistema', 'si', true);
  update public.prendas set estado = 'pausada'
  where id in (select prenda_id from public.pedido_items where pedido_id = p.id) and estado in ('reservada', 'vendida');
  update public.entregas set estado = 'cancelada', motivo = 'Devolución recibida por el vendedor', actualizada_en = now() where pedido_id = p.id;

  if exists (select 1 from public.movimientos where pedido_id = p.id and estado not in ('anulado', 'retenido', 'disponible')) then
    perform public.notificar_equipo('Devolución de una venta ya liquidada',
      'El vendedor ya cobró esta venta: hay que recuperar el importe.', '/admin/tareas', p.id, true);
  end if;
  if e.reembolso_estado = 'pendiente' then
    perform public.notificar_equipo('Reembolso pendiente ' || e.codigo, 'Devolvé Gs. ' || e.reembolso_gs || ' al comprador.', '/admin/tareas', p.id, true);
  end if;
  perform public.notificar(public.ent_comprador(p.id), 'El vendedor recibió tu devolución',
    case when e.reembolso_estado = 'pendiente' then 'Te avisamos cuando hagamos el reembolso.' else 'Gracias por avisarnos.' end,
    '/cuenta/compras/' || p.compra_id, p.id, true);
end;
$$;

create or replace function public.marcar_reembolso(p_envio uuid, p_referencia text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios;
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
  if coalesce(trim(p_referencia), '') = '' then raise exception 'Anotá la referencia de la transferencia'; end if;
  update public.envios set reembolso_estado = 'hecho', reembolso_ref = trim(p_referencia), reembolsado_en = now(), actualizado_en = now()
  where id = p_envio and reembolso_estado = 'pendiente'
  returning * into e;
  if e.id is null then raise exception 'No hay reembolso pendiente'; end if;
  perform public.envio_log(e.id, e.estado, 'reembolso', 'Reembolso de Gs. ' || e.reembolso_gs || ' · ' || trim(p_referencia));
  perform public.notificar(public.ent_comprador(e.pedido_id), 'Te devolvimos tu dinero',
    'Transferimos Gs. ' || e.reembolso_gs || '. Referencia: ' || trim(p_referencia) || '.',
    '/cuenta/compras/' || (select compra_id from public.pedidos where id = e.pedido_id), e.pedido_id, true);
end;
$$;

-- Tarifa cotizada para paquetes de más de 5 kg
create or replace function public.cotizar_envio(p_envio uuid, p_tarifa_gs bigint, p_nota text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios;
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
  if p_tarifa_gs is null or p_tarifa_gs < 0 or p_tarifa_gs > 5000000 then raise exception 'Tarifa no válida'; end if;
  update public.envios set tarifa_gs = p_tarifa_gs, cotizado_en = now(), actualizado_en = now()
  where id = p_envio and a_cotizar returning * into e;
  if e.id is null then raise exception 'Este envío no está a cotizar'; end if;
  perform public.envio_log(e.id, e.estado, 'tarifa', 'Tarifa cotizada Gs. ' || p_tarifa_gs || coalesce(' · ' || nullif(trim(p_nota), ''), ''));
  -- Queda resuelta la diferencia de tarifa/peso si estaba abierta
  update public.incidencias set estado = 'resuelta', resolucion = 'Tarifa cotizada Gs. ' || p_tarifa_gs, resuelto_por = auth.uid(), resuelto_en = now(), actualizado_en = now()
  where pedido_id = e.pedido_id and tipo in ('diferencia_peso', 'diferencia_tarifa') and estado in ('abierta', 'en_gestion');
end;
$$;

-- Liberación automática (0037): no libera si hay una incidencia que suspende la liquidación
create or replace function public.ent_intentar_liberar(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.entregas;
  v_vendedor uuid;
begin
  select * into e from public.entregas where pedido_id = p_pedido for update;
  if e.pedido_id is null or e.estado <> 'revision' or e.acreditada_en is null then return false; end if;
  if not (e.respuesta = 'recibido' or e.revision_hasta <= now()) then return false; end if;
  if public.inc_suspende(p_pedido) then
    update public.entregas set motivo = 'Liquidación suspendida por una incidencia abierta', actualizada_en = now()
    where pedido_id = p_pedido and coalesce(motivo, '') <> 'Liquidación suspendida por una incidencia abierta';
    return false;
  end if;
  select vendedor_id into v_vendedor from public.pedidos where id = p_pedido;
  if not coalesce(public.ent_vendedor_seguro(v_vendedor), false) then
    update public.entregas set motivo = 'Vendedor suspendido: lo resuelve el admin', actualizada_en = now()
    where pedido_id = p_pedido and coalesce(motivo, '') <> 'Vendedor suspendido: lo resuelve el admin';
    return false;
  end if;
  perform public.ent_liberar(p_pedido, 'sistema',
    case when e.respuesta = 'recibido' then 'Conformidad del comprador' else 'Venció el plazo de revisión sin reclamos' end);
  return true;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 6) Estados de la transportadora: devoluciones e incidencias (reemplaza la versión de la 0039)
-- ─────────────────────────────────────────────────────────────
create or replace function public.tr_actualizar(p_envio uuid, p_estado text, p_nota text default null,
                                                p_evidencia text[] default '{}', p_origen text default 'panel')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios;
  p public.pedidos;
  v_ev text[] := coalesce(p_evidencia, '{}');
  v_guia_estado text;
  v_nombre text := public.envio_estado_nombre(p_estado);
  v_comprador uuid;
  v_incidencia boolean := p_estado in ('entrega_fallida', 'retrasado', 'extraviado', 'danado', 'devuelto');
  v_dev boolean := false;
  v_tipo_inc text := case p_estado when 'entrega_fallida' then 'entrega_fallida' when 'retrasado' then 'retraso'
                       when 'extraviado' then 'extravio' when 'danado' then 'danado' when 'devuelto' then 'devuelto' end;
  v_email boolean := p_estado in ('retirado', 'disponible_retiro', 'en_reparto', 'entregado', 'entrega_fallida', 'extraviado', 'danado', 'devuelto');
begin
  select * into e from public.envios where id = p_envio for update;
  if e.id is null then raise exception 'Envío no encontrado'; end if;
  if not (public.es_logistica() or (e.transportadora_id = public.tr_mia() and public.tr_puede('estado:' || p_estado))) then
    raise exception 'No tenés permiso para marcar "%"', v_nombre;
  end if;
  if p_estado in ('preparando', 'cancelado') or v_nombre = p_estado then raise exception 'Estado no válido'; end if;
  if e.estado = 'preparando' then raise exception 'El vendedor todavía no confirmó que el paquete está listo'; end if;
  if e.estado in ('entregado', 'devuelto', 'cancelado') then raise exception 'El envío ya está cerrado (%)', public.envio_estado_nombre(e.estado); end if;
  if exists (select 1 from unnest(v_ev) a where a not like auth.uid()::text || '/%') then raise exception 'Archivo inválido'; end if;

  -- Sin cambios: no se duplica (útil para importaciones repetidas)
  if e.estado = p_estado and coalesce(trim(p_nota), '') = '' and cardinality(v_ev) = 0 then
    return 'sin_cambios';
  end if;

  select * into p from public.pedidos where id = e.pedido_id for update;
  if p.estado = 'cancelado' and e.tipo = 'ida' then raise exception 'El pedido fue cancelado'; end if;
  v_dev := e.tipo = 'devolucion';

  if p_estado = 'entregado' then
    if cardinality(v_ev) = 0 then
      raise exception 'Para marcar entregado subí una foto o firma de la entrega, o cargá el código de 6 dígitos del comprador';
    end if;
  end if;

  update public.envios set estado = p_estado, estado_desde = case when estado = p_estado then estado_desde else now() end,
    retirado_en = case when p_estado = 'retirado' then coalesce(retirado_en, now()) else retirado_en end,
    entregado_en = case when p_estado = 'entregado' then now() else entregado_en end,
    actualizado_en = now()
  where id = e.id;
  perform public.envio_log(e.id, p_estado, 'estado', p_nota, v_ev, p_origen);

  -- Sincronizar el pedido y la etapa de guía que ve Logística
  v_guia_estado := case
    when p_estado = 'retirado' then 'admitida'
    when p_estado in ('en_agencia', 'en_transito') then 'en_transito'
    when p_estado in ('en_agencia_destino', 'disponible_retiro', 'en_reparto') then 'en_sucursal_destino'
    when p_estado = 'entregado' then 'entregada' end;
  if not v_dev and p_estado in ('retirado', 'en_agencia', 'en_transito', 'en_agencia_destino', 'disponible_retiro', 'en_reparto', 'entregado')
     and p.estado <> 'en_camino' and p.estado <> 'entregado' then
    update public.pedidos set estado = 'en_camino', despachado_en = coalesce(despachado_en, now()),
      guia = coalesce(guia, e.guia_transportadora, e.codigo)
    where id = p.id;
  end if;
  if v_guia_estado is not null and not v_dev then
    update public.pedidos set guia_estado = v_guia_estado where id = p.id and estado = 'en_camino';
  end if;

  -- Entregado: entra al circuito de confirmación de la 0037 con evidencia de la transportadora
  if p_estado = 'entregado' and p.estado <> 'entregado' and not v_dev then
    insert into public.entregas (pedido_id, estado, informada_en, informada_por, nota, archivos,
                                 evidencia_verificada, verificada_por, verificada_en, verificada_nota)
    values (p.id, 'informada', now(), auth.uid(), coalesce(nullif(trim(p_nota), ''), 'Entregado por la transportadora'), v_ev,
            true, auth.uid(), now(), 'Evidencia de la transportadora')
    on conflict (pedido_id) do update set
      archivos = entregas.archivos || excluded.archivos,
      evidencia_verificada = true, verificada_por = excluded.verificada_por, verificada_en = now(),
      verificada_nota = 'Evidencia de la transportadora', actualizada_en = now()
    where entregas.estado in ('informada', 'pendiente', 'escalada');
    perform public.ent_log(p.id, 'transportadora', 'entrega_informada', jsonb_build_object('envio', e.codigo, 'archivos', cardinality(v_ev)));
    if (select recordatorios from public.entregas where pedido_id = p.id) = 0 and public.ent_param('ent_aviso_1_min', 0) <= 0 then
      perform public.ent_recordar(p.id);
    end if;
  end if;

  -- Expediente de incidencia (se suma al abierto del mismo tipo)
  if v_tipo_inc is not null then
    perform set_config('app.inc_silencio', 'si', true);  -- comprador y vendedor ya reciben el aviso del estado
    perform public.inc_registrar(p.id, v_tipo_inc, coalesce(nullif(trim(p_nota), ''), v_nombre), v_ev, null,
      case when public.es_logistica() then 'logistica' else 'transportadora:' || coalesce(public.tr_subrol(), '') end);
    perform set_config('app.inc_silencio', 'no', true);
  end if;

  -- Avisos
  v_comprador := public.ent_comprador(p.id);
  if v_dev then
    if p_estado in ('retiro_programado', 'retirado') or v_incidencia then
      perform public.notificar(v_comprador, 'Tu devolución: ' || v_nombre, coalesce(nullif(trim(p_nota), ''), 'Código ' || e.codigo || '.'),
        '/cuenta/compras/' || p.compra_id, p.id, v_email);
    end if;
    if p_estado in ('retirado', 'entregado') or v_incidencia then
      perform public.notificar(p.vendedor_id, 'Devolución ' || e.codigo || ': ' || v_nombre,
        case when p_estado = 'entregado' then 'Confirmá desde la venta que recibiste las prendas.' else coalesce(nullif(trim(p_nota), ''), 'Seguila desde tu venta.') end,
        '/vender/ventas/' || p.id, p.id, p_estado = 'entregado');
    end if;
    return 'ok';
  end if;
  if p_estado <> 'entregado' then  -- el aviso de entrega lo manda ent_recordar con los 3 botones
    perform public.notificar(v_comprador, 'Tu envío: ' || v_nombre,
      case p_estado
        when 'disponible_retiro' then 'Ya podés retirar tu paquete en la sucursal. Llevá tu cédula.'
        when 'en_reparto' then 'Tu paquete sale hoy a reparto.'
        when 'entrega_fallida' then 'No pudimos entregar tu paquete. Te vamos a contactar para reprogramar.'
        when 'retrasado' then 'Tu envío viene con demora. Te avisamos cualquier novedad.'
        else 'Código ' || e.codigo || '.' end || coalesce(' ' || nullif(trim(p_nota), ''), ''),
      '/cuenta/compras/' || p.compra_id, p.id, v_email);
  end if;
  if p_estado in ('retirado', 'entregado') or v_incidencia then
    perform public.notificar(p.vendedor_id, 'Envío ' || e.codigo || ': ' || v_nombre,
      coalesce(nullif(trim(p_nota), ''), 'Seguilo desde tu venta.'), '/vender/ventas/' || p.id, p.id, v_incidencia);
  end if;
  return 'ok';
end;
$$;


create or replace function public.tr_paquete(p_envio uuid, p_peso_kg numeric, p_dimensiones text, p_paquetes int default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios;
  v_max numeric := public.ent_param('log_peso_max_kg', 5);
begin
  select * into e from public.envios where id = p_envio for update;
  if e.id is null then raise exception 'Envío no encontrado'; end if;
  if not (public.es_logistica() or (e.transportadora_id = public.tr_mia() and public.tr_puede('paquete'))) then
    raise exception 'No tenés permiso';
  end if;
  update public.envios set peso_confirmado_kg = p_peso_kg,
    dimensiones_confirmadas = nullif(trim(coalesce(p_dimensiones, '')), ''),
    cantidad_paquetes = coalesce(p_paquetes, cantidad_paquetes),
    a_cotizar = a_cotizar or coalesce(p_peso_kg, 0) > v_max,
    actualizado_en = now()
  where id = e.id;
  perform public.envio_log(e.id, e.estado, 'paquete',
    'Peso confirmado ' || coalesce(p_peso_kg::text, '—') || ' kg' || coalesce(' · ' || nullif(trim(p_dimensiones), ''), ''));
  if coalesce(p_peso_kg, 0) > v_max and not e.a_cotizar then
    perform public.inc_registrar(e.pedido_id, 'diferencia_peso',
      'La transportadora confirmó ' || p_peso_kg || ' kg (máximo de la tarifa: ' || v_max || ' kg). Envío ' || e.codigo || '.', '{}', null,
      case when public.es_logistica() then 'logistica' else 'transportadora:' || coalesce(public.tr_subrol(), '') end);
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 4) Bandeja de la transportadora con devoluciones e incidencias
--    En una devolución el remitente es el comprador y el destinatario, el vendedor.
-- ─────────────────────────────────────────────────────────────
create or replace function public.tr_envios(p_buscar text default null, p_estados text[] default null,
                                           p_desde date default null, p_hasta date default null,
                                           p_departamento text default null, p_ciudad text default null,
                                           p_sucursal text default null, p_modalidad text default null,
                                           p_transportadora text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tr text := case when public.es_logistica() then coalesce(p_transportadora, public.tr_mia(), 'multienvios') else public.tr_mia() end;
  v_q text := nullif(upper(trim(coalesce(p_buscar, ''))), '');
begin
  if v_tr is null or not (public.es_logistica() or public.tr_puede('ver')) then raise exception 'Solo transportadoras'; end if;
  return coalesce((
    select jsonb_agg(fila order by (fila ->> 'orden'))
    from (
      select jsonb_build_object(
        'orden', to_char(coalesce(e.retiro_programado_para, '2999-01-01'::date), 'YYYYMMDD') || to_char(e.estado_desde, 'YYYYMMDDHH24MISS'),
        'id', e.id, 'codigo', e.codigo, 'tipo', e.tipo, 'estado', e.estado, 'estado_desde', e.estado_desde,
        'modalidad', e.modalidad, 'guia', e.guia_transportadora, 'retiro_para', e.retiro_programado_para,
        'paquete_listo_en', e.paquete_listo_en, 'creado_en', e.creado_en, 'entregado_en', e.entregado_en,
        'pedido_numero', c.numero, 'pedido_id', p.id,
        'paquete', jsonb_build_object(
          'cantidad_paquetes', e.cantidad_paquetes, 'cantidad_prendas', e.cantidad_prendas, 'categoria', e.categoria,
          'peso_estimado_kg', e.peso_estimado_kg, 'peso_confirmado_kg', e.peso_confirmado_kg,
          'dimensiones_estimadas', e.dimensiones_estimadas, 'dimensiones_confirmadas', e.dimensiones_confirmadas,
          'valor_declarado_gs', e.valor_declarado_gs, 'tarifa_gs', e.tarifa_gs, 'a_cotizar', e.a_cotizar,
          'fotos', e.fotos_embalaje, 'observaciones', coalesce(e.observaciones, case when e.tipo = 'devolucion' then 'Devolución: ' || e.motivo_devolucion end)),
        'remitente', case when e.estado = 'preparando' then jsonb_build_object('ciudad', x.ciudad_rem, 'departamento', x.depto_rem)
                          when e.tipo = 'devolucion' then x.comp else x.vend end,
        'destinatario', case when e.estado = 'preparando' then jsonb_build_object('ciudad', x.ciudad_dest, 'departamento', x.depto_dest)
                             when e.tipo = 'devolucion' then x.vend else x.comp end,
        'incidencias', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'numero', i.numero, 'tipo', i.tipo, 'estado', i.estado,
                          'descripcion', i.descripcion, 'creado_en', i.creado_en) order by i.creado_en desc), '[]'::jsonb)
                        from public.incidencias i where i.pedido_id = p.id and i.estado in ('abierta', 'en_gestion')),
        'eventos', (select coalesce(jsonb_agg(jsonb_build_object('estado', ev.estado, 'tipo', ev.tipo, 'actor_rol', ev.actor_rol,
                      'origen', ev.origen, 'nota', ev.nota, 'evidencia', ev.evidencia, 'creado_en', ev.creado_en) order by ev.creado_en), '[]'::jsonb)
                    from public.envio_eventos ev where ev.envio_id = e.id)
      ) as fila
      from public.envios e
      join public.pedidos p on p.id = e.pedido_id
      join public.compras c on c.id = p.compra_id
      join public.vendedores v on v.perfil_id = p.vendedor_id
      left join public.vendedores_privado vp on vp.perfil_id = p.vendedor_id
      cross join lateral (
        select
          jsonb_build_object(
            'nombre', vp.nombre_completo, 'telefono', vp.whatsapp, 'ciudad', v.ciudad, 'departamento', v.departamento,
            'barrio', vp.barrio_retiro, 'direccion', vp.direccion_retiro, 'numero', vp.numero_retiro,
            'referencia', vp.referencia_retiro, 'lat', vp.lat_retiro, 'lng', vp.lng_retiro, 'mapa', vp.ubicacion_retiro,
            'horarios', vp.horarios_retiro, 'instrucciones', vp.instrucciones_retiro, 'agencia', vp.sucursal_despacho) as vend,
          case when e.tipo = 'devolucion' then e.datos_retorno || jsonb_build_object('ci', c.direccion ->> 'recibe_ci')
          else jsonb_build_object(
            'nombre', coalesce(nullif(c.direccion ->> 'recibe_nombre', ''), c.nombre_contacto),
            'ci', c.direccion ->> 'recibe_ci',
            'telefono', coalesce(nullif(c.direccion ->> 'recibe_telefono', ''), c.telefono),
            'ciudad', c.direccion ->> 'ciudad', 'departamento', c.direccion ->> 'departamento',
            'barrio', c.direccion ->> 'barrio', 'direccion', c.direccion ->> 'calle', 'referencia', c.direccion ->> 'referencia',
            'mapa', c.direccion ->> 'ubicacion', 'horarios', p.horario_comprador,
            'sucursal', c.direccion ->> 'sucursal', 'sucursal_id', e.sucursal_destino_id,
            'sucursal_direccion', c.direccion ->> 'sucursal_direccion') end as comp,
          case when e.tipo = 'devolucion' then c.direccion ->> 'ciudad' else v.ciudad end as ciudad_rem,
          case when e.tipo = 'devolucion' then c.direccion ->> 'departamento' else v.departamento end as depto_rem,
          case when e.tipo = 'devolucion' then v.ciudad else c.direccion ->> 'ciudad' end as ciudad_dest,
          case when e.tipo = 'devolucion' then v.departamento else c.direccion ->> 'departamento' end as depto_dest
      ) x
      where e.transportadora_id = v_tr
        and (p_estados is null or e.estado = any (p_estados))
        and (v_q is null or e.codigo = v_q or e.guia_transportadora = v_q or c.numero::text = v_q
             or upper(coalesce(c.direccion ->> 'recibe_nombre', c.nombre_contacto)) like '%' || v_q || '%')
        and (p_desde is null or (coalesce(e.retiro_programado_para, e.creado_en::date)) >= p_desde)
        and (p_hasta is null or (coalesce(e.retiro_programado_para, e.creado_en::date)) <= p_hasta)
        and (p_departamento is null or c.direccion ->> 'departamento' = p_departamento or v.departamento = p_departamento)
        and (p_ciudad is null or c.direccion ->> 'ciudad' ilike p_ciudad or v.ciudad ilike p_ciudad)
        and (p_sucursal is null or e.sucursal_destino_id = p_sucursal)
        and (p_modalidad is null or e.modalidad = p_modalidad)
      order by e.estado_desde desc
      limit 500
    ) t
  ), '[]'::jsonb);
end;
$$;

-- Etiqueta: en una devolución también la descarga el comprador, y remitente/destinatario se invierten
create or replace function public.envio_etiqueta(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  e public.envios;
  p public.pedidos;
  c public.compras;
  v public.vendedores;
  vp public.vendedores_privado;
  v_vend jsonb;
  v_comp jsonb;
  v_dev boolean;
begin
  select * into e from public.envios where codigo = upper(trim(p_codigo));
  if e.id is null then raise exception 'Envío no encontrado'; end if;
  v_dev := e.tipo = 'devolucion';
  select * into p from public.pedidos where id = e.pedido_id;
  select * into c from public.compras where id = p.compra_id;
  if not (public.es_logistica() or (not v_dev and p.vendedor_id = auth.uid()) or (v_dev and c.comprador_id = auth.uid())
          or (e.transportadora_id = public.tr_mia() and e.estado <> 'preparando')) then
    raise exception 'No tenés acceso a esta etiqueta';
  end if;
  select * into v from public.vendedores where perfil_id = p.vendedor_id;
  select * into vp from public.vendedores_privado where perfil_id = p.vendedor_id;
  v_vend := jsonb_build_object('nombre', coalesce(vp.nombre_completo, v.alias), 'telefono', vp.whatsapp,
      'direccion', trim(concat_ws(' ', vp.direccion_retiro, nullif(vp.numero_retiro, ''))), 'barrio', vp.barrio_retiro,
      'ciudad', v.ciudad, 'departamento', v.departamento);
  v_comp := case when v_dev then e.datos_retorno else jsonb_build_object(
      'nombre', coalesce(nullif(c.direccion ->> 'recibe_nombre', ''), c.nombre_contacto),
      'ci', c.direccion ->> 'recibe_ci',
      'telefono', coalesce(nullif(c.direccion ->> 'recibe_telefono', ''), c.telefono),
      'direccion', c.direccion ->> 'calle', 'barrio', c.direccion ->> 'barrio', 'referencia', c.direccion ->> 'referencia',
      'ciudad', c.direccion ->> 'ciudad', 'departamento', c.direccion ->> 'departamento',
      'sucursal', c.direccion ->> 'sucursal', 'sucursal_direccion', c.direccion ->> 'sucursal_direccion') end;
  return jsonb_build_object(
    'codigo', e.codigo, 'tipo', e.tipo, 'guia', e.guia_transportadora, 'modalidad', e.modalidad, 'estado', e.estado,
    'transportadora', (select nombre from public.transportadoras where id = e.transportadora_id),
    'pedido_numero', c.numero, 'paquetes', e.cantidad_paquetes, 'prendas', e.cantidad_prendas,
    'peso', coalesce(e.peso_confirmado_kg, e.peso_estimado_kg), 'retiro_para', e.retiro_programado_para,
    'remitente', case when v_dev then v_comp else v_vend end,
    'destinatario', case when v_dev then v_vend else v_comp end
  );
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 5) Bandeja de tareas del admin: solo lo excepcional
-- ─────────────────────────────────────────────────────────────
create or replace function public.tareas_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_hoy date := (now() at time zone 'America/Asuncion')::date;
begin
  if not public.es_logistica() then raise exception 'Solo Logística o el admin'; end if;
  return jsonb_build_object(
    'incidencias', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'numero', i.numero, 'tipo', i.tipo, 'estado', i.estado, 'descripcion', i.descripcion,
        'monto_afectado_gs', i.monto_afectado_gs, 'suspende', i.suspende_liquidacion, 'origen', i.origen,
        'creado_en', i.creado_en, 'actualizado_en', i.actualizado_en, 'pedido_id', i.pedido_id, 'compra_numero', c.numero,
        'vendedor', v.alias, 'envio', e.codigo,
        'eventos', (select coalesce(jsonb_agg(jsonb_build_object('actor_rol', ev.actor_rol, 'texto', ev.texto, 'evidencias', ev.evidencias,
                      'creado_en', ev.creado_en) order by ev.creado_en), '[]'::jsonb) from public.incidencia_eventos ev where ev.incidencia_id = i.id)
      ) order by i.suspende_liquidacion desc, i.creado_en), '[]'::jsonb)
      from public.incidencias i join public.pedidos p on p.id = i.pedido_id join public.compras c on c.id = p.compra_id
      join public.vendedores v on v.perfil_id = p.vendedor_id left join public.envios e on e.id = i.envio_id
      where i.estado in ('abierta', 'en_gestion')),
    'entregas', (select coalesce(jsonb_agg(jsonb_build_object('pedido_id', en.pedido_id, 'estado', en.estado, 'motivo', en.motivo,
        'informada_en', en.informada_en, 'escalada_en', en.escalada_en, 'compra_numero', c.numero, 'vendedor', v.alias) order by en.informada_en), '[]'::jsonb)
      from public.entregas en join public.pedidos p on p.id = en.pedido_id join public.compras c on c.id = p.compra_id
      join public.vendedores v on v.perfil_id = p.vendedor_id
      where en.estado in ('escalada', 'reclamo', 'pendiente')),
    'cotizar', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'codigo', e.codigo, 'tipo', e.tipo, 'peso_estimado_kg', e.peso_estimado_kg,
        'peso_confirmado_kg', e.peso_confirmado_kg, 'tarifa_gs', e.tarifa_gs, 'compra_numero', c.numero, 'estado', e.estado) order by e.creado_en), '[]'::jsonb)
      from public.envios e join public.pedidos p on p.id = e.pedido_id join public.compras c on c.id = p.compra_id
      where e.a_cotizar and e.cotizado_en is null and e.estado <> 'cancelado'),
    'reembolsos', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'codigo', e.codigo, 'reembolso_gs', e.reembolso_gs,
        'recibido', e.recibido_vendedor_en, 'estado', e.estado, 'compra_numero', c.numero, 'comprador', c.nombre_contacto,
        'telefono', c.telefono, 'costo_a_cargo', e.costo_a_cargo, 'motivo', e.motivo_devolucion) order by e.creado_en), '[]'::jsonb)
      from public.envios e join public.pedidos p on p.id = e.pedido_id join public.compras c on c.id = p.compra_id
      where e.tipo = 'devolucion' and e.reembolso_estado = 'pendiente'),
    'atrasados', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'codigo', e.codigo, 'estado', e.estado,
        'retiro_para', e.retiro_programado_para, 'compra_numero', c.numero) order by e.retiro_programado_para), '[]'::jsonb)
      from public.envios e join public.pedidos p on p.id = e.pedido_id join public.compras c on c.id = p.compra_id
      where e.retiro_programado_para < v_hoy and e.estado in ('solicitud_recibida', 'retiro_programado', 'retiro_iniciado')),
    'sin_preparar', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'codigo', e.codigo, 'tipo', e.tipo, 'desde', e.creado_en,
        'compra_numero', c.numero, 'vendedor', v.alias) order by e.creado_en), '[]'::jsonb)
      from public.envios e join public.pedidos p on p.id = e.pedido_id join public.compras c on c.id = p.compra_id
      join public.vendedores v on v.perfil_id = p.vendedor_id
      where e.estado = 'preparando' and e.creado_en < now() - interval '48 hours'),
    'pagos', (select count(*) from public.compras where estado_pago = 'en_revision')
  );
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
revoke execute on function public.inc_registrar(uuid, text, text, text[], bigint, text) from public, anon, authenticated;
revoke execute on function public.inc_participa(uuid) from public, anon;
revoke execute on function public.inc_suspende(uuid) from public, anon;
grant execute on function public.inc_participa(uuid) to authenticated;
grant execute on function public.inc_suspende(uuid) to authenticated;
revoke execute on function public.reportar_incidencia(uuid, text, text, text[], bigint) from public, anon;
revoke execute on function public.comentar_incidencia(uuid, text, text[]) from public, anon;
revoke execute on function public.resolver_incidencia(uuid, text, text, bigint) from public, anon;
revoke execute on function public.tr_reprogramar(uuid, date, text) from public, anon;
revoke execute on function public.crear_devolucion(uuid, text, text, bigint) from public, anon;
revoke execute on function public.devolucion_lista(uuid, jsonb, int, numeric, text[]) from public, anon;
revoke execute on function public.devolucion_recibida(uuid, text) from public, anon;
revoke execute on function public.marcar_reembolso(uuid, text) from public, anon;
revoke execute on function public.cotizar_envio(uuid, bigint, text) from public, anon;
revoke execute on function public.tareas_admin() from public, anon;
grant execute on function public.reportar_incidencia(uuid, text, text, text[], bigint) to authenticated;
grant execute on function public.comentar_incidencia(uuid, text, text[]) to authenticated;
grant execute on function public.resolver_incidencia(uuid, text, text, bigint) to authenticated;
grant execute on function public.tr_reprogramar(uuid, date, text) to authenticated;
grant execute on function public.crear_devolucion(uuid, text, text, bigint) to authenticated;
grant execute on function public.devolucion_lista(uuid, jsonb, int, numeric, text[]) to authenticated;
grant execute on function public.devolucion_recibida(uuid, text) to authenticated;
grant execute on function public.marcar_reembolso(uuid, text) to authenticated;
grant execute on function public.cotizar_envio(uuid, bigint, text) to authenticated;
grant execute on function public.tareas_admin() to authenticated;
