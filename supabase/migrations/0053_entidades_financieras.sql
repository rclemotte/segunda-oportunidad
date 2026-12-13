-- 0053: Alianzas financieras · tanda 1 — Entidades financieras, promociones bancarias y página Beneficios
-- 1) ENTIDADES FINANCIERAS (bancos, cooperativas, financieras, procesadoras, emisores, otros aliados).
--    Solo el admin las ve completas (costos, contactos internos, convenio). El público solo ve nombre, logo y enlace
--    de las entidades que tienen alguna promoción publicada. Se suspenden y reactivan; no hay exclusividad con ninguna.
-- 2) PROMOCIONES BANCARIAS: descuento inmediato, reintegro, cuotas sin intereses, envío, primera compra, puntos,
--    cupón, campaña especial, beneficio para comerciantes o financiación mayorista. Cada una dice quién la paga
--    (entidad, tienda, Pasamanos u otro aliado, por porcentaje; Pasamanos arranca en 0%).
--    Solo se puede PUBLICAR si el admin marcó "autorización comercial" Y "compatibilidad técnica confirmada".
--    Hoy se cobra solo por transferencia: las promos que dependen de tarjeta no son compatibles hasta tener pasarela.
--    Esta tanda NO aplica ningún beneficio al cobro: solo los informa (el motor de beneficios es la tanda 2).
-- 3) Las cuotas quedan OCULTAS al público mientras ajustes.fin_cuotas_visibles = 0 (decisión de Riccardo).
-- Correr DESPUÉS de 0052.

insert into public.ajustes (clave, valor) values
  ('fin_cuotas_visibles', 0)          -- 1 = mostrar cuotas al público (cuando haya pasarela con cuotas)
on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- 1) Entidades financieras
-- ─────────────────────────────────────────────────────────────
create table if not exists public.entidades_financieras (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) between 2 and 80),
  tipo text not null check (tipo in ('banco', 'cooperativa', 'financiera', 'procesadora', 'emisor', 'otro')),
  logo_path text,                       -- foto en el bucket público 'prendas' (carpeta del admin)
  logo_autorizado boolean not null default false,   -- sin autorización de la entidad, el logo no se muestra
  tarjetas text[] not null default '{}',             -- Visa, Mastercard, Credicard, Cabal, Panal, Bancard Check…
  procesadoras text[] not null default '{}',         -- Bancard, Pagopar, …
  convenio text not null default '',                 -- convenios vigentes (texto libre)
  condiciones text not null default '',              -- condiciones comerciales (interno)
  convenio_desde date,
  convenio_hasta date,
  costo_procesamiento_pct numeric(6,3) not null default 0 check (costo_procesamiento_pct between 0 and 50),
  costo_financiero_pct numeric(6,3) not null default 0 check (costo_financiero_pct between 0 and 50),
  acreditacion_dias int not null default 0 check (acreditacion_dias between 0 and 365),
  contacto_nombre text not null default '',
  contacto_telefono text not null default '',
  contacto_email text not null default '',
  sitio_url text not null default '' check (sitio_url = '' or sitio_url ~* '^https://'),
  integracion text not null default 'sin_contacto' check (integracion in (
    'sin_contacto', 'en_negociacion', 'convenio_firmado', 'en_pruebas', 'integrada')),
  estado text not null default 'activa' check (estado in ('activa', 'suspendida')),
  notas text not null default '',
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (convenio_hasta is null or convenio_desde is null or convenio_hasta >= convenio_desde)
);
create unique index if not exists entidades_financieras_nombre_idx on public.entidades_financieras (lower(trim(nombre)));

