-- 0059 · Pasamanos Envíos · Tanda 2: solicitudes de envío, cotización, pago por transferencia y seguimiento
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0058 (comercios, parámetros pe_*) y 0042 (km_entre).
--
-- Decisiones de Riccardo (2026-12-13):
-- * Distancia por calle con OpenRouteService (la calcula el servidor; sin clave, se estima y queda marcada).
-- * Tarifas por tramo Gs 12.000 a 30.000 hasta 40 km, contribución objetivo Gs 5.000; todo editable.
-- * En el piloto paga solo el comercio, por transferencia, antes de que el envío entre a una ruta.
--   El pago se acredita cuando el admin lo ve en el banco (no alcanza con la captura).
-- * Solo categoría Estándar y tope de valor sin seguro (0058). Todo en modo prueba.
-- Las rutas, los conductores y la entrega llegan en las tandas 3 y 4.

select set_config('app.sistema', 'si', false);

insert into public.ajustes (clave, valor) values
  ('pe_contribucion_obj_gs', 5000),   -- contribución objetivo de Pasamanos por paquete estándar
  ('pe_peso_max_kg', 20),             -- peso máximo por paquete
  ('pe_volumen_max_l', 80),           -- volumen máximo por paquete (largo × ancho × alto / 1000)
  ('pe_cotizacion_horas', 48),        -- validez de la cotización antes de generar el pago
  ('pe_pago_horas', 48),              -- plazo para transferir una vez generada la referencia
  ('pe_factor_estimado', 1.35)        -- sin OpenRouteService: línea recta × este factor
on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Tarifas por tramo de distancia (por calle)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.tarifas_pe (
  hasta_km numeric primary key check (hasta_km > 0),
  precio_gs bigint not null check (precio_gs >= 0)
);
insert into public.tarifas_pe (hasta_km, precio_gs) values
  (5, 12000), (10, 15000), (15, 18000), (20, 20000), (30, 25000), (40, 30000)
on conflict (hasta_km) do nothing;

-- Categorías de transporte (solo las habilitadas se pueden enviar)
create table if not exists public.categorias_pe (
  id text primary key,
  nombre text not null,
  clase text not null check (clase in ('estandar', 'especial', 'alto_valor', 'restringido', 'prohibido')),
  habilitada boolean not null default false,
  orden int not null default 0,
  ejemplos text not null default ''
);
insert into public.categorias_pe (id, nombre, clase, habilitada, orden, ejemplos) values
  ('ropa', 'Ropa', 'estandar', true, 1, ''),
  ('calzado', 'Calzado', 'estandar', true, 2, ''),
  ('accesorios', 'Accesorios', 'estandar', true, 3, 'Carteras, cintos, gorras, bijouterie'),
  ('cosmetica', 'Cosmética y perfumería', 'estandar', true, 4, 'Bien cerrados, sin aerosoles'),
  ('hogar', 'Hogar y decoración (no frágil)', 'estandar', true, 5, ''),
  ('libreria', 'Librería y papelería', 'estandar', true, 6, ''),
  ('juguetes', 'Juguetes', 'estandar', true, 7, ''),
  ('otros', 'Otros de bajo riesgo', 'estandar', true, 8, ''),
  ('fragil', 'Frágil (vidrio, cerámica)', 'especial', false, 20, 'Requiere embalaje y manipulación especial'),
  ('alimentos', 'Alimentos', 'especial', false, 21, 'Requiere condiciones de conservación'),
  ('celulares', 'Celulares y electrónica', 'alto_valor', false, 30, 'Hasta tener cobertura expresa'),
  ('joyas', 'Joyas y relojes', 'alto_valor', false, 31, 'Hasta tener cobertura expresa'),
  ('medicamentos', 'Medicamentos', 'restringido', false, 40, 'Según normativa'),
  ('bebidas', 'Bebidas alcohólicas', 'restringido', false, 41, 'Según normativa'),
  ('prohibidos', 'Prohibidos', 'prohibido', false, 99, 'Armas, dinero en efectivo, sustancias prohibidas, productos ilegales')
on conflict (id) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Pagos por transferencia (uno puede cubrir varios envíos)
-- ─────────────────────────────────────────────────────────────
create sequence if not exists public.pagos_pe_seq;

create table if not exists public.pagos_pe (
  id uuid primary key default gen_random_uuid(),
  referencia text not null unique default ('PE-' || lpad(nextval('public.pagos_pe_seq')::text, 6, '0')),
  comercio_id uuid not null references public.comercios_logisticos (id) on delete restrict,
  monto_gs bigint not null check (monto_gs > 0),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'comprobante_recibido', 'acreditado', 'rechazado', 'anulado')),
  vence_en timestamptz not null,
  comprobante_path text,
  comprobante_en timestamptz,
  referencia_banco text,          -- número de operación que el admin vio en el extracto
  acreditado_en timestamptz,
  acreditado_por uuid references public.perfiles (id) on delete set null,
  motivo text,
  prueba boolean not null default true,
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists pagos_pe_comercio_idx on public.pagos_pe (comercio_id);
create unique index if not exists pagos_pe_ref_banco_uidx on public.pagos_pe (referencia_banco) where referencia_banco is not null;

-- ─────────────────────────────────────────────────────────────
-- Envíos de Pasamanos Envíos (PE000001)
-- ─────────────────────────────────────────────────────────────
create sequence if not exists public.envios_pe_seq;

