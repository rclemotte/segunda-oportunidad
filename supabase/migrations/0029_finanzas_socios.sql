-- ─────────────────────────────────────────────────────────────
-- 0029 · Finanzas de los socios (Admin → Finanzas)
-- Pedido de Ángel (2026-12-08): anotar ingresos y egresos del negocio
-- (Supabase, Vercel, publicidad, constitución de la empresa, etc.).
-- Decisión de Riccardo (2026-12-09): lo ven SOLO los socios, no cualquier admin.
--
-- · public.socios: quién es socio. Se arma acá con los admins actuales
--   (hoy Riccardo y Ángel). Para sumar o sacar a alguien, solo por SQL.
-- · public.finanzas_movimientos: cada ingreso o egreso, con quién lo pagó
--   o cobró (un socio o la caja de Pasamanos), monto en Gs (y USD si aplica)
--   y comprobante opcional (bucket 'comprobantes', carpeta del socio).
--   frecuencia: 'unica' (gasto de una vez) o 'mensual' (se repite cada mes,
--   como Supabase o Vercel); Finanzas avisa cuáles faltan cargar en el mes.
-- · Se importan los movimientos de efectivo de la planilla
--   Pasamanos-aportes-y-gastos.xlsx (al 6/12/2026).
--
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run".
-- Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

create table if not exists public.socios (
  perfil_id uuid primary key references public.perfiles (id) on delete cascade,
  nombre text not null check (char_length(trim(nombre)) between 1 and 40),
  creado_en timestamptz not null default now()
);

alter table public.socios enable row level security;

create or replace function public.es_socio()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.socios where perfil_id = auth.uid());
$$;

grant execute on function public.es_socio() to authenticated;

drop policy if exists socios_ver on public.socios;
create policy socios_ver on public.socios for select using (public.es_socio());
-- Sin insert/update/delete desde la app: solo por SQL.
grant select on public.socios to authenticated;

-- Socios iniciales = admins actuales. El nombre corto sale del nombre del perfil.
insert into public.socios (perfil_id, nombre)
select p.id,
       case
         when p.nombre ilike '%ricc%' then 'Riccardo'
         when p.nombre ilike '%ngel%' then 'Ángel'
         else split_part(trim(p.nombre), ' ', 1)
       end
from public.perfiles p
where p.rol = 'admin'
on conflict (perfil_id) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Movimientos
-- ─────────────────────────────────────────────────────────────
create table if not exists public.finanzas_movimientos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null default (now() at time zone 'America/Asuncion')::date,
  tipo text not null check (tipo in ('ingreso', 'egreso')),
  categoria text not null default 'otros' check (char_length(categoria) between 1 and 40),
  concepto text not null check (char_length(trim(concepto)) between 2 and 120),
  monto_gs bigint not null check (monto_gs > 0),
  monto_usd numeric(12, 2) check (monto_usd is null or monto_usd > 0),
  cambio_gs numeric(10, 2) check (cambio_gs is null or cambio_gs > 0),
  -- Quién pagó (egreso) o quién recibió la plata (ingreso): nombre de un socio o 'Pasamanos' (caja de la empresa)
  persona text not null check (char_length(trim(persona)) between 1 and 40),
  nota text not null default '' check (char_length(nota) <= 300),
  frecuencia text not null default 'unica' check (frecuencia in ('unica', 'mensual')),
  comprobante_path text,
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

alter table public.finanzas_movimientos add column if not exists frecuencia text not null default 'unica';
alter table public.finanzas_movimientos drop constraint if exists finanzas_movimientos_frecuencia_check;
alter table public.finanzas_movimientos add constraint finanzas_movimientos_frecuencia_check check (frecuencia in ('unica', 'mensual'));

create index if not exists finanzas_movimientos_fecha_idx on public.finanzas_movimientos (fecha desc, creado_en desc);

alter table public.finanzas_movimientos enable row level security;

drop policy if exists finanzas_socios on public.finanzas_movimientos;
create policy finanzas_socios on public.finanzas_movimientos for all
  using (public.es_socio()) with check (public.es_socio());

grant select, insert, update, delete on public.finanzas_movimientos to authenticated;

-- Importación de la planilla (solo la primera vez: se marca con la nota 'planilla')
insert into public.finanzas_movimientos (fecha, tipo, categoria, concepto, monto_gs, monto_usd, cambio_gs, persona, nota, frecuencia)
select * from (values
  (date '2026-11-26', 'egreso', 'infraestructura', 'Supabase Pro (mes 1)', 189000::bigint, 30::numeric, 6300::numeric, 'Ángel', 'planilla · USD 30/mes', 'mensual'),
  (date '2026-11-30', 'egreso', 'dominio', 'Dominio pasamanos.com.py (mitad)', 37500::bigint, null, null, 'Ángel', 'planilla · total Gs 75.000, mitad cada uno', 'unica'),
  (date '2026-11-30', 'egreso', 'dominio', 'Dominio pasamanos.com.py (mitad)', 37500::bigint, null, null, 'Riccardo', 'planilla · total Gs 75.000, mitad cada uno', 'unica'),
  (date '2026-12-06', 'egreso', 'publicidad', 'Pauta Meta feriado (prueba)', 500000::bigint, null, null, 'Ángel', 'planilla', 'unica')
) as v (fecha, tipo, categoria, concepto, monto_gs, monto_usd, cambio_gs, persona, nota, frecuencia)
where not exists (select 1 from public.finanzas_movimientos where nota like 'planilla%');