alter table public.entidades_financieras enable row level security;
drop policy if exists entidades_admin on public.entidades_financieras;
create policy entidades_admin on public.entidades_financieras for all using (public.es_admin()) with check (public.es_admin());
grant select, insert, update, delete on public.entidades_financieras to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 2) Promociones bancarias
-- ─────────────────────────────────────────────────────────────
create table if not exists public.promociones_bancarias (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) between 3 and 120),
  entidad_id uuid not null references public.entidades_financieras (id) on delete restrict,
  tipo text not null check (tipo in (
    'descuento',            -- descuento inmediato: baja lo que paga el comprador
    'reintegro',            -- el comprador paga todo y después el banco le devuelve
    'cuotas',               -- cuotas sin intereses
    'envio',                -- envío gratis o bonificado
    'primera_compra',
    'puntos',               -- puntos del banco
    'cupon',
    'campana',              -- campaña especial / días determinados
    'comerciantes',         -- beneficio para tiendas y revendedores
    'mayorista')),          -- financiación de compras mayoristas
  tarjetas text[] not null default '{}',          -- vacío = todas las de la entidad
  procesadora text not null default '',           -- procesadora requerida (ej. Bancard)
  medios text[] not null default '{}' check (medios <@ array['credito', 'debito', 'qr', 'transferencia', 'billetera']::text[]),
  descuento_pct numeric(5,2) not null default 0 check (descuento_pct between 0 and 100),
  reintegro_pct numeric(5,2) not null default 0 check (reintegro_pct between 0 and 100),
  monto_fijo_gs bigint not null default 0 check (monto_fijo_gs >= 0),
  compra_minima_gs bigint not null default 0 check (compra_minima_gs >= 0),
  tope_operacion_gs bigint check (tope_operacion_gs is null or tope_operacion_gs > 0),
  tope_cliente_gs bigint check (tope_cliente_gs is null or tope_cliente_gs > 0),
  tope_mensual_gs bigint check (tope_mensual_gs is null or tope_mensual_gs > 0),
  max_operaciones int check (max_operaciones is null or max_operaciones > 0),
  presupuesto_gs bigint check (presupuesto_gs is null or presupuesto_gs > 0),
  usado_gs bigint not null default 0 check (usado_gs >= 0),           -- lo carga el motor (tanda 2) o el admin
  operaciones int not null default 0 check (operaciones >= 0),
  dias smallint[] not null default '{}' check (dias <@ array[0,1,2,3,4,5,6]::smallint[]),  -- 0 = domingo; vacío = todos
  hora_desde time,
  hora_hasta time,
  categorias text[] not null default '{}',        -- mujer, hombre, calzados… vacío = todas
  tiendas uuid[] not null default '{}',           -- tiendas que aceptaron participar; vacío = todas
  modalidades text[] not null default '{marketplace}' check (modalidades <@ array['marketplace', 'mayoristas', 'lotes', 'colectivas', 'envio']::text[]),
  cuotas int[] not null default '{}' check (cuotas <@ array[1,2,3,6,9,10,12,18,24]::int[]),
  segmento text not null default 'todos' check (segmento in ('todos', 'club', 'primera_compra', 'profesional', 'comerciantes')),
  desde date not null default ((now() at time zone 'America/Asuncion')::date),
  hasta date,
  acumula_multiplica boolean not null default true,
  acumula_club boolean not null default true,
  acumula_cupones boolean not null default false,
  acreditacion_dias int check (acreditacion_dias is null or acreditacion_dias between 0 and 365),  -- plazo del reintegro
  -- Quién la paga (suman 100)
  financia_entidad_pct numeric(5,2) not null default 100 check (financia_entidad_pct between 0 and 100),
  financia_tienda_pct numeric(5,2) not null default 0 check (financia_tienda_pct between 0 and 100),
  financia_pasamanos_pct numeric(5,2) not null default 0 check (financia_pasamanos_pct between 0 and 100),
  financia_otro_pct numeric(5,2) not null default 0 check (financia_otro_pct between 0 and 100),
  financia_otro_nombre text not null default '',
  costos_adicionales text not null default '',     -- interno
  condiciones text not null default '',            -- texto público (bases y condiciones)
  enlace_url text not null default '' check (enlace_url = '' or enlace_url ~* '^https://'),
  autorizacion_comercial boolean not null default false,
  compatibilidad_tecnica boolean not null default false,
  estado text not null default 'borrador' check (estado in ('borrador', 'aprobada', 'publicada', 'pausada', 'finalizada')),
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (hasta is null or hasta >= desde),
  check (hora_desde is null or hora_hasta is null or hora_hasta > hora_desde),
  check (financia_entidad_pct + financia_tienda_pct + financia_pasamanos_pct + financia_otro_pct = 100),
  check (financia_otro_pct = 0 or length(trim(financia_otro_nombre)) > 0),
  -- No se publica sin autorización comercial y compatibilidad técnica confirmadas
  check (estado <> 'publicada' or (autorizacion_comercial and compatibilidad_tecnica)),
  -- Cada tipo con su dato
  check (tipo <> 'descuento' or descuento_pct > 0 or monto_fijo_gs > 0),
  check (tipo <> 'reintegro' or reintegro_pct > 0 or monto_fijo_gs > 0),
  check (tipo <> 'cuotas' or cardinality(cuotas) > 0)
);
create index if not exists promociones_bancarias_estado_idx on public.promociones_bancarias (estado, hasta);
create index if not exists promociones_bancarias_entidad_idx on public.promociones_bancarias (entidad_id);

