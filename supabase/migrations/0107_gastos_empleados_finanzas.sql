-- ─────────────────────────────────────────────────────────────
-- 0107 · Pasamanos Profesional, etapa 3: gastos, empleados, sueldos y finanzas (Riccardo, 2026-12-24)
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0105 y 0106.
--
-- * Gastos con categoría, vencimiento, comprobante, pagos parciales y repetición automática.
-- * Empleados: sueldo, comisión por venta y día de pago. El sueldo de cada mes es un gasto que se
--   arma solo (sueldo + comisiones + extras − descuentos); un adelanto es un pago parcial.
-- * Los comprobantes van a un bucket privado que solo ve la tienda.
-- * Finanzas: ventas − costo = utilidad bruta; − comisión de Pasamanos − gastos = utilidad neta.
--   Cada gasto cuenta una vez, en su fecha. Pagarlo mueve la caja, no vuelve a restar de la ganancia.
--   Comprar mercadería tampoco es un gasto: se descuenta como costo cuando se vende.
-- ─────────────────────────────────────────────────────────────

-- ── Empleados ───────────────────────────────────────────────
create table if not exists public.empleados_tienda (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  nombre text not null check (char_length(trim(nombre)) between 1 and 80),
  cargo text not null default '' check (char_length(cargo) <= 60),
  telefono text not null default '' check (char_length(telefono) <= 30),
  sueldo_gs bigint not null default 0 check (sueldo_gs between 0 and 1000000000),
  comision_pct numeric(5, 2) not null default 0 check (comision_pct between 0 and 100),
  dia_pago int not null default 31 check (dia_pago between 1 and 31),   -- 31 = último día del mes
  ingreso date not null default public.hoy_py(),
  activo boolean not null default true,
  notas text not null default '' check (char_length(notas) <= 1000),
  creado_en timestamptz not null default now()
);
create index if not exists empleados_tienda_vendedor_idx on public.empleados_tienda (vendedor_id, nombre);

-- Quién atendió la venta y cuánto le corresponde. Queda fijo aunque después cambie su porcentaje.
alter table public.ventas_locales
  add column if not exists empleado_id uuid references public.empleados_tienda (id) on delete set null,
  add column if not exists comision_empleado_gs bigint not null default 0;
create index if not exists ventas_locales_empleado_idx on public.ventas_locales (empleado_id, creado_en) where empleado_id is not null;

-- ── Gastos ──────────────────────────────────────────────────
create table if not exists public.gastos_recurrentes (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  categoria text not null,
  concepto text not null,
  monto_gs bigint not null check (monto_gs > 0),
  cada_meses int not null check (cada_meses in (1, 2, 3, 6, 12)),
  dia int not null check (dia between 1 and 31),
  proximo date not null,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);
create index if not exists gastos_recurrentes_proximo_idx on public.gastos_recurrentes (proximo) where activo;
create index if not exists gastos_recurrentes_vendedor_idx on public.gastos_recurrentes (vendedor_id);

create table if not exists public.gastos_tienda (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  categoria text not null check (categoria in ('sueldos', 'alquiler', 'electricidad', 'agua', 'internet', 'impuestos', 'publicidad',
                                               'transporte', 'mantenimiento', 'materiales', 'otros')),
  concepto text not null check (char_length(trim(concepto)) between 1 and 80),
  fecha date not null,                       -- mes en el que cuenta para la ganancia
  monto_gs bigint not null check (monto_gs >= 0),
  pagado_gs bigint not null default 0 check (pagado_gs >= 0 and pagado_gs <= monto_gs),
  vence_el date,
  comprobante text,                          -- ruta en el bucket privado "gastos"
  nota text not null default '' check (char_length(nota) <= 300),
  recurrente_id uuid references public.gastos_recurrentes (id) on delete set null,
  empleado_id uuid references public.empleados_tienda (id) on delete set null,
  sueldo jsonb,                              -- {"sueldo", "comision", "extra", "descuento"}
  anulado_en timestamptz,
  creado_en timestamptz not null default now()
);
create index if not exists gastos_tienda_vendedor_idx on public.gastos_tienda (vendedor_id, fecha desc);
create index if not exists gastos_tienda_deuda_idx on public.gastos_tienda (vendedor_id, vence_el) where pagado_gs < monto_gs and anulado_en is null;
-- Un solo sueldo por empleado y mes, y una sola vez cada vencimiento de un gasto que se repite
create unique index if not exists gastos_tienda_sueldo_idx on public.gastos_tienda (empleado_id, fecha) where empleado_id is not null and anulado_en is null;
create unique index if not exists gastos_tienda_recurrente_idx on public.gastos_tienda (recurrente_id, vence_el) where recurrente_id is not null;

