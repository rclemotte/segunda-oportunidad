-- 0048 · Mayoristas: remates y liquidaciones · Tanda 1
-- Proveedores con cuenta propia, lotes con inventario por variante y cálculo de precio por modalidad.
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0013 (proveedores) y 0037 (notificaciones).
--
-- Decisiones de Riccardo (2026-12-12):
-- * El proveedor carga sus lotes con su propia cuenta; el admin aprueba al proveedor y cada lote.
-- * Recargo de Pasamanos: 8% lote completo, 10% compra colectiva, 12% microlote/surtido/elegir,
--   con una contribución mínima de Gs 15.000 por pedido, repartida entre las unidades del pedido.
--   Todo editable en Admin → Mayoristas → Precios.
-- * El Mayoristas de antes (reventa al cliente final) sigue igual, al lado.
-- * Por ahora el inventario se carga a mano o con Excel / CSV (integraciones, más adelante).
-- En esta tanda todavía no se compra: los lotes aprobados quedan listos para la tanda 2.

select set_config('app.sistema', 'si', false);

-- ─────────────────────────────────────────────────────────────
-- Parámetros del cálculo de precio (Admin → Mayoristas → Precios)
-- ─────────────────────────────────────────────────────────────
insert into public.ajustes (clave, valor) values
  ('lot_recargo_completo_pct', 8),
  ('lot_recargo_colectiva_pct', 10),
  ('lot_recargo_microlote_pct', 12),
  ('lot_minimo_completo_gs', 15000),
  ('lot_minimo_colectiva_gs', 15000),
  ('lot_minimo_microlote_gs', 15000),
  ('lot_costos_pedido_gs', 2500),     -- otros costos fijos por pedido (se reparten entre las unidades)
  ('lot_reserva_pct', 1)              -- aporte a la reserva de contingencias
on conflict (clave) do nothing;
-- También usa pm_iva_pct (IVA sobre el servicio de Pasamanos) y pm_procesamiento_pct (costo de cobro) de 0034.

-- ─────────────────────────────────────────────────────────────
-- Proveedores: ahora pueden tener cuenta y pedir el alta
-- ─────────────────────────────────────────────────────────────
alter table public.proveedores add column if not exists perfil_id uuid references public.perfiles (id) on delete set null;
alter table public.proveedores add column if not exists razon_social text not null default '';
alter table public.proveedores add column if not exists ruc text not null default '';
alter table public.proveedores add column if not exists telefono text not null default '';
alter table public.proveedores add column if not exists email text not null default '';
alter table public.proveedores add column if not exists rubro text not null default '';
alter table public.proveedores add column if not exists deposito_direccion text not null default '';
alter table public.proveedores add column if not exists deposito_ciudad text not null default '';
alter table public.proveedores add column if not exists deposito_departamento text not null default '';
alter table public.proveedores add column if not exists deposito_referencia text not null default '';
alter table public.proveedores add column if not exists estado text not null default 'aprobado';
alter table public.proveedores add column if not exists motivo text;
alter table public.proveedores add column if not exists revisado_en timestamptz;
alter table public.proveedores drop constraint if exists proveedores_estado_check;
alter table public.proveedores add constraint proveedores_estado_check
  check (estado in ('pendiente', 'aprobado', 'rechazado', 'suspendido'));
create unique index if not exists proveedores_perfil_uidx on public.proveedores (perfil_id) where perfil_id is not null;

drop policy if exists proveedores_propio on public.proveedores;
create policy proveedores_propio on public.proveedores for select using (perfil_id = auth.uid());

-- Proveedor aprobado de la cuenta actual (null si no es proveedor o no está aprobado)
create or replace function public.mi_proveedor_aprobado()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.proveedores where perfil_id = auth.uid() and estado = 'aprobado' limit 1;
$$;

