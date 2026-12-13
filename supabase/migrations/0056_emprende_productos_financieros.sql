-- 0056: Alianzas financieras · tanda 4 — Pasamanos Emprende, productos de las entidades (cuentas, tarjetas,
--       créditos para comerciantes y proveedores) con enlaces oficiales, y registro de referidos e ingresos.
-- 1) productos_financieros: lo que ofrece cada entidad (abrir una cuenta, pedir una tarjeta, asociarse a la cooperativa,
--    crédito comercial, capital operativo, financiación para emprendedores…). Solo se publica con enlace oficial
--    https y con la autorización de la entidad tildada. Pasamanos NO evalúa ni aprueba créditos: solo deriva.
-- 2) derivaciones_financieras: cada vez que alguien toca "Ir a la entidad" se registra (quién, qué producto, desde dónde)
--    y se arma el enlace con el código de referido de Pasamanos. El admin marca las que la entidad confirmó.
-- 3) ingresos_referidos: si la entidad paga por cliente nuevo, el ingreso se anota APARTE (no se mezcla con comisiones
--    de ventas). Cómo se factura lo define el contador.
-- 4) La calculadora del comerciante no necesita base de datos (es una simulación en pantalla).
-- Correr DESPUÉS de 0055.

-- ─────────────────────────────────────────────────────────────
-- 1) Productos de las entidades
-- ─────────────────────────────────────────────────────────────
create table if not exists public.productos_financieros (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades_financieras (id) on delete restrict,
  tipo text not null check (tipo in (
    'cuenta', 'tarjeta', 'asociacion', 'credito_comercial', 'emprendedores', 'capital_operativo', 'importacion', 'otro')),
  titulo text not null check (length(trim(titulo)) between 3 and 120),
  descripcion text not null default '',
  requisitos text not null default '',
  publico text[] not null default '{comerciantes}'
    check (cardinality(publico) > 0 and publico <@ array['compradores', 'comerciantes', 'proveedores']::text[]),
  enlace_url text not null default '' check (enlace_url = '' or enlace_url ~* '^https://[^\s]+$'),
  codigo_referido text not null default '' check (codigo_referido ~ '^[A-Za-z0-9_.-]{0,60}$'),
  param_referido text not null default '' check (param_referido ~ '^[A-Za-z0-9_]{0,30}$'),   -- ej. "ref"
  param_seguimiento text not null default '' check (param_seguimiento ~ '^[A-Za-z0-9_]{0,30}$'), -- ej. "subid": va el n.º de derivación
  autorizado boolean not null default false,       -- la entidad autorizó el enlace y el texto
  remunerado boolean not null default false,       -- la entidad paga por cliente derivado (interno)
  remuneracion text not null default '',           -- ej. "Gs 20.000 por cuenta abierta" (interno)
  estado text not null default 'borrador' check (estado in ('borrador', 'publicado', 'pausado')),
  desde date,
  hasta date,
  orden int not null default 0,
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (hasta is null or desde is null or hasta >= desde),
  check (estado <> 'publicado' or (autorizado and enlace_url <> ''))
);
create index if not exists productos_financieros_entidad_idx on public.productos_financieros (entidad_id);

alter table public.productos_financieros enable row level security;
drop policy if exists productos_financieros_admin on public.productos_financieros;
create policy productos_financieros_admin on public.productos_financieros for all using (public.es_admin()) with check (public.es_admin());
grant select, insert, update, delete on public.productos_financieros to authenticated;

-- Al suspender una entidad, sus productos publicados se pausan (igual que sus promociones)
create or replace function public.entidad_suspendida_productos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado = 'suspendida' and old.estado <> 'suspendida' then
    update public.productos_financieros set estado = 'pausado', actualizado_en = now() where entidad_id = new.id and estado = 'publicado';
  end if;
  return new;
end;
$$;
drop trigger if exists entidad_suspendida_productos on public.entidades_financieras;
create trigger entidad_suspendida_productos after update of estado on public.entidades_financieras
  for each row execute function public.entidad_suspendida_productos();

-- No se publica un producto de una entidad suspendida
create or replace function public.producto_financiero_validar()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.actualizado_en := now();
  if new.estado = 'publicado' and exists (select 1 from public.entidades_financieras e where e.id = new.entidad_id and e.estado = 'suspendida') then
    raise exception 'La entidad está suspendida: no se puede publicar';
  end if;
  return new;
end;
$$;
drop trigger if exists producto_financiero_validar on public.productos_financieros;
create trigger producto_financiero_validar before insert or update on public.productos_financieros
  for each row execute function public.producto_financiero_validar();

