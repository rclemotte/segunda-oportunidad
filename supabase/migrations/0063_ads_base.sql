-- 0063 · Pasamanos Ads · Tanda 1: anunciantes, espacios con cupos, tarifas, campañas y condiciones
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0011 (planes, plan_de), 0037 (notificar, notificar_equipo), 0048 (proveedores con cuenta, lotes)
-- y 0058 (pe_txt, pe_num, pe_lista).
--
-- Decisiones de Riccardo (2026-12-13, "Si a todo"):
-- * Los destacados que trae el plan siguen gratis y aparte. Lo pago sale con la etiqueta "Patrocinado".
-- * Por ahora solo se cobra por duración (24 h, 7, 15, 30 días o fechas a medida). CPM y CPC quedan
--   preparados en las tablas pero apagados.
-- * Precio por día, editable: producto Gs 5.000, búsqueda Gs 8.000, tienda o mayorista Gs 15.000,
--   banner por categoría Gs 25.000, banner principal Gs 50.000.
-- * Descuento por plan: Habitual 10%, Profesional 20%. Banners y segmentación avanzada: solo
--   Profesional (o anunciantes externos aprobados).
-- * Los vendedores contratan directo; marcas, bancos y comercios externos se registran y el admin aprueba.
-- * Patrocinar algo que ya está publicado se aprueba solo; los banners (imágenes) los revisa el admin.
-- * Pago solo por transferencia (tanda 2). Se activa con el pago validado y la fecha de inicio.
-- * Saturación: 1 patrocinado cada 6 productos, banner principal hasta 3 rotando, misma persona
--   ve el mismo anuncio hasta 3 veces por día (se aplica en la tanda 3).
-- * El banner principal se puede comprar exclusivo (ocupa los 3 lugares) por fecha.
-- * Segmentación solo por contexto; el anunciante ve totales, nunca datos de personas.
-- En esta tanda se crean las campañas y se reserva el lugar; el pago y la activación llegan en la tanda 2.

select set_config('app.sistema', 'si', false);

-- ─────────────────────────────────────────────────────────────
-- Parámetros (Admin → Ads → Parámetros)
-- ─────────────────────────────────────────────────────────────
insert into public.ajustes (clave, valor) values
  ('ads_activo', 1),                 -- 0 = nadie puede crear campañas nuevas
  ('ads_desc_emprende_pct', 10),     -- descuento del plan Habitual
  ('ads_desc_pro_pct', 20),          -- descuento del plan Profesional (y Business)
  ('ads_reserva_pago_horas', 48),    -- el lugar queda reservado este tiempo esperando la transferencia
  ('ads_max_dias', 90),              -- duración máxima de una campaña
  ('ads_anticipacion_max_dias', 120),-- hasta cuántos días adelante se puede reservar
  ('ads_patrocinados_cada', 6),      -- como mucho 1 producto patrocinado cada N productos
  ('ads_frecuencia_dia', 3),         -- veces por día que la misma persona ve el mismo anuncio
  ('ads_aviso_renovar_dias', 2),     -- aviso antes de que termine una campaña
  ('ads_cpm_activo', 0),             -- preparado, apagado
  ('ads_cpc_activo', 0)              -- preparado, apagado
on conflict (clave) do nothing;

create or replace function public.ads_param(p_clave text, p_defecto numeric)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select valor from public.ajustes where clave = p_clave), p_defecto);
$$;

-- Día calendario de Paraguay → instante en que empieza
create or replace function public.ads_dia_inicio(p_dia date)
returns timestamptz
language sql
immutable
as $$
  select (p_dia::timestamp at time zone 'America/Asuncion');
$$;

create or replace function public.ads_hoy()
returns date
language sql
stable
as $$
  select (now() at time zone 'America/Asuncion')::date;
$$;

-- ─────────────────────────────────────────────────────────────
-- Espacios publicitarios (inventario) y tarifas
-- ─────────────────────────────────────────────────────────────
create table if not exists public.ads_espacios (
  codigo text primary key,
  nombre text not null,
  descripcion text not null default '',
  ubicacion text not null default '',         -- dónde aparece, en palabras
  objetivo text not null check (objetivo in ('prenda', 'tienda', 'proveedor', 'lote', 'imagen')),
  precio_dia_gs bigint not null default 0 check (precio_dia_gs >= 0),
  precio_exclusivo_dia_gs bigint check (precio_exclusivo_dia_gs is null or precio_exclusivo_dia_gs >= 0),
  cupo int not null default 1 check (cupo >= 1),            -- anuncios a la vez (en prendas: productos a la vez)
  cupo_por_categoria boolean not null default false,        -- el cupo se cuenta por categoría
  max_items int not null default 1 check (max_items >= 1),  -- productos por campaña
  permite_exclusivo boolean not null default false,
  solo_profesional boolean not null default false,          -- vendedores: solo plan Profesional
  para_externos boolean not null default false,             -- lo pueden contratar anunciantes que no venden
  aprobacion_auto boolean not null default true,            -- false = el admin revisa cada anuncio
  cpm_gs bigint,                                            -- preparado (apagado): precio cada 1.000 impresiones
  cpc_gs bigint,                                            -- preparado (apagado): precio por clic válido
  ancho int,                                                -- medida sugerida de la imagen
  alto int,
  activo boolean not null default true,
  orden int not null default 0,
  actualizado_en timestamptz not null default now()
);

insert into public.ads_espacios (codigo, nombre, descripcion, ubicacion, objetivo, precio_dia_gs, precio_exclusivo_dia_gs, cupo,
  cupo_por_categoria, max_items, permite_exclusivo, solo_profesional, para_externos, aprobacion_auto, ancho, alto, activo, orden) values
  ('producto', 'Productos patrocinados', 'Tus productos aparecen entre los demás, con la etiqueta "Patrocinado".',
   'Portada y Explorar', 'prenda', 5000, null, 48, false, 10, false, false, false, true, null, null, true, 1),
  ('busqueda', 'Primeros en la búsqueda', 'Tus productos salen arriba cuando alguien busca algo relacionado.',
   'Resultados de búsqueda', 'prenda', 8000, null, 48, false, 10, false, false, false, true, null, null, true, 2),
  ('ficha', 'En fichas de otros productos', 'Tus productos aparecen como sugerencia dentro de fichas de productos parecidos.',
   'Ficha de producto · "También te puede gustar"', 'prenda', 5000, null, 48, false, 10, false, false, false, true, null, null, true, 3),
  ('tienda', 'Tienda destacada', 'Tu tienda aparece primero en la franja de tiendas.',
   'Portada y página de Tiendas', 'tienda', 15000, null, 8, false, 1, false, false, false, true, null, null, true, 4),
  ('mayorista', 'Mayorista destacado', 'Tu empresa aparece primero entre los proveedores mayoristas.',
   'Mayoristas', 'proveedor', 15000, null, 6, false, 1, false, false, false, true, null, null, true, 5),
  ('remate', 'Remate patrocinado', 'Tu lote o remate aparece primero en Mayoristas → Lotes.',
   'Mayoristas → Lotes y remates', 'lote', 15000, null, 6, false, 1, false, false, false, true, null, null, true, 6),
  ('banner_categoria', 'Banner por categoría', 'Una imagen arriba de una categoría (Mujer, Hombre, Calzados…).',
   'Arriba de cada categoría', 'imagen', 25000, null, 3, true, 1, false, true, true, false, 1200, 300, true, 7),
  ('banner_principal', 'Banner principal', 'La imagen grande de la portada. Rotan hasta 3 anunciantes, o uno solo si es exclusivo.',
   'Portada, arriba de todo', 'imagen', 50000, 150000, 3, false, 1, true, true, true, false, 1200, 400, true, 8),
  ('financiero', 'Campaña de aliado financiero', 'Bancos, cooperativas y aseguradoras con autorización vigente.',
   'Beneficios y checkout', 'imagen', 25000, null, 2, false, 1, false, true, true, false, 1200, 300, false, 9),
  ('envios', 'Pasamanos Envíos', 'Espacio en el seguimiento de envíos. Se habilita cuando salga del modo prueba.',
   'Seguimiento de envíos', 'imagen', 15000, null, 2, false, 1, false, true, true, false, 1200, 300, false, 10)