-- El usuario pide ser proveedor (o corrige sus datos). Vuelve a "pendiente" si estaba rechazado.
create or replace function public.solicitar_proveedor(
  p_nombre text, p_razon_social text, p_ruc text, p_telefono text, p_email text, p_rubro text,
  p_dep_direccion text, p_dep_ciudad text, p_dep_departamento text, p_dep_referencia text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v public.proveedores;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if coalesce(trim(p_nombre), '') = '' or coalesce(trim(p_ruc), '') = '' or coalesce(trim(p_telefono), '') = ''
     or coalesce(trim(p_dep_direccion), '') = '' or coalesce(trim(p_dep_ciudad), '') = '' then
    raise exception 'Completá nombre comercial, RUC, celular y la dirección del depósito';
  end if;
  select * into v from public.proveedores where perfil_id = v_uid for update;
  if found then
    if v.estado = 'suspendido' then raise exception 'Tu cuenta de proveedor está suspendida: escribinos'; end if;
    update public.proveedores set
      nombre = left(trim(p_nombre), 80), razon_social = left(trim(coalesce(p_razon_social, '')), 120),
      ruc = left(trim(p_ruc), 20), telefono = left(trim(p_telefono), 30), email = left(trim(coalesce(p_email, '')), 120),
      rubro = left(trim(coalesce(p_rubro, '')), 120),
      deposito_direccion = left(trim(p_dep_direccion), 200), deposito_ciudad = left(trim(p_dep_ciudad), 60),
      deposito_departamento = left(coalesce(p_dep_departamento, ''), 40), deposito_referencia = left(trim(coalesce(p_dep_referencia, '')), 200),
      contacto = left(trim(p_telefono), 120),
      estado = case when v.estado = 'rechazado' then 'pendiente' else v.estado end,
      motivo = case when v.estado = 'rechazado' then null else v.motivo end
    where id = v.id;
    if v.estado = 'rechazado' then
      perform public.notificar_equipo('Proveedor para revisar', left(trim(p_nombre), 80) || ' corrigió sus datos y pide el alta como proveedor.', '/admin/mayoristas/proveedores', null, true);
    end if;
    return v.id;
  end if;
  insert into public.proveedores (perfil_id, nombre, razon_social, ruc, telefono, email, rubro, contacto,
    deposito_direccion, deposito_ciudad, deposito_departamento, deposito_referencia, consignacion, estado)
  values (v_uid, left(trim(p_nombre), 80), left(trim(coalesce(p_razon_social, '')), 120), left(trim(p_ruc), 20),
    left(trim(p_telefono), 30), left(trim(coalesce(p_email, '')), 120), left(trim(coalesce(p_rubro, '')), 120), left(trim(p_telefono), 120),
    left(trim(p_dep_direccion), 200), left(trim(p_dep_ciudad), 60), left(coalesce(p_dep_departamento, ''), 40),
    left(trim(coalesce(p_dep_referencia, '')), 200), true, 'pendiente')
  returning id into v_id;
  perform public.notificar_equipo('Nuevo proveedor', left(trim(p_nombre), 80) || ' pide el alta como proveedor mayorista.', '/admin/mayoristas/proveedores', null, true);
  return v_id;
end;
$$;

-- Admin aprueba, rechaza o suspende a un proveedor
create or replace function public.revisar_proveedor(p_id uuid, p_estado text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.proveedores;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if p_estado not in ('aprobado', 'rechazado', 'suspendido') then raise exception 'Estado no válido'; end if;
  if p_estado <> 'aprobado' and coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo'; end if;
  update public.proveedores set estado = p_estado, motivo = nullif(trim(coalesce(p_motivo, '')), ''), revisado_en = now()
  where id = p_id returning * into v;
  if not found then raise exception 'Proveedor no encontrado'; end if;
  if p_estado = 'suspendido' then
    update public.lotes set estado = 'pausado', actualizado_en = now() where proveedor_id = p_id and estado = 'aprobado';
  end if;
  if v.perfil_id is not null then
    perform public.notificar(v.perfil_id,
      case p_estado when 'aprobado' then 'Ya sos proveedor de Pasamanos' when 'rechazado' then 'Revisá tu solicitud de proveedor' else 'Cuenta de proveedor suspendida' end,
      case p_estado when 'aprobado' then 'Ya podés cargar tus lotes y enviarlos a revisión.' else coalesce(p_motivo, '') end,
      '/proveedor', null, true);
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Lotes
-- ─────────────────────────────────────────────────────────────
create table if not exists public.lotes (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  proveedor_id uuid not null references public.proveedores (id) on delete cascade,
  nombre text not null check (char_length(trim(nombre)) between 3 and 100),
  categoria text not null references public.categorias (slug),
  estado_mercaderia text not null default 'nuevo'
    check (estado_mercaderia in ('nuevo', 'outlet', 'liquidacion', 'temporada_pasada', 'segunda_mano', 'mixto')),
  descripcion text not null default '',                 -- composición del lote
  fotos text[] not null default '{}' check (coalesce(array_length(fotos, 1), 0) <= 10),
  inventario text not null default 'detallado' check (inventario in ('detallado', 'agrupado')),
  cantidad_total int not null default 0 check (cantidad_total >= 0),   -- agrupado: la pone el proveedor; detallado: suma de variantes
  marcas text[] not null default '{}',
  modelos text[] not null default '{}',
  talles text[] not null default '{}',
  colores text[] not null default '{}',
  -- Precio que pide el proveedor (neto: lo que él recibe)
  neto_unidad_gs bigint not null default 0 check (neto_unidad_gs >= 0),        -- por unidad (si una variante no tiene precio propio)
  neto_completo_gs bigint check (neto_completo_gs is null or neto_completo_gs >= 0), -- por todo el lote, si lo ofrece
  precio_volumen jsonb not null default '[]',   -- [{ "desde": 50, "neto_unidad_gs": 18000 }, …] de menor a mayor
  compra_minima int not null default 1 check (compra_minima >= 1),
  maximo_comprador int check (maximo_comprador is null or maximo_comprador >= 1),
  garantia text not null default '',
  fecha_limite date,
  costo_preparacion_gs bigint not null default 0 check (costo_preparacion_gs >= 0),  -- por pedido, lo cobra el proveedor
  peso_unidad_kg numeric(6,3) check (peso_unidad_kg is null or peso_unidad_kg > 0),
  logistica text[] not null default '{multienvios_domicilio,multienvios_sucursal}',
  -- Condiciones de liquidación
  acepta_parciales boolean not null default true,
  solo_completo boolean not null default false,
  acepta_colectiva boolean not null default false,
  objetivo_unidades int check (objetivo_unidades is null or objetivo_unidades >= 1),
  divide_paquetes boolean not null default false,
  compradores_eligen boolean not null default false,
  solo_surtidos boolean not null default false,
  -- Revisión
  estado text not null default 'borrador'
    check (estado in ('borrador', 'en_revision', 'aprobado', 'rechazado', 'pausado', 'cerrado')),
  motivo text,
  enviado_en timestamptz,
  revisado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (not (solo_completo and (acepta_parciales or acepta_colectiva or divide_paquetes or compradores_eligen or solo_surtidos))),
  check (not (solo_surtidos and compradores_eligen)),
  check (maximo_comprador is null or maximo_comprador >= compra_minima)
);
create index if not exists lotes_proveedor_idx on public.lotes (proveedor_id, creado_en desc);
create index if not exists lotes_estado_idx on public.lotes (estado, creado_en desc);

-- Inventario maestro: una fila por producto/variante. Todas las modalidades descuentan de acá.
create table if not exists public.lote_items (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.lotes (id) on delete cascade,
  sku text not null default '',
  marca text not null default '',
  modelo text not null default '',
  tipo text not null default '',
  talle text not null default '',
  color text not null default '',
  condicion text not null default '',
  cantidad int not null check (cantidad between 0 and 100000),
  reservada int not null default 0 check (reservada >= 0),
  vendida int not null default 0 check (vendida >= 0),
  neto_unidad_gs bigint check (neto_unidad_gs is null or neto_unidad_gs >= 0),  -- null = usa el del lote
  foto text,
  creado_en timestamptz not null default now(),
  check (reservada + vendida <= cantidad)
);
create index if not exists lote_items_lote_idx on public.lote_items (lote_id);
create unique index if not exists lote_items_sku_uidx on public.lote_items (lote_id, sku) where sku <> '';

-- Solo el sistema (ventas de la tanda 2) o el admin tocan reservada/vendida
create or replace function public.lote_items_proteger()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.es_admin() or current_setting('app.sistema', true) = 'si' then return new; end if;
  if tg_op = 'INSERT' then
    new.reservada := 0; new.vendida := 0;
  elsif new.reservada <> old.reservada or new.vendida <> old.vendida then
    raise exception 'Las unidades reservadas o vendidas no se editan a mano';
  elsif new.cantidad < old.reservada + old.vendida then
    raise exception 'No podés bajar la cantidad por debajo de lo ya reservado o vendido (%)', old.reservada + old.vendida;
  end if;
  return new;
end;
$$;
drop trigger if exists lote_items_proteger on public.lote_items;
create trigger lote_items_proteger before insert or update on public.lote_items
  for each row execute function public.lote_items_proteger();

-- Resumen del lote a partir de las variantes (inventario detallado). Va en un trigger del lote:
-- así nadie puede inflar la cantidad a mano y cambiar de "agrupado" a "detallado" recalcula solo.
create or replace function public.lotes_resumen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.inventario = 'detallado' then
    select coalesce(sum(cantidad), 0)::int,
      coalesce(array_agg(distinct marca) filter (where marca <> ''), '{}'),
      coalesce(array_agg(distinct modelo) filter (where modelo <> ''), '{}'),
      coalesce(array_agg(distinct talle) filter (where talle <> ''), '{}'),
      coalesce(array_agg(distinct color) filter (where color <> ''), '{}')
    into new.cantidad_total, new.marcas, new.modelos, new.talles, new.colores
    from public.lote_items where lote_id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists lotes_resumen on public.lotes;
create trigger lotes_resumen before insert or update on public.lotes
  for each row execute function public.lotes_resumen();

create or replace function public.lote_recalcular(p_lote uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.lotes set actualizado_en = now() where id = p_lote and inventario = 'detallado';
$$;

create or replace function public.lote_items_resumen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lote uuid;
begin
  -- Una vez por sentencia (importar miles de filas no recalcula fila por fila)
  if tg_op in ('INSERT', 'UPDATE') then
    for v_lote in select distinct lote_id from nuevos loop perform public.lote_recalcular(v_lote); end loop;
  end if;
  if tg_op in ('DELETE', 'UPDATE') then
    for v_lote in select distinct lote_id from viejos loop perform public.lote_recalcular(v_lote); end loop;
  end if;
  return null;
end;
$$;
drop trigger if exists lote_items_resumen on public.lote_items;
drop trigger if exists lote_items_resumen_ins on public.lote_items;
drop trigger if exists lote_items_resumen_upd on public.lote_items;
drop trigger if exists lote_items_resumen_del on public.lote_items;
create trigger lote_items_resumen_ins after insert on public.lote_items
  referencing new table as nuevos for each statement execute function public.lote_items_resumen();
create trigger lote_items_resumen_upd after update on public.lote_items
  referencing new table as nuevos old table as viejos for each statement execute function public.lote_items_resumen();
create trigger lote_items_resumen_del after delete on public.lote_items
  referencing old table as viejos for each statement execute function public.lote_items_resumen();

-- Dueño del lote y si se puede editar (borrador o rechazado)
create or replace function public.lote_editable(p_lote uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.lotes l join public.proveedores p on p.id = l.proveedor_id
    where l.id = p_lote and p.perfil_id = auth.uid() and p.estado = 'aprobado' and l.estado in ('borrador', 'rechazado'));
$$;

create or replace function public.lote_propio(p_lote uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.lotes l join public.proveedores p on p.id = l.proveedor_id
    where l.id = p_lote and p.perfil_id = auth.uid());
$$;

alter table public.lotes enable row level security;
drop policy if exists lotes_ver on public.lotes;
create policy lotes_ver on public.lotes for select
  using (public.es_admin() or proveedor_id in (select id from public.proveedores where perfil_id = auth.uid()));
drop policy if exists lotes_crear on public.lotes;
create policy lotes_crear on public.lotes for insert
  with check (public.es_admin() or (proveedor_id = public.mi_proveedor_aprobado() and estado = 'borrador'));
drop policy if exists lotes_editar on public.lotes;
create policy lotes_editar on public.lotes for update
  using (public.es_admin() or (proveedor_id = public.mi_proveedor_aprobado() and estado in ('borrador', 'rechazado')))
  with check (public.es_admin() or (proveedor_id = public.mi_proveedor_aprobado() and estado in ('borrador', 'rechazado')));
drop policy if exists lotes_borrar on public.lotes;
create policy lotes_borrar on public.lotes for delete
  using (public.es_admin() or (proveedor_id = public.mi_proveedor_aprobado() and estado in ('borrador', 'rechazado')));

alter table public.lote_items enable row level security;
drop policy if exists lote_items_ver on public.lote_items;
create policy lote_items_ver on public.lote_items for select using (public.es_admin() or public.lote_propio(lote_id));
drop policy if exists lote_items_escribir on public.lote_items;
create policy lote_items_escribir on public.lote_items for all
  using (public.es_admin() or public.lote_editable(lote_id))
  with check (public.es_admin() or public.lote_editable(lote_id));

-- ─────────────────────────────────────────────────────────────
-- Envío a revisión, revisión del admin, pausa
-- ─────────────────────────────────────────────────────────────
create or replace function public.enviar_lote_revision(p_lote uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.lotes;
  v_items int;
begin
  if not public.lote_editable(p_lote) then raise exception 'Este lote no se puede enviar'; end if;
  select * into v from public.lotes where id = p_lote for update;
  select count(*) into v_items from public.lote_items where lote_id = p_lote;
  if coalesce(array_length(v.fotos, 1), 0) = 0 then raise exception 'Subí al menos una foto representativa'; end if;
  if v.inventario = 'detallado' and v_items = 0 then raise exception 'Cargá el inventario (a mano o con Excel / CSV)'; end if;
  if v.cantidad_total < 1 then raise exception 'El lote no tiene unidades'; end if;
  if v.neto_unidad_gs < 1 and v.neto_completo_gs is null
     and not exists (select 1 from public.lote_items where lote_id = p_lote and neto_unidad_gs > 0) then
    raise exception 'Poné el precio que pedís (por unidad o por el lote completo)';
  end if;
  if v.solo_completo and v.neto_completo_gs is null and v.neto_unidad_gs < 1 then
    raise exception 'Poné el precio por el lote completo';
  end if;
  if v.acepta_colectiva and v.objetivo_unidades is null then raise exception 'Poné el objetivo mínimo de la compra colectiva'; end if;
  if v.objetivo_unidades > v.cantidad_total then raise exception 'El objetivo no puede ser mayor que las unidades del lote'; end if;
  if v.compra_minima > v.cantidad_total then raise exception 'La compra mínima no puede ser mayor que las unidades del lote'; end if;
  if coalesce(array_length(v.logistica, 1), 0) = 0 then raise exception 'Elegí al menos una forma de envío'; end if;
  if v.fecha_limite is not null and v.fecha_limite < current_date then raise exception 'La fecha límite ya pasó'; end if;
  update public.lotes set estado = 'en_revision', motivo = null, enviado_en = now(), actualizado_en = now() where id = p_lote;
  perform public.notificar_equipo('Lote para revisar', 'Lote #' || v.numero || ' · ' || v.nombre || ' (' || v.cantidad_total || ' unidades).',
    '/admin/mayoristas/lotes/' || p_lote, null, true);
end;
$$;

-- El proveedor retira un lote de la revisión para corregirlo
create or replace function public.retirar_lote_revision(p_lote uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.lotes set estado = 'borrador', actualizado_en = now()
  where id = p_lote and estado = 'en_revision' and proveedor_id = public.mi_proveedor_aprobado();
  if not found then raise exception 'Este lote no está en revisión'; end if;
end;
$$;

create or replace function public.revisar_lote(p_lote uuid, p_estado text, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.lotes;
  v_perfil uuid;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if p_estado not in ('aprobado', 'rechazado', 'pausado', 'cerrado') then raise exception 'Estado no válido'; end if;
  if p_estado = 'rechazado' and coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí qué tiene que corregir'; end if;
  update public.lotes set estado = p_estado, motivo = nullif(trim(coalesce(p_motivo, '')), ''), revisado_en = now(), actualizado_en = now()
  where id = p_lote returning * into v;
  if not found then raise exception 'Lote no encontrado'; end if;
  select perfil_id into v_perfil from public.proveedores where id = v.proveedor_id;
  if v_perfil is not null and p_estado in ('aprobado', 'rechazado') then
    perform public.notificar(v_perfil,
      case p_estado when 'aprobado' then 'Lote aprobado: #' || v.numero else 'Lote para corregir: #' || v.numero end,
      case p_estado when 'aprobado' then v.nombre || ' ya está aprobado.' else coalesce(p_motivo, '') end,
      '/proveedor/lotes/' || p_lote, null, true);
  end if;
end;
$$;

-- El proveedor pausa o reactiva un lote aprobado
create or replace function public.pausar_lote(p_lote uuid, p_pausar boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.lotes set estado = case when p_pausar then 'pausado' else 'aprobado' end, actualizado_en = now()
  where id = p_lote and proveedor_id = public.mi_proveedor_aprobado()
    and estado = case when p_pausar then 'aprobado' else 'pausado' end
    and (p_pausar or revisado_en is not null);
  if not found then raise exception 'No se pudo cambiar el lote'; end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Cálculo de precio comercial
-- ─────────────────────────────────────────────────────────────
-- p_neto_gs: lo que recibe el proveedor por las unidades del pedido (sin preparación).
-- Contribución de Pasamanos = máx(neto × recargo de la modalidad, mínimo por pedido), más IVA.
-- Los costos fijos (mínimo, costos por pedido, preparación) se reparten entre las unidades del pedido:
-- no se cobra un monto fijo por prenda.
-- Precio = (neto + preparación + contribución con IVA + costos) / (1 − cobro% − reserva%), redondeado a Gs 1.000.
create or replace function public.lote_cotizar(p_neto_gs bigint, p_unidades int, p_modalidad text, p_preparacion_gs bigint default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_mod text := case when p_modalidad in ('completo', 'colectiva') then p_modalidad else 'microlote' end;
  v_recargo numeric := public.pm_param('lot_recargo_' || v_mod || '_pct', case v_mod when 'completo' then 8 when 'colectiva' then 10 else 12 end);
  v_minimo bigint := public.pm_param('lot_minimo_' || v_mod || '_gs', 15000)::bigint;
  v_costos bigint := public.pm_param('lot_costos_pedido_gs', 2500)::bigint;
  v_iva numeric := public.pm_param('pm_iva_pct', 10);
  v_proc numeric := public.pm_param('pm_procesamiento_pct', 0);
  v_res numeric := public.pm_param('lot_reserva_pct', 1);
  v_neto bigint := greatest(coalesce(p_neto_gs, 0), 0);
  v_prep bigint := greatest(coalesce(p_preparacion_gs, 0), 0);
  v_u int := greatest(coalesce(p_unidades, 1), 1);
  v_contrib bigint; v_iva_gs bigint; v_base bigint; v_total bigint; v_proc_gs bigint; v_res_gs bigint;
begin
  v_contrib := greatest(round(v_neto * v_recargo / 100), v_minimo);
  v_iva_gs := round(v_contrib * v_iva / 100);
  v_base := v_neto + v_prep + v_contrib + v_iva_gs + v_costos;
  v_total := ceil(v_base / greatest(1 - (v_proc + v_res) / 100, 0.5) / 1000.0) * 1000;
  v_proc_gs := round(v_total * v_proc / 100);
  v_res_gs := round(v_total * v_res / 100);
  -- Lo que sobra del redondeo queda como contribución
  v_contrib := v_total - v_neto - v_prep - v_iva_gs - v_costos - v_proc_gs - v_res_gs;
  return jsonb_build_object(
    'modalidad', v_mod, 'unidades', v_u, 'neto_gs', v_neto, 'preparacion_gs', v_prep,
    'recargo_pct', v_recargo, 'minimo_gs', v_minimo,
    'contribucion_gs', v_contrib, 'iva_gs', v_iva_gs, 'costos_gs', v_costos,
    'procesamiento_gs', v_proc_gs, 'reserva_gs', v_res_gs,
    'total_gs', v_total, 'por_unidad_gs', ceil(v_total::numeric / v_u)::bigint,
    'contribucion_pct', case when v_neto > 0 then round(v_contrib * 100.0 / v_neto, 1) else null end);
end;
$$;

-- Neto por unidad según el volumen (precio por volumen del lote)
create or replace function public.lote_neto_unidad(p_lote uuid, p_unidades int)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select (t->>'neto_unidad_gs')::bigint from public.lotes l, jsonb_array_elements(l.precio_volumen) t
    where l.id = p_lote and (t->>'desde')::int <= p_unidades
    order by (t->>'desde')::int desc limit 1),
    (select neto_unidad_gs from public.lotes where id = p_lote));
$$;

-- Precios de ejemplo de un lote por modalidad (admin y dueño)
create or replace function public.lote_precios(p_lote uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.lotes;
  v_items_neto bigint;
  v_tiene_items boolean;
  v_res jsonb := '{}'::jsonb;
  v_u int;
begin
  if not (public.es_admin() or public.lote_propio(p_lote)) then raise exception 'Lote no encontrado'; end if;
  select * into v from public.lotes where id = p_lote;
  select coalesce(sum(cantidad * coalesce(neto_unidad_gs, v.neto_unidad_gs)), 0), count(*) > 0
    into v_items_neto, v_tiene_items from public.lote_items where lote_id = p_lote;
  -- Lote completo
  v_res := v_res || jsonb_build_object('completo', public.lote_cotizar(
    coalesce(v.neto_completo_gs, case when v_tiene_items then v_items_neto else v.neto_unidad_gs * v.cantidad_total end),
    v.cantidad_total, 'completo', v.costo_preparacion_gs));
  if v.solo_completo then return v_res; end if;
  -- Compra mínima (microlote / surtido / elegir)
  if v.acepta_parciales or v.divide_paquetes or v.compradores_eligen or v.solo_surtidos then
    v_u := least(v.compra_minima, greatest(v.cantidad_total, 1));
    v_res := v_res || jsonb_build_object('microlote', public.lote_cotizar(
      public.lote_neto_unidad(p_lote, v_u) * v_u, v_u, 'microlote', v.costo_preparacion_gs));
  end if;
  -- Compra colectiva: lo que paga cada participante por la compra mínima
  if v.acepta_colectiva then
    v_u := least(v.compra_minima, greatest(v.cantidad_total, 1));
    v_res := v_res || jsonb_build_object('colectiva', public.lote_cotizar(
      public.lote_neto_unidad(p_lote, coalesce(v.objetivo_unidades, v_u)) * v_u, v_u, 'colectiva', v.costo_preparacion_gs));
  end if;
  return v_res;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
grant select, insert, update, delete on public.lotes, public.lote_items to authenticated;

revoke execute on function public.mi_proveedor_aprobado() from public, anon;
revoke execute on function public.solicitar_proveedor(text, text, text, text, text, text, text, text, text, text) from public, anon;
revoke execute on function public.revisar_proveedor(uuid, text, text) from public, anon;
revoke execute on function public.lote_recalcular(uuid) from public, anon, authenticated;
revoke execute on function public.lote_editable(uuid) from public, anon;
revoke execute on function public.lote_propio(uuid) from public, anon;
revoke execute on function public.enviar_lote_revision(uuid) from public, anon;
revoke execute on function public.retirar_lote_revision(uuid) from public, anon;
revoke execute on function public.revisar_lote(uuid, text, text) from public, anon;
revoke execute on function public.pausar_lote(uuid, boolean) from public, anon;
revoke execute on function public.lote_cotizar(bigint, int, text, bigint) from public, anon;
revoke execute on function public.lote_neto_unidad(uuid, int) from public, anon, authenticated;
revoke execute on function public.lote_precios(uuid) from public, anon;
grant execute on function public.mi_proveedor_aprobado() to authenticated;
grant execute on function public.solicitar_proveedor(text, text, text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.revisar_proveedor(uuid, text, text) to authenticated;
grant execute on function public.lote_editable(uuid) to authenticated;
grant execute on function public.lote_propio(uuid) to authenticated;
grant execute on function public.enviar_lote_revision(uuid) to authenticated;
grant execute on function public.retirar_lote_revision(uuid) to authenticated;
grant execute on function public.revisar_lote(uuid, text, text) to authenticated;
grant execute on function public.pausar_lote(uuid, boolean) to authenticated;
grant execute on function public.lote_cotizar(bigint, int, text, bigint) to authenticated;
grant execute on function public.lote_precios(uuid) to authenticated;