-- ─────────────────────────────────────────────────────────────
-- 2) Lectura pública: solo lo publicado y vigente, sin datos internos
-- ─────────────────────────────────────────────────────────────
create or replace function public.productos_financieros_para(p_publico text default null)
returns table (
  id uuid, tipo text, titulo text, descripcion text, requisitos text, publico text[], hasta date,
  entidad_id uuid, entidad text, entidad_tipo text, logo_path text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.tipo, p.titulo, p.descripcion, p.requisitos, p.publico, p.hasta,
         e.id, e.nombre, e.tipo, case when e.logo_autorizado then e.logo_path end
  from public.productos_financieros p
  join public.entidades_financieras e on e.id = p.entidad_id
  where p.estado = 'publicado' and p.autorizado and p.enlace_url <> '' and e.estado = 'activa'
    and (p.desde is null or p.desde <= (now() at time zone 'America/Asuncion')::date)
    and (p.hasta is null or p.hasta >= (now() at time zone 'America/Asuncion')::date)
    and (p_publico is null or p_publico = any (p.publico))
  order by p.orden, e.nombre, p.titulo;
$$;
grant execute on function public.productos_financieros_para(text) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3) Derivaciones (referidos)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.derivaciones_financieras (
  id bigint generated always as identity primary key,
  producto_id uuid not null references public.productos_financieros (id) on delete cascade,
  entidad_id uuid not null references public.entidades_financieras (id) on delete cascade,
  perfil_id uuid references public.perfiles (id) on delete set null,
  origen text not null default 'otro' check (origen in ('beneficios', 'emprende', 'proveedor', 'mayoristas', 'otro')),
  estado text not null default 'derivado' check (estado in ('derivado', 'confirmado', 'rechazado')),
  estado_en timestamptz,
  creado_en timestamptz not null default now()
);
create index if not exists derivaciones_producto_idx on public.derivaciones_financieras (producto_id, creado_en desc);
create index if not exists derivaciones_entidad_idx on public.derivaciones_financieras (entidad_id, creado_en desc);

alter table public.derivaciones_financieras enable row level security;
drop policy if exists derivaciones_admin on public.derivaciones_financieras;
create policy derivaciones_admin on public.derivaciones_financieras for all using (public.es_admin()) with check (public.es_admin());
grant select, update, delete on public.derivaciones_financieras to authenticated;

-- Registra la derivación y devuelve el enlace oficial con el código de referido de Pasamanos.
-- Solo productos publicados: nunca redirige a una dirección que no cargó el admin.
create or replace function public.derivar_producto_financiero(p_producto uuid, p_origen text default 'otro')
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_p public.productos_financieros;
  v_id bigint;
  v_url text;
  v_yo uuid := auth.uid();
begin
  select p.* into v_p from public.productos_financieros p
  join public.entidades_financieras e on e.id = p.entidad_id
  where p.id = p_producto and p.estado = 'publicado' and p.autorizado and p.enlace_url <> '' and e.estado = 'activa'
    and (p.hasta is null or p.hasta >= (now() at time zone 'America/Asuncion')::date);
  if not found then return null; end if;

  -- Un mismo usuario tocando varias veces el mismo producto en 10 minutos cuenta una sola vez
  select d.id into v_id from public.derivaciones_financieras d
  where v_yo is not null and d.perfil_id = v_yo and d.producto_id = p_producto and d.creado_en > now() - interval '10 minutes'
  order by d.creado_en desc limit 1;
  if v_id is null then
    insert into public.derivaciones_financieras (producto_id, entidad_id, perfil_id, origen)
    values (p_producto, v_p.entidad_id, v_yo,
            case when p_origen in ('beneficios', 'emprende', 'proveedor', 'mayoristas') then p_origen else 'otro' end)
    returning id into v_id;
  end if;

  v_url := v_p.enlace_url;
  if v_p.param_referido <> '' and v_p.codigo_referido <> '' then
    v_url := v_url || case when position('?' in v_url) > 0 then '&' else '?' end || v_p.param_referido || '=' || v_p.codigo_referido;
  end if;
  if v_p.param_seguimiento <> '' then
    v_url := v_url || case when position('?' in v_url) > 0 then '&' else '?' end || v_p.param_seguimiento || '=PM' || v_id;
  end if;
  return v_url;
end;
$$;
grant execute on function public.derivar_producto_financiero(uuid, text) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 4) Ingresos por referidos (aparte de las comisiones de ventas)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.ingresos_referidos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades_financieras (id) on delete restrict,
  producto_id uuid references public.productos_financieros (id) on delete set null,
  periodo date not null,                       -- primer día del mes que liquida la entidad
  clientes int not null default 0 check (clientes >= 0),
  monto_gs bigint not null check (monto_gs >= 0),
  estado text not null default 'a_cobrar' check (estado in ('a_cobrar', 'cobrado', 'anulado')),
  cobrado_en date,
  factura text not null default '',            -- n.º de factura emitida a la entidad
  nota text not null default '',
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now()
);
create index if not exists ingresos_referidos_periodo_idx on public.ingresos_referidos (periodo desc);

alter table public.ingresos_referidos enable row level security;
drop policy if exists ingresos_referidos_admin on public.ingresos_referidos;
create policy ingresos_referidos_admin on public.ingresos_referidos for all using (public.es_admin()) with check (public.es_admin());
grant select, insert, update, delete on public.ingresos_referidos to authenticated;

-- Resumen para el admin: derivaciones por producto (30 días y total) y confirmadas
create or replace function public.referidos_resumen()
returns table (producto_id uuid, ultimos_30 bigint, total bigint, confirmadas bigint)
language sql
stable
security definer
set search_path = public
as $$
  select d.producto_id,
         count(*) filter (where d.creado_en > now() - interval '30 days'),
         count(*),
         count(*) filter (where d.estado = 'confirmado')
  from public.derivaciones_financieras d
  where public.es_admin()
  group by d.producto_id;
$$;
grant execute on function public.referidos_resumen() to authenticated;