on conflict (codigo) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Anunciantes
-- ─────────────────────────────────────────────────────────────
create table if not exists public.ads_anunciantes (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  perfil_id uuid not null unique references public.perfiles (id) on delete cascade,
  tipo text not null check (tipo in ('vendedor', 'mayorista', 'comercio', 'marca', 'banco', 'cooperativa', 'aseguradora', 'otro')),
  nombre text not null,
  razon_social text not null default '',
  ruc text not null default '',
  representante text not null default '',
  telefono text not null default '',
  email text not null default '',
  sitio_web text not null default '',
  rubro text not null default '',
  fact_razon_social text not null default '',
  fact_ruc text not null default '',
  fact_email text not null default '',
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado', 'suspendido')),
  motivo text,
  revisado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Campañas y piezas (lo que se muestra)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.ads_campanas (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  anunciante_id uuid not null references public.ads_anunciantes (id) on delete cascade,
  nombre text not null default '',
  espacio text not null references public.ads_espacios (codigo),
  objetivo text not null default 'visibilidad' check (objetivo in ('visibilidad', 'visitas', 'ventas', 'marca')),
  modalidad text not null default 'duracion' check (modalidad in ('duracion', 'cpm', 'cpc')),
  duracion text not null default '7d' check (duracion in ('24h', '7d', '15d', '30d', 'personalizada')),
  categoria text,                              -- solo banner por categoría
  desde date not null,                         -- primer día (Paraguay)
  hasta date not null,                         -- último día, incluido
  inicio timestamptz not null,
  fin timestamptz not null,
  dias int not null check (dias >= 1),
  exclusivo boolean not null default false,
  -- Segmentación (solo por contexto). Vacío = sin filtro.
  seg_categorias text[] not null default '{}',
  seg_departamentos text[] not null default '{}',
  seg_busquedas text[] not null default '{}',  -- avanzada
  seg_horas int[] not null default '{}',       -- avanzada (0–23, hora de Paraguay)
  seg_perfil text not null default 'todos' check (seg_perfil in ('todos', 'compradores', 'vendedores')),   -- avanzada
  seg_canal text not null default 'todos' check (seg_canal in ('todos', 'minorista', 'mayorista')),       -- avanzada
  -- Precio (se congela al enviar)
  items int not null default 1 check (items >= 1),
  precio_dia_gs bigint not null default 0,
  subtotal_gs bigint not null default 0,
  plan_codigo text,
  descuento_pct numeric not null default 0,
  descuento_gs bigint not null default 0,
  total_gs bigint not null default 0,
  presupuesto_gs bigint,                       -- para CPM/CPC (apagado): tope de gasto
  -- Estado
  estado text not null default 'borrador' check (estado in ('borrador', 'en_revision', 'pendiente_pago', 'programada', 'activa',
    'pausada', 'finalizada', 'rechazada', 'suspendida', 'cancelada')),
  aprobacion text not null default 'no_requiere' check (aprobacion in ('no_requiere', 'pendiente', 'aprobada', 'rechazada')),
  motivo text,
  reserva_hasta timestamptz,                   -- pendiente de pago: hasta cuándo se guarda el lugar
  condiciones_version text,
  renovada_de uuid references public.ads_campanas (id) on delete set null,
  enviada_en timestamptz,
  revisada_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (hasta >= desde),
  check (not (exclusivo and modalidad <> 'duracion'))
);
create index if not exists ads_campanas_anunciante_idx on public.ads_campanas (anunciante_id, creado_en desc);
create index if not exists ads_campanas_espacio_idx on public.ads_campanas (espacio, desde, hasta) where estado not in ('borrador', 'finalizada', 'rechazada', 'cancelada');

create table if not exists public.ads_piezas (
  id uuid primary key default gen_random_uuid(),
  campana_id uuid not null references public.ads_campanas (id) on delete cascade,
  prenda_id uuid references public.prendas (id) on delete cascade,
  vendedor_id uuid references public.vendedores (perfil_id) on delete cascade,
  proveedor_id uuid references public.proveedores (id) on delete cascade,
  lote_id uuid references public.lotes (id) on delete cascade,
  imagen_path text,                -- bucket "anuncios"
  imagen_movil_path text,
  titulo text not null default '',
  texto text not null default '',
  enlace text not null default '', -- ruta interna (/tienda/...) o https:// externo
  orden int not null default 0,
  creado_en timestamptz not null default now()
);
create index if not exists ads_piezas_campana_idx on public.ads_piezas (campana_id);
create index if not exists ads_piezas_prenda_idx on public.ads_piezas (prenda_id) where prenda_id is not null;

-- Condiciones aceptadas por cada anunciante (versión + huella del texto)
create table if not exists public.ads_aceptaciones (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfiles (id) on delete cascade,
  version text not null,
  hash_texto text not null,
  ip text not null default '',
  user_agent text not null default '',
  aceptado_en timestamptz not null default now()
);
create index if not exists ads_aceptaciones_perfil_idx on public.ads_aceptaciones (perfil_id, version);

-- Historial (quién hizo qué)
create table if not exists public.ads_auditoria (
  id bigint generated always as identity primary key,
  entidad text not null,
  entidad_id text not null,
  accion text not null,
  detalle jsonb not null default '{}'::jsonb,
  hecho_por uuid,
  hecho_en timestamptz not null default now()
);
create index if not exists ads_auditoria_entidad_idx on public.ads_auditoria (entidad, entidad_id);

-- ─────────────────────────────────────────────────────────────
-- Seguridad
-- ─────────────────────────────────────────────────────────────
alter table public.ads_espacios enable row level security;
alter table public.ads_anunciantes enable row level security;
alter table public.ads_campanas enable row level security;
alter table public.ads_piezas enable row level security;
alter table public.ads_aceptaciones enable row level security;
alter table public.ads_auditoria enable row level security;

drop policy if exists ads_espacios_leer on public.ads_espacios;
create policy ads_espacios_leer on public.ads_espacios for select using (true);
drop policy if exists ads_anunciantes_ver on public.ads_anunciantes;
create policy ads_anunciantes_ver on public.ads_anunciantes for select using (perfil_id = auth.uid() or public.es_admin());
drop policy if exists ads_campanas_ver on public.ads_campanas;
create policy ads_campanas_ver on public.ads_campanas for select using (
  public.es_admin() or exists (select 1 from public.ads_anunciantes a where a.id = anunciante_id and a.perfil_id = auth.uid()));
drop policy if exists ads_piezas_ver on public.ads_piezas;
create policy ads_piezas_ver on public.ads_piezas for select using (
  public.es_admin() or exists (select 1 from public.ads_campanas c join public.ads_anunciantes a on a.id = c.anunciante_id
    where c.id = campana_id and a.perfil_id = auth.uid()));
drop policy if exists ads_aceptaciones_ver on public.ads_aceptaciones;
create policy ads_aceptaciones_ver on public.ads_aceptaciones for select using (perfil_id = auth.uid() or public.es_admin());
drop policy if exists ads_auditoria_ver on public.ads_auditoria;
create policy ads_auditoria_ver on public.ads_auditoria for select using (public.es_admin());

grant select on public.ads_espacios to anon, authenticated;
grant select on public.ads_anunciantes, public.ads_campanas, public.ads_piezas, public.ads_aceptaciones, public.ads_auditoria to authenticated;
-- Todo cambio pasa por funciones (security definer)

-- Imágenes de anuncios: bucket público (se muestran a todos), cada uno sube en su carpeta
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anuncios', 'anuncios', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists "anuncios: leer" on storage.objects;
create policy "anuncios: leer" on storage.objects for select using (bucket_id = 'anuncios');
drop policy if exists "anuncios: subir en su carpeta" on storage.objects;
create policy "anuncios: subir en su carpeta" on storage.objects for insert to authenticated
  with check (bucket_id = 'anuncios' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "anuncios: borrar lo propio" on storage.objects;
create policy "anuncios: borrar lo propio" on storage.objects for delete to authenticated
  using (bucket_id = 'anuncios' and (storage.foldername(name))[1] = auth.uid()::text);

-- ─────────────────────────────────────────────────────────────
-- Utilidades
-- ─────────────────────────────────────────────────────────────
create or replace function public.ads_auditar(p_entidad text, p_id text, p_accion text, p_detalle jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.ads_auditoria (entidad, entidad_id, accion, detalle, hecho_por)
  values (p_entidad, p_id, p_accion, coalesce(p_detalle, '{}'::jsonb), auth.uid());
$$;

-- Anunciante de la cuenta actual
create or replace function public.ads_mi_anunciante()
returns public.ads_anunciantes
language sql
stable
security definer
set search_path = public
as $$
  select * from public.ads_anunciantes where perfil_id = auth.uid();
$$;

-- Plan vigente del vendedor detrás de un anunciante ('' si no vende en Pasamanos)
create or replace function public.ads_plan_anunciante(p_anunciante uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select public.plan_vigente(v.plan, v.plan_vence_en)
                   from public.ads_anunciantes a join public.vendedores v on v.perfil_id = a.perfil_id
                   where a.id = p_anunciante), '');
$$;

-- ¿Puede usar banners y segmentación avanzada? Profesional/Business, o anunciante externo aprobado.
create or replace function public.ads_es_avanzado(p_anunciante uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.ads_anunciantes a where a.id = p_anunciante and a.estado = 'aprobado'
                 and (a.tipo not in ('vendedor', 'mayorista') or public.ads_plan_anunciante(a.id) in ('pro', 'business')));
$$;

-- ─────────────────────────────────────────────────────────────
-- Alta de anunciantes
-- ─────────────────────────────────────────────────────────────
-- Vendedores y proveedores aprobados quedan aprobados al instante; los demás esperan al admin.
create or replace function public.ads_solicitar_anunciante(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v public.ads_anunciantes;
  v_tipo text := public.pe_txt(p, 'tipo', 20);
  v_es_vendedor boolean;
  v_es_proveedor boolean;
  v_auto boolean;
  v_id uuid;
  v_web text := public.pe_txt(p, 'sitio_web', 200);
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if v_tipo not in ('vendedor', 'mayorista', 'comercio', 'marca', 'banco', 'cooperativa', 'aseguradora', 'otro') then
    raise exception 'Elegí qué tipo de anunciante sos';
  end if;
  if public.pe_txt(p, 'nombre') = '' or public.pe_txt(p, 'telefono') = '' then
    raise exception 'Completá el nombre y un celular de contacto';
  end if;
  if v_web <> '' and v_web !~* '^https://' then raise exception 'El sitio web tiene que empezar con https://'; end if;
  select exists (select 1 from public.vendedores x where x.perfil_id = v_uid
                 and not x.suspension_definitiva and (x.suspendido_hasta is null or x.suspendido_hasta < now()))
    into v_es_vendedor;
  select exists (select 1 from public.proveedores x where x.perfil_id = v_uid and x.estado = 'aprobado') into v_es_proveedor;
  if v_tipo = 'vendedor' and not v_es_vendedor then raise exception 'Para anunciar como vendedor primero tenés que tener tu cuenta de vendedor'; end if;
  if v_tipo = 'mayorista' and not v_es_proveedor then raise exception 'Para anunciar como mayorista tu cuenta de proveedor tiene que estar aprobada'; end if;
  if v_tipo not in ('vendedor', 'mayorista') and (public.pe_txt(p, 'ruc') = '' or public.pe_txt(p, 'representante') = '') then
    raise exception 'Completá el RUC y el nombre del representante';
  end if;
  v_auto := (v_tipo = 'vendedor' and v_es_vendedor) or (v_tipo = 'mayorista' and v_es_proveedor);

  select * into v from public.ads_anunciantes where perfil_id = v_uid for update;
  if found then
    if v.estado = 'suspendido' then raise exception 'Tu cuenta de anunciante está suspendida: escribinos'; end if;
    if v.tipo <> v_tipo and v.estado = 'aprobado' and not v_auto then
      raise exception 'Para cambiar el tipo de anunciante escribinos';
    end if;
    update public.ads_anunciantes set
      tipo = v_tipo, nombre = public.pe_txt(p, 'nombre', 80), razon_social = public.pe_txt(p, 'razon_social', 120),
      ruc = public.pe_txt(p, 'ruc', 20), representante = public.pe_txt(p, 'representante', 120),
      telefono = public.pe_txt(p, 'telefono', 30), email = public.pe_txt(p, 'email', 120), sitio_web = v_web,
      rubro = public.pe_txt(p, 'rubro', 120),
      fact_razon_social = public.pe_txt(p, 'fact_razon_social', 120), fact_ruc = public.pe_txt(p, 'fact_ruc', 20),
      fact_email = public.pe_txt(p, 'fact_email', 120),
      estado = case when v_auto then 'aprobado' when v.estado = 'rechazado' then 'pendiente' else v.estado end,
      motivo = case when v_auto or v.estado = 'rechazado' then null else v.motivo end,
      actualizado_en = now()
    where id = v.id;
    perform public.ads_auditar('anunciante', v.id::text, 'datos_editados');
    if v.estado = 'rechazado' and not v_auto then
      perform public.notificar_equipo('Anunciante para revisar', public.pe_txt(p, 'nombre', 80) || ' corrigió sus datos de Pasamanos Ads.', '/admin/ads/anunciantes', null, true);
    end if;
    return v.id;
  end if;

  insert into public.ads_anunciantes (perfil_id, tipo, nombre, razon_social, ruc, representante, telefono, email, sitio_web, rubro,
    fact_razon_social, fact_ruc, fact_email, estado, revisado_en)
  values (v_uid, v_tipo, public.pe_txt(p, 'nombre', 80), public.pe_txt(p, 'razon_social', 120), public.pe_txt(p, 'ruc', 20),
    public.pe_txt(p, 'representante', 120), public.pe_txt(p, 'telefono', 30), public.pe_txt(p, 'email', 120), v_web,
    public.pe_txt(p, 'rubro', 120), public.pe_txt(p, 'fact_razon_social', 120), public.pe_txt(p, 'fact_ruc', 20),
    public.pe_txt(p, 'fact_email', 120), case when v_auto then 'aprobado' else 'pendiente' end, case when v_auto then now() end)
  returning id into v_id;
  perform public.ads_auditar('anunciante', v_id::text, case when v_auto then 'alta_automatica' else 'alta_solicitada' end);
  if not v_auto then
    perform public.notificar_equipo('Nuevo anunciante', public.pe_txt(p, 'nombre', 80) || ' pide el alta en Pasamanos Ads.', '/admin/ads/anunciantes', null, true);
  end if;
  return v_id;
end;
$$;

create or replace function public.ads_revisar_anunciante(p_id uuid, p_estado text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.ads_anunciantes;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if p_estado not in ('aprobado', 'rechazado', 'suspendido') then raise exception 'Estado no válido'; end if;
  if p_estado <> 'aprobado' and coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  update public.ads_anunciantes set estado = p_estado, motivo = nullif(trim(coalesce(p_motivo, '')), ''), revisado_en = now(), actualizado_en = now()
  where id = p_id returning * into v;
  if not found then raise exception 'Anunciante no encontrado'; end if;
  if p_estado = 'suspendido' then
    -- Lo que no empezó vuelve atrás; lo que corre se suspende (reembolsos: tanda 2)
    update public.ads_campanas set estado = 'cancelada', motivo = 'Anunciante suspendido', actualizado_en = now()
    where anunciante_id = p_id and estado in ('borrador', 'en_revision', 'pendiente_pago');
    update public.ads_campanas set estado = 'suspendida', motivo = 'Anunciante suspendido: ' || p_motivo, actualizado_en = now()
    where anunciante_id = p_id and estado in ('programada', 'activa', 'pausada');
  end if;
  perform public.ads_auditar('anunciante', p_id::text, p_estado, jsonb_build_object('motivo', p_motivo));
  perform public.notificar(v.perfil_id,
    case p_estado when 'aprobado' then 'Ya podés anunciar en Pasamanos' when 'rechazado' then 'Revisá tu solicitud de anunciante' else 'Cuenta de anunciante suspendida' end,
    case p_estado when 'aprobado' then 'Creá tu primera campaña en Pasamanos Ads.' else coalesce(p_motivo, '') end,
    '/anunciar', null, true);
end;
$$;

create or replace function public.ads_aceptar(p_version text, p_hash text, p_ip text, p_user_agent text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Tenés que iniciar sesión'; end if;
  if exists (select 1 from public.ads_aceptaciones where perfil_id = auth.uid() and version = p_version and hash_texto = p_hash) then
    return;
  end if;
  insert into public.ads_aceptaciones (perfil_id, version, hash_texto, ip, user_agent)
  values (auth.uid(), left(p_version, 20), left(p_hash, 80), left(coalesce(p_ip, ''), 60), left(coalesce(p_user_agent, ''), 400));
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Inventario: lugares ocupados por día
-- ─────────────────────────────────────────────────────────────
-- Una campaña ocupa lugar si está en revisión, programada, activa, pausada o esperando el pago
-- dentro de su reserva. Los productos patrocinados ocupan un lugar por producto; un exclusivo ocupa todo.
create or replace function public.ads_ocupa(c public.ads_campanas)
returns boolean
language sql
stable
as $$
  select c.estado in ('en_revision', 'programada', 'activa', 'pausada')
      or (c.estado = 'pendiente_pago' and coalesce(c.reserva_hasta, now()) > now());
$$;

-- Día por día: lugares usados, cupo y si hay un exclusivo
create or replace function public.ads_disponibilidad(p_espacio text, p_categoria text, p_desde date, p_hasta date, p_excluir uuid default null)
returns table (dia date, usados int, cupo int, exclusivo boolean)
language sql
stable
security definer
set search_path = public
as $$
  select d::date,
    coalesce(sum(case when c.exclusivo then e.cupo else c.items end), 0)::int,
    e.cupo,
    coalesce(bool_or(c.exclusivo), false)
  from public.ads_espacios e
  cross join generate_series(p_desde, p_hasta, interval '1 day') d
  left join public.ads_campanas c on c.espacio = e.codigo and c.id is distinct from p_excluir
    and d::date between c.desde and c.hasta and public.ads_ocupa(c)
    and (not e.cupo_por_categoria or c.categoria is not distinct from p_categoria)
  where e.codigo = p_espacio
  group by d, e.cupo
  order by d;
$$;

-- Calendario para el admin: ocupación de cada espacio en los próximos N días
create or replace function public.ads_calendario(p_desde date, p_dias int)
returns table (espacio text, categoria text, dia date, usados int, cupo int, exclusivo boolean)
language sql
stable
security definer
set search_path = public
as $$
  select e.codigo, cat.categoria, x.dia, x.usados, x.cupo, x.exclusivo
  from public.ads_espacios e
  cross join lateral (
    select null::text as categoria where not e.cupo_por_categoria
    union all
    select distinct c.categoria from public.ads_campanas c
    where e.cupo_por_categoria and c.espacio = e.codigo and c.categoria is not null and public.ads_ocupa(c)
  ) cat
  cross join lateral public.ads_disponibilidad(e.codigo, cat.categoria, p_desde, p_desde + greatest(1, least(p_dias, 120)) - 1) x
  where public.es_admin();
$$;

-- ─────────────────────────────────────────────────────────────
-- Cotización
-- ─────────────────────────────────────────────────────────────
-- Fechas: "24h" = 1 día, "7d"/"15d"/"30d" desde el día elegido, "personalizada" = desde/hasta.
-- Devuelve el precio, el descuento del plan, la disponibilidad día por día y los problemas a resolver.
create or replace function public.ads_cotizar(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  a public.ads_anunciantes;
  e public.ads_espacios;
  v_duracion text := coalesce(nullif(public.pe_txt(p, 'duracion', 20), ''), '7d');
  v_desde date;
  v_hasta date;
  v_dias int;
  v_items int := greatest(1, coalesce(public.pe_num(p, 'items'), 1)::int);
  v_excl boolean := coalesce((p ->> 'exclusivo')::boolean, false);
  v_cat text := nullif(public.pe_txt(p, 'categoria', 40), '');
  v_plan text;
  v_desc numeric := 0;
  v_precio bigint;
  v_sub bigint;
  v_desc_gs bigint;
  v_problemas text[] := '{}';
  v_sin_lugar date[];
  v_libres int;
  v_avanzado boolean;
begin
  select * into a from public.ads_anunciantes where perfil_id = auth.uid();
  if not found and not public.es_admin() then raise exception 'Primero registrate como anunciante'; end if;
  if p ? 'anunciante_id' and public.es_admin() then
    select * into a from public.ads_anunciantes where id = (p ->> 'anunciante_id')::uuid;
  end if;
  select * into e from public.ads_espacios where codigo = public.pe_txt(p, 'espacio', 40);
  if not found then raise exception 'Elegí dónde querés aparecer'; end if;

  begin
    v_desde := (p ->> 'desde')::date;
  exception when others then
    v_desde := null;
  end;
  v_desde := coalesce(v_desde, public.ads_hoy());
  v_dias := case v_duracion when '24h' then 1 when '7d' then 7 when '15d' then 15 when '30d' then 30 else null end;
  if v_duracion = 'personalizada' then
    begin
      v_hasta := (p ->> 'hasta')::date;
    exception when others then
      v_hasta := null;
    end;
    if v_hasta is null or v_hasta < v_desde then raise exception 'Elegí la fecha de fin'; end if;
    v_dias := v_hasta - v_desde + 1;
  elsif v_dias is null then
    raise exception 'Duración no válida';
  else
    v_hasta := v_desde + v_dias - 1;
  end if;

  if v_desde < public.ads_hoy() then v_problemas := v_problemas || text 'La fecha de inicio ya pasó'; end if;
  if v_desde > public.ads_hoy() + public.ads_param('ads_anticipacion_max_dias', 120)::int then
    v_problemas := v_problemas || format('Se puede reservar hasta %s días adelante', public.ads_param('ads_anticipacion_max_dias', 120)::int);
  end if;
  if v_dias > public.ads_param('ads_max_dias', 90) then
    v_problemas := v_problemas || format('Una campaña puede durar hasta %s días', public.ads_param('ads_max_dias', 90)::int);
  end if;
  if not e.activo then v_problemas := v_problemas || text 'Este espacio todavía no está disponible'; end if;
  if e.objetivo <> 'prenda' then v_items := 1; end if;
  if v_items > e.max_items then v_problemas := v_problemas || format('Hasta %s productos por campaña', e.max_items); end if;
  if v_excl and not e.permite_exclusivo then v_excl := false; end if;
  if e.cupo_por_categoria and v_cat is null then v_problemas := v_problemas || text 'Elegí la categoría'; end if;

  v_plan := case when a.id is null then '' else public.ads_plan_anunciante(a.id) end;
  v_avanzado := a.id is not null and public.ads_es_avanzado(a.id);
  if e.solo_profesional and not v_avanzado then
    v_problemas := v_problemas || text 'Este espacio es para el plan Profesional o anunciantes de empresa';
  end if;
  if a.id is not null and a.tipo not in ('vendedor', 'mayorista') and not e.para_externos then
    v_problemas := v_problemas || text 'Este espacio es para productos publicados en Pasamanos';
  end if;
  if (coalesce(array_length(public.pe_lista(p, 'seg_busquedas'), 1), 0) > 0
      or jsonb_array_length(case when jsonb_typeof(p -> 'seg_horas') = 'array' then p -> 'seg_horas' else '[]'::jsonb end) > 0
      or coalesce(nullif(public.pe_txt(p, 'seg_perfil', 20), ''), 'todos') <> 'todos'
      or coalesce(nullif(public.pe_txt(p, 'seg_canal', 20), ''), 'todos') <> 'todos')
     and not v_avanzado then
    v_problemas := v_problemas || text 'La segmentación por búsquedas, horarios, perfil y canal es del plan Profesional';
  end if;

  v_desc := case when v_plan = 'emprende' then public.ads_param('ads_desc_emprende_pct', 10)
                 when v_plan in ('pro', 'business') then public.ads_param('ads_desc_pro_pct', 20) else 0 end;
  v_precio := case when v_excl then coalesce(e.precio_exclusivo_dia_gs, e.precio_dia_gs * e.cupo) else e.precio_dia_gs end;
  v_sub := v_precio * v_dias * v_items;
  v_desc_gs := round(v_sub * v_desc / 100.0);

  select array_agg(d.dia order by d.dia), min(d.cupo - d.usados)
    into v_sin_lugar, v_libres
  from public.ads_disponibilidad(e.codigo, v_cat, v_desde, v_hasta, nullif(p ->> 'campana_id', '')::uuid) d
  where d.exclusivo or d.usados + (case when v_excl then d.cupo else v_items end) > d.cupo;
  select min(d.cupo - d.usados) into v_libres
  from public.ads_disponibilidad(e.codigo, v_cat, v_desde, v_hasta, nullif(p ->> 'campana_id', '')::uuid) d;
  if v_sin_lugar is not null then
    v_problemas := v_problemas || format('No hay lugar %s: probá otras fechas', case when array_length(v_sin_lugar, 1) = 1
      then 'el ' || to_char(v_sin_lugar[1], 'DD/MM') else 'del ' || to_char(v_sin_lugar[1], 'DD/MM') || ' al ' || to_char(v_sin_lugar[array_length(v_sin_lugar, 1)], 'DD/MM') end);
  end if;

  return jsonb_build_object(
    'espacio', e.codigo, 'duracion', v_duracion, 'desde', v_desde, 'hasta', v_hasta, 'dias', v_dias, 'items', v_items,
    'exclusivo', v_excl, 'categoria', v_cat,
    'precio_dia_gs', v_precio, 'subtotal_gs', v_sub, 'plan', v_plan, 'descuento_pct', v_desc, 'descuento_gs', v_desc_gs,
    'total_gs', v_sub - v_desc_gs, 'libres', coalesce(v_libres, e.cupo), 'cupo', e.cupo,
    'sin_lugar', coalesce(to_jsonb(v_sin_lugar), '[]'::jsonb),
    'aprobacion_auto', e.aprobacion_auto, 'avanzado', v_avanzado,
    'problemas', to_jsonb(v_problemas));
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Campañas: guardar borrador, enviar, cancelar
-- ─────────────────────────────────────────────────────────────
-- p: {id?, nombre, espacio, objetivo, duracion, desde, hasta, exclusivo, categoria, seg_*, prendas[], tienda (bool),
--     proveedor (bool), lote_id, imagen_path, imagen_movil_path, titulo, texto, enlace, autoriza_marcas (bool)}
create or replace function public.ads_guardar_campana(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.ads_anunciantes;
  e public.ads_espacios;
  c public.ads_campanas;
  q jsonb;
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_prendas uuid[];
  v_lote uuid := nullif(p ->> 'lote_id', '')::uuid;
  v_prov uuid;
  v_img text := nullif(public.pe_txt(p, 'imagen_path', 300), '');
  v_img_m text := nullif(public.pe_txt(p, 'imagen_movil_path', 300), '');
  v_enlace text := public.pe_txt(p, 'enlace', 300);
  v_horas int[];
  v_objetivo text := coalesce(nullif(public.pe_txt(p, 'objetivo', 20), ''), 'visibilidad');
begin
  select * into a from public.ads_anunciantes where perfil_id = auth.uid();
  if not found then raise exception 'Primero registrate como anunciante'; end if;
  if a.estado <> 'aprobado' then raise exception 'Tu cuenta de anunciante todavía no está aprobada'; end if;
  if public.ads_param('ads_activo', 1) = 0 then raise exception 'Pasamanos Ads está pausado: probá más tarde'; end if;
  select * into e from public.ads_espacios where codigo = public.pe_txt(p, 'espacio', 40);
  if not found then raise exception 'Elegí dónde querés aparecer'; end if;
  if v_objetivo not in ('visibilidad', 'visitas', 'ventas', 'marca') then raise exception 'Objetivo no válido'; end if;

  if v_id is not null then
    select * into c from public.ads_campanas where id = v_id and anunciante_id = a.id for update;
    if not found then raise exception 'Campaña no encontrada'; end if;
    if c.estado not in ('borrador', 'rechazada') then raise exception 'Esta campaña ya se envió: no se puede cambiar'; end if;
  end if;

  -- Qué se anuncia (tiene que ser del anunciante)
  if e.objetivo = 'prenda' then
    select coalesce(array_agg(distinct x::uuid), '{}') into v_prendas
    from jsonb_array_elements_text(case when jsonb_typeof(p -> 'prendas') = 'array' then p -> 'prendas' else '[]'::jsonb end) x;
    if coalesce(array_length(v_prendas, 1), 0) = 0 then raise exception 'Elegí al menos un producto'; end if;
    if array_length(v_prendas, 1) > e.max_items then raise exception 'Hasta % productos por campaña', e.max_items; end if;
    if exists (select 1 from unnest(v_prendas) u where not exists (
        select 1 from public.prendas pr where pr.id = u and pr.vendedor_id = a.perfil_id and pr.estado = 'activa' and pr.moderacion = 'ok')) then
      raise exception 'Solo podés patrocinar tus productos publicados y activos';
    end if;
  elsif e.objetivo = 'tienda' then
    if not exists (select 1 from public.vendedores v where v.perfil_id = a.perfil_id and (public.plan_de(v.perfil_id)).muestra_tienda) then
      raise exception 'Para destacar tu tienda necesitás un plan con tienda propia (Habitual o Profesional)';
    end if;
  elsif e.objetivo = 'proveedor' then
    select id into v_prov from public.proveedores where perfil_id = a.perfil_id and estado = 'aprobado';
    if v_prov is null then raise exception 'Solo los proveedores mayoristas aprobados pueden destacarse'; end if;
  elsif e.objetivo = 'lote' then
    if v_lote is null or not exists (select 1 from public.lotes l join public.proveedores pv on pv.id = l.proveedor_id
        where l.id = v_lote and pv.perfil_id = a.perfil_id and l.estado = 'aprobado') then
      raise exception 'Elegí uno de tus lotes aprobados';
    end if;
  else
    if v_img is not null and split_part(v_img, '/', 1) <> a.perfil_id::text then raise exception 'Imagen no válida'; end if;
    if v_img_m is not null and split_part(v_img_m, '/', 1) <> a.perfil_id::text then raise exception 'Imagen no válida'; end if;
    if v_enlace <> '' and v_enlace !~* '^(https://|/)' then raise exception 'El enlace tiene que empezar con https:// o ser una página de Pasamanos'; end if;
  end if;

  select coalesce(array_agg(distinct (h)::int order by (h)::int), '{}') into v_horas
  from jsonb_array_elements_text(case when jsonb_typeof(p -> 'seg_horas') = 'array' then p -> 'seg_horas' else '[]'::jsonb end) h
  where h ~ '^\d{1,2}$' and h::int between 0 and 23;

  q := public.ads_cotizar(p || jsonb_build_object('items', coalesce(array_length(v_prendas, 1), 1), 'campana_id', v_id));

  if v_id is null then
    insert into public.ads_campanas (anunciante_id, espacio, desde, hasta, inicio, fin, dias)
    values (a.id, e.codigo, (q ->> 'desde')::date, (q ->> 'hasta')::date,
      public.ads_dia_inicio((q ->> 'desde')::date), public.ads_dia_inicio((q ->> 'hasta')::date + 1), (q ->> 'dias')::int)
    returning id into v_id;
    perform public.ads_auditar('campana', v_id::text, 'creada');
  end if;

  update public.ads_campanas set
    nombre = coalesce(nullif(public.pe_txt(p, 'nombre', 80), ''), e.nombre),
    espacio = e.codigo, objetivo = v_objetivo, duracion = q ->> 'duracion',
    categoria = q ->> 'categoria',
    desde = (q ->> 'desde')::date, hasta = (q ->> 'hasta')::date,
    inicio = public.ads_dia_inicio((q ->> 'desde')::date), fin = public.ads_dia_inicio((q ->> 'hasta')::date + 1),
    dias = (q ->> 'dias')::int, exclusivo = (q ->> 'exclusivo')::boolean,
    seg_categorias = public.pe_lista(p, 'seg_categorias'), seg_departamentos = public.pe_lista(p, 'seg_departamentos'),
    seg_busquedas = (select coalesce(array_agg(lower(x)), '{}') from unnest(public.pe_lista(p, 'seg_busquedas')) x),
    seg_horas = v_horas,
    seg_perfil = coalesce(nullif(public.pe_txt(p, 'seg_perfil', 20), ''), 'todos'),
    seg_canal = coalesce(nullif(public.pe_txt(p, 'seg_canal', 20), ''), 'todos'),
    items = (q ->> 'items')::int, precio_dia_gs = (q ->> 'precio_dia_gs')::bigint, subtotal_gs = (q ->> 'subtotal_gs')::bigint,
    plan_codigo = nullif(q ->> 'plan', ''), descuento_pct = (q ->> 'descuento_pct')::numeric,
    descuento_gs = (q ->> 'descuento_gs')::bigint, total_gs = (q ->> 'total_gs')::bigint,
    estado = 'borrador', aprobacion = 'no_requiere', motivo = null, reserva_hasta = null,
    actualizado_en = now()
  where id = v_id;

  delete from public.ads_piezas where campana_id = v_id;
  if e.objetivo = 'prenda' then
    insert into public.ads_piezas (campana_id, prenda_id, orden)
    select v_id, u, o::int from unnest(v_prendas) with ordinality as t(u, o);
  elsif e.objetivo = 'tienda' then
    insert into public.ads_piezas (campana_id, vendedor_id, enlace) values (v_id, a.perfil_id,
      '/tienda/' || (select slug from public.vendedores where perfil_id = a.perfil_id));
  elsif e.objetivo = 'proveedor' then
    insert into public.ads_piezas (campana_id, proveedor_id, enlace) values (v_id, v_prov, '/mayoristas/lotes');
  elsif e.objetivo = 'lote' then
    insert into public.ads_piezas (campana_id, lote_id, enlace) values (v_id, v_lote, '/mayoristas/lotes/' || v_lote);
  else
    insert into public.ads_piezas (campana_id, imagen_path, imagen_movil_path, titulo, texto, enlace)
    values (v_id, v_img, v_img_m, public.pe_txt(p, 'titulo', 80), public.pe_txt(p, 'texto', 160), v_enlace);
  end if;
  perform public.ads_auditar('campana', v_id::text, 'guardada', jsonb_build_object('total_gs', q -> 'total_gs'));
  return v_id;
end;
$$;

-- Enviar: congela el precio, reserva el lugar y pasa a revisión o directo a pago
create or replace function public.ads_enviar_campana(p_id uuid, p_version text, p_autoriza boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.ads_anunciantes;
  c public.ads_campanas;
  e public.ads_espacios;
  pz public.ads_piezas;
  q jsonb;
  v_estado text;
begin
  select * into a from public.ads_anunciantes where perfil_id = auth.uid();
  if not found or a.estado <> 'aprobado' then raise exception 'Tu cuenta de anunciante no está aprobada'; end if;
  select * into c from public.ads_campanas where id = p_id and anunciante_id = a.id for update;
  if not found then raise exception 'Campaña no encontrada'; end if;
  if c.estado not in ('borrador', 'rechazada') then raise exception 'Esta campaña ya se envió'; end if;
  if not exists (select 1 from public.ads_aceptaciones where perfil_id = auth.uid() and version = p_version) then
    raise exception 'Tenés que aceptar las condiciones de Pasamanos Ads';
  end if;
  select * into e from public.ads_espacios where codigo = c.espacio;
  select * into pz from public.ads_piezas where campana_id = c.id order by orden limit 1;
  if e.objetivo = 'imagen' then
    if pz.imagen_path is null then raise exception 'Subí la imagen del anuncio'; end if;
    if not coalesce(p_autoriza, false) then
      raise exception 'Confirmá que tenés autorización para usar las marcas, imágenes y textos del anuncio';
    end if;
  end if;
  -- Los productos tienen que seguir activos
  if e.objetivo = 'prenda' and exists (select 1 from public.ads_piezas x join public.prendas pr on pr.id = x.prenda_id
      where x.campana_id = c.id and (pr.estado <> 'activa' or pr.moderacion <> 'ok')) then
    raise exception 'Alguno de los productos ya no está publicado: editá la campaña';
  end if;

  -- Evita que dos envíos simultáneos tomen el mismo lugar
  perform pg_advisory_xact_lock(hashtext('ads:' || c.espacio));
  q := public.ads_cotizar(jsonb_build_object('espacio', c.espacio, 'duracion', c.duracion, 'desde', c.desde, 'hasta', c.hasta,
    'items', c.items, 'exclusivo', c.exclusivo, 'categoria', c.categoria, 'campana_id', c.id,
    'seg_busquedas', to_jsonb(c.seg_busquedas), 'seg_horas', to_jsonb(c.seg_horas), 'seg_perfil', c.seg_perfil, 'seg_canal', c.seg_canal));
  if jsonb_array_length(q -> 'problemas') > 0 then
    raise exception '%', q -> 'problemas' ->> 0;
  end if;

  v_estado := case when e.aprobacion_auto then 'pendiente_pago' else 'en_revision' end;
  update public.ads_campanas set
    estado = v_estado,
    aprobacion = case when e.aprobacion_auto then 'no_requiere' else 'pendiente' end,
    motivo = null,
    precio_dia_gs = (q ->> 'precio_dia_gs')::bigint, subtotal_gs = (q ->> 'subtotal_gs')::bigint,
    plan_codigo = nullif(q ->> 'plan', ''), descuento_pct = (q ->> 'descuento_pct')::numeric,
    descuento_gs = (q ->> 'descuento_gs')::bigint, total_gs = (q ->> 'total_gs')::bigint,
    reserva_hasta = case when e.aprobacion_auto then now() + make_interval(hours => public.ads_param('ads_reserva_pago_horas', 48)::int) end,
    condiciones_version = p_version, enviada_en = now(), actualizado_en = now()
  where id = c.id;
  perform public.ads_auditar('campana', c.id::text, 'enviada', jsonb_build_object('estado', v_estado, 'total_gs', q -> 'total_gs'));
  if v_estado = 'en_revision' then
    perform public.notificar_equipo('Anuncio para revisar', a.nombre || ' envió la campaña #' || c.numero || ' (' || e.nombre || ').', '/admin/ads/campanas', null, true);
  end if;
  return v_estado;
end;
$$;

create or replace function public.ads_cancelar_campana(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ads_campanas;
begin
  select c2.* into c from public.ads_campanas c2 join public.ads_anunciantes a on a.id = c2.anunciante_id
  where c2.id = p_id and (a.perfil_id = auth.uid() or public.es_admin()) for update of c2;
  if not found then raise exception 'Campaña no encontrada'; end if;
  if c.estado not in ('borrador', 'en_revision', 'pendiente_pago', 'rechazada') then
    raise exception 'Una campaña pagada no se cancela desde acá: podés pausarla';
  end if;
  update public.ads_campanas set estado = 'cancelada', reserva_hasta = null, actualizado_en = now() where id = p_id;
  perform public.ads_auditar('campana', p_id::text, 'cancelada');
end;
$$;

-- Admin: aprobar o rechazar el contenido de un anuncio
create or replace function public.ads_revisar_campana(p_id uuid, p_aprobar boolean, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ads_campanas;
  a public.ads_anunciantes;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into c from public.ads_campanas where id = p_id for update;
  if not found then raise exception 'Campaña no encontrada'; end if;
  if c.estado <> 'en_revision' then raise exception 'Esta campaña no está esperando revisión'; end if;
  if not p_aprobar and coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  select * into a from public.ads_anunciantes where id = c.anunciante_id;
  if p_aprobar then
    if c.desde < public.ads_hoy() then
      raise exception 'La fecha de inicio ya pasó: rechazala pidiendo que elija otras fechas';
    end if;
    update public.ads_campanas set estado = 'pendiente_pago', aprobacion = 'aprobada', motivo = null, revisada_en = now(),
      reserva_hasta = now() + make_interval(hours => public.ads_param('ads_reserva_pago_horas', 48)::int), actualizado_en = now()
    where id = p_id;
  else
    update public.ads_campanas set estado = 'rechazada', aprobacion = 'rechazada', motivo = trim(p_motivo), revisada_en = now(),
      reserva_hasta = null, actualizado_en = now()
    where id = p_id;
  end if;
  perform public.ads_auditar('campana', p_id::text, case when p_aprobar then 'aprobada' else 'rechazada' end, jsonb_build_object('motivo', p_motivo));
  perform public.notificar(a.perfil_id,
    case when p_aprobar then 'Tu anuncio fue aprobado' else 'Tu anuncio necesita cambios' end,
    case when p_aprobar then 'Campaña #' || c.numero || ': ya podés pagarla para reservar el lugar.' else 'Campaña #' || c.numero || ': ' || trim(p_motivo) end,
    '/anunciar/campanas/' || p_id, null, true);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Admin: espacios, tarifas y parámetros
-- ─────────────────────────────────────────────────────────────
create or replace function public.ads_guardar_espacio(p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cod text := public.pe_txt(p, 'codigo', 40);
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if not exists (select 1 from public.ads_espacios where codigo = v_cod) then raise exception 'Espacio no encontrado'; end if;
  if coalesce(public.pe_num(p, 'precio_dia_gs'), -1) < 0 or coalesce(public.pe_num(p, 'cupo'), 0) < 1
     or coalesce(public.pe_num(p, 'max_items'), 0) < 1 then
    raise exception 'Revisá precio, cupo y productos por campaña';
  end if;
  if (p ->> 'cpm_gs') is not null and (p ->> 'cpm_gs') <> '' and coalesce(public.pe_num(p, 'cpm_gs'), -1) < 0 then raise exception 'CPM no válido'; end if;
  if (p ->> 'cpc_gs') is not null and (p ->> 'cpc_gs') <> '' and coalesce(public.pe_num(p, 'cpc_gs'), -1) < 0 then raise exception 'CPC no válido'; end if;
  update public.ads_espacios set
    nombre = coalesce(nullif(public.pe_txt(p, 'nombre', 80), ''), nombre),
    descripcion = public.pe_txt(p, 'descripcion', 300),
    precio_dia_gs = public.pe_num(p, 'precio_dia_gs')::bigint,
    precio_exclusivo_dia_gs = nullif(public.pe_num(p, 'precio_exclusivo_dia_gs'), 0)::bigint,
    cupo = public.pe_num(p, 'cupo')::int,
    max_items = public.pe_num(p, 'max_items')::int,
    permite_exclusivo = coalesce((p ->> 'permite_exclusivo')::boolean, permite_exclusivo),
    solo_profesional = coalesce((p ->> 'solo_profesional')::boolean, solo_profesional),
    para_externos = coalesce((p ->> 'para_externos')::boolean, para_externos),
    aprobacion_auto = coalesce((p ->> 'aprobacion_auto')::boolean, aprobacion_auto),
    cpm_gs = nullif(public.pe_num(p, 'cpm_gs'), 0)::bigint,
    cpc_gs = nullif(public.pe_num(p, 'cpc_gs'), 0)::bigint,
    activo = coalesce((p ->> 'activo')::boolean, activo),
    actualizado_en = now()
  where codigo = v_cod;
  perform public.ads_auditar('espacio', v_cod, 'guardado', p);
end;
$$;

create or replace function public.ads_guardar_parametros(p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  k text;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  for k in select jsonb_object_keys(coalesce(p, '{}'::jsonb)) loop
    if k not in ('ads_activo', 'ads_desc_emprende_pct', 'ads_desc_pro_pct', 'ads_reserva_pago_horas', 'ads_max_dias',
                 'ads_anticipacion_max_dias', 'ads_patrocinados_cada', 'ads_frecuencia_dia', 'ads_aviso_renovar_dias') then
      raise exception 'Parámetro no válido: %', k;
    end if;
    if public.pe_num(p, k) is null or public.pe_num(p, k) < 0 then raise exception 'Valor no válido en %', k; end if;
    if k like 'ads_desc_%' and public.pe_num(p, k) > 90 then raise exception 'El descuento no puede pasar de 90%%'; end if;
    insert into public.ajustes (clave, valor) values (k, public.pe_num(p, k))
    on conflict (clave) do update set valor = excluded.valor;
  end loop;
  perform public.ads_auditar('parametro', 'ads', 'guardado', p);
end;
$$;

create or replace function public.ads_resumen_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  return jsonb_build_object(
    'anunciantes_pendientes', (select count(*) from public.ads_anunciantes where estado = 'pendiente'),
    'anunciantes_aprobados', (select count(*) from public.ads_anunciantes where estado = 'aprobado'),
    'campanas_revision', (select count(*) from public.ads_campanas where estado = 'en_revision'),
    'campanas_pago', (select count(*) from public.ads_campanas where estado = 'pendiente_pago' and reserva_hasta > now()),
    'campanas_programadas', (select count(*) from public.ads_campanas where estado = 'programada'),
    'campanas_activas', (select count(*) from public.ads_campanas where estado = 'activa'),
    'reservado_gs', (select coalesce(sum(total_gs), 0) from public.ads_campanas where estado = 'pendiente_pago' and reserva_hasta > now()),
    'activo', public.ads_param('ads_activo', 1) <> 0);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Permisos de las funciones
-- ─────────────────────────────────────────────────────────────
revoke execute on function public.ads_auditar(text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.ads_ocupa(public.ads_campanas) from public, anon;
revoke execute on function public.ads_disponibilidad(text, text, date, date, uuid) from public, anon;
grant execute on function public.ads_param(text, numeric), public.ads_hoy(), public.ads_dia_inicio(date) to anon, authenticated;
grant execute on function public.ads_mi_anunciante(), public.ads_plan_anunciante(uuid), public.ads_es_avanzado(uuid),
  public.ads_solicitar_anunciante(jsonb), public.ads_revisar_anunciante(uuid, text, text), public.ads_aceptar(text, text, text, text),
  public.ads_disponibilidad(text, text, date, date, uuid), public.ads_calendario(date, int), public.ads_cotizar(jsonb),
  public.ads_guardar_campana(jsonb), public.ads_enviar_campana(uuid, text, boolean), public.ads_cancelar_campana(uuid),
  public.ads_revisar_campana(uuid, boolean, text), public.ads_guardar_espacio(jsonb), public.ads_guardar_parametros(jsonb),
  public.ads_resumen_admin()
  to authenticated;