alter table public.promociones_bancarias enable row level security;
drop policy if exists promos_bancarias_admin on public.promociones_bancarias;
create policy promos_bancarias_admin on public.promociones_bancarias for all using (public.es_admin()) with check (public.es_admin());
grant select, insert, update, delete on public.promociones_bancarias to authenticated;

-- Aporte de Pasamanos: solo con presupuesto (el motor de la tanda 2 lo valida contra rentabilidad)
create or replace function public.promo_bancaria_validar()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en := now();
  if new.estado = 'publicada' and new.financia_pasamanos_pct > 0 and new.presupuesto_gs is null then
    raise exception 'Si Pasamanos paga parte de la promoción, poné un presupuesto total';
  end if;
  if new.estado = 'publicada' and exists (select 1 from public.entidades_financieras e where e.id = new.entidad_id and e.estado = 'suspendida') then
    raise exception 'La entidad está suspendida: reactivala antes de publicar';
  end if;
  return new;
end;
$$;
drop trigger if exists promo_bancaria_validar on public.promociones_bancarias;
create trigger promo_bancaria_validar before insert or update on public.promociones_bancarias
  for each row execute function public.promo_bancaria_validar();

create or replace function public.entidad_tocar()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;
drop trigger if exists entidad_tocar on public.entidades_financieras;
create trigger entidad_tocar before update on public.entidades_financieras
  for each row execute function public.entidad_tocar();

-- Suspender una entidad pausa sus promociones publicadas
create or replace function public.entidad_suspendida()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado = 'suspendida' and old.estado <> 'suspendida' then
    update public.promociones_bancarias set estado = 'pausada' where entidad_id = new.id and estado = 'publicada';
  end if;
  return new;
end;
$$;
drop trigger if exists entidad_suspendida on public.entidades_financieras;
create trigger entidad_suspendida after update of estado on public.entidades_financieras
  for each row execute function public.entidad_suspendida();

-- ─────────────────────────────────────────────────────────────
-- 3) Lectura pública: solo lo publicado, vigente y con presupuesto
-- ─────────────────────────────────────────────────────────────
-- Una promo está "visible" si está publicada, la entidad activa, dentro de fechas, no agotada,
-- y no es de cuotas mientras las cuotas estén ocultas.
create or replace function public.promo_visible(p public.promociones_bancarias)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p.estado = 'publicada'
     and p.autorizacion_comercial and p.compatibilidad_tecnica
     and p.desde <= (now() at time zone 'America/Asuncion')::date
     and (p.hasta is null or p.hasta >= (now() at time zone 'America/Asuncion')::date)
     and (p.presupuesto_gs is null or p.usado_gs < p.presupuesto_gs)
     and (p.max_operaciones is null or p.operaciones < p.max_operaciones)
     and (p.tipo <> 'cuotas' or coalesce((select valor from public.ajustes where clave = 'fin_cuotas_visibles'), 0) = 1)
     and exists (select 1 from public.entidades_financieras e where e.id = p.entidad_id and e.estado = 'activa');