create table if not exists public.gastos_tienda_pagos (
  id uuid primary key default gen_random_uuid(),
  gasto_id uuid not null references public.gastos_tienda (id) on delete cascade,
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  turno_id uuid references public.caja_turnos (id) on delete set null,   -- solo si salió de la caja
  monto_gs bigint not null check (monto_gs > 0),
  medio_pago text not null check (medio_pago in ('efectivo', 'transferencia', 'tarjeta', 'qr', 'otro')),
  anulado_en timestamptz,
  creado_en timestamptz not null default now()
);
create index if not exists gastos_tienda_pagos_gasto_idx on public.gastos_tienda_pagos (gasto_id);
create index if not exists gastos_tienda_pagos_turno_idx on public.gastos_tienda_pagos (turno_id);

do $$
declare t text;
begin
  foreach t in array array['empleados_tienda', 'gastos_recurrentes', 'gastos_tienda', 'gastos_tienda_pagos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_ver', t);
    -- Sueldos y gastos son privados de la tienda: ni siquiera el equipo de Pasamanos los ve
    execute format('create policy %I on public.%I for select using (vendedor_id = auth.uid())', t || '_ver', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gastos', 'gastos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
drop policy if exists "gastos: subir en su carpeta" on storage.objects;
create policy "gastos: subir en su carpeta" on storage.objects for insert to authenticated
  with check (bucket_id = 'gastos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "gastos: ver lo propio" on storage.objects;
create policy "gastos: ver lo propio" on storage.objects for select to authenticated
  using (bucket_id = 'gastos' and (storage.foldername(name))[1] = auth.uid()::text);

-- Día de pago dentro de un mes: el 31 cae en el último día de los meses cortos
create or replace function public._dia_del_mes(p_mes date, p_dia int)
returns date language sql immutable
as $$
  select least(date_trunc('month', p_mes)::date + (p_dia - 1), (date_trunc('month', p_mes) + interval '1 month - 1 day')::date);
$$;

-- ── Sueldos ─────────────────────────────────────────────────
-- Arma o actualiza el sueldo de un mes con las comisiones de ese mes. Nunca queda por debajo de lo ya pagado.
create or replace function public._armar_sueldo(p_empleado uuid, p_mes date)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  e public.empleados_tienda;
  g public.gastos_tienda;
  v_mes date := date_trunc('month', p_mes)::date;
  v_com bigint;
  v_base bigint;
  v_det jsonb;
  v_id uuid;
begin
  select * into e from public.empleados_tienda where id = p_empleado for update;
  if not found then return null; end if;
  select coalesce(sum(v.comision_empleado_gs), 0) into v_com from public.ventas_locales v
  where v.empleado_id = e.id and v.anulada_en is null
    and v.creado_en >= (v_mes::timestamp at time zone 'America/Asuncion')
    and v.creado_en < ((v_mes + interval '1 month') at time zone 'America/Asuncion');

  select * into g from public.gastos_tienda where empleado_id = e.id and fecha = v_mes and anulado_en is null for update;
  if found then
    v_det := g.sueldo || jsonb_build_object('comision', v_com);
    update public.gastos_tienda
    set sueldo = v_det,
        monto_gs = greatest(pagado_gs, (v_det ->> 'sueldo')::bigint + v_com + (v_det ->> 'extra')::bigint - (v_det ->> 'descuento')::bigint)
    where id = g.id;
    return g.id;
  end if;

  -- El que entró a mitad de mes cobra los días que trabajó, sobre 30
  v_base := case when date_trunc('month', e.ingreso)::date = v_mes and extract(day from e.ingreso) > 1
                 then round(e.sueldo_gs * (31 - least(extract(day from e.ingreso), 30)) / 30.0) else e.sueldo_gs end;
  -- Si la tienda anuló el sueldo de este mes, no se vuelve a crear: solo las comisiones nuevas
  if exists (select 1 from public.gastos_tienda where empleado_id = e.id and fecha = v_mes) then v_base := 0; end if;
  if v_base + v_com = 0 or v_mes < date_trunc('month', e.ingreso)::date then return null; end if;
  insert into public.gastos_tienda (vendedor_id, categoria, concepto, fecha, monto_gs, vence_el, empleado_id, sueldo)
  values (e.vendedor_id, 'sueldos', left('Sueldo de ' || trim(e.nombre), 80), v_mes, v_base + v_com, public._dia_del_mes(v_mes, e.dia_pago), e.id,
          jsonb_build_object('sueldo', v_base, 'comision', v_com, 'extra', 0, 'descuento', 0))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.guardar_empleado(
  p_id uuid, p_nombre text, p_cargo text, p_telefono text, p_sueldo_gs bigint, p_comision_pct numeric, p_dia_pago int, p_ingreso date, p_activo boolean, p_notas text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := p_id;
  v_mes date := date_trunc('month', public.hoy_py())::date;
  a public.empleados_tienda;
begin
  if not public.tiene_punto_venta(v_uid) then raise exception 'Los empleados son parte del plan Profesional'; end if;
  if trim(coalesce(p_nombre, '')) = '' then raise exception 'Escribí el nombre'; end if;
  if p_id is null then
    insert into public.empleados_tienda (vendedor_id, nombre, cargo, telefono, sueldo_gs, comision_pct, dia_pago, ingreso, notas)
    values (v_uid, trim(p_nombre), trim(p_cargo), trim(p_telefono), p_sueldo_gs, p_comision_pct, p_dia_pago, coalesce(p_ingreso, v_mes), trim(p_notas))
    returning id into v_id;
  else
    select * into a from public.empleados_tienda where id = p_id and vendedor_id = v_uid for update;
    if not found then raise exception 'Empleado no encontrado'; end if;
    update public.empleados_tienda
    set nombre = trim(p_nombre), cargo = trim(p_cargo), telefono = trim(p_telefono), sueldo_gs = p_sueldo_gs, comision_pct = p_comision_pct,
        dia_pago = p_dia_pago, ingreso = coalesce(p_ingreso, ingreso), activo = p_activo, notas = trim(p_notas)
    where id = p_id;
    -- Un cambio de sueldo vale desde este mes, si todavía no se le pagó nada
    if a.sueldo_gs <> p_sueldo_gs or a.dia_pago <> p_dia_pago or a.nombre <> trim(p_nombre) then
      update public.gastos_tienda
      set sueldo = case when a.sueldo_gs <> p_sueldo_gs then sueldo || jsonb_build_object('sueldo', p_sueldo_gs) else sueldo end,
          vence_el = public._dia_del_mes(v_mes, p_dia_pago), concepto = left('Sueldo de ' || trim(p_nombre), 80)
      where empleado_id = p_id and fecha = v_mes and anulado_en is null and pagado_gs = 0;
    end if;
  end if;
  if p_activo then perform public._armar_sueldo(v_id, v_mes); end if;
  return v_id;
end;
$$;

-- Ajustar el sueldo de un mes: extras (aguinaldo, horas) y descuentos
create or replace function public.ajustar_sueldo(p_gasto uuid, p_sueldo_gs bigint, p_extra_gs bigint, p_descuento_gs bigint, p_nota text default '')
returns void
language plpgsql security definer set search_path = public
as $$
declare
  g public.gastos_tienda;
  v_monto bigint;
begin
  select * into g from public.gastos_tienda where id = p_gasto and vendedor_id = auth.uid() and sueldo is not null for update;
  if not found or g.anulado_en is not null then raise exception 'Sueldo no encontrado'; end if;
  if least(p_sueldo_gs, p_extra_gs, p_descuento_gs) < 0 then raise exception 'Los montos no pueden ser negativos'; end if;
  v_monto := p_sueldo_gs + (g.sueldo ->> 'comision')::bigint + p_extra_gs - p_descuento_gs;
  if v_monto < g.pagado_gs then raise exception 'Ya le pagaste Gs. %. El total no puede ser menor', replace(to_char(g.pagado_gs, 'FM999,999,999,990'), ',', '.'); end if;
  update public.gastos_tienda
  set sueldo = jsonb_build_object('sueldo', p_sueldo_gs, 'comision', (g.sueldo ->> 'comision')::bigint, 'extra', p_extra_gs, 'descuento', p_descuento_gs),
      monto_gs = v_monto, nota = left(trim(coalesce(p_nota, '')), 300)
  where id = p_gasto;
end;
$$;

-- Quién hizo la venta. La comisión es sobre el total, ya con descuento.
create or replace function public.asignar_empleado_venta(p_venta uuid, p_empleado uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v public.ventas_locales;
  v_pct numeric;
begin
  select * into v from public.ventas_locales where id = p_venta and vendedor_id = auth.uid() for update;
  if not found or v.anulada_en is not null then raise exception 'Venta no encontrada'; end if;
  if p_empleado is not null then
    select comision_pct into v_pct from public.empleados_tienda where id = p_empleado and vendedor_id = auth.uid();
    if not found then raise exception 'Empleado no encontrado'; end if;
  end if;
  update public.ventas_locales set empleado_id = p_empleado, comision_empleado_gs = round(total_gs * coalesce(v_pct, 0) / 100) where id = p_venta;
  if v.empleado_id is distinct from p_empleado and v.empleado_id is not null then
    perform public._armar_sueldo(v.empleado_id, (v.creado_en at time zone 'America/Asuncion')::date);
  end if;
  if p_empleado is not null then perform public._armar_sueldo(p_empleado, (v.creado_en at time zone 'America/Asuncion')::date); end if;
end;
$$;

-- Anular una venta también saca su comisión del sueldo
create or replace function public.ventas_locales_sin_comision()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  perform public._armar_sueldo(new.empleado_id, (new.creado_en at time zone 'America/Asuncion')::date);
  return null;
end;
$$;
drop trigger if exists ventas_locales_sin_comision on public.ventas_locales;
create trigger ventas_locales_sin_comision after update of anulada_en on public.ventas_locales
  for each row when (old.anulada_en is null and new.anulada_en is not null and new.empleado_id is not null)
  execute function public.ventas_locales_sin_comision();

-- ── Gastos: registrar, editar, pagar y anular ───────────────
create or replace function public.registrar_pago_gasto(p_gasto uuid, p_monto_gs bigint, p_medio_pago text, p_de_caja boolean default false)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  g public.gastos_tienda;
  v_turno uuid;
  v_id uuid;
begin
  select * into g from public.gastos_tienda where id = p_gasto and vendedor_id = v_uid for update;
  if not found then raise exception 'Gasto no encontrado'; end if;
  if g.anulado_en is not null then raise exception 'El gasto está anulado'; end if;
  if p_medio_pago is null or p_medio_pago not in ('efectivo', 'transferencia', 'tarjeta', 'qr', 'otro') then raise exception 'Medio de pago no válido'; end if;
  if coalesce(p_monto_gs, 0) <= 0 then raise exception 'Escribí cuánto pagaste'; end if;
  if p_monto_gs > g.monto_gs - g.pagado_gs then
    raise exception 'Queda por pagar Gs. %', replace(to_char(g.monto_gs - g.pagado_gs, 'FM999,999,999,990'), ',', '.');
  end if;
  if p_de_caja and p_medio_pago = 'efectivo' then
    select id into v_turno from public.caja_turnos where vendedor_id = v_uid and cerrada_en is null;
    if v_turno is null then raise exception 'Primero abrí la caja, o marcá que el pago no salió de la caja'; end if;
    if p_monto_gs > public.efectivo_esperado(v_turno) then
      raise exception 'En la caja hay Gs. %. Si pagaste con otro efectivo, destildá que salió de la caja', replace(to_char(public.efectivo_esperado(v_turno), 'FM999,999,999,990'), ',', '.');
    end if;
  end if;
  insert into public.gastos_tienda_pagos (gasto_id, vendedor_id, turno_id, monto_gs, medio_pago)
  values (p_gasto, v_uid, v_turno, p_monto_gs, p_medio_pago) returning id into v_id;
  update public.gastos_tienda set pagado_gs = pagado_gs + p_monto_gs where id = p_gasto;
  return v_id;
end;
$$;

create or replace function public.anular_pago_gasto(p_pago uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  g public.gastos_tienda_pagos;
begin
  select * into g from public.gastos_tienda_pagos where id = p_pago and vendedor_id = auth.uid();
  if not found then raise exception 'Pago no encontrado'; end if;
  perform 1 from public.gastos_tienda where id = g.gasto_id for update;
  if g.creado_en < now() - interval '30 days' then raise exception 'Solo se pueden anular pagos de los últimos 30 días'; end if;
  update public.gastos_tienda_pagos set anulado_en = now() where id = p_pago and anulado_en is null;
  if not found then raise exception 'El pago ya estaba anulado'; end if;
  update public.gastos_tienda set pagado_gs = pagado_gs - g.monto_gs, vence_el = coalesce(vence_el, public.hoy_py()) where id = g.gasto_id;
end;
$$;

create or replace function public.registrar_gasto(
  p_categoria text, p_concepto text, p_monto_gs bigint, p_fecha date default null, p_vence date default null, p_pago_gs bigint default 0,
  p_medio_pago text default 'efectivo', p_de_caja boolean default false, p_cada_meses int default null, p_comprobante text default null, p_nota text default '')
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_fecha date := coalesce(p_fecha, public.hoy_py());
  v_vence date := coalesce(p_vence, coalesce(p_fecha, public.hoy_py()));
  v_rec uuid;
  v_id uuid;
begin
  if not public.tiene_punto_venta(v_uid) then raise exception 'Los gastos son parte del plan Profesional'; end if;
  if p_categoria is null or p_categoria not in ('alquiler', 'electricidad', 'agua', 'internet', 'impuestos', 'publicidad', 'transporte', 'mantenimiento', 'materiales', 'otros') then
    raise exception 'Elegí la categoría';
  end if;
  if trim(coalesce(p_concepto, '')) = '' then raise exception 'Escribí qué gasto es'; end if;
  if coalesce(p_monto_gs, 0) <= 0 then raise exception 'Escribí el monto'; end if;
  if v_fecha not between public.hoy_py() - 366 and public.hoy_py() + 62 then raise exception 'Revisá la fecha del gasto'; end if;
  if coalesce(p_pago_gs, 0) not between 0 and p_monto_gs then raise exception 'Lo que pagaste no puede ser más que el total'; end if;
  if p_comprobante is not null and p_comprobante not like v_uid || '/%' then raise exception 'Comprobante no válido'; end if;
  if p_cada_meses is not null then
    insert into public.gastos_recurrentes (vendedor_id, categoria, concepto, monto_gs, cada_meses, dia, proximo)
    values (v_uid, p_categoria, left(trim(p_concepto), 80), p_monto_gs, p_cada_meses, extract(day from v_vence)::int,
            public._dia_del_mes((date_trunc('month', v_vence) + make_interval(months => p_cada_meses))::date, extract(day from v_vence)::int))
    returning id into v_rec;
  end if;
  insert into public.gastos_tienda (vendedor_id, categoria, concepto, fecha, monto_gs, vence_el, comprobante, nota, recurrente_id)
  values (v_uid, p_categoria, left(trim(p_concepto), 80), v_fecha, p_monto_gs, v_vence, p_comprobante, left(trim(coalesce(p_nota, '')), 300), v_rec)
  returning id into v_id;
  if p_pago_gs > 0 then perform public.registrar_pago_gasto(v_id, p_pago_gs, p_medio_pago, p_de_caja); end if;
  return v_id;
end;
$$;

-- Si el gasto se repite, el monto nuevo queda también para los próximos (la luz cambia todos los meses)
create or replace function public.editar_gasto(p_gasto uuid, p_concepto text, p_monto_gs bigint, p_fecha date, p_vence date, p_comprobante text, p_nota text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  g public.gastos_tienda;
begin
  select * into g from public.gastos_tienda where id = p_gasto and vendedor_id = auth.uid() for update;
  if not found or g.anulado_en is not null then raise exception 'Gasto no encontrado'; end if;
  if p_comprobante is not null and p_comprobante not like auth.uid() || '/%' then raise exception 'Comprobante no válido'; end if;
  if g.sueldo is not null then   -- el sueldo se cambia con ajustar_sueldo; acá solo el comprobante
    update public.gastos_tienda set comprobante = p_comprobante where id = p_gasto;
    return;
  end if;
  if trim(coalesce(p_concepto, '')) = '' then raise exception 'Escribí qué gasto es'; end if;
  if coalesce(p_monto_gs, 0) <= 0 then raise exception 'Escribí el monto'; end if;
  if p_monto_gs < g.pagado_gs then raise exception 'Ya pagaste Gs. %. El monto no puede ser menor', replace(to_char(g.pagado_gs, 'FM999,999,999,990'), ',', '.'); end if;
  if p_fecha is null or p_vence is null or p_fecha not between public.hoy_py() - 400 and public.hoy_py() + 62 then raise exception 'Revisá las fechas'; end if;
  update public.gastos_tienda
  set concepto = left(trim(p_concepto), 80), monto_gs = p_monto_gs, fecha = p_fecha, vence_el = p_vence, comprobante = p_comprobante, nota = left(trim(coalesce(p_nota, '')), 300)
  where id = p_gasto;
  update public.gastos_recurrentes set monto_gs = p_monto_gs, concepto = left(trim(p_concepto), 80) where id = g.recurrente_id;
exception when unique_violation then raise exception 'Ya hay otro gasto igual con ese vencimiento';
end;
$$;

create or replace function public.anular_gasto(p_gasto uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update public.gastos_tienda set anulado_en = now(), pagado_gs = 0
  where id = p_gasto and vendedor_id = auth.uid() and anulado_en is null and creado_en > now() - interval '90 days';
  if not found then raise exception 'No se puede anular: no existe, ya estaba anulado o tiene más de 90 días'; end if;
  update public.gastos_tienda_pagos set anulado_en = now() where gasto_id = p_gasto and anulado_en is null;
end;
$$;

create or replace function public.dejar_de_repetir_gasto(p_recurrente uuid)
returns void
language sql security definer set search_path = public
as $$
  update public.gastos_recurrentes set activo = false where id = p_recurrente and vendedor_id = auth.uid();
$$;

-- Todos los días: crea los gastos que se repiten 7 días antes de que venzan, y los sueldos del mes.
-- Solo para tiendas con el plan vigente.
create or replace function public.generar_gastos_tienda()
returns int
language plpgsql security definer set search_path = public
as $$
declare
  r record;
  n int := 0;
  v_mes date := date_trunc('month', public.hoy_py())::date;
begin
  for r in select * from public.gastos_recurrentes where activo and proximo <= public.hoy_py() + 7 order by proximo for update loop
    if public.tiene_punto_venta(r.vendedor_id) then
      insert into public.gastos_tienda (vendedor_id, categoria, concepto, fecha, monto_gs, vence_el, recurrente_id)
      values (r.vendedor_id, r.categoria, r.concepto, r.proximo, r.monto_gs, r.proximo, r.id)
      on conflict do nothing;
      n := n + 1;
    end if;
    update public.gastos_recurrentes
    set proximo = public._dia_del_mes((date_trunc('month', r.proximo) + make_interval(months => r.cada_meses))::date, r.dia) where id = r.id;
  end loop;
  for r in
    select e.id, e.vendedor_id from public.empleados_tienda e
    where e.activo and e.sueldo_gs > 0
      and not exists (select 1 from public.gastos_tienda g where g.empleado_id = e.id and g.fecha = v_mes)
  loop
    if public.tiene_punto_venta(r.vendedor_id) and public._armar_sueldo(r.id, v_mes) is not null then n := n + 1; end if;
  end loop;
  return n;
end;
$$;

create or replace function public.avisar_gastos_tienda()
returns int
language plpgsql security definer set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select vendedor_id, count(*) as cant,
           count(*) filter (where vence_el = public.hoy_py() + 3) as en_3,
           count(*) filter (where vence_el = public.hoy_py()) as hoy,
           count(*) filter (where vence_el = public.hoy_py() - 1) as ayer
    from public.gastos_tienda
    where anulado_en is null and pagado_gs < monto_gs and vence_el in (public.hoy_py() - 1, public.hoy_py(), public.hoy_py() + 3)
    group by vendedor_id
  loop
    begin
      perform public.notificar(
        r.vendedor_id,
        case when r.cant = 1 then 'Tenés 1 gasto por pagar' else 'Tenés ' || r.cant || ' gastos por pagar' end,
        concat_ws(' · ',
          case when r.ayer > 0 then r.ayer || case when r.ayer = 1 then ' venció ayer' else ' vencieron ayer' end end,
          case when r.hoy > 0 then r.hoy || case when r.hoy = 1 then ' vence hoy' else ' vencen hoy' end end,
          case when r.en_3 > 0 then r.en_3 || case when r.en_3 = 1 then ' vence en 3 días' else ' vencen en 3 días' end end) || '.',
        '/vender/gastos?ver=pendientes');
      n := n + 1;
    exception when others then
      raise warning 'avisar_gastos_tienda %: %', r.vendedor_id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
select cron.schedule('pasamanos-gastos-generar', '10 5 * * *', 'select public.generar_gastos_tienda()');
select cron.schedule('pasamanos-gastos-avisar', '8 12 * * *', 'select public.avisar_gastos_tienda()');

-- ── Caja: también lo que salió para pagar gastos ────────────
create or replace function public.efectivo_esperado(p_turno uuid)
returns bigint
language sql stable security definer set search_path = public
as $$
  select t.monto_inicial_gs
    + coalesce((select sum(v.total_gs) from public.ventas_locales v
                where v.turno_id = t.id and v.medio_pago = 'efectivo' and v.anulada_en is null), 0)
    + coalesce((select sum(c.monto_gs) from public.venta_cobros c
                where c.turno_id = t.id and c.medio_pago = 'efectivo' and c.anulado_en is null), 0)
    - coalesce((select sum(g.monto_gs) from public.compras_mercaderia_pagos g
                where g.turno_id = t.id and g.medio_pago = 'efectivo' and g.anulado_en is null), 0)
    - coalesce((select sum(g.monto_gs) from public.gastos_tienda_pagos g
                where g.turno_id = t.id and g.medio_pago = 'efectivo' and g.anulado_en is null), 0)
    + coalesce((select sum(case when m.tipo = 'ingreso' then m.monto_gs else -m.monto_gs end)
                from public.caja_movimientos m where m.turno_id = t.id), 0)
  from public.caja_turnos t
  where t.id = p_turno and (t.vendedor_id = auth.uid() or public.es_admin());
$$;

-- ── Ventas del negocio: una sola fuente para el panel y Finanzas ──
-- Cada venta una sola vez: las de Pasamanos (pago aprobado) y las registradas por la tienda.
-- "neto" es lo que le queda a la tienda antes del costo de la mercadería.
create or replace function public._ventas_negocio(p_desde timestamptz)
returns table (dia date, canal text, total bigint, neto bigint, costo bigint, unidades bigint, sin_costo bigint)
language sql stable security definer set search_path = public
as $$
  select (v.creado_en at time zone 'America/Asuncion')::date as dia, v.canal, v.total_gs as total, v.total_gs as neto,
         c.costo, c.unidades, c.sin_costo
  from public.ventas_locales v
  cross join lateral (
    select coalesce(sum(i.cantidad * i.costo_unit_gs), 0)::bigint as costo, coalesce(sum(i.cantidad), 0) as unidades,
           coalesce(sum(i.cantidad) filter (where i.costo_unit_gs is null), 0) as sin_costo
    from public.ventas_locales_items i where i.venta_id = v.id
  ) c
  where v.vendedor_id = auth.uid() and v.anulada_en is null and v.creado_en >= p_desde
  union all
  select (p.creado_en at time zone 'America/Asuncion')::date, 'pasamanos', p.subtotal_gs,
         coalesce((select sum(m.monto_gs) from public.movimientos m
                   where m.pedido_id = p.id and m.vendedor_id = p.vendedor_id and m.tipo = 'venta' and m.estado <> 'anulado'),
                  p.subtotal_gs - p.comision_gs),
         c.costo, c.unidades, c.sin_costo
  from public.pedidos p
  cross join lateral (
    select coalesce(sum(inv.costo_gs), 0)::bigint as costo, count(*) as unidades, count(*) filter (where inv.costo_gs is null) as sin_costo
    from public.pedido_items i left join public.inventario inv on inv.prenda_id = i.prenda_id
    where i.pedido_id = p.id
  ) c
  where p.vendedor_id = auth.uid() and p.estado not in ('pago_en_revision', 'cancelado') and p.creado_en >= p_desde;
$$;

create or replace function public.resumen_negocio()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with f as (
    select public.hoy_py() as hoy, date_trunc('week', public.hoy_py())::date as semana,
           date_trunc('month', public.hoy_py())::date as mes,
           (date_trunc('month', public.hoy_py()) - interval '1 month')::date as mes_ant
  ),
  ventas as materialized (select * from public._ventas_negocio(now() - interval '70 days')),
  cuotas as (
    select q.vence_el, q.monto_gs - q.pagado_gs as saldo, v.cliente_id
    from public.venta_cuotas q join public.ventas_locales v on v.id = q.venta_id and v.anulada_en is null
    where q.vendedor_id = auth.uid() and q.pagado_gs < q.monto_gs
  )
  select jsonb_build_object(
    'ventas_hoy', coalesce((select sum(total) from ventas, f where dia = hoy), 0),
    'ventas_semana', coalesce((select sum(total) from ventas, f where dia >= semana), 0),
    'ventas_mes', coalesce((select sum(total) from ventas, f where dia >= mes), 0),
    'ventas_mes_anterior', coalesce((select sum(total) from ventas, f where dia >= mes_ant and dia < mes), 0),
    'cantidad_mes', (select count(*) from ventas, f where dia >= mes),
    'canales', coalesce((select jsonb_object_agg(canal, t) from (select canal, sum(total) as t from ventas, f where dia >= mes group by canal) x), '{}'::jsonb),
    'ganancia_mes', coalesce((select sum(neto - costo) from ventas, f where dia >= mes), 0),
    'sin_costo_mes', coalesce((select sum(sin_costo) from ventas, f where dia >= mes), 0),
    'vendidas_mes', coalesce((select sum(unidades) from ventas, f where dia >= mes), 0),
    'stock', coalesce((select sum(stock) from public.prendas where vendedor_id = auth.uid() and estado in ('activa', 'pausada')), 0),
    'reservado', (select count(*) from public.pedido_items i join public.pedidos p on p.id = i.pedido_id
                  where p.vendedor_id = auth.uid() and p.estado not in ('entregado', 'cancelado')),
    'por_reponer', (select count(*) from public.productos_por_reponer()),
    'clientes', (select count(*) from public.clientes where vendedor_id = auth.uid()),
    'por_cobrar', coalesce((select sum(saldo) from cuotas), 0),
    'vencido', coalesce((select sum(saldo) from cuotas, f where vence_el < hoy), 0),
    'cuotas_vencidas', (select count(*) from cuotas, f where vence_el < hoy),
    'cuotas_proximas', (select count(*) from cuotas, f where vence_el between hoy and hoy + 3),
    'proximas_gs', coalesce((select sum(saldo) from cuotas, f where vence_el between hoy and hoy + 3), 0),
    'deudores', (select count(distinct cliente_id) from cuotas)
  );
$$;

-- Lo que la tienda debe: proveedores (compras) y gastos, sueldos incluidos
create or replace function public.resumen_por_pagar()
returns jsonb
language sql stable security definer set search_path = public
as $$
  with d as (
    select 'compra' as tipo, total_gs - pagado_gs as saldo, vence_el from public.compras_mercaderia
    where vendedor_id = auth.uid() and anulada_en is null and pagado_gs < total_gs
    union all
    select 'gasto', monto_gs - pagado_gs, vence_el from public.gastos_tienda
    where vendedor_id = auth.uid() and anulado_en is null and pagado_gs < monto_gs
  ), h as (select public.hoy_py() as hoy)
  select jsonb_build_object(
    'por_pagar', coalesce(sum(saldo) filter (where tipo = 'compra'), 0),
    'por_pagar_vencido', coalesce(sum(saldo) filter (where tipo = 'compra' and vence_el < hoy), 0),
    'pagos_vencidos', count(*) filter (where tipo = 'compra' and vence_el < hoy),
    'pagos_proximos', count(*) filter (where tipo = 'compra' and vence_el between hoy and hoy + 3),
    'pagos_proximos_gs', coalesce(sum(saldo) filter (where tipo = 'compra' and vence_el between hoy and hoy + 3), 0),
    'gastos', coalesce(sum(saldo) filter (where tipo = 'gasto'), 0),
    'gastos_vencido', coalesce(sum(saldo) filter (where tipo = 'gasto' and vence_el < hoy), 0),
    'gastos_vencidos', count(*) filter (where tipo = 'gasto' and vence_el < hoy),
    'gastos_proximos', count(*) filter (where tipo = 'gasto' and vence_el between hoy and hoy + 3),
    'gastos_proximos_gs', coalesce(sum(saldo) filter (where tipo = 'gasto' and vence_el between hoy and hoy + 3), 0))
  from d, h;
$$;

-- ── Finanzas ────────────────────────────────────────────────
create or replace function public.finanzas_negocio(p_desde date, p_hasta date)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_serie date := (date_trunc('month', public.hoy_py()) - interval '5 months')::date;
  v_ini date := least(p_desde, v_serie);
  r jsonb;
begin
  if p_desde is null or p_hasta is null or p_desde > p_hasta or p_hasta - p_desde > 366 then raise exception 'Período no válido'; end if;
  with ventas as materialized (select * from public._ventas_negocio(v_ini::timestamp at time zone 'America/Asuncion')),
  gastos as materialized (
    select fecha, categoria, monto_gs from public.gastos_tienda where vendedor_id = v_uid and anulado_en is null and fecha >= v_ini
  ),
  v as (select * from ventas where dia between p_desde and p_hasta),
  g as (select * from gastos where fecha between p_desde and p_hasta),
  meses as (select generate_series(v_serie, date_trunc('month', public.hoy_py())::date, interval '1 month')::date as mes)
  select jsonb_build_object(
    'ventas', coalesce((select sum(total) from v), 0),
    'cantidad', (select count(*) from v),
    'costo', coalesce((select sum(costo) from v), 0),
    'sin_costo', coalesce((select sum(sin_costo) from v), 0),
    'comisiones', coalesce((select sum(total - neto) from v), 0),
    'canales', coalesce((select jsonb_object_agg(canal, t) from (select canal, sum(total) as t from v group by canal) x), '{}'::jsonb),
    'gastos', coalesce((select sum(monto_gs) from g), 0),
    'por_categoria', coalesce((select jsonb_object_agg(categoria, t) from (select categoria, sum(monto_gs) as t from g group by categoria) x), '{}'::jsonb),
    'meses', (select jsonb_agg(jsonb_build_object('mes', m.mes,
        'ventas', coalesce((select sum(total) from ventas where date_trunc('month', dia) = m.mes), 0),
        'neta', coalesce((select sum(neto - costo) from ventas where date_trunc('month', dia) = m.mes), 0)
              - coalesce((select sum(monto_gs) from gastos where date_trunc('month', fecha) = m.mes), 0)) order by m.mes) from meses m)
  ) into r;
  return r;
end;
$$;

-- ── Permisos ────────────────────────────────────────────────
do $$
declare f text;
begin
  -- Internas: solo las llaman otras funciones o el cron
  foreach f in array array['_dia_del_mes(date, int)', '_armar_sueldo(uuid, date)', 'ventas_locales_sin_comision()', 'generar_gastos_tienda()',
                           'avisar_gastos_tienda()', '_ventas_negocio(timestamptz)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'guardar_empleado(uuid, text, text, text, bigint, numeric, int, date, boolean, text)', 'ajustar_sueldo(uuid, bigint, bigint, bigint, text)',
    'asignar_empleado_venta(uuid, uuid)', 'registrar_pago_gasto(uuid, bigint, text, boolean)', 'anular_pago_gasto(uuid)',
    'registrar_gasto(text, text, bigint, date, date, bigint, text, boolean, int, text, text)',
    'editar_gasto(uuid, text, bigint, date, date, text, text)', 'anular_gasto(uuid)', 'dejar_de_repetir_gasto(uuid)',
    'finanzas_negocio(date, date)', 'resumen_por_pagar()', 'resumen_negocio()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
