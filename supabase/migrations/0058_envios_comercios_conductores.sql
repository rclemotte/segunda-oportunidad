-- 0058 · Pasamanos Envíos · Tanda 1: comercios, conductores, vehículos y documentos
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0037 (notificar, notificar_equipo, pg_cron) y 0042 (km_entre).
--
-- Decisiones de Riccardo (2026-12-13):
-- * Los comercios se registran solos y el admin los aprueba. Piloto: solo Asunción y Central.
-- * Los conductores operan recién cuando el admin aprueba sus documentos, y se suspenden solos
--   si un documento obligatorio vence.
-- * Hasta tener seguro: solo paquetes Estándar, tope Gs 200.000 por paquete y Gs 1.000.000 por ruta.
-- * Todo queda en "modo prueba" (sin mercadería real) hasta tener el seguro y la revisión del abogado.
-- En esta tanda todavía no se crean envíos ni rutas: eso llega en las tandas 2 y 3.

select set_config('app.sistema', 'si', false);

-- ─────────────────────────────────────────────────────────────
-- Parámetros (Admin → Pasamanos Envíos → Parámetros)
-- ─────────────────────────────────────────────────────────────
insert into public.ajustes (clave, valor) values
  ('pe_modo_prueba', 1),                 -- 1 = sin mercadería real (no se pueden pagar ni ejecutar envíos reales)
  ('pe_tope_paquete_gs', 200000),        -- tope sin seguro, por paquete
  ('pe_tope_ruta_gs', 1000000),          -- tope sin seguro, acumulado en una ruta
  ('pe_aviso_vencimiento_dias', 15),     -- avisar al conductor N días antes de que venza un documento
  ('pe_precio_combustible_gs', 7500),    -- precio del litro de nafta (actualizar)
  ('pe_radio_km', 40)                    -- radio máximo de entregas locales
on conflict (clave) do nothing;

create or replace function public.pe_param(p_clave text, p_defecto numeric)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select valor from public.ajustes where clave = p_clave), p_defecto);
$$;

-- Pólizas y licencias a veces vienen en PDF: el bucket privado "documentos" también los acepta
update storage.buckets set allowed_mime_types = array_append(allowed_mime_types, 'application/pdf')
where id = 'documentos' and allowed_mime_types is not null and not ('application/pdf' = any (allowed_mime_types));

-- Zonas del piloto (departamentos donde se aceptan comercios)
create table if not exists public.zonas_envio (
  departamento text primary key,
  activo boolean not null default true
);
insert into public.zonas_envio (departamento, activo) values ('Asunción', true), ('Central', true)
on conflict (departamento) do nothing;

-- Niveles de conductor (límites de valor de mercadería). 0 = no habilitado todavía.
create table if not exists public.niveles_conductor (
  codigo text primary key,
  nombre text not null,
  orden int not null default 0,
  tope_paquete_gs bigint not null default 0 check (tope_paquete_gs >= 0),
  tope_ruta_gs bigint not null default 0 check (tope_ruta_gs >= 0),
  descripcion text not null default ''
);
insert into public.niveles_conductor (codigo, nombre, orden, tope_paquete_gs, tope_ruta_gs, descripcion) values
  ('inicial', 'Inicial', 1, 200000, 1000000, 'Conductor recién aprobado.'),
  ('verificado', 'Verificado', 2, 500000, 3000000, 'Con historial de entregas sin incidencias.'),
  ('avanzado', 'Avanzado', 3, 1000000, 5000000, 'Conductor de confianza con muchas rutas.'),
  ('especializado', 'Especializado', 4, 0, 0, 'Límites según cobertura y autorización (a definir con la aseguradora).')
on conflict (codigo) do nothing;

-- Tipos de vehículo con valores de referencia (editables)
create table if not exists public.tipos_vehiculo (
  codigo text primary key,
  nombre text not null,
  clase text not null check (clase in ('moto', 'auto', 'utilitario')),
  orden int not null default 0,
  capacidad_litros int not null default 0,
  peso_max_kg numeric not null default 0,
  consumo_km_l numeric not null default 0,
  desgaste_km_gs bigint not null default 0,
  remuneracion_hora_gs bigint not null default 0,
  factor_ocupacion numeric not null default 0.7 check (factor_ocupacion > 0 and factor_ocupacion <= 1),
  activo boolean not null default true
);
insert into public.tipos_vehiculo (codigo, nombre, clase, orden, capacidad_litros, peso_max_kg, consumo_km_l, desgaste_km_gs, remuneracion_hora_gs, factor_ocupacion) values
  ('moto_mochila', 'Moto con mochila', 'moto', 1, 45, 10, 35, 300, 20000, 0.7),
  ('moto_caja', 'Moto con caja', 'moto', 2, 65, 15, 35, 300, 20000, 0.7),
  ('auto_compacto', 'Auto compacto', 'auto', 3, 250, 100, 12, 800, 25000, 0.7),
  ('auto_sedan', 'Auto sedán', 'auto', 4, 300, 120, 12, 800, 25000, 0.7),
  ('suv', 'SUV', 'auto', 5, 400, 150, 10, 900, 25000, 0.7),
  ('utilitario', 'Utilitario', 'utilitario', 6, 800, 300, 9, 1000, 30000, 0.7),
  ('furgon', 'Furgón', 'utilitario', 7, 2000, 700, 8, 1200, 35000, 0.7),
  ('otro', 'Otro vehículo autorizado', 'auto', 8, 0, 0, 10, 800, 25000, 0.7)
on conflict (codigo) do nothing;

-- Documentos que se piden (editables por el admin)
create table if not exists public.docs_requeridos (
  dueno text not null check (dueno in ('conductor', 'vehiculo', 'comercio')),
  tipo text not null,
  nombre text not null,
  obligatorio boolean not null default true,
  con_vencimiento boolean not null default false,
  ayuda text not null default '',
  orden int not null default 0,
  primary key (dueno, tipo)
);
insert into public.docs_requeridos (dueno, tipo, nombre, obligatorio, con_vencimiento, ayuda, orden) values
  ('conductor', 'cedula_frente', 'Cédula (frente)', true, true, 'Foto clara, sin reflejos.', 1),
  ('conductor', 'cedula_dorso', 'Cédula (dorso)', true, false, '', 2),
  ('conductor', 'selfie_cedula', 'Selfie con tu cédula', true, false, 'Tu cara y la cédula en la misma foto, para verificar que sos vos.', 3),
  ('conductor', 'licencia', 'Licencia de conducir', true, true, 'Vigente y de la categoría de tu vehículo.', 4),
  ('conductor', 'antecedentes', 'Certificado de antecedentes policiales', false, true, 'Recomendado. Lo podemos pedir para subir de nivel.', 5),
  ('conductor', 'domicilio', 'Comprobante de domicilio', false, false, 'Factura de ANDE, ESSAP o similar.', 6),
  ('vehiculo', 'cedula_verde', 'Cédula verde / título del vehículo', true, false, '', 1),
  ('vehiculo', 'seguro', 'Seguro del vehículo', true, true, 'Póliza vigente.', 2),
  ('vehiculo', 'habilitacion', 'Habilitación municipal', false, true, 'Si tu municipio la exige.', 3),
  ('comercio', 'constancia_ruc', 'Constancia de RUC', false, false, 'Si tenés RUC.', 1)