create table if not exists public.envios_pe (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default ('PE' || lpad(nextval('public.envios_pe_seq')::text, 6, '0')),
  comercio_id uuid not null references public.comercios_logisticos (id) on delete restrict,
  sucursal_id uuid references public.comercio_sucursales (id) on delete set null,
  pedido_externo text not null default '',
  -- retiro
  retiro_direccion text not null,
  retiro_lat numeric not null,
  retiro_lng numeric not null,
  retiro_fecha date not null,
  retiro_desde time,
  retiro_hasta time,
  -- destinatario
  dest_nombre text not null,
  dest_telefono text not null,
  dest_direccion text not null default '',
  dest_ciudad text not null default '',
  dest_referencia text not null default '',
  dest_lat numeric,
  dest_lng numeric,
  dest_ubicacion_confirmada boolean not null default false,
  dest_disponibilidad text not null default '',
  entrega_desde time,
  entrega_hasta time,
  -- contenido
  categoria text not null references public.categorias_pe (id),
  contenido text not null,
  cantidad int not null default 1 check (cantidad between 1 and 500),
  valor_declarado_gs bigint not null check (valor_declarado_gs >= 0),
  peso_kg numeric not null check (peso_kg > 0),
  largo_cm numeric not null check (largo_cm > 0),
  ancho_cm numeric not null check (ancho_cm > 0),
  alto_cm numeric not null check (alto_cm > 0),
  fragil boolean not null default false,
  precinto text not null default '',
  fotos text[] not null default '{}',
  respaldo_valor text[] not null default '{}',
  paga text not null default 'comercio' check (paga in ('comercio', 'destinatario')),
  declaracion_version text not null,
  declarado_en timestamptz not null default now(),
  declarado_por uuid references public.perfiles (id) on delete set null,
  -- cotización (no cambia después de generar el pago)
  distancia_km numeric,
  duracion_min numeric,
  distancia_fuente text check (distancia_fuente in ('ors', 'estimada')),
  tarifa_gs bigint,
  contribucion_obj_gs bigint,
  cotizado_en timestamptz,
  -- estado
  estado text not null default 'cotizado' check (estado in (
    'sin_ubicacion', 'cotizado', 'pago_pendiente', 'pagado',
    'en_ruta', 'retirado', 'entregado', 'entrega_fallida', 'devuelto',
    'cancelado', 'reembolso_pendiente', 'reembolsado')),
  estado_desde timestamptz not null default now(),
  pago_id uuid references public.pagos_pe (id) on delete set null,
  reembolso_ref text,
  motivo_cancelacion text,
  token text not null unique default encode(gen_random_bytes(18), 'hex'),
  token_vence timestamptz,
  prueba boolean not null default true,
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists envios_pe_comercio_idx on public.envios_pe (comercio_id, creado_en desc);
create index if not exists envios_pe_estado_idx on public.envios_pe (estado);
create index if not exists envios_pe_pago_idx on public.envios_pe (pago_id);
create unique index if not exists envios_pe_pedido_ext_uidx on public.envios_pe (comercio_id, pedido_externo)
  where pedido_externo <> '' and estado not in ('cancelado', 'reembolsado');

-- Código de recepción del destinatario (el conductor nunca lo ve)
create table if not exists public.envio_pe_codigos (
  envio_id uuid primary key references public.envios_pe (id) on delete cascade,
  codigo text not null,
  creado_en timestamptz not null default now()
);

-- Historial (cadena de custodia): solo se agregan filas, nunca se cambian
create table if not exists public.envio_pe_eventos (
  id bigint generated always as identity primary key,
  envio_id uuid not null references public.envios_pe (id) on delete cascade,
  estado text,
  tipo text not null,
  nota text,
  publico boolean not null default true,     -- se muestra en el seguimiento del destinatario
  actor text not null default 'sistema',     -- comercio, destinatario, admin, conductor, sistema
  perfil_id uuid references public.perfiles (id) on delete set null,
  lat numeric,
  lng numeric,
  evidencia text[] not null default '{}',
  creado_en timestamptz not null default now()
);
create index if not exists envio_pe_eventos_envio_idx on public.envio_pe_eventos (envio_id, id);

create or replace function public.envio_pe_eventos_inmutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'El historial de envíos no se puede modificar';
end;
$$;
drop trigger if exists envio_pe_eventos_inmutable on public.envio_pe_eventos;
create trigger envio_pe_eventos_inmutable before update or delete on public.envio_pe_eventos
  for each row execute function public.envio_pe_eventos_inmutable();

-- ─────────────────────────────────────────────────────────────
-- Seguridad
-- ─────────────────────────────────────────────────────────────
alter table public.tarifas_pe enable row level security;
alter table public.categorias_pe enable row level security;
alter table public.pagos_pe enable row level security;
alter table public.envios_pe enable row level security;
alter table public.envio_pe_codigos enable row level security;
alter table public.envio_pe_eventos enable row level security;

drop policy if exists tarifas_pe_leer on public.tarifas_pe;
create policy tarifas_pe_leer on public.tarifas_pe for select using (true);
drop policy if exists categorias_pe_leer on public.categorias_pe;
create policy categorias_pe_leer on public.categorias_pe for select using (true);

create or replace function public.pe_mi_comercio()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.comercios_logisticos where perfil_id = auth.uid();
$$;

drop policy if exists pagos_pe_ver on public.pagos_pe;
create policy pagos_pe_ver on public.pagos_pe for select
  using (comercio_id = public.pe_mi_comercio() or public.es_admin() or public.es_logistica());
drop policy if exists envios_pe_ver on public.envios_pe;
create policy envios_pe_ver on public.envios_pe for select
  using (comercio_id = public.pe_mi_comercio() or public.es_admin() or public.es_logistica());
drop policy if exists envio_pe_eventos_ver on public.envio_pe_eventos;
create policy envio_pe_eventos_ver on public.envio_pe_eventos for select
  using (public.es_admin() or public.es_logistica()
         or exists (select 1 from public.envios_pe e where e.id = envio_id and e.comercio_id = public.pe_mi_comercio()));
-- envio_pe_codigos: sin políticas (nadie lo lee directo; solo el seguimiento por enlace)

grant select on public.tarifas_pe, public.categorias_pe to anon, authenticated;
grant select on public.pagos_pe, public.envios_pe, public.envio_pe_eventos to authenticated;

-- Comprobantes de pago de envíos: bucket privado "comprobantes", carpeta del usuario (ya existe, 0003)

-- ─────────────────────────────────────────────────────────────
-- Utilidades
-- ─────────────────────────────────────────────────────────────
-- Guaraníes con punto de miles (150.000)
create or replace function public.pe_gs(p numeric)
returns text
language sql
immutable
as $$
  select replace(to_char(coalesce(p, 0), 'FM999G999G999G999'), ',', '.');
$$;

create or replace function public.pe_estado_nombre(p text)
returns text
language sql
immutable
as $$
  select case p
    when 'sin_ubicacion' then 'Esperando la ubicación del destinatario'
    when 'cotizado' then 'Cotizado'
    when 'pago_pendiente' then 'Pago pendiente'
    when 'pagado' then 'Pagado, organizando la ruta'
    when 'en_ruta' then 'Asignado a una ruta'
    when 'retirado' then 'Retirado del comercio'
    when 'entregado' then 'Entregado'
    when 'entrega_fallida' then 'No se pudo entregar'
    when 'devuelto' then 'Devuelto al comercio'
    when 'cancelado' then 'Cancelado'
    when 'reembolso_pendiente' then 'Cancelado, reembolso pendiente'
    when 'reembolsado' then 'Cancelado y reembolsado'
    else p end;
$$;

create or replace function public.pe_log(p_envio uuid, p_estado text, p_tipo text, p_nota text, p_actor text,
                                         p_publico boolean default true, p_lat numeric default null, p_lng numeric default null,
                                         p_evidencia text[] default '{}')
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.envio_pe_eventos (envio_id, estado, tipo, nota, publico, actor, perfil_id, lat, lng, evidencia)
  values (p_envio, p_estado, p_tipo, p_nota, p_publico, p_actor, auth.uid(), p_lat, p_lng, coalesce(p_evidencia, '{}'));
$$;

create or replace function public.pe_cambiar_estado(p_envio uuid, p_estado text, p_nota text, p_actor text, p_publico boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.envios_pe set estado = p_estado, estado_desde = now(), actualizado_en = now(),
    token_vence = case when p_estado in ('entregado', 'devuelto', 'cancelado', 'reembolsado') then now() + interval '30 days' else token_vence end
  where id = p_envio;
  perform public.pe_log(p_envio, p_estado, 'estado', coalesce(p_nota, public.pe_estado_nombre(p_estado)), p_actor, p_publico);
end;
$$;

-- Precio del tramo (null = fuera de cobertura)
create or replace function public.pe_precio_tramo(p_km numeric)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select precio_gs from public.tarifas_pe where hasta_km >= p_km order by hasta_km limit 1;
$$;

-- Controla la distancia que calculó el servidor: no puede ser menor que la línea recta ni absurda
create or replace function public.pe_validar_distancia(p_lat1 numeric, p_lng1 numeric, p_lat2 numeric, p_lng2 numeric, p_km numeric)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_recta numeric := public.km_entre(p_lat1, p_lng1, p_lat2, p_lng2);
  v_radio numeric := public.pe_param('pe_radio_km', 40);
begin
  if p_km is null or p_km < 0 then raise exception 'No pudimos calcular la distancia'; end if;
  if p_km + 0.05 < v_recta or p_km > v_recta * 4 + 3 then raise exception 'La distancia calculada no es válida: volvé a cotizar'; end if;
  if p_km > v_radio then raise exception 'El destino está a % km por calle: el máximo es % km', round(p_km, 1), v_radio; end if;
end;
$$;

-- Cotiza un envío con la distancia que calculó el servidor (OpenRouteService o estimada)
create or replace function public.pe_aplicar_cotizacion(p_envio uuid, p_km numeric, p_min numeric, p_fuente text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_pe;
  v_precio bigint;
begin
  select * into e from public.envios_pe where id = p_envio for update;
  if e.dest_lat is null then raise exception 'Falta la ubicación del destinatario'; end if;
  if p_fuente not in ('ors', 'estimada') then raise exception 'Fuente no válida'; end if;
  perform public.pe_validar_distancia(e.retiro_lat, e.retiro_lng, e.dest_lat, e.dest_lng, p_km);
  v_precio := public.pe_precio_tramo(p_km);
  if v_precio is null then raise exception 'Sin tarifa para % km', round(p_km, 1); end if;
  update public.envios_pe set distancia_km = round(p_km, 2), duracion_min = round(p_min, 1), distancia_fuente = p_fuente,
    tarifa_gs = v_precio, contribucion_obj_gs = public.pe_param('pe_contribucion_obj_gs', 5000)::bigint,
    cotizado_en = now(), actualizado_en = now()
  where id = p_envio;
  if e.estado = 'sin_ubicacion' then
    perform public.pe_cambiar_estado(p_envio, 'cotizado', 'Cotizado: ' || public.pe_gs(v_precio) || ' Gs', 'sistema', false);
  else
    perform public.pe_log(p_envio, e.estado, 'cotizacion', 'Cotizado: ' || public.pe_gs(v_precio) || ' Gs por ' || round(p_km, 1) || ' km', 'sistema', false);
  end if;
  return v_precio;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Crear envío (el comercio aprobado). Devuelve id.
-- p: pedido_externo, sucursal_id, retiro_fecha, retiro_desde, retiro_hasta, dest_*, entrega_desde/hasta,
--    categoria, contenido, cantidad, valor_declarado_gs, peso_kg, largo_cm, ancho_cm, alto_cm, fragil, precinto,
--    fotos[], respaldo_valor[], declaracion_version, acepta_declaracion (true)
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_crear_envio(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.comercios_logisticos;
  s public.comercio_sucursales;
  v_id uuid;
  v_cat public.categorias_pe;
  v_valor bigint := coalesce(public.pe_num(p, 'valor_declarado_gs'), -1)::bigint;
  v_peso numeric := public.pe_num(p, 'peso_kg');
  v_l numeric := public.pe_num(p, 'largo_cm');
  v_a numeric := public.pe_num(p, 'ancho_cm');
  v_h numeric := public.pe_num(p, 'alto_cm');
  v_lat numeric := public.pe_num(p, 'dest_lat');
  v_lng numeric := public.pe_num(p, 'dest_lng');
  v_fecha date := nullif(p ->> 'retiro_fecha', '')::date;
  v_tel text := regexp_replace(public.pe_txt(p, 'dest_telefono', 30), '[^0-9+]', '', 'g');
  v_rl numeric;
  v_rg numeric;
  v_rdir text;
  a text;
begin
  select * into c from public.comercios_logisticos where perfil_id = auth.uid();
  if not found then raise exception 'Registrá tu comercio primero'; end if;
  if c.estado <> 'aprobado' then raise exception 'Tu comercio todavía no está aprobado'; end if;
  if coalesce((p ->> 'acepta_declaracion')::boolean, false) is not true then
    raise exception 'Tenés que aceptar la declaración de contenido';
  end if;
  if public.pe_txt(p, 'dest_nombre') = '' or length(v_tel) < 8 then raise exception 'Completá nombre y celular del destinatario'; end if;
  if public.pe_txt(p, 'contenido') = '' then raise exception 'Describí qué contiene el paquete'; end if;
  select * into v_cat from public.categorias_pe where id = p ->> 'categoria';
  if not found then raise exception 'Elegí la categoría'; end if;
  if not v_cat.habilitada then raise exception 'Por ahora no transportamos "%"', v_cat.nombre; end if;
  if v_valor < 0 then raise exception 'Indicá el valor real de la mercadería'; end if;
  if v_valor > public.pe_param('pe_tope_paquete_gs', 200000) then
    raise exception 'Por ahora el valor máximo por paquete es Gs %', public.pe_gs(public.pe_param('pe_tope_paquete_gs', 200000));
  end if;
  if v_peso is null or v_peso <= 0 or v_l is null or v_a is null or v_h is null or v_l <= 0 or v_a <= 0 or v_h <= 0 then
    raise exception 'Completá peso y medidas del paquete';
  end if;
  if v_peso > public.pe_param('pe_peso_max_kg', 20) then raise exception 'El peso máximo por paquete es % kg', public.pe_param('pe_peso_max_kg', 20); end if;
  if v_l * v_a * v_h / 1000 > public.pe_param('pe_volumen_max_l', 80) then
    raise exception 'El paquete es muy grande: máximo % litros (largo × ancho × alto ÷ 1000)', public.pe_param('pe_volumen_max_l', 80);
  end if;
  if v_fecha is null or v_fecha < current_date then raise exception 'Elegí la fecha de retiro'; end if;
  if (v_lat is null) <> (v_lng is null) or (v_lat is not null and not public.pe_coord_ok(v_lat, v_lng)) then
    raise exception 'La ubicación del destinatario no es válida';
  end if;
  foreach a in array public.pe_lista(p, 'fotos') || public.pe_lista(p, 'respaldo_valor') loop
    if split_part(a, '/', 1) <> auth.uid()::text then raise exception 'Archivo no válido'; end if;
  end loop;

  -- punto de retiro: sucursal elegida o el comercio
  if nullif(p ->> 'sucursal_id', '') is not null then
    select * into s from public.comercio_sucursales where id = (p ->> 'sucursal_id')::uuid and comercio_id = c.id and activo;
    if not found then raise exception 'Sucursal no encontrada'; end if;
    v_rl := s.lat; v_rg := s.lng; v_rdir := s.direccion || ', ' || s.ciudad;
  else
    v_rl := c.lat; v_rg := c.lng; v_rdir := c.direccion || ', ' || c.ciudad;
  end if;
  if v_rl is null then raise exception 'Falta la ubicación del punto de retiro'; end if;

  insert into public.envios_pe (comercio_id, sucursal_id, pedido_externo, retiro_direccion, retiro_lat, retiro_lng, retiro_fecha,
    retiro_desde, retiro_hasta, dest_nombre, dest_telefono, dest_direccion, dest_ciudad, dest_referencia, dest_lat, dest_lng,
    entrega_desde, entrega_hasta, categoria, contenido, cantidad, valor_declarado_gs, peso_kg, largo_cm, ancho_cm, alto_cm,
    fragil, precinto, fotos, respaldo_valor, declaracion_version, declarado_por, estado, prueba, creado_por)
  values (c.id, s.id, public.pe_txt(p, 'pedido_externo', 40), v_rdir, v_rl, v_rg, v_fecha,
    nullif(p ->> 'retiro_desde', '')::time, nullif(p ->> 'retiro_hasta', '')::time,
    public.pe_txt(p, 'dest_nombre', 120), v_tel, public.pe_txt(p, 'dest_direccion'), public.pe_txt(p, 'dest_ciudad', 60),
    public.pe_txt(p, 'dest_referencia'), v_lat, v_lng,
    nullif(p ->> 'entrega_desde', '')::time, nullif(p ->> 'entrega_hasta', '')::time,
    v_cat.id, public.pe_txt(p, 'contenido', 300), greatest(1, coalesce(public.pe_num(p, 'cantidad'), 1))::int, v_valor,
    v_peso, v_l, v_a, v_h, coalesce((p ->> 'fragil')::boolean, false), public.pe_txt(p, 'precinto', 40),
    public.pe_lista(p, 'fotos'), public.pe_lista(p, 'respaldo_valor'), public.pe_txt(p, 'declaracion_version', 20), auth.uid(),
    case when v_lat is null then 'sin_ubicacion' else 'cotizado' end,
    public.pe_param('pe_modo_prueba', 1) = 1, auth.uid())
  returning id into v_id;

  insert into public.envio_pe_codigos (envio_id, codigo) values (v_id, lpad((floor(random() * 1000000))::int::text, 6, '0'));
  perform public.pe_log(v_id, case when v_lat is null then 'sin_ubicacion' else 'cotizado' end, 'creado',
    'La tienda ' || c.nombre || ' registró el envío', 'comercio');
  perform public.pe_auditar('envio', v_id::text, 'creado', jsonb_build_object('valor', v_valor, 'categoria', v_cat.id));
  return v_id;
end;
$$;

-- Cotizar (o recotizar) desde el comercio: el servidor manda la distancia que calculó
create or replace function public.pe_cotizar(p_envio uuid, p_km numeric, p_min numeric, p_fuente text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_pe;
begin
  select * into e from public.envios_pe where id = p_envio and comercio_id = public.pe_mi_comercio();
  if not found then raise exception 'Envío no encontrado'; end if;
  if e.estado not in ('cotizado', 'sin_ubicacion') then raise exception 'Este envío ya no se puede recotizar'; end if;
  return public.pe_aplicar_cotizacion(p_envio, p_km, p_min, p_fuente);
end;
$$;

-- Generar un pago con referencia única para uno o varios envíos cotizados
create or replace function public.pe_generar_pago(p_envios uuid[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_com uuid := public.pe_mi_comercio();
  v_total bigint;
  v_n int;
  v_ok int;
  v_id uuid;
  v_horas numeric := public.pe_param('pe_cotizacion_horas', 48);
begin
  if v_com is null then raise exception 'Registrá tu comercio primero'; end if;
  if coalesce(array_length(p_envios, 1), 0) = 0 then raise exception 'Elegí al menos un envío'; end if;
  perform 1 from public.envios_pe where id = any (p_envios) for update;
  select count(*), count(*) filter (where comercio_id = v_com and estado = 'cotizado' and tarifa_gs > 0
                                     and cotizado_en > now() - make_interval(hours => v_horas::int)),
         sum(tarifa_gs)
    into v_n, v_ok, v_total
  from public.envios_pe where id = any (p_envios);
  if v_n <> array_length(p_envios, 1) or v_ok <> v_n then
    raise exception 'Algún envío ya tiene pago, no está cotizado o la cotización venció (vale % horas): recotizalo', v_horas;
  end if;
  insert into public.pagos_pe (comercio_id, monto_gs, vence_en, prueba, creado_por)
  values (v_com, v_total, now() + make_interval(hours => public.pe_param('pe_pago_horas', 48)::int),
          public.pe_param('pe_modo_prueba', 1) = 1, auth.uid())
  returning id into v_id;
  update public.envios_pe set pago_id = v_id where id = any (p_envios);
  perform public.pe_cambiar_estado(x, 'pago_pendiente', 'Pago pendiente', 'comercio', true) from unnest(p_envios) x;
  return v_id;
end;
$$;

-- El comercio sube el comprobante (no acredita: lo verifica el admin en el banco)
create or replace function public.pe_subir_comprobante(p_pago uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.pagos_pe;
begin
  select * into g from public.pagos_pe where id = p_pago and comercio_id = public.pe_mi_comercio() for update;
  if not found then raise exception 'Pago no encontrado'; end if;
  if g.estado not in ('pendiente', 'comprobante_recibido', 'rechazado') then raise exception 'Este pago ya no admite comprobantes'; end if;
  if split_part(coalesce(p_path, ''), '/', 1) <> auth.uid()::text then raise exception 'Archivo no válido'; end if;
  update public.pagos_pe set comprobante_path = p_path, comprobante_en = now(), estado = 'comprobante_recibido', motivo = null, actualizado_en = now()
  where id = p_pago;
  perform public.pe_log(e.id, e.estado, 'comprobante', 'La tienda subió el comprobante del pago ' || g.referencia, 'comercio', false)
  from public.envios_pe e where e.pago_id = p_pago;
  perform public.notificar_equipo('Pago de envíos para verificar', 'Referencia ' || g.referencia || ' por Gs ' || public.pe_gs(g.monto_gs) || '. Verificalo en el banco.', '/admin/pasamanos-envios/pagos', null, true);
end;
$$;

-- Admin: acreditado (verificado en el extracto), rechazado o anulado
create or replace function public.pe_revisar_pago(p_pago uuid, p_estado text, p_referencia_banco text default null, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.pagos_pe;
  v_perfil uuid;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if p_estado not in ('acreditado', 'rechazado', 'anulado') then raise exception 'Estado no válido'; end if;
  select * into g from public.pagos_pe where id = p_pago for update;
  if not found then raise exception 'Pago no encontrado'; end if;
  if g.estado in ('acreditado', 'anulado') then raise exception 'Este pago ya está %', g.estado; end if;
  if p_estado = 'acreditado' and coalesce(trim(p_referencia_banco), '') = '' then
    raise exception 'Escribí el número de operación que viste en el extracto del banco';
  end if;
  if p_estado <> 'acreditado' and coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  if p_estado = 'acreditado' and exists (select 1 from public.pagos_pe where referencia_banco = trim(p_referencia_banco) and id <> p_pago) then
    raise exception 'Esa operación bancaria ya se usó para otro pago';
  end if;
  update public.pagos_pe set estado = p_estado,
    referencia_banco = case when p_estado = 'acreditado' then trim(p_referencia_banco) else referencia_banco end,
    acreditado_en = case when p_estado = 'acreditado' then now() end,
    acreditado_por = case when p_estado = 'acreditado' then auth.uid() end,
    motivo = nullif(trim(coalesce(p_motivo, '')), ''), actualizado_en = now()
  where id = p_pago;
  perform public.pe_auditar('pago_envio', p_pago::text, p_estado, jsonb_build_object('ref_banco', p_referencia_banco, 'motivo', p_motivo));
  select perfil_id into v_perfil from public.comercios_logisticos where id = g.comercio_id;
  if p_estado = 'acreditado' then
    perform public.pe_cambiar_estado(e.id, 'pagado', 'Pago confirmado. Estamos organizando la distribución.', 'admin')
    from public.envios_pe e where e.pago_id = p_pago and e.estado = 'pago_pendiente';
    perform public.notificar(v_perfil, 'Pago de envíos acreditado', 'Confirmamos el pago ' || g.referencia || '.', '/envios/comercio/envios', null, true);
  elsif p_estado = 'anulado' then
    update public.envios_pe set pago_id = null where pago_id = p_pago and estado = 'pago_pendiente';
    perform public.pe_cambiar_estado(e.id, 'cotizado', 'El pago se anuló: el envío volvió a cotizado', 'admin', false)
    from public.envios_pe e where e.pago_id is null and e.estado = 'pago_pendiente' and e.comercio_id = g.comercio_id;
    perform public.notificar(v_perfil, 'Pago de envíos anulado', g.referencia || ': ' || p_motivo, '/envios/comercio/pagos', null, true);
  else
    perform public.notificar(v_perfil, 'Revisá el pago de tus envíos', g.referencia || ': ' || p_motivo, '/envios/comercio/pagos', null, true);
  end if;
end;
$$;

-- Cancelar: sin pago → cancelado; pagado y todavía sin ruta → reembolso pendiente
create or replace function public.pe_cancelar_envio(p_envio uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_pe;
  v_admin boolean := public.es_admin();
  g public.pagos_pe;
begin
  select * into e from public.envios_pe where id = p_envio for update;
  if not found or (not v_admin and e.comercio_id is distinct from public.pe_mi_comercio()) then raise exception 'Envío no encontrado'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  if e.estado in ('sin_ubicacion', 'cotizado') then
    perform public.pe_cambiar_estado(p_envio, 'cancelado', 'Envío cancelado', case when v_admin then 'admin' else 'comercio' end);
  elsif e.estado = 'pago_pendiente' then
    select * into g from public.pagos_pe where id = e.pago_id for update;
    if g.estado = 'comprobante_recibido' then raise exception 'Ya subiste el comprobante: esperá a que lo verifiquemos y después cancelás'; end if;
    update public.envios_pe set pago_id = null where id = p_envio;
    update public.pagos_pe set monto_gs = monto_gs - coalesce(e.tarifa_gs, 0), actualizado_en = now() where id = e.pago_id;
    update public.pagos_pe set estado = 'anulado', motivo = 'Todos sus envíos se cancelaron' where id = e.pago_id and monto_gs <= 0;
    perform public.pe_cambiar_estado(p_envio, 'cancelado', 'Envío cancelado', case when v_admin then 'admin' else 'comercio' end);
  elsif e.estado = 'pagado' then
    perform public.pe_cambiar_estado(p_envio, 'reembolso_pendiente', 'Envío cancelado', case when v_admin then 'admin' else 'comercio' end);
    perform public.notificar_equipo('Reembolso de envío', e.codigo || ' se canceló después de pagado: devolver Gs ' || public.pe_gs(e.tarifa_gs) || '.', '/admin/pasamanos-envios/pagos', null, true);
  else
    raise exception 'El envío ya está en camino: escribinos para resolverlo';
  end if;
  update public.envios_pe set motivo_cancelacion = left(trim(p_motivo), 300) where id = p_envio;
end;
$$;

create or replace function public.pe_marcar_reembolso(p_envio uuid, p_referencia text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_pe;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if coalesce(trim(p_referencia), '') = '' then raise exception 'Escribí la referencia de la transferencia'; end if;
  select * into e from public.envios_pe where id = p_envio for update;
  if e.estado <> 'reembolso_pendiente' then raise exception 'Este envío no tiene reembolso pendiente'; end if;
  update public.envios_pe set reembolso_ref = trim(p_referencia) where id = p_envio;
  perform public.pe_cambiar_estado(p_envio, 'reembolsado', 'Reembolso realizado', 'admin');
  perform public.pe_auditar('envio', p_envio::text, 'reembolsado', jsonb_build_object('ref', p_referencia));
end;
$$;

-- El comercio corrige datos del destinatario antes de pagar
create or replace function public.pe_editar_destino(p_envio uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_pe;
  v_lat numeric := public.pe_num(p, 'dest_lat');
  v_lng numeric := public.pe_num(p, 'dest_lng');
begin
  select * into e from public.envios_pe where id = p_envio and comercio_id = public.pe_mi_comercio() for update;
  if not found then raise exception 'Envío no encontrado'; end if;
  if e.estado not in ('sin_ubicacion', 'cotizado') then raise exception 'Después de generar el pago no se puede cambiar el destino'; end if;
  if v_lat is not null and not public.pe_coord_ok(v_lat, v_lng) then raise exception 'Ubicación no válida'; end if;
  update public.envios_pe set
    dest_direccion = coalesce(nullif(public.pe_txt(p, 'dest_direccion'), ''), dest_direccion),
    dest_referencia = coalesce(nullif(public.pe_txt(p, 'dest_referencia'), ''), dest_referencia),
    dest_lat = coalesce(v_lat, dest_lat), dest_lng = coalesce(v_lng, dest_lng),
    tarifa_gs = case when v_lat is not null then null else tarifa_gs end,
    cotizado_en = case when v_lat is not null then null else cotizado_en end,
    actualizado_en = now()
  where id = p_envio;
  perform public.pe_log(p_envio, e.estado, 'destino', 'La tienda actualizó el destino', 'comercio', false);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Seguimiento sin cuenta (enlace con token)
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
  v_codigo text;
begin
  select * into e from public.envios_pe where token = p_token;
  if not found or (e.token_vence is not null and e.token_vence < now()) then return null; end if;
  select * into c from public.comercios_logisticos where id = e.comercio_id;
  if e.estado in ('pagado', 'en_ruta', 'retirado') then
    select codigo into v_codigo from public.envio_pe_codigos where envio_id = e.id;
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
    'eventos', coalesce((select jsonb_agg(jsonb_build_object('nota', ev.nota, 'estado', ev.estado, 'cuando', ev.creado_en) order by ev.id)
                         from public.envio_pe_eventos ev where ev.envio_id = e.id and ev.publico), '[]'::jsonb));
end;
$$;

-- El destinatario confirma su ubicación y disponibilidad. Devuelve el id interno solo para cotizar en el servidor.
create or replace function public.pe_confirmar_ubicacion(p_token text, p_lat numeric, p_lng numeric, p_referencia text, p_disponibilidad text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_pe;
  v_mueve boolean;
begin
  select * into e from public.envios_pe where token = p_token for update;
  if not found or (e.token_vence is not null and e.token_vence < now()) then raise exception 'Enlace no válido'; end if;
  if e.estado not in ('sin_ubicacion', 'cotizado', 'pago_pendiente', 'pagado') then raise exception 'Este envío ya no se puede modificar'; end if;
  v_mueve := p_lat is not null and (e.dest_lat is null or public.km_entre(e.dest_lat, e.dest_lng, p_lat, p_lng) > 0.05);
  if v_mueve then
    if e.estado not in ('sin_ubicacion', 'cotizado') then
      raise exception 'El envío ya está pago: para cambiar la ubicación escribile a la tienda';
    end if;
    if not public.pe_coord_ok(p_lat, p_lng) then raise exception 'Ubicación no válida'; end if;
  end if;
  update public.envios_pe set
    dest_lat = case when v_mueve then p_lat else dest_lat end,
    dest_lng = case when v_mueve then p_lng else dest_lng end,
    dest_referencia = coalesce(nullif(left(trim(coalesce(p_referencia, '')), 200), ''), dest_referencia),
    dest_disponibilidad = coalesce(nullif(left(trim(coalesce(p_disponibilidad, '')), 200), ''), dest_disponibilidad),
    dest_ubicacion_confirmada = true,
    tarifa_gs = case when v_mueve then null else tarifa_gs end,
    cotizado_en = case when v_mueve then null else cotizado_en end,
    actualizado_en = now()
  where id = e.id;
  perform public.pe_log(e.id, e.estado, 'ubicacion', 'El destinatario confirmó su ubicación' ||
    case when coalesce(trim(p_disponibilidad), '') <> '' then ' y su disponibilidad: ' || left(trim(p_disponibilidad), 200) else '' end,
    'destinatario', false);
  return jsonb_build_object('recotizar', v_mueve, 'lat1', e.retiro_lat, 'lng1', e.retiro_lng);
end;
$$;

-- Cotización pedida desde el seguimiento (después de que el destinatario movió el pin)
create or replace function public.pe_cotizar_token(p_token text, p_km numeric, p_min numeric, p_fuente text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios_pe;
begin
  select * into e from public.envios_pe where token = p_token;
  if not found or e.estado not in ('sin_ubicacion', 'cotizado') or e.tarifa_gs is not null then raise exception 'No hace falta cotizar'; end if;
  return public.pe_aplicar_cotizacion(e.id, p_km, p_min, p_fuente);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Vencimiento de pagos sin transferir (cada hora)
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_vencer_pagos()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  g record;
  n int := 0;
begin
  for g in select * from public.pagos_pe where estado = 'pendiente' and vence_en < now() for update skip locked loop
    update public.pagos_pe set estado = 'anulado', motivo = 'Venció el plazo para transferir', actualizado_en = now() where id = g.id;
    update public.envios_pe set pago_id = null, cotizado_en = null where pago_id = g.id and estado = 'pago_pendiente';
    perform public.pe_cambiar_estado(e.id, 'cotizado', 'Venció el plazo de pago: hay que volver a cotizar', 'sistema', false)
    from public.envios_pe e where e.comercio_id = g.comercio_id and e.estado = 'pago_pendiente' and e.pago_id is null;
    n := n + 1;
  end loop;
  return n;
end;
$$;

do $$ begin
  perform cron.unschedule('pasamanos-envios-pagos');
exception when others then null;
end $$;
select cron.schedule('pasamanos-envios-pagos', '23 * * * *', 'select public.pe_vencer_pagos()');

-- Parámetros nuevos editables desde Admin → Pasamanos Envíos → Parámetros
create or replace function public.pe_guardar_tarifas(p_tramos jsonb, p_categorias jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if p_tramos is not null and jsonb_typeof(p_tramos) = 'array' then
    if jsonb_array_length(p_tramos) = 0 then raise exception 'Tiene que haber al menos un tramo'; end if;
    delete from public.tarifas_pe;
    for r in select * from jsonb_array_elements(p_tramos) loop
      if public.pe_num(r, 'hasta_km') is null or public.pe_num(r, 'hasta_km') <= 0 or public.pe_num(r, 'precio_gs') is null then
        raise exception 'Tramo no válido';
      end if;
      insert into public.tarifas_pe (hasta_km, precio_gs) values (public.pe_num(r, 'hasta_km'), public.pe_num(r, 'precio_gs')::bigint)
      on conflict (hasta_km) do update set precio_gs = excluded.precio_gs;
    end loop;
  end if;
  if p_categorias is not null and jsonb_typeof(p_categorias) = 'array' then
    for r in select * from jsonb_array_elements(p_categorias) loop
      -- alto valor, restringido y prohibido no se habilitan desde acá (necesitan seguro y procedimiento)
      update public.categorias_pe set habilitada = coalesce((r ->> 'habilitada')::boolean, false) and clase in ('estandar', 'especial')
      where id = r ->> 'id';
    end loop;
  end if;
  perform public.pe_auditar('parametro', 'tarifas_pe', 'guardado', jsonb_build_object('tramos', p_tramos, 'categorias', p_categorias));
end;
$$;

-- pe_guardar_parametros (0058) acepta también los ajustes nuevos
create or replace function public.pe_guardar_parametros(p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  k text;
  r jsonb;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  for k in select jsonb_object_keys(coalesce(p -> 'ajustes', '{}'::jsonb)) loop
    if k not in ('pe_modo_prueba', 'pe_tope_paquete_gs', 'pe_tope_ruta_gs', 'pe_aviso_vencimiento_dias', 'pe_precio_combustible_gs', 'pe_radio_km',
                 'pe_contribucion_obj_gs', 'pe_peso_max_kg', 'pe_volumen_max_l', 'pe_cotizacion_horas', 'pe_pago_horas', 'pe_factor_estimado') then
      raise exception 'Parámetro no válido: %', k;
    end if;
    if public.pe_num(p -> 'ajustes', k) is null or public.pe_num(p -> 'ajustes', k) < 0 then raise exception 'Valor no válido en %', k; end if;
    insert into public.ajustes (clave, valor) values (k, public.pe_num(p -> 'ajustes', k))
    on conflict (clave) do update set valor = excluded.valor;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p -> 'niveles', '[]'::jsonb)) loop
    update public.niveles_conductor set tope_paquete_gs = greatest(0, public.pe_num(r, 'tope_paquete_gs'))::bigint,
      tope_ruta_gs = greatest(0, public.pe_num(r, 'tope_ruta_gs'))::bigint
    where codigo = r ->> 'codigo';
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p -> 'tipos', '[]'::jsonb)) loop
    update public.tipos_vehiculo set
      capacidad_litros = greatest(0, public.pe_num(r, 'capacidad_litros'))::int,
      peso_max_kg = greatest(0, public.pe_num(r, 'peso_max_kg')),
      consumo_km_l = greatest(0, public.pe_num(r, 'consumo_km_l')),
      desgaste_km_gs = greatest(0, public.pe_num(r, 'desgaste_km_gs'))::bigint,
      remuneracion_hora_gs = greatest(0, public.pe_num(r, 'remuneracion_hora_gs'))::bigint,
      factor_ocupacion = least(1, greatest(0.1, public.pe_num(r, 'factor_ocupacion'))),
      activo = coalesce((r ->> 'activo')::boolean, activo)
    where codigo = r ->> 'codigo';
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p -> 'zonas', '[]'::jsonb)) loop
    insert into public.zonas_envio (departamento, activo) values (r ->> 'departamento', coalesce((r ->> 'activo')::boolean, true))
    on conflict (departamento) do update set activo = excluded.activo;
  end loop;
  perform public.pe_auditar('parametro', 'pasamanos_envios', 'guardado', p);
end;
$$;

-- Resumen admin con envíos y pagos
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
    'modo_prueba', public.pe_param('pe_modo_prueba', 1) = 1);
end;
$$;

-- Permisos
revoke execute on function public.pe_log(uuid, text, text, text, text, boolean, numeric, numeric, text[]) from public, anon, authenticated;
revoke execute on function public.pe_cambiar_estado(uuid, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.pe_aplicar_cotizacion(uuid, numeric, numeric, text) from public, anon, authenticated;
revoke execute on function public.pe_vencer_pagos() from public, anon, authenticated;
revoke execute on function public.pe_validar_distancia(numeric, numeric, numeric, numeric, numeric) from public, anon, authenticated;
grant execute on function public.pe_crear_envio(jsonb), public.pe_cotizar(uuid, numeric, numeric, text),
  public.pe_generar_pago(uuid[]), public.pe_subir_comprobante(uuid, text), public.pe_revisar_pago(uuid, text, text, text),
  public.pe_cancelar_envio(uuid, text), public.pe_marcar_reembolso(uuid, text), public.pe_editar_destino(uuid, jsonb),
  public.pe_guardar_tarifas(jsonb, jsonb), public.pe_mi_comercio(), public.pe_precio_tramo(numeric) to authenticated;
grant execute on function public.pe_seguimiento(text), public.pe_confirmar_ubicacion(text, numeric, numeric, text, text),
  public.pe_cotizar_token(text, numeric, numeric, text), public.pe_estado_nombre(text) to anon, authenticated;