$$;

-- Promociones para la página Beneficios (sin costos, contactos ni datos internos)
create or replace function public.beneficios_bancarios()
returns table (
  id uuid, nombre text, tipo text, entidad_id uuid, entidad text, entidad_tipo text, logo_path text, entidad_url text,
  tarjetas text[], medios text[], descuento_pct numeric, reintegro_pct numeric, monto_fijo_gs bigint,
  compra_minima_gs bigint, tope_operacion_gs bigint, tope_cliente_gs bigint, dias smallint[], hora_desde time, hora_hasta time,
  categorias text[], con_tiendas boolean, modalidades text[], cuotas int[], segmento text, desde date, hasta date,
  acumula_multiplica boolean, acumula_club boolean, acumula_cupones boolean, acreditacion_dias int,
  condiciones text, enlace_url text, financia text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.nombre, p.tipo, e.id, e.nombre, e.tipo, case when e.logo_autorizado then e.logo_path end, nullif(e.sitio_url, ''),
         p.tarjetas, p.medios, p.descuento_pct, p.reintegro_pct, p.monto_fijo_gs,
         p.compra_minima_gs, p.tope_operacion_gs, p.tope_cliente_gs, p.dias, p.hora_desde, p.hora_hasta,
         p.categorias, cardinality(p.tiendas) > 0, p.modalidades,
         case when coalesce((select valor from public.ajustes where clave = 'fin_cuotas_visibles'), 0) = 1 then p.cuotas else '{}'::int[] end,
         p.segmento, p.desde, p.hasta,
         p.acumula_multiplica, p.acumula_club, p.acumula_cupones, p.acreditacion_dias,
         p.condiciones, nullif(p.enlace_url, ''),
         -- Quién la paga, en palabras (sin porcentajes internos)
         array_to_string(array_remove(array[
           case when p.financia_entidad_pct > 0 then e.nombre end,
           case when p.financia_tienda_pct > 0 then 'la tienda' end,
           case when p.financia_pasamanos_pct > 0 then 'Pasamanos' end,
           case when p.financia_otro_pct > 0 then nullif(trim(p.financia_otro_nombre), '') end], null), ', ')
  from public.promociones_bancarias p
  join public.entidades_financieras e on e.id = p.entidad_id
  where public.promo_visible(p)
  order by greatest(p.descuento_pct, p.reintegro_pct) desc, p.monto_fijo_gs desc, p.hasta nulls last, p.nombre;
$$;

-- Promociones que aplican a una prenda (marketplace): por categoría y tienda participante
create or replace function public.beneficios_prenda(p_prenda uuid)
returns table (id uuid, nombre text, tipo text, entidad text, logo_path text, descuento_pct numeric, reintegro_pct numeric,
               monto_fijo_gs bigint, compra_minima_gs bigint, tope_operacion_gs bigint, cuotas int[], dias smallint[],
               acumula_club boolean, segmento text)
language sql
stable
security definer
set search_path = public
as $$
  select b.id, b.nombre, b.tipo, b.entidad, b.logo_path, b.descuento_pct, b.reintegro_pct,
         b.monto_fijo_gs, b.compra_minima_gs, b.tope_operacion_gs, b.cuotas, b.dias, b.acumula_club, b.segmento
  from public.beneficios_bancarios() b
  join public.promociones_bancarias p on p.id = b.id
  join public.prendas pr on pr.id = p_prenda
  where ('marketplace' = any (p.modalidades) or 'envio' = any (p.modalidades))
    and (cardinality(p.categorias) = 0 or pr.categoria = any (p.categorias))
    and (cardinality(p.tiendas) = 0 or pr.vendedor_id = any (p.tiendas))
    and b.tipo not in ('comerciantes', 'mayorista')
  limit 4;
$$;

grant execute on function public.beneficios_bancarios() to anon, authenticated;
grant execute on function public.beneficios_prenda(uuid) to anon, authenticated;
revoke execute on function public.promo_visible(public.promociones_bancarias) from public, anon, authenticated;