on conflict (dueno, tipo) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Comercios logísticos (usan Pasamanos solo para enviar)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.comercios_logisticos (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  perfil_id uuid not null unique references public.perfiles (id) on delete cascade,
  nombre text not null,
  razon_social text not null default '',
  ruc text not null default '',
  representante text not null default '',
  telefono text not null default '',
  email text not null default '',
  direccion text not null default '',
  ciudad text not null default '',
  departamento text not null default '',
  referencia text not null default '',
  lat numeric,
  lng numeric,
  horarios_atencion text not null default '',
  horarios_retiro text not null default '',
  categorias text[] not null default '{}',
  volumen_estimado text not null default '',
  vende_por text[] not null default '{}',     -- instagram, whatsapp, web, local, pasamanos
  fact_razon_social text not null default '',
  fact_ruc text not null default '',
  fact_email text not null default '',
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado', 'suspendido')),
  motivo text,
  revisado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists public.comercio_sucursales (
  id uuid primary key default gen_random_uuid(),
  comercio_id uuid not null references public.comercios_logisticos (id) on delete cascade,
  nombre text not null,
  direccion text not null default '',
  ciudad text not null default '',
  departamento text not null default '',
  referencia text not null default '',
  lat numeric,
  lng numeric,
  horarios_retiro text not null default '',
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);
create index if not exists comercio_sucursales_comercio_idx on public.comercio_sucursales (comercio_id);

-- ─────────────────────────────────────────────────────────────
-- Conductores y vehículos
-- ─────────────────────────────────────────────────────────────
create table if not exists public.conductores (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  perfil_id uuid not null unique references public.perfiles (id) on delete cascade,
  nombre text not null,
  apellido text not null,
  cedula text not null,
  fecha_nacimiento date,
  telefono text not null default '',
  email text not null default '',
  domicilio text not null default '',
  ciudad text not null default '',
  departamento text not null default '',
  banco text not null default '',
  cuenta_numero text not null default '',
  cuenta_titular text not null default '',
  cuenta_ci text not null default '',
  referencias text not null default '',
  zonas text[] not null default '{}',          -- dónde prefiere trabajar
  nivel text not null default 'inicial' references public.niveles_conductor (codigo),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado', 'suspendido')),
  suspension_auto boolean not null default false,   -- suspendido por el sistema (documento vencido)
  motivo text,
  revisado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists public.vehiculos (
  id uuid primary key default gen_random_uuid(),
  conductor_id uuid not null references public.conductores (id) on delete cascade,
  tipo text not null references public.tipos_vehiculo (codigo),
  marca text not null default '',
  modelo text not null default '',
  anio int check (anio is null or anio between 1970 and 2100),
  combustible text not null default 'nafta' check (combustible in ('nafta', 'diesel', 'flex', 'electrico', 'gnc', 'otro')),
  matricula text not null default '',
  color text not null default '',
  consumo_km_l numeric,                -- null = el del tipo
  desgaste_km_gs bigint,               -- null = el del tipo
  capacidad_litros int,                -- null = la del tipo
  peso_max_kg numeric,                 -- null = el del tipo
  dimensiones text not null default '',
  compartimiento text not null default '',
  seguridad text not null default '',
  valor_max_gs bigint,                 -- tope que fija el admin para este vehículo (null = sin tope propio)
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado')),
  motivo text,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists vehiculos_conductor_idx on public.vehiculos (conductor_id);

-- Documentos (de conductor, vehículo o comercio). Los archivos van al bucket privado "documentos".
create table if not exists public.docs_logistica (
  id uuid primary key default gen_random_uuid(),
  dueno text not null check (dueno in ('conductor', 'vehiculo', 'comercio')),
  conductor_id uuid references public.conductores (id) on delete cascade,
  vehiculo_id uuid references public.vehiculos (id) on delete cascade,
  comercio_id uuid references public.comercios_logisticos (id) on delete cascade,
  tipo text not null,
  archivos text[] not null default '{}',
  numero text not null default '',
  vence date,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado', 'vencido', 'reemplazado')),
  motivo text,
  avisado_en timestamptz,
  revisado_en timestamptz,
  revisado_por uuid references public.perfiles (id) on delete set null,
  subido_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  check ((dueno = 'conductor' and conductor_id is not null and vehiculo_id is null and comercio_id is null)
      or (dueno = 'vehiculo' and vehiculo_id is not null and conductor_id is not null and comercio_id is null)
      or (dueno = 'comercio' and comercio_id is not null and conductor_id is null and vehiculo_id is null))
);
create index if not exists docs_logistica_conductor_idx on public.docs_logistica (conductor_id);
create index if not exists docs_logistica_vehiculo_idx on public.docs_logistica (vehiculo_id);
create index if not exists docs_logistica_comercio_idx on public.docs_logistica (comercio_id);

-- Historial auditable de cambios de estado (quién, cuándo, qué)
create table if not exists public.logistica_auditoria (
  id bigint generated always as identity primary key,
  entidad text not null,          -- comercio, conductor, vehiculo, documento, parametro
  entidad_id text not null,
  accion text not null,
  detalle jsonb not null default '{}'::jsonb,
  hecho_por uuid references public.perfiles (id) on delete set null,
  hecho_en timestamptz not null default now()
);
create index if not exists logistica_auditoria_entidad_idx on public.logistica_auditoria (entidad, entidad_id);

-- Aceptación de contratos y condiciones de Pasamanos Envíos (versión, huella del texto, IP, navegador)
create table if not exists public.aceptaciones_logistica (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfiles (id) on delete cascade,
  documento text not null check (documento in ('comercio', 'conductor')),
  version text not null,
  hash_texto text not null,
  medio text not null default 'web',
  ip text not null default '',
  user_agent text not null default '',
  aceptado_en timestamptz not null default now()
);
create index if not exists aceptaciones_logistica_perfil_idx on public.aceptaciones_logistica (perfil_id);

-- ─────────────────────────────────────────────────────────────
-- Seguridad: cada uno ve lo suyo; el admin ve todo. Se escribe solo por funciones.
-- ─────────────────────────────────────────────────────────────
alter table public.zonas_envio enable row level security;
alter table public.niveles_conductor enable row level security;
alter table public.tipos_vehiculo enable row level security;
alter table public.docs_requeridos enable row level security;
alter table public.comercios_logisticos enable row level security;
alter table public.comercio_sucursales enable row level security;
alter table public.conductores enable row level security;
alter table public.vehiculos enable row level security;
alter table public.docs_logistica enable row level security;
alter table public.logistica_auditoria enable row level security;
alter table public.aceptaciones_logistica enable row level security;

drop policy if exists zonas_envio_leer on public.zonas_envio;
create policy zonas_envio_leer on public.zonas_envio for select using (true);
drop policy if exists niveles_conductor_leer on public.niveles_conductor;
create policy niveles_conductor_leer on public.niveles_conductor for select using (true);
drop policy if exists tipos_vehiculo_leer on public.tipos_vehiculo;
create policy tipos_vehiculo_leer on public.tipos_vehiculo for select using (true);
drop policy if exists docs_requeridos_leer on public.docs_requeridos;
create policy docs_requeridos_leer on public.docs_requeridos for select using (true);

drop policy if exists comercios_logisticos_ver on public.comercios_logisticos;
create policy comercios_logisticos_ver on public.comercios_logisticos for select
  using (perfil_id = auth.uid() or public.es_admin() or public.es_logistica());
drop policy if exists comercio_sucursales_ver on public.comercio_sucursales;
create policy comercio_sucursales_ver on public.comercio_sucursales for select
  using (public.es_admin() or public.es_logistica()
         or exists (select 1 from public.comercios_logisticos c where c.id = comercio_id and c.perfil_id = auth.uid()));
drop policy if exists conductores_ver on public.conductores;
create policy conductores_ver on public.conductores for select
  using (perfil_id = auth.uid() or public.es_admin() or public.es_logistica());
drop policy if exists vehiculos_ver on public.vehiculos;
create policy vehiculos_ver on public.vehiculos for select
  using (public.es_admin() or public.es_logistica()
         or exists (select 1 from public.conductores c where c.id = conductor_id and c.perfil_id = auth.uid()));
drop policy if exists docs_logistica_ver on public.docs_logistica;
create policy docs_logistica_ver on public.docs_logistica for select
  using (public.es_admin()
         or exists (select 1 from public.conductores c where c.id = conductor_id and c.perfil_id = auth.uid())
         or exists (select 1 from public.comercios_logisticos c where c.id = comercio_id and c.perfil_id = auth.uid()));
drop policy if exists logistica_auditoria_ver on public.logistica_auditoria;
create policy logistica_auditoria_ver on public.logistica_auditoria for select using (public.es_admin());
drop policy if exists aceptaciones_logistica_ver on public.aceptaciones_logistica;
create policy aceptaciones_logistica_ver on public.aceptaciones_logistica for select using (perfil_id = auth.uid() or public.es_admin());

grant select on public.zonas_envio, public.niveles_conductor, public.tipos_vehiculo, public.docs_requeridos to anon, authenticated;
grant select on public.comercios_logisticos, public.comercio_sucursales, public.conductores, public.vehiculos,
  public.docs_logistica, public.logistica_auditoria, public.aceptaciones_logistica to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Utilidades
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_auditar(p_entidad text, p_id text, p_accion text, p_detalle jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.logistica_auditoria (entidad, entidad_id, accion, detalle, hecho_por)
  values (p_entidad, p_id, p_accion, coalesce(p_detalle, '{}'::jsonb), auth.uid());
$$;

create or replace function public.pe_txt(p jsonb, k text, largo int default 200)
returns text
language sql
immutable
as $$
  select left(trim(coalesce(p ->> k, '')), largo);
$$;

create or replace function public.pe_num(p jsonb, k text)
returns numeric
language sql
immutable
as $$
  select case when coalesce(trim(p ->> k), '') ~ '^-?[0-9]+(\.[0-9]+)?$' then (p ->> k)::numeric end;
$$;

create or replace function public.pe_lista(p jsonb, k text)
returns text[]
language sql
immutable
as $$
  select coalesce(array(select left(trim(x), 60) from jsonb_array_elements_text(
    case when jsonb_typeof(p -> k) = 'array' then p -> k else '[]'::jsonb end) x where trim(x) <> ''), '{}');
$$;

-- Ubicación dentro de Paraguay (rango aproximado)
create or replace function public.pe_coord_ok(p_lat numeric, p_lng numeric)
returns boolean
language sql
immutable
as $$
  select p_lat is not null and p_lng is not null and p_lat between -27.7 and -19.2 and p_lng between -62.7 and -54.2;
$$;

-- ─────────────────────────────────────────────────────────────
-- Comercios: alta y revisión
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_solicitar_comercio(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v public.comercios_logisticos;
  v_id uuid;
  v_lat numeric := public.pe_num(p, 'lat');
  v_lng numeric := public.pe_num(p, 'lng');
  v_dep text := public.pe_txt(p, 'departamento', 40);
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if public.pe_txt(p, 'nombre') = '' or public.pe_txt(p, 'representante') = '' or public.pe_txt(p, 'telefono') = ''
     or public.pe_txt(p, 'direccion') = '' or public.pe_txt(p, 'ciudad') = '' or public.pe_txt(p, 'horarios_retiro') = '' then
    raise exception 'Completá nombre comercial, representante, celular, dirección, ciudad y horario de retiro';
  end if;
  if not exists (select 1 from public.zonas_envio z where z.departamento = v_dep and z.activo) then
    raise exception 'Por ahora Pasamanos Envíos funciona solo en %', (select string_agg(departamento, ' y ' order by departamento) from public.zonas_envio where activo);
  end if;
  if not public.pe_coord_ok(v_lat, v_lng) then raise exception 'Marcá en el mapa dónde retiramos los paquetes'; end if;
  if coalesce(array_length(public.pe_lista(p, 'categorias'), 1), 0) = 0 then raise exception 'Elegí al menos una categoría de productos'; end if;

  select * into v from public.comercios_logisticos where perfil_id = v_uid for update;
  if found then
    if v.estado = 'suspendido' then raise exception 'Tu comercio está suspendido: escribinos'; end if;
    update public.comercios_logisticos set
      nombre = public.pe_txt(p, 'nombre', 80), razon_social = public.pe_txt(p, 'razon_social', 120), ruc = public.pe_txt(p, 'ruc', 20),
      representante = public.pe_txt(p, 'representante', 120), telefono = public.pe_txt(p, 'telefono', 30), email = public.pe_txt(p, 'email', 120),
      direccion = public.pe_txt(p, 'direccion'), ciudad = public.pe_txt(p, 'ciudad', 60), departamento = v_dep,
      referencia = public.pe_txt(p, 'referencia'), lat = v_lat, lng = v_lng,
      horarios_atencion = public.pe_txt(p, 'horarios_atencion'), horarios_retiro = public.pe_txt(p, 'horarios_retiro'),
      categorias = public.pe_lista(p, 'categorias'), volumen_estimado = public.pe_txt(p, 'volumen_estimado', 60),
      vende_por = public.pe_lista(p, 'vende_por'),
      fact_razon_social = public.pe_txt(p, 'fact_razon_social', 120), fact_ruc = public.pe_txt(p, 'fact_ruc', 20), fact_email = public.pe_txt(p, 'fact_email', 120),
      estado = case when v.estado = 'rechazado' then 'pendiente' else v.estado end,
      motivo = case when v.estado = 'rechazado' then null else v.motivo end,
      actualizado_en = now()
    where id = v.id;
    perform public.pe_auditar('comercio', v.id::text, 'datos_editados');
    if v.estado = 'rechazado' then
      perform public.notificar_equipo('Comercio para revisar', public.pe_txt(p, 'nombre', 80) || ' corrigió sus datos de Pasamanos Envíos.', '/admin/pasamanos-envios', null, true);
    end if;
    return v.id;
  end if;

  insert into public.comercios_logisticos (perfil_id, nombre, razon_social, ruc, representante, telefono, email, direccion, ciudad,
    departamento, referencia, lat, lng, horarios_atencion, horarios_retiro, categorias, volumen_estimado, vende_por,
    fact_razon_social, fact_ruc, fact_email)
  values (v_uid, public.pe_txt(p, 'nombre', 80), public.pe_txt(p, 'razon_social', 120), public.pe_txt(p, 'ruc', 20),
    public.pe_txt(p, 'representante', 120), public.pe_txt(p, 'telefono', 30), public.pe_txt(p, 'email', 120),
    public.pe_txt(p, 'direccion'), public.pe_txt(p, 'ciudad', 60), v_dep, public.pe_txt(p, 'referencia'), v_lat, v_lng,
    public.pe_txt(p, 'horarios_atencion'), public.pe_txt(p, 'horarios_retiro'), public.pe_lista(p, 'categorias'),
    public.pe_txt(p, 'volumen_estimado', 60), public.pe_lista(p, 'vende_por'),
    public.pe_txt(p, 'fact_razon_social', 120), public.pe_txt(p, 'fact_ruc', 20), public.pe_txt(p, 'fact_email', 120))
  returning id into v_id;
  perform public.pe_auditar('comercio', v_id::text, 'alta_solicitada');
  perform public.notificar_equipo('Nuevo comercio para Pasamanos Envíos', public.pe_txt(p, 'nombre', 80) || ' pide el alta para hacer envíos.', '/admin/pasamanos-envios', null, true);
  return v_id;
end;
$$;

create or replace function public.pe_guardar_sucursal(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_com uuid;
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_lat numeric := public.pe_num(p, 'lat');
  v_lng numeric := public.pe_num(p, 'lng');
  v_dep text := public.pe_txt(p, 'departamento', 40);
begin
  select id into v_com from public.comercios_logisticos where perfil_id = auth.uid() and estado <> 'suspendido';
  if v_com is null then raise exception 'Primero registrá tu comercio'; end if;
  if public.pe_txt(p, 'nombre') = '' or public.pe_txt(p, 'direccion') = '' then raise exception 'Completá nombre y dirección de la sucursal'; end if;
  if not exists (select 1 from public.zonas_envio z where z.departamento = v_dep and z.activo) then
    raise exception 'Esa sucursal está fuera de las zonas del piloto';
  end if;
  if not public.pe_coord_ok(v_lat, v_lng) then raise exception 'Marcá la sucursal en el mapa'; end if;
  if v_id is null then
    insert into public.comercio_sucursales (comercio_id, nombre, direccion, ciudad, departamento, referencia, lat, lng, horarios_retiro)
    values (v_com, public.pe_txt(p, 'nombre', 80), public.pe_txt(p, 'direccion'), public.pe_txt(p, 'ciudad', 60), v_dep,
      public.pe_txt(p, 'referencia'), v_lat, v_lng, public.pe_txt(p, 'horarios_retiro'))
    returning id into v_id;
  else
    update public.comercio_sucursales set nombre = public.pe_txt(p, 'nombre', 80), direccion = public.pe_txt(p, 'direccion'),
      ciudad = public.pe_txt(p, 'ciudad', 60), departamento = v_dep, referencia = public.pe_txt(p, 'referencia'),
      lat = v_lat, lng = v_lng, horarios_retiro = public.pe_txt(p, 'horarios_retiro'),
      activo = coalesce((p ->> 'activo')::boolean, true)
    where id = v_id and comercio_id = v_com;
    if not found then raise exception 'Sucursal no encontrada'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.pe_revisar_comercio(p_id uuid, p_estado text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.comercios_logisticos;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if p_estado not in ('aprobado', 'rechazado', 'suspendido') then raise exception 'Estado no válido'; end if;
  if p_estado <> 'aprobado' and coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  update public.comercios_logisticos set estado = p_estado, motivo = nullif(trim(coalesce(p_motivo, '')), ''),
    revisado_en = now(), actualizado_en = now()
  where id = p_id returning * into v;
  if not found then raise exception 'Comercio no encontrado'; end if;
  perform public.pe_auditar('comercio', p_id::text, p_estado, jsonb_build_object('motivo', p_motivo));
  perform public.notificar(v.perfil_id,
    case p_estado when 'aprobado' then 'Tu comercio ya está en Pasamanos Envíos' when 'rechazado' then 'Revisá tu solicitud de Pasamanos Envíos' else 'Comercio suspendido en Pasamanos Envíos' end,
    case p_estado when 'aprobado' then 'Ya podés preparar tus envíos (por ahora en modo prueba).' else coalesce(p_motivo, '') end,
    '/envios/comercio', null, true);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Conductores: alta, vehículos y documentos
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_solicitar_conductor(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v public.conductores;
  v_id uuid;
  v_ci text := regexp_replace(public.pe_txt(p, 'cedula', 20), '[^0-9]', '', 'g');
  v_ci_cta text := regexp_replace(public.pe_txt(p, 'cuenta_ci', 20), '[^0-9]', '', 'g');
  v_nac date := nullif(p ->> 'fecha_nacimiento', '')::date;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if public.pe_txt(p, 'nombre') = '' or public.pe_txt(p, 'apellido') = '' or v_ci = '' or public.pe_txt(p, 'telefono') = ''
     or public.pe_txt(p, 'domicilio') = '' or public.pe_txt(p, 'ciudad') = '' then
    raise exception 'Completá nombre, apellido, cédula, celular, domicilio y ciudad';
  end if;
  if v_nac is null or v_nac > (current_date - interval '18 years')::date then raise exception 'Tenés que ser mayor de edad'; end if;
  if public.pe_txt(p, 'banco') = '' or public.pe_txt(p, 'cuenta_numero') = '' or public.pe_txt(p, 'cuenta_titular') = '' then
    raise exception 'Completá la cuenta bancaria donde vas a cobrar';
  end if;
  if v_ci_cta <> v_ci then raise exception 'La cuenta bancaria tiene que estar a tu nombre (la cédula del titular no coincide con la tuya)'; end if;
  if exists (select 1 from public.conductores c where regexp_replace(c.cedula, '[^0-9]', '', 'g') = v_ci and c.perfil_id <> v_uid) then
    raise exception 'Ya hay un conductor registrado con esa cédula: escribinos';
  end if;

  select * into v from public.conductores where perfil_id = v_uid for update;
  if found then
    if v.estado = 'suspendido' and not v.suspension_auto then raise exception 'Tu cuenta de conductor está suspendida: escribinos'; end if;
    update public.conductores set
      nombre = public.pe_txt(p, 'nombre', 60), apellido = public.pe_txt(p, 'apellido', 60),
      -- la cédula no se cambia una vez aprobado
      cedula = case when v.estado = 'aprobado' then v.cedula else v_ci end,
      fecha_nacimiento = v_nac, telefono = public.pe_txt(p, 'telefono', 30), email = public.pe_txt(p, 'email', 120),
      domicilio = public.pe_txt(p, 'domicilio'), ciudad = public.pe_txt(p, 'ciudad', 60), departamento = public.pe_txt(p, 'departamento', 40),
      banco = public.pe_txt(p, 'banco', 60), cuenta_numero = public.pe_txt(p, 'cuenta_numero', 40),
      cuenta_titular = public.pe_txt(p, 'cuenta_titular', 120), cuenta_ci = v_ci_cta,
      referencias = public.pe_txt(p, 'referencias', 500), zonas = public.pe_lista(p, 'zonas'),
      estado = case when v.estado = 'rechazado' then 'pendiente' else v.estado end,
      motivo = case when v.estado = 'rechazado' then null else v.motivo end,
      actualizado_en = now()
    where id = v.id;
    perform public.pe_auditar('conductor', v.id::text, 'datos_editados');
    return v.id;
  end if;

  insert into public.conductores (perfil_id, nombre, apellido, cedula, fecha_nacimiento, telefono, email, domicilio, ciudad,
    departamento, banco, cuenta_numero, cuenta_titular, cuenta_ci, referencias, zonas)
  values (v_uid, public.pe_txt(p, 'nombre', 60), public.pe_txt(p, 'apellido', 60), v_ci, v_nac, public.pe_txt(p, 'telefono', 30),
    public.pe_txt(p, 'email', 120), public.pe_txt(p, 'domicilio'), public.pe_txt(p, 'ciudad', 60), public.pe_txt(p, 'departamento', 40),
    public.pe_txt(p, 'banco', 60), public.pe_txt(p, 'cuenta_numero', 40), public.pe_txt(p, 'cuenta_titular', 120), v_ci_cta,
    public.pe_txt(p, 'referencias', 500), public.pe_lista(p, 'zonas'))
  returning id into v_id;
  perform public.pe_auditar('conductor', v_id::text, 'alta_solicitada');
  perform public.notificar_equipo('Nuevo conductor', public.pe_txt(p, 'nombre', 60) || ' ' || public.pe_txt(p, 'apellido', 60) || ' quiere ser conductor de Pasamanos Envíos.', '/admin/pasamanos-envios/conductores', null, true);
  return v_id;
end;
$$;

create or replace function public.pe_guardar_vehiculo(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cond uuid;
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_tipo text := public.pe_txt(p, 'tipo', 30);
  v_anio int := public.pe_num(p, 'anio')::int;
  v_viejo public.vehiculos;
begin
  select id into v_cond from public.conductores where perfil_id = auth.uid();
  if v_cond is null then raise exception 'Primero completá tus datos de conductor'; end if;
  if not exists (select 1 from public.tipos_vehiculo t where t.codigo = v_tipo and t.activo) then raise exception 'Elegí el tipo de vehículo'; end if;
  if public.pe_txt(p, 'marca') = '' or public.pe_txt(p, 'modelo') = '' or public.pe_txt(p, 'matricula') = '' then
    raise exception 'Completá marca, modelo y matrícula';
  end if;
  if v_id is null then
    if (select count(*) from public.vehiculos where conductor_id = v_cond and activo) >= 3 then raise exception 'Podés registrar hasta 3 vehículos'; end if;
    insert into public.vehiculos (conductor_id, tipo, marca, modelo, anio, combustible, matricula, color, consumo_km_l, capacidad_litros,
      peso_max_kg, dimensiones, compartimiento, seguridad)
    values (v_cond, v_tipo, public.pe_txt(p, 'marca', 40), public.pe_txt(p, 'modelo', 60), v_anio,
      coalesce(nullif(public.pe_txt(p, 'combustible', 20), ''), 'nafta'), upper(public.pe_txt(p, 'matricula', 15)), public.pe_txt(p, 'color', 30),
      public.pe_num(p, 'consumo_km_l'), public.pe_num(p, 'capacidad_litros')::int, public.pe_num(p, 'peso_max_kg'),
      public.pe_txt(p, 'dimensiones', 120), public.pe_txt(p, 'compartimiento', 120), public.pe_txt(p, 'seguridad', 300))
    returning id into v_id;
    perform public.pe_auditar('vehiculo', v_id::text, 'alta');
  else
    select * into v_viejo from public.vehiculos where id = v_id and conductor_id = v_cond for update;
    if not found then raise exception 'Vehículo no encontrado'; end if;
    update public.vehiculos set tipo = v_tipo, marca = public.pe_txt(p, 'marca', 40), modelo = public.pe_txt(p, 'modelo', 60), anio = v_anio,
      combustible = coalesce(nullif(public.pe_txt(p, 'combustible', 20), ''), 'nafta'), matricula = upper(public.pe_txt(p, 'matricula', 15)),
      color = public.pe_txt(p, 'color', 30), consumo_km_l = public.pe_num(p, 'consumo_km_l'),
      capacidad_litros = public.pe_num(p, 'capacidad_litros')::int, peso_max_kg = public.pe_num(p, 'peso_max_kg'),
      dimensiones = public.pe_txt(p, 'dimensiones', 120), compartimiento = public.pe_txt(p, 'compartimiento', 120),
      seguridad = public.pe_txt(p, 'seguridad', 300), activo = coalesce((p ->> 'activo')::boolean, true),
      -- si cambia lo esencial, vuelve a revisión
      estado = case when v_viejo.tipo <> v_tipo or v_viejo.matricula <> upper(public.pe_txt(p, 'matricula', 15)) then 'pendiente' else v_viejo.estado end,
      actualizado_en = now()
    where id = v_id;
    perform public.pe_auditar('vehiculo', v_id::text, 'editado');
  end if;
  return v_id;
end;
$$;

-- Sube (o reemplaza) un documento. Los archivos ya están en el bucket "documentos", en la carpeta del usuario.
create or replace function public.pe_cargar_documento(p_dueno text, p_dueno_id uuid, p_tipo text, p_archivos text[],
                                                      p_numero text default '', p_vence date default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.docs_requeridos;
  v_cond uuid;
  v_veh uuid;
  v_com uuid;
  v_id uuid;
  a text;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  select * into v_req from public.docs_requeridos where dueno = p_dueno and tipo = p_tipo;
  if not found then raise exception 'Tipo de documento no válido'; end if;
  if coalesce(array_length(p_archivos, 1), 0) = 0 or array_length(p_archivos, 1) > 4 then raise exception 'Subí entre 1 y 4 fotos o archivos'; end if;
  foreach a in array p_archivos loop
    if split_part(a, '/', 1) <> v_uid::text then raise exception 'Archivo no válido'; end if;
  end loop;
  if v_req.con_vencimiento and p_vence is null then raise exception 'Indicá la fecha de vencimiento de %', v_req.nombre; end if;
  if p_vence is not null and p_vence < current_date then raise exception 'Ese documento ya está vencido'; end if;

  if p_dueno = 'conductor' then
    select id into v_cond from public.conductores where id = p_dueno_id and perfil_id = v_uid;
    if v_cond is null then raise exception 'Conductor no encontrado'; end if;
  elsif p_dueno = 'vehiculo' then
    select v.id, v.conductor_id into v_veh, v_cond from public.vehiculos v join public.conductores c on c.id = v.conductor_id
    where v.id = p_dueno_id and c.perfil_id = v_uid;
    if v_veh is null then raise exception 'Vehículo no encontrado'; end if;
  else
    select id into v_com from public.comercios_logisticos where id = p_dueno_id and perfil_id = v_uid;
    if v_com is null then raise exception 'Comercio no encontrado'; end if;
  end if;

  update public.docs_logistica set estado = 'reemplazado'
  where dueno = p_dueno and tipo = p_tipo and estado in ('pendiente', 'rechazado', 'vencido', 'aprobado')
    and conductor_id is not distinct from (case when p_dueno = 'comercio' then null else v_cond end)
    and vehiculo_id is not distinct from v_veh and comercio_id is not distinct from v_com
    -- un aprobado vigente sigue valiendo hasta que se apruebe el nuevo
    and not (estado = 'aprobado' and (vence is null or vence >= current_date));

  insert into public.docs_logistica (dueno, conductor_id, vehiculo_id, comercio_id, tipo, archivos, numero, vence, subido_por)
  values (p_dueno, case when p_dueno = 'comercio' then null else v_cond end, v_veh, v_com, p_tipo, p_archivos,
    left(trim(coalesce(p_numero, '')), 40), p_vence, v_uid)
  returning id into v_id;
  perform public.pe_auditar('documento', v_id::text, 'subido', jsonb_build_object('tipo', p_tipo, 'dueno', p_dueno));
  return v_id;
end;
$$;

-- Documento aprobado y vigente de un tipo
create or replace function public.pe_doc_vigente(p_dueno text, p_conductor uuid, p_vehiculo uuid, p_tipo text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.docs_logistica d
    where d.dueno = p_dueno and d.tipo = p_tipo and d.estado = 'aprobado' and (d.vence is null or d.vence >= current_date)
      and (case when p_dueno = 'vehiculo' then d.vehiculo_id = p_vehiculo else d.conductor_id = p_conductor end));
$$;

-- Vehículo listo para usar: aprobado, activo y con sus documentos obligatorios vigentes
create or replace function public.pe_vehiculo_listo(p_vehiculo uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.vehiculos v where v.id = p_vehiculo and v.estado = 'aprobado' and v.activo)
     and not exists (select 1 from public.docs_requeridos r where r.dueno = 'vehiculo' and r.obligatorio
                     and not public.pe_doc_vigente('vehiculo', null, p_vehiculo, r.tipo));
$$;

-- Lo que le falta a un conductor para poder trabajar (vacío = habilitado salvo el estado)
create or replace function public.pe_faltantes_conductor(p_conductor uuid)
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select array(
    select r.nombre from public.docs_requeridos r
    where r.dueno = 'conductor' and r.obligatorio and not public.pe_doc_vigente('conductor', p_conductor, null, r.tipo)
    order by r.orden)
  || case when exists (select 1 from public.vehiculos v where v.conductor_id = p_conductor and public.pe_vehiculo_listo(v.id))
          then '{}'::text[] else array['Un vehículo aprobado con sus documentos al día'] end;
$$;

create or replace function public.pe_conductor_habilitado(p_conductor uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.conductores c where c.id = p_conductor and c.estado = 'aprobado')
     and coalesce(array_length(public.pe_faltantes_conductor(p_conductor), 1), 0) = 0;
$$;

-- Límite de valor de mercadería: el menor entre nivel, vehículo y el tope sin seguro
create or replace function public.pe_limite_valor(p_conductor uuid, p_vehiculo uuid default null)
returns table (por_paquete_gs bigint, por_ruta_gs bigint)
language sql
stable
security definer
set search_path = public
as $$
  select least(n.tope_paquete_gs, coalesce(v.valor_max_gs, n.tope_paquete_gs), public.pe_param('pe_tope_paquete_gs', 200000)::bigint),
         least(n.tope_ruta_gs, coalesce(v.valor_max_gs, n.tope_ruta_gs), public.pe_param('pe_tope_ruta_gs', 1000000)::bigint)
  from public.conductores c
  join public.niveles_conductor n on n.codigo = c.nivel
  left join public.vehiculos v on v.id = p_vehiculo and v.conductor_id = c.id
  where c.id = p_conductor;
$$;

-- Si un conductor suspendido por el sistema vuelve a tener todo al día, se reactiva solo
create or replace function public.pe_reactivar_si_corresponde(p_conductor uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.conductores;
begin
  select * into v from public.conductores where id = p_conductor;
  if v.estado = 'suspendido' and v.suspension_auto
     and coalesce(array_length(public.pe_faltantes_conductor(p_conductor), 1), 0) = 0 then
    update public.conductores set estado = 'aprobado', suspension_auto = false, motivo = null, actualizado_en = now() where id = p_conductor;
    perform public.pe_auditar('conductor', p_conductor::text, 'reactivado_automatico');
    perform public.notificar(v.perfil_id, 'Ya podés volver a tomar rutas', 'Tus documentos están al día.', '/envios/conductor', null, true);
  end if;
end;
$$;

create or replace function public.pe_revisar_documento(p_doc uuid, p_estado text, p_motivo text default null, p_vence date default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.docs_logistica;
  v_perfil uuid;
  v_nombre text;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if p_estado not in ('aprobado', 'rechazado') then raise exception 'Estado no válido'; end if;
  if p_estado = 'rechazado' and coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  select * into d from public.docs_logistica where id = p_doc for update;
  if not found then raise exception 'Documento no encontrado'; end if;
  if d.estado not in ('pendiente', 'aprobado', 'rechazado') then raise exception 'Ese documento ya fue reemplazado'; end if;
  if p_estado = 'aprobado' and coalesce(p_vence, d.vence) is not null and coalesce(p_vence, d.vence) < current_date then
    raise exception 'El documento está vencido';
  end if;
  if p_estado = 'aprobado' and coalesce(p_vence, d.vence) is null
     and exists (select 1 from public.docs_requeridos r where r.dueno = d.dueno and r.tipo = d.tipo and r.con_vencimiento) then
    raise exception 'Cargá la fecha de vencimiento antes de aprobar';
  end if;
  update public.docs_logistica set estado = p_estado, motivo = nullif(trim(coalesce(p_motivo, '')), ''),
    vence = coalesce(p_vence, vence), revisado_en = now(), revisado_por = auth.uid(), avisado_en = null
  where id = p_doc;
  if p_estado = 'aprobado' then
    -- el aprobado anterior del mismo tipo queda reemplazado
    update public.docs_logistica set estado = 'reemplazado'
    where id <> p_doc and dueno = d.dueno and tipo = d.tipo and estado in ('aprobado', 'vencido', 'rechazado', 'pendiente')
      and conductor_id is not distinct from d.conductor_id and vehiculo_id is not distinct from d.vehiculo_id
      and comercio_id is not distinct from d.comercio_id and creado_en < d.creado_en;
  end if;
  perform public.pe_auditar('documento', p_doc::text, p_estado, jsonb_build_object('tipo', d.tipo, 'motivo', p_motivo, 'vence', coalesce(p_vence, d.vence)));
  select nombre into v_nombre from public.docs_requeridos where dueno = d.dueno and tipo = d.tipo;
  if d.conductor_id is not null then
    select perfil_id into v_perfil from public.conductores where id = d.conductor_id;
    if p_estado = 'rechazado' then
      perform public.notificar(v_perfil, 'Revisá un documento', v_nombre || ': ' || p_motivo, '/envios/conductor', null, true);
    else
      perform public.pe_reactivar_si_corresponde(d.conductor_id);
    end if;
  elsif d.comercio_id is not null and p_estado = 'rechazado' then
    select perfil_id into v_perfil from public.comercios_logisticos where id = d.comercio_id;
    perform public.notificar(v_perfil, 'Revisá un documento', v_nombre || ': ' || p_motivo, '/envios/comercio', null, true);
  end if;
end;
$$;

create or replace function public.pe_revisar_vehiculo(p_vehiculo uuid, p_estado text, p_motivo text default null, p_valor_max bigint default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.vehiculos;
  v_perfil uuid;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if p_estado not in ('aprobado', 'rechazado') then raise exception 'Estado no válido'; end if;
  if p_estado = 'rechazado' and coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  update public.vehiculos set estado = p_estado, motivo = nullif(trim(coalesce(p_motivo, '')), ''),
    valor_max_gs = case when p_valor_max is null then valor_max_gs when p_valor_max <= 0 then null else p_valor_max end,
    actualizado_en = now()
  where id = p_vehiculo returning * into v;
  if not found then raise exception 'Vehículo no encontrado'; end if;
  perform public.pe_auditar('vehiculo', p_vehiculo::text, p_estado, jsonb_build_object('motivo', p_motivo, 'valor_max_gs', p_valor_max));
  select perfil_id into v_perfil from public.conductores where id = v.conductor_id;
  if p_estado = 'rechazado' then
    perform public.notificar(v_perfil, 'Revisá tu vehículo', v.marca || ' ' || v.modelo || ': ' || p_motivo, '/envios/conductor', null, true);
  else
    perform public.pe_reactivar_si_corresponde(v.conductor_id);
  end if;
end;
$$;

create or replace function public.pe_revisar_conductor(p_conductor uuid, p_estado text, p_motivo text default null, p_nivel text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.conductores;
  v_falta text[];
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if p_estado not in ('aprobado', 'rechazado', 'suspendido') then raise exception 'Estado no válido'; end if;
  if p_estado <> 'aprobado' and coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  if p_nivel is not null and not exists (select 1 from public.niveles_conductor where codigo = p_nivel) then raise exception 'Nivel no válido'; end if;
  if p_estado = 'aprobado' then
    v_falta := public.pe_faltantes_conductor(p_conductor);
    if coalesce(array_length(v_falta, 1), 0) > 0 then
      raise exception 'Antes de aprobar falta: %', array_to_string(v_falta, ', ');
    end if;
  end if;
  update public.conductores set estado = p_estado, suspension_auto = false, motivo = nullif(trim(coalesce(p_motivo, '')), ''),
    nivel = coalesce(p_nivel, nivel), revisado_en = now(), actualizado_en = now()
  where id = p_conductor returning * into v;
  if not found then raise exception 'Conductor no encontrado'; end if;
  perform public.pe_auditar('conductor', p_conductor::text, p_estado, jsonb_build_object('motivo', p_motivo, 'nivel', v.nivel));
  perform public.notificar(v.perfil_id,
    case p_estado when 'aprobado' then 'Ya sos conductor de Pasamanos Envíos' when 'rechazado' then 'Revisá tu solicitud de conductor' else 'Cuenta de conductor suspendida' end,
    case p_estado when 'aprobado' then 'Cuando haya rutas en tu zona te van a aparecer para aceptar.' else coalesce(p_motivo, '') end,
    '/envios/conductor', null, true);
end;
$$;

create or replace function public.pe_cambiar_nivel(p_conductor uuid, p_nivel text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_antes text;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if not exists (select 1 from public.niveles_conductor where codigo = p_nivel) then raise exception 'Nivel no válido'; end if;
  select nivel into v_antes from public.conductores where id = p_conductor for update;
  if not found then raise exception 'Conductor no encontrado'; end if;
  update public.conductores set nivel = p_nivel, actualizado_en = now() where id = p_conductor;
  perform public.pe_auditar('conductor', p_conductor::text, 'nivel', jsonb_build_object('antes', v_antes, 'despues', p_nivel));
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Parámetros editables por el admin
-- ─────────────────────────────────────────────────────────────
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
  -- ajustes pe_*
  for k in select jsonb_object_keys(coalesce(p -> 'ajustes', '{}'::jsonb)) loop
    if k not in ('pe_modo_prueba', 'pe_tope_paquete_gs', 'pe_tope_ruta_gs', 'pe_aviso_vencimiento_dias', 'pe_precio_combustible_gs', 'pe_radio_km') then
      raise exception 'Parámetro no válido: %', k;
    end if;
    if public.pe_num(p -> 'ajustes', k) is null or public.pe_num(p -> 'ajustes', k) < 0 then raise exception 'Valor no válido en %', k; end if;
    insert into public.ajustes (clave, valor) values (k, public.pe_num(p -> 'ajustes', k))
    on conflict (clave) do update set valor = excluded.valor;
  end loop;
  -- niveles
  for r in select * from jsonb_array_elements(coalesce(p -> 'niveles', '[]'::jsonb)) loop
    update public.niveles_conductor set tope_paquete_gs = greatest(0, public.pe_num(r, 'tope_paquete_gs'))::bigint,
      tope_ruta_gs = greatest(0, public.pe_num(r, 'tope_ruta_gs'))::bigint
    where codigo = r ->> 'codigo';
  end loop;
  -- tipos de vehículo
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
  -- zonas
  for r in select * from jsonb_array_elements(coalesce(p -> 'zonas', '[]'::jsonb)) loop
    insert into public.zonas_envio (departamento, activo) values (r ->> 'departamento', coalesce((r ->> 'activo')::boolean, true))
    on conflict (departamento) do update set activo = excluded.activo;
  end loop;
  perform public.pe_auditar('parametro', 'pasamanos_envios', 'guardado', p);
end;
$$;

-- Aceptación de las condiciones (borrador, en modo prueba)
create or replace function public.pe_aceptar(p_documento text, p_version text, p_hash text, p_ip text, p_user_agent text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Tenés que iniciar sesión'; end if;
  if p_documento not in ('comercio', 'conductor') then raise exception 'Documento no válido'; end if;
  if exists (select 1 from public.aceptaciones_logistica where perfil_id = auth.uid() and documento = p_documento
             and version = p_version and hash_texto = p_hash) then
    return;
  end if;
  insert into public.aceptaciones_logistica (perfil_id, documento, version, hash_texto, ip, user_agent)
  values (auth.uid(), p_documento, left(p_version, 20), left(p_hash, 80), left(coalesce(p_ip, ''), 60), left(coalesce(p_user_agent, ''), 400));
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Vencimientos: avisos y suspensión automática (todos los días, 6:10 de Paraguay)
-- ─────────────────────────────────────────────────────────────
create or replace function public.pe_procesar_vencimientos()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dias int := public.pe_param('pe_aviso_vencimiento_dias', 15)::int;
  d record;
  c record;
  v_avisos int := 0;
  v_vencidos int := 0;
  v_susp int := 0;
  v_falta text[];
begin
  -- avisos de documentos que vencen pronto (una vez por documento)
  for d in
    select dl.id, dl.vence, r.nombre, coalesce(co.perfil_id, cm.perfil_id) as perfil, dl.dueno
    from public.docs_logistica dl
    join public.docs_requeridos r on r.dueno = dl.dueno and r.tipo = dl.tipo
    left join public.conductores co on co.id = dl.conductor_id
    left join public.comercios_logisticos cm on cm.id = dl.comercio_id
    where dl.estado = 'aprobado' and dl.vence is not null and dl.avisado_en is null
      and dl.vence between current_date and current_date + v_dias
  loop
    perform public.notificar(d.perfil, 'Un documento vence pronto',
      d.nombre || ' vence el ' || to_char(d.vence, 'DD/MM/YYYY') || '. Subí el nuevo para no quedar sin rutas.',
      case when d.dueno = 'comercio' then '/envios/comercio' else '/envios/conductor' end, null, true);
    update public.docs_logistica set avisado_en = now() where id = d.id;
    v_avisos := v_avisos + 1;
  end loop;

  -- documentos vencidos
  update public.docs_logistica set estado = 'vencido'
  where estado = 'aprobado' and vence is not null and vence < current_date;
  get diagnostics v_vencidos = row_count;

  -- conductores aprobados a los que les falta algo obligatorio → suspensión automática
  for c in select id, perfil_id from public.conductores where estado = 'aprobado' loop
    v_falta := public.pe_faltantes_conductor(c.id);
    if coalesce(array_length(v_falta, 1), 0) > 0 then
      update public.conductores set estado = 'suspendido', suspension_auto = true,
        motivo = 'Falta o venció: ' || array_to_string(v_falta, ', '), actualizado_en = now()
      where id = c.id;
      perform public.pe_auditar('conductor', c.id::text, 'suspendido_automatico', jsonb_build_object('falta', v_falta));
      perform public.notificar(c.perfil_id, 'No podés tomar rutas por ahora',
        'Falta o venció: ' || array_to_string(v_falta, ', ') || '. Subí el documento y se reactiva solo cuando lo aprobemos.',
        '/envios/conductor', null, true);
      v_susp := v_susp + 1;
    end if;
  end loop;
  if v_susp > 0 then
    perform public.notificar_equipo('Conductores suspendidos', v_susp || ' conductor(es) suspendidos por documentos vencidos.', '/admin/pasamanos-envios/conductores', null, true);
  end if;
  return jsonb_build_object('avisos', v_avisos, 'vencidos', v_vencidos, 'suspendidos', v_susp);
end;
$$;

do $$ begin
  perform cron.unschedule('pasamanos-envios-documentos');
exception when others then null;
end $$;
select cron.schedule('pasamanos-envios-documentos', '10 9 * * *', 'select public.pe_procesar_vencimientos()');

-- Resumen para el admin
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
    'modo_prueba', public.pe_param('pe_modo_prueba', 1) = 1);
end;
$$;

-- Estado del conductor para su propio panel
create or replace function public.pe_mi_conductor()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.conductores;
  l record;
begin
  select * into v from public.conductores where perfil_id = auth.uid();
  if not found then return null; end if;
  select * into l from public.pe_limite_valor(v.id);
  return jsonb_build_object(
    'id', v.id, 'estado', v.estado, 'nivel', v.nivel,
    'faltantes', to_jsonb(public.pe_faltantes_conductor(v.id)),
    'habilitado', public.pe_conductor_habilitado(v.id),
    'tope_paquete_gs', l.por_paquete_gs, 'tope_ruta_gs', l.por_ruta_gs);
end;
$$;

-- Admin: qué le falta a cada conductor, si está habilitado y sus topes
create or replace function public.pe_estado_conductores()
returns table (conductor_id uuid, faltantes text[], habilitado boolean, tope_paquete_gs bigint, tope_ruta_gs bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  return query
    select c.id, public.pe_faltantes_conductor(c.id), public.pe_conductor_habilitado(c.id), l.por_paquete_gs, l.por_ruta_gs
    from public.conductores c cross join lateral public.pe_limite_valor(c.id) l;
end;
$$;

-- Permisos de ejecución
revoke execute on function public.pe_auditar(text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.pe_reactivar_si_corresponde(uuid) from public, anon, authenticated;
revoke execute on function public.pe_procesar_vencimientos() from public, anon, authenticated;
revoke execute on function public.pe_doc_vigente(text, uuid, uuid, text) from public, anon;
revoke execute on function public.pe_vehiculo_listo(uuid) from public, anon;
revoke execute on function public.pe_faltantes_conductor(uuid) from public, anon;
revoke execute on function public.pe_conductor_habilitado(uuid) from public, anon;
revoke execute on function public.pe_limite_valor(uuid, uuid) from public, anon;
grant execute on function public.pe_solicitar_comercio(jsonb), public.pe_guardar_sucursal(jsonb), public.pe_solicitar_conductor(jsonb),
  public.pe_guardar_vehiculo(jsonb), public.pe_cargar_documento(text, uuid, text, text[], text, date),
  public.pe_aceptar(text, text, text, text, text), public.pe_mi_conductor(),
  public.pe_revisar_comercio(uuid, text, text), public.pe_revisar_documento(uuid, text, text, date),
  public.pe_revisar_vehiculo(uuid, text, text, bigint), public.pe_revisar_conductor(uuid, text, text, text),
  public.pe_cambiar_nivel(uuid, text), public.pe_guardar_parametros(jsonb), public.pe_resumen_admin(),
  public.pe_estado_conductores()
  to authenticated;
revoke execute on function public.pe_faltantes_conductor(uuid) from authenticated;
revoke execute on function public.pe_conductor_habilitado(uuid) from authenticated;
revoke execute on function public.pe_limite_valor(uuid, uuid) from authenticated;
revoke execute on function public.pe_doc_vigente(text, uuid, uuid, text) from authenticated;
revoke execute on function public.pe_vehiculo_listo(uuid) from authenticated;
